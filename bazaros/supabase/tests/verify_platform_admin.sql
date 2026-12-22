-- =============================================================================
-- BazarOS · Platform admin verification (migration 008): who may call what, manual payments,
-- plan changes, audit. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_platform_admin.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role) values
  ('d0000000-0000-4000-8000-0000000000c1', 'p8-admin@test.local', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000c2', 'p8-owner@test.local', 'authenticated', 'authenticated');
select bz_test.put('admin', 'd0000000-0000-4000-8000-0000000000c1');
select bz_test.put('owner', 'd0000000-0000-4000-8000-0000000000c2');
insert into app_private.platform_admins (user_id) values (bz_test.id('admin'));

select bz_test.login(bz_test.id('owner'));
select bz_test.put('biz', (public.create_business_workspace('P8 Shop', 'retail', null, '01799999999') ->> 'business_id')::uuid);

-- 1. A shop owner is not a platform admin
select bz_test.ok(not public.bazaros_is_admin(), 'a shop owner is not a platform admin');
select bz_test.throws('select public.bazaros_admin_overview()', 'not_authorized', 'an owner cannot read the overview');
select bz_test.throws('select * from public.bazaros_admin_businesses()', 'not_authorized', 'an owner cannot list businesses');
select bz_test.throws(format('select public.bazaros_admin_business(%L)', bz_test.id('biz')), 'not_authorized', 'an owner cannot open the admin view, even of their own shop');
select bz_test.throws('select * from public.bazaros_admin_payments()', 'not_authorized', 'an owner cannot list payments');
select bz_test.throws(format($q$select public.bazaros_admin_record_payment(%L, 'pro', 'yearly', 1, 'X', gen_random_uuid())$q$, bz_test.id('biz')),
  'not_authorized', 'an owner cannot record their own payment');
select bz_test.throws(format($q$select public.bazaros_admin_set_subscription(%L, 'pro', 'active', '2099-01-01', 'x')$q$, bz_test.id('biz')),
  'not_authorized', 'an owner cannot give themselves a plan');
select bz_test.throws(format('insert into app_private.platform_admins (user_id) values (%L)', bz_test.id('owner')),
  'permission denied', 'nobody can make themselves an admin through the API');
select set_config('role', 'anon', true);
select bz_test.throws('select public.bazaros_is_admin()', 'permission denied', 'anon cannot call admin functions');
select bz_test.throws('select public.bazaros_admin_overview()', 'permission denied', 'anon cannot read the overview');

-- 2. Reads
select bz_test.login(bz_test.id('admin'));
select bz_test.ok(public.bazaros_is_admin(), 'the admin is recognised');
select bz_test.eq((select count(*) from public.bazaros_admin_businesses('p8 SHOP')), 1, 'search by name ignores case');
select bz_test.eq((select count(*) from public.bazaros_admin_businesses('p8-owner@')), 1, 'search by owner email');
select bz_test.eq((select count(*) from public.bazaros_admin_businesses('01799999999')), 1, 'search by phone');
select bz_test.eq((select count(*) from public.bazaros_admin_businesses('%')), 0, '% is not a wildcard');
select bz_test.ok((select state = 'trialing' and plan = 'starter' from public.bazaros_admin_businesses('p8 shop')), 'a new shop is on trial');
select bz_test.eq((select count(*) from public.bazaros_admin_businesses('p8 shop', 'ending')), 0, 'a 14-day trial is not ending soon');
select bz_test.ok((public.bazaros_admin_overview() ->> 'businesses')::int >= 1, 'the overview counts businesses');
select bz_test.eq(jsonb_array_length(public.bazaros_admin_business(bz_test.id('biz')) -> 'members'), 1, 'the detail lists members');
select bz_test.eq((select count(*) from public.businesses), 0, 'admin rights do not open tenant tables');

-- 3. Changing a plan
select public.bazaros_admin_set_subscription(bz_test.id('biz'), 'growth', 'trialing', (now() at time zone 'Asia/Dhaka')::date + 3, 'Longer trial');
select bz_test.ok((select state = 'trialing' and plan = 'growth' from public.bazaros_admin_businesses('p8 shop', 'ending')),
  'a trial ending in 3 days shows as ending soon');
select bz_test.throws(format($q$select public.bazaros_admin_set_subscription(%L, 'pro', 'active', '2099-01-01', ' ')$q$, bz_test.id('biz')),
  'invalid_input: reason', 'a reason is required');
select bz_test.throws(format($q$select public.bazaros_admin_set_subscription(%L, 'pro', 'active', null, 'x')$q$, bz_test.id('biz')),
  'invalid_input: end date', 'a paid plan needs an end date');
select bz_test.throws(format($q$select public.bazaros_admin_set_subscription(%L, 'pro', 'active', '2020-01-01', 'x')$q$, bz_test.id('biz')),
  'has passed', 'the end date cannot be in the past');
select bz_test.throws(format($q$select public.bazaros_admin_set_subscription(%L, 'pro', 'active', '2099-01-01', 'x')$q$, gen_random_uuid()),
  'not_found', 'an unknown business is refused');

-- 4. Recording a payment
do $$
declare r jsonb; v_ref uuid := gen_random_uuid(); v_end timestamptz;
begin
  r := public.bazaros_admin_record_payment(bz_test.id('biz'), 'growth', 'monthly', 900, 'BK-HAND-1', v_ref);
  perform bz_test.ok(r ->> 'status' = 'paid', 'a hand-recorded payment (discounted to ৳900) is paid at once');
  perform bz_test.ok((select state = 'active' and ends_at between now() + interval '27 days' and now() + interval '32 days'
                      from public.bazaros_admin_businesses('p8 shop')), 'the shop is active for about a month');
  v_end := (r ->> 'period_end')::timestamptz;
  r := public.bazaros_admin_record_payment(bz_test.id('biz'), 'growth', 'monthly', 900, 'BK-HAND-1', v_ref);
  perform bz_test.ok((r ->> 'replay')::boolean and (r ->> 'period_end')::timestamptz = v_end, 'submitting twice records one payment');
  perform bz_test.throws(format($q$select public.bazaros_admin_record_payment(%L, 'growth', 'monthly', 900, 'bk-hand-1', gen_random_uuid())$q$, bz_test.id('biz')),
    'already used', 'the same TrxID cannot pay twice');
  perform bz_test.throws(format($q$select public.bazaros_admin_record_payment(%L, 'free', 'monthly', 900, 'Z', gen_random_uuid())$q$, bz_test.id('biz')),
    'invalid_input', 'the free plan cannot be paid for');
  perform bz_test.throws(format($q$select public.bazaros_admin_record_payment(%L, 'pro', 'monthly', 0, 'Z', gen_random_uuid())$q$, bz_test.id('biz')),
    'invalid_input: amount', 'a zero payment is refused');
  r := public.bazaros_admin_record_payment(bz_test.id('biz'), 'growth', 'monthly', 999, 'CASH-2', gen_random_uuid());
  perform bz_test.ok((r ->> 'period_end')::timestamptz = v_end + interval '1 month', 'paying early adds time after the current period');
end $$;
select bz_test.eq((select count(*) from public.bazaros_admin_payments('paid') p where p.business_id = bz_test.id('biz')), 2, 'both payments are listed');
select bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'T', 1)$q$, gen_random_uuid()),
  'permission denied', 'admins still cannot settle gateway payments');

