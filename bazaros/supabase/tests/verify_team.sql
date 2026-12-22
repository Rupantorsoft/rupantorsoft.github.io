-- =============================================================================
-- BazarOS · Team management verification (migration 010): who can do what, tenant isolation, protected
-- owners, invites and joining, the plan lock, the audit log. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_team.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('e0000000-0000-4000-8000-0000000000a1', 'p10-owner@test.local',  'authenticated', 'authenticated', now(), '{}'),
  ('e0000000-0000-4000-8000-0000000000a2', 'p10-other@test.local',  'authenticated', 'authenticated', now(), '{}'),
  ('e0000000-0000-4000-8000-0000000000a3', 'P10-Staff@test.local',  'authenticated', 'authenticated', now(), '{"full_name":"Staff One"}'),
  ('e0000000-0000-4000-8000-0000000000a4', 'p10-unconf@test.local', 'authenticated', 'authenticated', null,  '{}');
select bz_test.put('owner', 'e0000000-0000-4000-8000-0000000000a1');
select bz_test.put('other', 'e0000000-0000-4000-8000-0000000000a2');
select bz_test.put('staff', 'e0000000-0000-4000-8000-0000000000a3');
select bz_test.put('unconf', 'e0000000-0000-4000-8000-0000000000a4');

select bz_test.login(bz_test.id('owner'));
select bz_test.put('biz', (public.create_business_workspace('P10 Shop', 'retail') ->> 'business_id')::uuid);
select bz_test.login(bz_test.id('other'));
select bz_test.put('biz2', (public.create_business_workspace('P10 Other', 'retail') ->> 'business_id')::uuid);

select bz_test.as_admin();
-- Calls as text, so throws() can run them
create function bz_test.invite(p_biz text, p_email text, p_role text) returns text language sql as $$
  select format('select public.bazaros_invite_member(%L, %L, %L)', bz_test.id(p_biz), p_email, p_role) $$;
create function bz_test.setrole(p_biz text, p_id text, p_role text) returns text language sql as $$
  select format('select public.bazaros_set_member_role(%L, %L, %L)', bz_test.id(p_biz), bz_test.id(p_id), p_role) $$;
create function bz_test.remove(p_biz text, p_id text) returns text language sql as $$
  select format('select public.bazaros_remove_member(%L, %L)', bz_test.id(p_biz), bz_test.id(p_id)) $$;
create function bz_test.audits(p_action text) returns bigint language sql security definer as $$
  select count(*) from public.audit_logs where business_id = bz_test.id('biz') and action = p_action $$;
grant execute on all functions in schema bz_test to authenticated, anon;

-- 1. Adding
select bz_test.login(bz_test.id('owner'));
select bz_test.ok((select count(*) = 1 and bool_and(role = 'owner' and is_self and not pending and email = 'p10-owner@test.local')
  from public.bazaros_team(bz_test.id('biz'))), 'a new shop has only its owner');
select bz_test.put('owner_m', (select id from public.bazaros_team(bz_test.id('biz'))));
select bz_test.put('staff_m', public.bazaros_invite_member(bz_test.id('biz'), '  p10-STAFF@test.local ', 'cashier'));
select bz_test.ok((select pending and role = 'cashier' and email = 'p10-staff@test.local' from public.bazaros_team(bz_test.id('biz')) where id = bz_test.id('staff_m')),
  'the email is trimmed and lower-cased, and waits as pending');
select bz_test.throws(bz_test.invite('biz', 'P10-staff@test.local', 'manager'), 'already_member', 'the same email twice is refused');
select bz_test.throws(bz_test.invite('biz', 'p10-owner@test.local', 'manager'), 'already_member', 'inviting an existing member is refused');
select bz_test.throws(bz_test.invite('biz', 'not-an-email', 'manager'), 'invalid_input: email', 'an invalid email is refused');
select bz_test.throws(bz_test.invite('biz', 'x@test.local', 'owner'), 'invalid_input: role', 'an owner cannot be added');

-- 2. Joining
select bz_test.ok(public.bazaros_invite_member(bz_test.id('biz'), 'p10-unconf@test.local', 'manager') is not null, 'invite for the unconfirmed account');
select bz_test.login(bz_test.id('unconf'));
select bz_test.eq(public.bazaros_accept_invites(), 0, 'an unconfirmed email cannot join');
select bz_test.login(bz_test.id('other'));
select bz_test.eq(public.bazaros_accept_invites(), 0, 'someone else''s email does not join');
select bz_test.login(bz_test.id('staff'));
select bz_test.eq((select count(*) from public.businesses), 0, 'before joining, the shop is invisible');
select bz_test.eq(public.bazaros_accept_invites(), 1, 'the invited person joins');
select bz_test.eq(public.bazaros_accept_invites(), 0, 'joining twice changes nothing');
select bz_test.ok((select role = 'cashier' and display_name = 'Staff One' and id = bz_test.id('staff_m') from public.business_members where user_id = bz_test.id('staff')),
  'the member has the invited role, their name and the invite''s id');

