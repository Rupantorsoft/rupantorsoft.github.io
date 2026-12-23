-- =====================================================================
-- console_overview(): give its UPDATE a WHERE clause
--
-- Supabase's API refuses every UPDATE and DELETE without one ("UPDATE requires
-- a WHERE clause"), also inside functions. The SQL editor does not, so the
-- function worked there but failed for the console, which then showed only what
-- the login token says. Nothing else in the function changes, and it keeps its
-- permissions. To undo, run the function from 20261225000000 again.
-- =====================================================================

create or replace function public.console_overview()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_org  uuid;
  v_role text;
begin
  if v_user is null then
    raise exception 'not_authorized: sign in first' using errcode = '42501';
  end if;

  perform 1 from iam.sync_runs where last_run < now() - interval '1 minute' for update skip locked;
  if found then
    update iam.sync_runs set last_run = now() where only_row;
    begin
      perform iam.sync();
    exception when others then   -- the page still opens with what is already there
      raise warning 'console_overview: iam.sync failed: % %', sqlstate, sqlerrm;
    end;
  end if;

  -- The same choice as iam.access_token_hook: their own organization first.
  select m.org_id, m.org_role into v_org, v_role
  from iam.organization_members m
  where m.user_id = v_user
  order by m.org_role = 'owner' desc, m.created_at, m.org_id limit 1;

  return jsonb_build_object(
    'org', (select jsonb_build_object('name', o.name, 'role', v_role) from iam.organizations o where o.id = v_org),
    -- Over every organization: someone with their own wallet can also be a cashier in another shop.
    'apps', (select coalesce(jsonb_agg(distinct r.app_slug), '[]'::jsonb)
             from iam.member_app_roles r
             join iam.app_entitlements e on e.org_id = r.org_id and e.app_slug = r.app_slug and e.is_active
             where r.user_id = v_user),
    'apps_off', (select coalesce(jsonb_agg(e.app_slug), '[]'::jsonb)
                 from iam.app_entitlements e where e.org_id = v_org and not e.is_active),
    'people', case when v_role in ('owner', 'admin') then (
      select coalesce(jsonb_agg(jsonb_build_object(
               'email', u.email, 'name', u.name, 'org_role', m.org_role,
               'apps', (select coalesce(jsonb_object_agg(r.app_slug, r.app_role), '{}'::jsonb)
                        from iam.member_app_roles r where r.org_id = m.org_id and r.user_id = m.user_id)
             ) order by m.org_role <> 'owner', m.created_at, u.email), '[]'::jsonb)
      from iam.organization_members m join iam.users u on u.id = m.user_id
      where m.org_id = v_org) else '[]'::jsonb end);
end $$;
