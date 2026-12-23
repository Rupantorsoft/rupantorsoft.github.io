-- =====================================================================
-- Internal admin (/admin): what it reads and changes
--
-- admin_me() tells a person which panels they have. Every other function here
-- is for super admins only, and checks that against the CMS members on each
-- call, so taking the role away works at once and not when a token expires.
--
-- Until the products use the shared login, their own admin lists stay the
-- source of truth: admin_set_staff() writes to those lists and copies them.
-- CMS roles are managed in the CMS.
--
-- Additive. To undo:
--   drop function public.admin_me(), public.admin_overview(),
--     public.admin_organizations(text, integer), public.admin_organization(uuid),
--     public.admin_set_entitlement(uuid, text, boolean), public.admin_users(text, integer, boolean),
--     public.admin_set_staff(uuid, text, boolean), public.admin_audit(timestamptz, text),
--     iam.require_super_admin(), iam.sync_if_due(), iam.search_pattern(text), iam.all_logs(timestamptz, text, integer);
-- =====================================================================

begin;

create function iam.require_super_admin()
returns uuid language plpgsql stable set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or not exists (
    select 1 from iam.product_staff() s where s.user_id = v_user and s.module = 'cms' and s.role = 'super_admin') then
    raise exception 'not_authorized: super admins only' using errcode = '42501';
  end if;
  return v_user;
end $$;

-- Copies the products into iam, at most once a minute for everyone together. Returns the reason when it fails.
create function iam.sync_if_due()
returns text language plpgsql set search_path = '' as $$
begin
  perform 1 from iam.sync_runs where last_run < now() - interval '1 minute' for update skip locked;
  if found then
    update iam.sync_runs set last_run = now() where only_row;
    perform iam.sync();
  end if;
  return null;
exception when others then
  raise warning 'iam.sync_if_due: % %', sqlstate, sqlerrm;
  return left(sqlerrm, 500);
end $$;

-- What the person typed, as a LIKE pattern that matches it literally.
create function iam.search_pattern(p_search text)
returns text language sql immutable set search_path = '' as $$
  select '%' || replace(replace(replace(lower(trim(coalesce(p_search, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
$$;

create function public.admin_me()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(s.module, s.role), '{}'::jsonb) from iam.product_staff() s where s.user_id = auth.uid();
$$;

create function public.admin_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sync text;
begin
  perform iam.require_super_admin();
  v_sync := iam.sync_if_due();
  return jsonb_build_object(
    'users', (select count(*) from iam.users),
    'new_users', (select count(*) from iam.users u where u.created_at > now() - interval '30 days'),
    'organizations', (select count(*) from iam.organizations),
    'staff', (select count(distinct s.user_id) from iam.product_staff() s),
    'apps', (select coalesce(jsonb_object_agg(e.app_slug, e.n), '{}'::jsonb)
             from (select app_slug, count(*) as n from iam.app_entitlements where is_active group by app_slug) e),
    'plans', (select coalesce(jsonb_object_agg(o.plan, o.n), '{}'::jsonb)
              from (select plan, count(*) as n from iam.organizations group by plan) o),
    'sync_error', v_sync);
end $$;

create function public.admin_organizations(p_search text default '', p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_like text := iam.search_pattern(p_search);
begin
  perform iam.require_super_admin();
  return (
    with found as (
      select o.*, f.email as owner_email
      from iam.organizations o left join iam.users f on f.id = o.founder_id
      where lower(o.name) like v_like or o.slug like v_like or f.email like v_like
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'plan', p.plan, 'owner_email', p.owner_email, 'created_at', p.created_at,
        'members', (select count(*) from iam.organization_members m where m.org_id = p.id),
        'apps', (select coalesce(jsonb_object_agg(e.app_slug, e.is_active), '{}'::jsonb) from iam.app_entitlements e where e.org_id = p.id)
      ) order by p.created_at desc, p.id), '[]'::jsonb))
    from (select * from found order by created_at desc, id limit 50 offset greatest(p_offset, 0)) p);
end $$;

create function public.admin_organization(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_org   iam.organizations;
  v_shops jsonb := '[]'::jsonb;
begin
  perform iam.require_super_admin();
  select * into v_org from iam.organizations where id = p_id;
  if not found then
    return null;
  end if;
  if to_regclass('public.subscriptions') is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'plan', s.plan, 'status', s.status,
             'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end) order by b.created_at), '[]'::jsonb)
      into v_shops
    from public.businesses b left join public.subscriptions s on s.business_id = b.id
    where b.org_id = p_id;
  end if;
  return jsonb_build_object(
    'id', v_org.id, 'name', v_org.name, 'plan', v_org.plan, 'created_at', v_org.created_at, 'shops', v_shops,
    'apps', (select coalesce(jsonb_object_agg(e.app_slug, e.is_active), '{}'::jsonb) from iam.app_entitlements e where e.org_id = p_id),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'name', u.name, 'org_role', m.org_role,
               'apps', (select coalesce(jsonb_object_agg(r.app_slug, r.app_role), '{}'::jsonb)
                        from iam.member_app_roles r where r.org_id = p_id and r.user_id = u.id)
             ) order by m.org_role <> 'owner', m.created_at, u.email), '[]'::jsonb)
      from iam.organization_members m join iam.users u on u.id = m.user_id where m.org_id = p_id));