-- 5. Cancel, and what the shop owner sees
select public.bazaros_admin_set_subscription(bz_test.id('biz'), 'growth', 'canceled', null, 'Closed the shop');
select bz_test.ok((select state = 'canceled' from public.bazaros_admin_businesses('p8 shop')), 'canceling works without a date');
select bz_test.ok((public.bazaros_admin_business(bz_test.id('biz')) -> 'changes' -> 0 ->> 'actor_email') = 'p8-admin@test.local',
  'the change history names the admin');
select bz_test.login(bz_test.id('owner'));
select bz_test.eq((select count(*) from public.audit_logs where business_id = bz_test.id('biz') and action = 'subscription.admin_changed'), 2,
  'the owner sees both plan changes in their audit log');
select bz_test.eq((select count(*) from public.subscription_payments where provider = 'manual'), 2, 'the owner sees the recorded payments');
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'growth', 'monthly', 'manual')$q$, bz_test.id('biz')),
  'invalid_provider', 'an owner still cannot start a manual payment');

-- 6. A trial whose date has passed counts as expired
select bz_test.as_admin();
update public.subscriptions set status = 'trialing', trial_ends_at = now() - interval '1 day' where business_id = bz_test.id('biz');
select bz_test.login(bz_test.id('admin'));
select bz_test.ok((select state = 'expired' from public.bazaros_admin_businesses('p8 shop', 'expired')), 'an ended trial shows as expired');

select bz_test.as_admin();
do $$ begin raise notice '================  ALL PLATFORM ADMIN CHECKS PASSED  ================'; end $$;
rollback;
