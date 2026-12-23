-- =====================================================================
-- Shared identity: what the login token says
--
-- Supabase Auth calls iam.access_token_hook each time it issues a token. It
-- adds org_id, global_role and app_entitlements, so every product can see who
-- a person is without asking the database.
--
-- Running this file changes nothing by itself. It takes effect when the hook is
-- turned on: Supabase > Authentication > Hooks > Customize Access Token (JWT)
-- Claims > Postgres function, schema "iam", function "access_token_hook".
-- Turning it off there undoes it at once.
--
-- A failing hook would block every login, so any error here gives a token
-- without the claims, which the apps read as an ordinary user with no apps.
-- =====================================================================

begin;

create or replace function iam.access_token_hook(event jsonb)
returns jsonb language plpgsql stable security definer
set search_path = '' set lock_timeout = '500ms' as $$
declare
  v_user   uuid;
  v_role   text;
  v_org    uuid;
  v_apps   jsonb;
begin
  v_user := (event ->> 'user_id')::uuid;

  select case when u.is_super_admin then 'super_admin'
              when exists (select 1 from iam.staff_roles s where s.user_id = u.id) then 'staff'
              else 'user' end
    into v_role from iam.users u where u.id = v_user;

  -- Their own organization first, then the one they joined earliest.
  select m.org_id into v_org
  from iam.organization_members m
  where m.user_id = v_user
  order by m.org_role = 'owner' desc, m.created_at, m.org_id limit 1;

  select coalesce(jsonb_object_agg(r.app_slug, r.app_role), '{}'::jsonb) into v_apps
  from iam.member_app_roles r
  join iam.app_entitlements e on e.org_id = r.org_id and e.app_slug = r.app_slug and e.is_active
  where r.org_id = v_org and r.user_id = v_user;

  return jsonb_set(event, '{claims}', (event -> 'claims') || jsonb_build_object(
    'org_id', v_org, 'global_role', coalesce(v_role, 'user'), 'app_entitlements', v_apps));
exception when others then
  raise warning 'iam.access_token_hook: % %', sqlstate, sqlerrm;
  return event;
end $$;

revoke all on function iam.access_token_hook(jsonb) from public;
do $$ begin
  -- This role exists on Supabase only, not in the in-memory test database.
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant usage on schema iam to supabase_auth_admin;
    grant execute on function iam.access_token_hook(jsonb) to supabase_auth_admin;
  end if;
end $$;

commit;