end $$;

-- Turns an app on or off for an organization. "On" gives nobody a role: people still need their own.
create function public.admin_set_entitlement(p_org uuid, p_app text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := iam.require_super_admin();
begin
  if p_active is null or p_app is null or p_app not in ('bazaros', 'postpilot', 'reachflow') then
    raise exception 'invalid_input: app';
  end if;
  if not exists (select 1 from iam.organizations where id = p_org) then
    raise exception 'not_found: organization';
  end if;
  insert into iam.app_entitlements as e (org_id, app_slug, is_active, app_role)
  values (p_org, p_app, p_active, case p_app when 'bazaros' then 'cashier' when 'postpilot' then 'editor' else 'owner' end)
  on conflict (org_id, app_slug) do update set is_active = excluded.is_active where e.is_active <> excluded.is_active;
  if found then
    insert into iam.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (v_actor, case when p_active then 'app.enable' else 'app.disable' end, 'organization', p_org::text, jsonb_build_object('app', p_app));
  end if;
end $$;

create function public.admin_users(p_search text default '', p_offset integer default 0, p_staff boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_like text := iam.search_pattern(p_search);
begin
  perform iam.require_super_admin();
  return (
    with staff as (
      select s.user_id, jsonb_object_agg(s.module, s.role) as roles from iam.product_staff() s group by s.user_id
    ), found as (
      select u.id, u.email, u.name, u.created_at, coalesce(s.roles, '{}'::jsonb) as staff
      from iam.users u left join staff s on s.user_id = u.id
      where (lower(coalesce(u.name, '')) like v_like or coalesce(u.email, '') like v_like)
        and (not coalesce(p_staff, false) or s.user_id is not null)
    )
    select jsonb_build_object(
      'total', (select count(*) from found),
      'rows', coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'email', p.email, 'name', p.name, 'created_at', p.created_at, 'staff', p.staff,
        'last_sign_in_at', (select a.last_sign_in_at from auth.users a where a.id = p.id),
        'orgs', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name, 'role', m.org_role) order by m.org_role <> 'owner', o.name), '[]'::jsonb)
                 from iam.organization_members m join iam.organizations o on o.id = m.org_id where m.user_id = p.id)
      ) order by p.created_at desc, p.id), '[]'::jsonb))
    from (select * from found order by created_at desc, id limit 50 offset greatest(p_offset, 0)) p);
end $$;

