-- =============================================================================
-- BazarOS · Plan lock verification (migration 009): off by default, who locks and when, what a locked
-- shop can still do, unlocking. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_plan_lock.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role) values
  ('d0000000-0000-4000-8000-0000000000e1', 'p9-admin@test.local', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000e2', 'p9-owner@test.local', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000e3', 'p9-other@test.local', 'authenticated', 'authenticated');
select bz_test.put('admin', 'd0000000-0000-4000-8000-0000000000e1');
select bz_test.put('owner', 'd0000000-0000-4000-8000-0000000000e2');
select bz_test.put('other', 'd0000000-0000-4000-8000-0000000000e3');
insert into app_private.platform_admins (user_id) values (bz_test.id('admin'));
update app_private.plan_lock set enabled_at = null, grace_days = 3, lock_trials = true;

select bz_test.login(bz_test.id('owner'));
select bz_test.put('biz', (public.create_business_workspace('P9 Shop', 'retail') ->> 'business_id')::uuid);
select bz_test.login(bz_test.id('other'));
select bz_test.put('biz2', (public.create_business_workspace('P9 Other', 'retail') ->> 'business_id')::uuid);

select bz_test.as_admin();
-- Moves the trial end / lock start around, as the database owner, then signs back in as the shop owner.
create function bz_test.trial(p_ends timestamptz, p_enabled timestamptz) returns void language plpgsql as $$
begin
  perform bz_test.as_admin();
  update app_private.plan_lock set enabled_at = p_enabled;
  update public.subscriptions set status = 'trialing', trial_ends_at = p_ends, current_period_end = null
   where business_id = bz_test.id('biz');
  perform bz_test.login(bz_test.id('owner'));
end $$;
create function bz_test.write(p_name text) returns text language sql as $$
  select format('insert into public.contacts (business_id, contact_type, name) values (%L, %L, %L)', bz_test.id('biz'), 'customer', p_name) $$;
create function bz_test.rpc() returns text language sql as $$
  select format('select public.set_business_type(%L, %L)', bz_test.id('biz'), 'retail') $$;
grant execute on all functions in schema bz_test to authenticated;

-- 1. Off by default
select bz_test.trial(now() - interval '100 days', null);
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'lock off: nothing to report, even 100 days after the trial');
do $$ begin execute bz_test.write('Off'); execute bz_test.rpc(); perform bz_test.ok(true, 'lock off: writing works'); end $$;
select bz_test.as_admin();
select bz_test.ok((select reason = 'trial_ended' and locks_at = now() + interval '3 days' from app_private.plan_lock_preview() where business_id = bz_test.id('biz')),
  'the preview lists the shop while the lock is still off');
select bz_test.eq((select count(*) from app_private.plan_lock_preview() where business_id = bz_test.id('biz2')), 1, 'the preview includes a trial ending within 30 days');
select bz_test.eq((select count(*) from app_private.plan_lock_preview(3) where business_id = bz_test.id('biz2')), 0, 'the preview respects its window');

-- 2. Just turned on: long-expired shops are warned first
select bz_test.trial(now() - interval '100 days', now());
select bz_test.ok((select not locked and reason = 'trial_ended' and locks_at = now() + interval '3 days' from public.bazaros_plan_access()),
  'an old expired trial gets the grace days from the day the lock starts');
do $$ begin execute bz_test.write('Grace'); execute bz_test.rpc(); perform bz_test.ok(true, 'writing works during the grace days'); end $$;
select bz_test.trial(now() + interval '10 days', now() - interval '30 days');
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'a trial with 10 days left shows no notice');
select bz_test.trial(now() + interval '2 days', now() - interval '30 days');
select bz_test.ok((select not locked from public.bazaros_plan_access()), 'a trial ending in 2 days shows the notice');
select bz_test.trial(now() - interval '2 days', now() - interval '30 days');
select bz_test.ok((select not locked from public.bazaros_plan_access()), 'two days after the end is still inside the grace days');