-- 3. Roles: cashier and manager
select bz_test.throws(format('select * from public.bazaros_team(%L)', bz_test.id('biz')), 'not_authorized', 'a cashier cannot list the team');
select bz_test.throws(bz_test.invite('biz', 'x@test.local', 'manager'), 'not_authorized', 'a cashier cannot add');
select bz_test.throws(bz_test.setrole('biz', 'staff_m', 'manager'), 'not_authorized', 'a cashier cannot promote themself');
select bz_test.login(bz_test.id('owner'));
select public.bazaros_set_member_role(bz_test.id('biz'), bz_test.id('staff_m'), 'manager');
select bz_test.login(bz_test.id('staff'));
select bz_test.eq((select count(*) from public.bazaros_team(bz_test.id('biz'))), 3, 'a manager can view the team');
select bz_test.throws(bz_test.invite('biz', 'x@test.local', 'cashier'), 'not_authorized', 'a manager cannot add');
select bz_test.throws(bz_test.setrole('biz', 'staff_m', 'cashier'), 'not_authorized', 'a manager cannot change roles');
select bz_test.throws(bz_test.remove('biz', 'staff_m'), 'not_authorized', 'a manager cannot remove');

-- 4. Direct writes are closed, also for the owner
select bz_test.login(bz_test.id('owner'));
select bz_test.throws(format('insert into public.business_members (business_id, user_id, role) values (%L, %L, %L)', bz_test.id('biz'), bz_test.id('other'), 'owner'), 'permission denied', 'no direct insert');
select bz_test.throws(format('update public.business_members set role = %L where id = %L', 'owner', bz_test.id('staff_m')), 'permission denied', 'no direct update');
select bz_test.throws(format('delete from public.business_members where id = %L', bz_test.id('staff_m')), 'permission denied', 'no direct delete');
select bz_test.throws('select * from public.business_invites', 'permission denied', 'invites are not readable directly');

-- 5. The owner is protected
select bz_test.throws(bz_test.setrole('biz', 'owner_m', 'manager'), 'protected_member', 'the owner cannot demote themself');
select bz_test.throws(bz_test.remove('biz', 'owner_m'), 'protected_member', 'the owner cannot remove themself');
select bz_test.throws(bz_test.setrole('biz', 'staff_m', 'owner'), 'invalid_input: role', 'nobody can be made an owner');

-- 6. Tenant isolation: the other shop's owner, with real ids
select bz_test.login(bz_test.id('other'));
select bz_test.throws(format('select * from public.bazaros_team(%L)', bz_test.id('biz')), 'not_authorized', 'another shop''s team is not readable');
select bz_test.throws(bz_test.invite('biz', 'x@test.local', 'manager'), 'not_authorized', 'cannot add to another shop');
select bz_test.throws(bz_test.setrole('biz', 'staff_m', 'cashier'), 'not_authorized', 'cannot change another shop''s member');
select bz_test.throws(bz_test.remove('biz', 'staff_m'), 'not_authorized', 'cannot remove another shop''s member');
select bz_test.throws(bz_test.setrole('biz2', 'staff_m', 'cashier'), 'not_found', 'another shop''s member id through one''s own shop is not found');
select bz_test.throws(bz_test.remove('biz2', 'staff_m'), 'not_found', 'and cannot be removed that way');

-- 7. Plan lock
select bz_test.as_admin();
update app_private.plan_lock set enabled_at = now() - interval '30 days';
update public.subscriptions set status = 'canceled', canceled_at = now() - interval '1 day' where business_id = bz_test.id('biz');
select bz_test.login(bz_test.id('owner'));
select bz_test.throws(bz_test.invite('biz', 'x@test.local', 'manager'), 'plan_ended', 'locked: cannot add');
select bz_test.throws(bz_test.setrole('biz', 'staff_m', 'cashier'), 'plan_ended', 'locked: cannot change');
select bz_test.throws(bz_test.remove('biz', 'staff_m'), 'plan_ended', 'locked: cannot remove');
select bz_test.as_admin();
update app_private.plan_lock set enabled_at = null;

-- 8. Removing
select bz_test.login(bz_test.id('owner'));
select public.bazaros_remove_member(bz_test.id('biz'), bz_test.id('staff_m'));
select bz_test.login(bz_test.id('staff'));
select bz_test.eq((select count(*) from public.businesses), 0, 'a removed member loses the shop at once');
select bz_test.eq(public.bazaros_accept_invites(), 0, 'and cannot come back without a new invite');
select bz_test.login(bz_test.id('owner'));
select public.bazaros_remove_member(bz_test.id('biz'), (select id from public.bazaros_team(bz_test.id('biz')) where pending));
select bz_test.eq((select count(*) from public.bazaros_team(bz_test.id('biz'))), 1, 'a pending invite can be removed');
select bz_test.throws(bz_test.remove('biz', 'staff_m'), 'not_found', 'removing twice says not found');

-- 9. Audit log
select bz_test.eq(bz_test.audits('team.invited'), 2, 'invites are audited');
select bz_test.eq(bz_test.audits('team.joined'), 1, 'joining is audited');
select bz_test.eq(bz_test.audits('team.role_changed'), 1, 'role changes are audited');
select bz_test.eq(bz_test.audits('team.removed'), 2, 'removals are audited');

select set_config('role', 'anon', true);
select bz_test.throws('select public.bazaros_accept_invites()', 'permission denied', 'anon cannot call these');

select bz_test.as_admin();
do $$ begin raise notice '================  ALL TEAM CHECKS PASSED  ================'; end $$;
rollback;
