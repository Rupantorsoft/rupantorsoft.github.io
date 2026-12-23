-- =====================================================================
-- Shared identity: organizations, app access and staff roles
--
-- Every product already uses the same accounts (auth.users). This adds one
-- place that says which customer (organization) a person belongs to, which
-- products it uses, and which Rupantorsoft panels a staff member may open.
--
-- Additive: no existing column or row is removed, and no product reads these
-- tables yet. Until a product switches to the shared login, its own tables
-- stay the source of truth and iam.sync() copies from them. Run it again at
-- any time with: select iam.sync();
--
-- The "iam" schema is not exposed by the Supabase API. Passwords stay in
-- Supabase Auth.
--
-- Run supabase/reports/iam_access_report.sql first, and back up the database.
-- To undo everything:
--   alter table public.businesses drop column if exists org_id;
--   alter table public.workspaces drop column if exists org_id;
--   drop schema iam cascade;
-- =====================================================================

begin;

create schema iam;
revoke all on schema iam from public;
grant usage on schema iam to service_role;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

create table iam.users (
  id             uuid primary key references auth.users (id) on delete cascade,
  email          text,
  name           text,
  is_super_admin boolean not null default false,
  status         text not null default 'active' check (status in ('active', 'suspended')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- One customer. Its shops (public.businesses) and Post Pilot workspaces point here through org_id.
create table iam.organizations (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 120),
  slug       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  plan       text not null default 'free',      -- a summary: BazarOS bills each shop separately
  founder_id uuid unique references iam.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table iam.organization_members (
  org_id     uuid not null references iam.organizations (id) on delete cascade,
  user_id    uuid not null references iam.users (id) on delete cascade,
  org_role   text not null default 'member' check (org_role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index organization_members_user on iam.organization_members (user_id);

-- app_role is only the role suggested when someone is added to the app. It gives nobody access:
-- a person needs an active entitlement here AND their own row in member_app_roles.
create table iam.app_entitlements (
  org_id     uuid not null references iam.organizations (id) on delete cascade,
  app_slug   text not null check (app_slug in ('bazaros', 'postpilot', 'reachflow')),
  is_active  boolean not null default true,
  app_role   text not null,
  created_at timestamptz not null default now(),
  primary key (org_id, app_slug)
);

create table iam.member_app_roles (
  org_id   uuid not null,
  user_id  uuid not null,
  app_slug text not null,
  app_role text not null,
  primary key (org_id, user_id, app_slug),
  foreign key (org_id, user_id) references iam.organization_members (org_id, user_id) on delete cascade,
  foreign key (org_id, app_slug) references iam.app_entitlements (org_id, app_slug) on delete cascade,
  check ((app_slug = 'bazaros'   and app_role in ('owner', 'manager', 'accountant', 'cashier'))
      or (app_slug = 'postpilot' and app_role in ('owner', 'editor', 'approver'))
      or (app_slug = 'reachflow' and app_role = 'owner'))
);

create table iam.staff_roles (
  user_id uuid not null references iam.users (id) on delete cascade,
  module  text not null check (module in ('cms', 'bazaros', 'reachflow', 'postpilot')),
  role    text not null,
  primary key (user_id, module),
  check ((module = 'cms' and role in ('super_admin', 'editor', 'author')) or (module <> 'cms' and role = 'admin'))
);

-- actor_id has no foreign key, so the history survives the account.
create table iam.audit_logs (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null check (char_length(action) between 1 and 80),
  target_type text,
  target_id   text,
  metadata    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index audit_logs_created on iam.audit_logs (created_at desc);

create function iam.forbid_audit_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'iam.audit_logs is append-only' using errcode = '42501';
end $$;
create trigger audit_logs_append_only before update or delete or truncate on iam.audit_logs
  for each statement execute function iam.forbid_audit_change();

do $$
declare t text;
begin
  foreach t in array array['users', 'organizations', 'organization_members', 'app_entitlements',
                           'member_app_roles', 'staff_roles', 'audit_logs'] loop
    execute format('alter table iam.%I enable row level security', t);   -- no policies: deny all
    execute format('grant select, insert, update, delete on iam.%I to service_role', t);
  end loop;
end $$;
revoke update, delete on iam.audit_logs from service_role;

-- The product tables come from other migrations and can be missing in local development.
do $$ begin
  if to_regclass('public.businesses') is not null then
    alter table public.businesses add column org_id uuid references iam.organizations (id) on delete set null;
    create index businesses_org on public.businesses (org_id);
  end if;
  if to_regclass('public.workspaces') is not null then
    alter table public.workspaces add column org_id uuid references iam.organizations (id) on delete set null;
    create index workspaces_org on public.workspaces (org_id);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Reading the products
-- ---------------------------------------------------------------------

-- The customer behind each shop, used workspace and used wallet.
-- Post Pilot gives every new account an empty workspace; an empty one is not use.
create function iam.product_customers()
returns table (app_slug text, tenant_id uuid, tenant_name text, owner_id uuid, created_at timestamptz)
language plpgsql stable set search_path = '' as $$
begin
  if to_regclass('public.businesses') is not null then
    return query
      select 'bazaros', b.id, b.name, o.user_id, b.created_at
      from public.businesses b
      join lateral (
        select m.user_id from public.business_members m
        where m.business_id = b.id and m.role = 'owner' and m.is_active
        order by m.user_id is not distinct from b.created_by desc, m.created_at, m.id limit 1
      ) o on true;
  end if;
  if to_regclass('public.workspaces') is not null then
    return query
      select 'postpilot', w.id, w.name, w.owner_id, w.created_at
      from public.workspaces w
      where exists (select 1 from public.social_accounts s where s.workspace_id = w.id)
         or exists (select 1 from public.posts p where p.workspace_id = w.id)
         or exists (select 1 from public.ai_usage_events e where e.workspace_id = w.id)
         or exists (select 1 from public.workspace_members m where m.workspace_id = w.id and m.user_id <> w.owner_id);
  end if;
  if to_regclass('public.reachflow_wallets') is not null then
    return query
      select 'reachflow', null::uuid, null::text, x.user_id, min(x.created_at)
      from (select t.user_id, t.created_at from public.reachflow_wallet_transactions t
            union all select r.user_id, r.created_at from public.reachflow_orders r) x
      group by x.user_id;
  end if;
end $$;

-- Each person's highest current role per organization and app.
create function iam.product_roles()
returns table (org_id uuid, user_id uuid, app_slug text, app_role text)
language plpgsql stable set search_path = '' as $$
begin
  if to_regclass('public.businesses') is not null then
    return query
      select distinct on (b.org_id, m.user_id) b.org_id, m.user_id, 'bazaros', m.role::text
      from public.business_members m join public.businesses b on b.id = m.business_id
      where m.is_active and b.org_id is not null
      order by b.org_id, m.user_id, array_position(array['owner', 'manager', 'accountant', 'cashier'], m.role::text);
  end if;
  if to_regclass('public.workspaces') is not null then
    return query
      select distinct on (w.org_id, m.user_id) w.org_id, m.user_id, 'postpilot', m.role::text
      from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
      where w.org_id is not null
      order by w.org_id, m.user_id, array_position(array['owner', 'editor', 'approver'], m.role::text);
  end if;
  return query
    select o.id, c.owner_id, 'reachflow', 'owner'
    from iam.product_customers() c join iam.organizations o on o.founder_id = c.owner_id
    where c.app_slug = 'reachflow';
end $$;

-- The four admin lists. A CMS "client" only reads published pages, so that is not staff.
create function iam.product_staff()
returns table (user_id uuid, module text, role text)
language plpgsql stable set search_path = '' as $$
begin
  if to_regclass('cms.members') is not null then
    return query select m.user_id, 'cms', m.role from cms.members m
      where m.user_id is not null and m.status = 'active' and m.role <> 'client';
  end if;
  if to_regclass('app_private.platform_admins') is not null then
    return query select a.user_id, 'bazaros', 'admin' from app_private.platform_admins a;
  end if;
  if to_regclass('public.reachflow_admins') is not null then
    return query select a.user_id, 'reachflow', 'admin' from public.reachflow_admins a;
  end if;
  if to_regclass('public.platform_admins') is not null then
    return query select a.user_id, 'postpilot', 'admin' from public.platform_admins a;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Checks: everyone who can open a product or a panel today must be here
-- ---------------------------------------------------------------------

-- Reads the product tables again on its own, so a mistake in the copy above is caught.
create function iam.access_problems()
returns table (problem text, user_id uuid, detail text)
language plpgsql stable set search_path = '' as $$
begin
  if to_regclass('public.businesses') is not null then
    return query
      select 'shop member without access', m.user_id, 'shop ' || b.id || ' as ' || m.role
      from public.business_members m join public.businesses b on b.id = m.business_id
      where m.is_active and not exists (
        select 1 from iam.member_app_roles r
        join iam.app_entitlements e on e.org_id = r.org_id and e.app_slug = r.app_slug
        where r.org_id = b.org_id and r.user_id = m.user_id and r.app_slug = 'bazaros'
          and (m.role <> 'owner' or r.app_role = 'owner'));
  end if;
  if to_regclass('public.workspaces') is not null then
    return query
      select 'workspace member without access', m.user_id, 'workspace ' || w.id || ' as ' || m.role
      from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
      where w.id in (select c.tenant_id from iam.product_customers() c where c.app_slug = 'postpilot')
        and not exists (
          select 1 from iam.member_app_roles r
          where r.org_id = w.org_id and r.user_id = m.user_id and r.app_slug = 'postpilot'
            and (m.role <> 'owner' or r.app_role = 'owner'));
  end if;
  return query
    select 'wallet without an organization', c.owner_id, null::text
    from iam.product_customers() c
    where c.app_slug = 'reachflow' and not exists (
      select 1 from iam.member_app_roles r where r.user_id = c.owner_id and r.app_slug = 'reachflow');
  return query
    select 'admin without their panel', s.user_id, s.module || ' as ' || s.role
    from iam.product_staff() s
    where not exists (select 1 from iam.staff_roles r where r.user_id = s.user_id and r.module = s.module and r.role = s.role);
  return query
    select 'staff access nobody gave', r.user_id, r.module || ' as ' || r.role
    from iam.staff_roles r
    where not exists (select 1 from iam.product_staff() s where s.user_id = r.user_id and s.module = r.module and s.role = r.role);
  return query
    select 'super admin mismatch', u.id, null::text
    from iam.users u
    where u.is_super_admin <> exists (
      select 1 from iam.product_staff() s where s.user_id = u.id and s.module = 'cms' and s.role = 'super_admin');
end $$;

-- ---------------------------------------------------------------------
-- The copy
-- ---------------------------------------------------------------------

-- Brings iam in line with the products, including access that was taken away there. Safe to repeat.
-- Raises, and so changes nothing, when someone would lose access.
create function iam.sync()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_problems text;
begin
  perform pg_advisory_xact_lock(hashtextextended('iam.sync', 0));

  insert into iam.users as u (id, email, name, created_at)
  select a.id, lower(a.email),
         left(coalesce(nullif(trim(a.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(a.raw_user_meta_data ->> 'name'), '')), 120),
         coalesce(a.created_at, now())
  from auth.users a
  on conflict (id) do update set email = excluded.email, name = coalesce(u.name, excluded.name), updated_at = now()
    where u.email is distinct from excluded.email or (u.name is null and excluded.name is not null);

  -- One organization per customer, named after their first shop, then workspace, then themselves.
  insert into iam.organizations (id, name, slug, founder_id, created_at)
  select n.id, n.name,
         trim(both '-' from left(trim(both '-' from regexp_replace(lower(n.name), '[^a-z0-9]+', '-', 'g')), 40)
           || '-' || left(replace(n.id::text, '-', ''), 8)),
         n.owner_id, n.created_at
  from (
    select gen_random_uuid() as id, c.owner_id, min(c.created_at) as created_at,
           left(coalesce(
             (array_agg(trim(c.tenant_name) order by c.app_slug, c.created_at) filter (where trim(c.tenant_name) <> ''))[1],
             max(u.name), nullif(split_part(max(u.email), '@', 1), ''), 'Organization'), 120) as name
    from iam.product_customers() c join iam.users u on u.id = c.owner_id
    where not exists (select 1 from iam.organizations o where o.founder_id = c.owner_id)
    group by c.owner_id
  ) n;

  if to_regclass('public.businesses') is not null then
    update public.businesses b set org_id = o.id
    from iam.product_customers() c join iam.organizations o on o.founder_id = c.owner_id
    where c.app_slug = 'bazaros' and c.tenant_id = b.id and b.org_id is null;
  end if;
  if to_regclass('public.workspaces') is not null then
    update public.workspaces w set org_id = o.id
    from iam.product_customers() c join iam.organizations o on o.founder_id = c.owner_id
    where c.app_slug = 'postpilot' and c.tenant_id = w.id and w.org_id is null;
  end if;

  insert into iam.app_entitlements (org_id, app_slug, app_role)
  select distinct r.org_id, r.app_slug, case r.app_slug when 'bazaros' then 'cashier' when 'postpilot' then 'editor' else 'owner' end
  from iam.product_roles() r
  on conflict do nothing;

  -- Only the customer becomes owner of the organization. A co-owner of one shop stays a member here,
  -- because an organization owner will manage every shop and the billing. Their shop role is unchanged.
  insert into iam.organization_members (org_id, user_id, org_role)
  select o.id, o.founder_id, 'owner' from iam.organizations o where o.founder_id is not null
  union
  select r.org_id, r.user_id, 'member' from iam.product_roles() r
  where not exists (select 1 from iam.organizations o where o.id = r.org_id and o.founder_id = r.user_id)
  on conflict do nothing;

  delete from iam.member_app_roles m
  where not exists (select 1 from iam.product_roles() r
                    where r.org_id = m.org_id and r.user_id = m.user_id and r.app_slug = m.app_slug);
  insert into iam.member_app_roles as m (org_id, user_id, app_slug, app_role)
  select r.org_id, r.user_id, r.app_slug, r.app_role from iam.product_roles() r
  on conflict (org_id, user_id, app_slug) do update set app_role = excluded.app_role
    where m.app_role <> excluded.app_role;
  delete from iam.organization_members m
  where m.org_role = 'member'
    and not exists (select 1 from iam.member_app_roles r where r.org_id = m.org_id and r.user_id = m.user_id);
  delete from iam.organizations o
  where not exists (select 1 from iam.organization_members m where m.org_id = o.id);

  if to_regclass('public.subscriptions') is not null then
    update iam.organizations o set plan = p.plan
    from (
      select o2.id, coalesce(max(s.plan) filter (where
               (s.status = 'trialing' and coalesce(s.trial_ends_at, 'infinity') >= now())
            or (s.status = 'active' and coalesce(s.current_period_end, 'infinity') >= now()))::text, 'free') as plan
      from iam.organizations o2
      left join public.businesses b on b.org_id = o2.id
      left join public.subscriptions s on s.business_id = b.id
      group by o2.id
    ) p
    where p.id = o.id and o.plan <> p.plan;
  end if;

  delete from iam.staff_roles r
  where not exists (select 1 from iam.product_staff() s where s.user_id = r.user_id and s.module = r.module);
  insert into iam.staff_roles as r (user_id, module, role)
  select s.user_id, s.module, s.role from iam.product_staff() s
  on conflict (user_id, module) do update set role = excluded.role where r.role <> excluded.role;
  update iam.users u set is_super_admin = not u.is_super_admin, updated_at = now()
  where u.is_super_admin <> exists (
    select 1 from iam.staff_roles r where r.user_id = u.id and r.module = 'cms' and r.role = 'super_admin');

  select string_agg(concat_ws(' ', p.problem, p.user_id, p.detail), '; ') into v_problems
  from (select * from iam.access_problems() limit 20) p;
  if v_problems is not null then
    raise exception 'iam.sync stopped, nothing was changed: %', v_problems;
  end if;

  return jsonb_build_object(
    'users', (select count(*) from iam.users),
    'organizations', (select count(*) from iam.organizations),
    'members', (select count(*) from iam.organization_members),
    'app_roles', (select count(*) from iam.member_app_roles),
    'super_admins', (select count(*) from iam.users where is_super_admin),
    'staff', (select count(distinct user_id) from iam.staff_roles));
end $$;

revoke all on all functions in schema iam from public;

-- ---------------------------------------------------------------------
-- First fill. The counts are the result of this file.
-- ---------------------------------------------------------------------
create temp table iam_first_fill on commit preserve rows as select iam.sync() as result;

notify pgrst, 'reload schema';
commit;

select result from iam_first_fill;