-- 3. Locked
select bz_test.trial(now() - interval '4 days', now() - interval '30 days');
select bz_test.ok((select locked and business_id = bz_test.id('biz') from public.bazaros_plan_access()), 'four days after the end the shop is locked');
select bz_test.throws(bz_test.rpc(), 'plan_ended', 'locked: RPC writes are refused');
select bz_test.throws(format('select public.create_pos_sale(%L, gen_random_uuid(), %L, %L)', bz_test.id('biz'), '[]', '[]'), 'plan_ended', 'locked: a sale is refused');
select bz_test.throws(bz_test.write('Locked'), 'plan_ended', 'locked: a direct insert says why');
select bz_test.throws(format('update public.contacts set name = %L where business_id = %L', 'X', bz_test.id('biz')), 'plan_ended', 'locked: a direct update is refused');
select bz_test.throws(format('delete from public.contacts where business_id = %L', bz_test.id('biz')), 'plan_ended', 'locked: a direct delete is refused');
select bz_test.eq((select count(*) from public.contacts), 2, 'locked: the shop''s data is still there and readable');
select bz_test.throws('update app_private.plan_lock set enabled_at = null', 'permission denied', 'an owner cannot switch the lock off');
select bz_test.throws('select * from app_private.plan_lock_preview()', 'permission denied', 'an owner cannot see the preview');
select bz_test.ok(public.start_subscription_payment(bz_test.id('biz'), 'starter', 'monthly', 'bkash') ->> 'payment_id' is not null, 'locked: the owner can still pay');

-- 4. Other shops are not affected and learn nothing
select bz_test.login(bz_test.id('other'));
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'another shop on trial is not affected');
select bz_test.ok(not public.bazaros_is_locked(bz_test.id('biz')), 'a stranger is not told that a shop is locked');
select bz_test.throws(bz_test.write('Stranger'), 'row-level security', 'a stranger still gets the normal refusal');
select bz_test.throws(bz_test.rpc(), 'not_authorized', 'a stranger still gets not_authorized from RPCs');
select bz_test.throws(format('select public.start_subscription_payment(%L, %L, %L, %L)', bz_test.id('biz'), 'starter', 'monthly', 'bkash'), 'not_authorized', 'only the owner can pay');
select set_config('role', 'anon', true);
select bz_test.throws('select * from public.bazaros_plan_access()', 'permission denied', 'anon cannot ask');

-- 5. The admin panel unlocks and locks
select bz_test.login(bz_test.id('admin'));
select public.bazaros_admin_record_payment(bz_test.id('biz'), 'starter', 'monthly', 499, 'P9-TRX-1', gen_random_uuid());
select bz_test.login(bz_test.id('owner'));
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'recording a payment unlocks the shop');
do $$ begin execute bz_test.write('Paid'); execute bz_test.rpc(); perform bz_test.ok(true, 'writing works again after paying'); end $$;

select bz_test.login(bz_test.id('admin'));
select public.bazaros_admin_set_subscription(bz_test.id('biz'), 'starter', 'canceled', null, 'Asked to stop');
select bz_test.login(bz_test.id('owner'));
select bz_test.ok((select locked and reason = 'canceled' from public.bazaros_plan_access()), 'canceling locks at once, without grace days');
select bz_test.throws(bz_test.rpc(), 'plan_ended', 'canceled: writes are refused');

select bz_test.login(bz_test.id('admin'));
select public.bazaros_admin_set_subscription(bz_test.id('biz'), 'free', 'active', null, 'Our own shop');
select bz_test.login(bz_test.id('owner'));
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'the Free plan without an end date never locks');

select bz_test.as_admin();
update public.subscriptions set plan = 'growth', status = 'active', current_period_end = now() - interval '3 days 1 minute' where business_id = bz_test.id('biz');
select bz_test.login(bz_test.id('owner'));
select bz_test.ok((select locked and reason = 'plan_ended' from public.bazaros_plan_access()), 'a paid plan locks after its grace days');

-- 6. Settings
select bz_test.as_admin();
update app_private.plan_lock set grace_days = 10;
select bz_test.ok(not app_private.is_plan_locked(bz_test.id('biz')), 'more grace days unlock it');
update app_private.plan_lock set grace_days = 3, lock_trials = false;
select bz_test.trial(now() - interval '100 days', now() - interval '200 days');
select bz_test.eq((select count(*) from public.bazaros_plan_access()), 0, 'lock_trials = false: an ended trial never locks');
select bz_test.as_admin();
update app_private.plan_lock set lock_trials = true;
delete from public.subscriptions where business_id = bz_test.id('biz');
select bz_test.ok(app_private.is_plan_locked(bz_test.id('biz')), 'a shop with no subscription at all is locked');

do $$ begin raise notice '================  ALL PLAN LOCK CHECKS PASSED  ================'; end $$;
rollback;