-- Gives or takes a product's admin panel, in the product's own list.
create function public.admin_set_staff(p_user uuid, p_module text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := iam.require_super_admin();
  v_table text := case p_module when 'bazaros' then 'app_private.platform_admins'
                                when 'reachflow' then 'public.reachflow_admins'
                                when 'postpilot' then 'public.platform_admins' end;
  v_rows  integer;
begin
  if v_table is null or p_on is null or to_regclass(v_table) is null then
    raise exception 'invalid_input: module';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then
    raise exception 'not_found: user';
  end if;
  -- v_table is one of the three names above, never what the caller sent.
  if p_on then
    execute 'insert into ' || v_table || ' (user_id) values ($1) on conflict do nothing' using p_user;
  else
    execute 'delete from ' || v_table || ' where user_id = $1' using p_user;
  end if;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into iam.audit_logs (actor_id, action, target_type, target_id, metadata)
    values (v_actor, case when p_on then 'staff.grant' else 'staff.revoke' end, 'user', p_user::text, jsonb_build_object('module', p_module));
    perform iam.sync();
  end if;
end $$;

-- The shared log and the three product logs in one shape. The products' own details stay in the product:
-- a shop's log holds its sales figures.
create function iam.all_logs(p_before timestamptz, p_source text, p_limit integer)
returns table (at timestamptz, source text, key text, actor_id uuid, actor text, action text, target_type text, target text)
language plpgsql stable set search_path = '' as $$
begin
  if p_source is null or p_source = 'admin' then
    return query
      select l.created_at, 'admin', l.id::text, l.actor_id, null::text, l.action,
             l.target_type, concat_ws(' · ', coalesce(o.name, u.email, l.target_id), l.metadata ->> 'app', l.metadata ->> 'module')
      from iam.audit_logs l
      left join iam.organizations o on l.target_type = 'organization' and o.id::text = l.target_id
      left join iam.users u on l.target_type = 'user' and u.id::text = l.target_id
      where l.created_at < p_before order by l.created_at desc, l.id desc limit p_limit;
  end if;
  if (p_source is null or p_source = 'cms') and to_regclass('cms.audit_log') is not null then
    return query
      select l.at, 'cms', l.id::text, null::uuid, l.actor_name, l.action, l.entity, l.label
      from cms.audit_log l where l.at < p_before order by l.at desc, l.id desc limit p_limit;
  end if;
  if (p_source is null or p_source = 'bazaros') and to_regclass('public.audit_logs') is not null then
    return query
      select l.created_at, 'bazaros', l.id::text, l.actor_id, null::text, l.action, l.entity_type, b.name::text
      from public.audit_logs l join public.businesses b on b.id = l.business_id
      where l.created_at < p_before order by l.created_at desc, l.id desc limit p_limit;
  end if;
  if (p_source is null or p_source = 'postpilot') and to_regclass('public.audit_log') is not null then
    return query
      select l.created_at, 'postpilot', l.id::text, l.actor_id, null::text, l.action, 'workspace'::text, w.name::text
      from public.audit_log l left join public.workspaces w on w.id = l.workspace_id
      where l.created_at < p_before order by l.created_at desc, l.id desc limit p_limit;
  end if;
end $$;

-- Newest first, 50 at a time. Pass the last row's "at" to get older ones.
create function public.admin_audit(p_before timestamptz default null, p_source text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_before timestamptz := coalesce(p_before, 'infinity');
  v_oldest timestamptz;
begin
  perform iam.require_super_admin();
  -- Rows written in one transaction share their time. Take the whole last moment, so that none is skipped.
  select min(x.at) into v_oldest from (select l.at from iam.all_logs(v_before, p_source, 50) l order by l.at desc limit 50) x;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('key', l.source || l.key, 'at', l.at, 'source', l.source, 'action', l.action,
             'actor', coalesce(l.actor, u.email), 'target_type', l.target_type, 'target', l.target) order by l.at desc, l.source, l.key desc), '[]'::jsonb)
    from iam.all_logs(v_before, p_source, 1000) l left join iam.users u on u.id = l.actor_id
    where l.at >= v_oldest);
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('admin_me', 'admin_overview', 'admin_organizations', 'admin_organization',
             'admin_set_entitlement', 'admin_users', 'admin_set_staff', 'admin_audit') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on all functions in schema iam from public;

notify pgrst, 'reload schema';
commit;
