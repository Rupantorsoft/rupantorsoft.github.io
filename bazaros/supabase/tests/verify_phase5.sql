-- =============================================================================
-- BazarOS · Phase 5 verification: cashier read restrictions and subscription billing
-- (start → gateway → complete / fail, idempotency, amount checks, who may call what).
-- Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_phase5.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

-- The webhook handlers run as service_role (no auth.uid()).
create function bz_test.as_service() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
end $$;
grant usage on schema bz_test to service_role;
grant all on all tables in schema bz_test to service_role;

insert into auth.users (id, email, aud, role) values
  ('d0000000-0000-4000-8000-0000000000a1', 'p5-owner-a@test.local',   'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000a2', 'p5-cashier-a@test.local', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000a3', 'p5-manager-a@test.local', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000a4', 'p5-acct-a@test.local',    'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000b1', 'p5-owner-b@test.local',   'authenticated', 'authenticated');
select bz_test.put('owner_a',   'd0000000-0000-4000-8000-0000000000a1');
select bz_test.put('cashier_a', 'd0000000-0000-4000-8000-0000000000a2');
select bz_test.put('manager_a', 'd0000000-0000-4000-8000-0000000000a3');
select bz_test.put('acct_a',    'd0000000-0000-4000-8000-0000000000a4');
select bz_test.put('owner_b',   'd0000000-0000-4000-8000-0000000000b1');

select bz_test.login(bz_test.id('owner_b'));
select bz_test.put('biz_b', (public.create_business_workspace('P5 Shop B', 'retail') ->> 'business_id')::uuid);

select bz_test.login(bz_test.id('owner_a'));
do $$
declare v_biz uuid := (public.create_business_workspace('P5 Shop A', 'retail') ->> 'business_id')::uuid;
        v_cat uuid;
begin
  perform bz_test.put('biz_a', v_biz);
  perform bz_test.put('cash_a',  (select id from public.accounts where business_id = v_biz and account_type = 'cash_drawer'));
  perform bz_test.put('bkash_a', (select id from public.accounts where business_id = v_biz and account_type = 'bkash'));
  perform bz_test.add_member(v_biz, bz_test.id('cashier_a'), 'cashier');
  perform bz_test.add_member(v_biz, bz_test.id('manager_a'), 'manager');
  perform bz_test.add_member(v_biz, bz_test.id('acct_a'),    'accountant');
  perform public.record_cash_adjustment(v_biz, bz_test.id('cash_a'),  'opening_balance', 5000, 'float');
  perform public.record_cash_adjustment(v_biz, bz_test.id('bkash_a'), 'opening_balance', 3000, 'bkash');
  select id into v_cat from public.expense_categories where business_id = v_biz and name = 'Rent';
  perform public.record_expense(v_biz, v_cat, bz_test.id('cash_a'), 800, null, 'Shop rent');
end $$;

-- =============================================================================
-- 1. Cashiers: drawer money only, no expenses
-- =============================================================================
select bz_test.ok(bz_test.id('bkash_a') is not null, 'the workspace has a bKash account');

select bz_test.login(bz_test.id('cashier_a'));
select bz_test.eq((select count(*) from public.expenses where business_id = bz_test.id('biz_a')), 0, 'a cashier sees no expenses');
select bz_test.eq((select count(*) from public.cash_ledger where account_id = bz_test.id('bkash_a')), 0, 'a cashier sees no bKash ledger rows');
select bz_test.ok((select count(*) from public.cash_ledger where account_id = bz_test.id('cash_a')) >= 2, 'a cashier still sees the cash-drawer ledger');
select bz_test.eq((select balance from public.v_account_balances where account_id = bz_test.id('cash_a')), 4200, 'a cashier sees the drawer balance (৳4,200)');
select bz_test.eq(coalesce((select balance from public.v_account_balances where account_id = bz_test.id('bkash_a')), 0), 0,
  'a cashier cannot work out the bKash balance');
select bz_test.eq((select count(*) from public.subscription_payments), 0, 'a cashier sees no subscription payments');

select bz_test.login(bz_test.id('acct_a'));
select bz_test.eq((select count(*) from public.expenses where business_id = bz_test.id('biz_a')), 1, 'an accountant sees expenses');
select bz_test.eq((select balance from public.v_account_balances where account_id = bz_test.id('bkash_a')), 3000, 'an accountant sees the bKash balance');
select bz_test.login(bz_test.id('manager_a'));
select bz_test.eq((select count(*) from public.expenses where business_id = bz_test.id('biz_a')), 1, 'a manager sees expenses');
select bz_test.login(bz_test.id('owner_b'));
select bz_test.eq((select count(*) from public.cash_ledger where business_id = bz_test.id('biz_a')), 0, 'another tenant sees none of A''s ledger');

-- =============================================================================
-- 2. Price list
-- =============================================================================
select bz_test.eq((select monthly_price from public.get_billing_plans() where plan = 'starter'), 499, 'starter ৳499 / month');
select bz_test.eq((select monthly_price from public.get_billing_plans() where plan = 'growth'),  999, 'growth ৳999 / month');
select bz_test.eq((select monthly_price from public.get_billing_plans() where plan = 'pro'),    1999, 'pro ৳1,999 / month');
select bz_test.eq((select yearly_price from public.get_billing_plans() where plan = 'growth'),  9990, 'yearly = 10 × monthly');
select bz_test.throws($q$update app_private.billing_plans set monthly_price = 1 where plan = 'pro'$q$, 'permission denied',
  'a signed-in user cannot change prices');

-- =============================================================================
-- 3. Starting a checkout: owner only, server-side price
-- =============================================================================
select bz_test.login(bz_test.id('manager_a'));
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'growth', 'monthly', 'bkash')$q$, bz_test.id('biz_a')),
  'not_authorized', 'a manager cannot start a subscription payment');
select bz_test.login(bz_test.id('owner_b'));
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'growth', 'monthly', 'bkash')$q$, bz_test.id('biz_a')),
  'not_authorized', 'another tenant cannot pay for A');

select bz_test.login(bz_test.id('owner_a'));
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'free', 'monthly', 'bkash')$q$, bz_test.id('biz_a')),
  'invalid_plan', 'the free plan cannot be bought');
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'growth', 'monthly', 'manual')$q$, bz_test.id('biz_a')),
  'invalid_provider', 'a manual payment is not a checkout');
select bz_test.throws(format($q$insert into public.subscription_payments (business_id, plan, period, provider, amount) values (%L, 'pro', 'yearly', 'bkash', 1)$q$, bz_test.id('biz_a')),
  'permission denied', 'an owner cannot insert a payment row with their own price');

do $$
declare r jsonb;
begin
  r := public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'bkash');
  perform bz_test.put('pay_stale', (r ->> 'payment_id')::uuid);
  r := public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'bkash');
  perform bz_test.put('pay1', (r ->> 'payment_id')::uuid);
  perform bz_test.eq((r ->> 'amount')::numeric, 999, 'the checkout amount comes from billing_plans (৳999)');
  perform bz_test.ok((select status = 'canceled' from public.subscription_payments where id = bz_test.id('pay_stale')),
    'starting again cancels the older pending checkout');
  r := public.start_subscription_payment(bz_test.id('biz_a'), 'pro', 'yearly', 'sslcommerz');
  perform bz_test.put('pay_ssl', (r ->> 'payment_id')::uuid);
  perform bz_test.eq((r ->> 'amount')::numeric, 19990, 'pro yearly = ৳19,990');
  r := public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'bkash');
  perform bz_test.put('pay1', (r ->> 'payment_id')::uuid);
end $$;
select bz_test.eq((select count(*) from public.subscription_payments where business_id = bz_test.id('biz_a')), 4, 'the owner sees their payments');

-- Completion is server-only
select bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'TRX', 999)$q$, bz_test.id('pay1')),
  'permission denied', 'an owner cannot mark their own payment paid');
select bz_test.throws(format($q$select public.attach_subscription_payment_ref(%L, 'P1')$q$, bz_test.id('pay1')),
  'permission denied', 'an owner cannot attach a gateway reference');
select bz_test.throws(format($q$select public.fail_subscription_payment(%L, 'x')$q$, bz_test.id('pay1')),
  'permission denied', 'an owner cannot fail a payment directly');

-- =============================================================================
-- 4. Webhook side (service_role)
-- =============================================================================
select bz_test.as_service();
do $$
declare r jsonb; v_end timestamptz;
begin
  perform public.attach_subscription_payment_ref(bz_test.id('pay1'), 'BK-PAY-1');
  perform public.attach_subscription_payment_ref(bz_test.id('pay1'), 'BK-PAY-1');  -- same ref again: fine
  perform bz_test.throws(format($q$select public.attach_subscription_payment_ref(%L, 'BK-OTHER')$q$, bz_test.id('pay1')),
    'payment_not_pending', 'a different gateway reference cannot overwrite the first');
  perform bz_test.throws(format($q$select public.attach_subscription_payment_ref(%L, 'X')$q$, bz_test.id('pay_stale')),
    'payment_not_pending', 'a canceled checkout cannot be reused');
end $$;
select bz_test.throws(format($q$select public.start_subscription_payment(%L, 'growth', 'monthly', 'bkash')$q$, bz_test.id('biz_a')),
  'not_authenticated', 'the service role cannot start checkouts on an owner''s behalf');

select bz_test.ok((select plan = 'starter' and status = 'trialing' from public.subscriptions where business_id = bz_test.id('biz_a')),
  'before payment the workspace is on the starter trial');

do $$
declare r jsonb; v_end timestamptz;
begin
  r := public.complete_subscription_payment(bz_test.id('pay1'), 'TRX-001', 999.00, 'BDT', '{"trxID":"TRX-001"}');
  perform bz_test.ok(r ->> 'status' = 'paid' and not (r ->> 'replay')::boolean, 'a verified ৳999 payment completes');
  perform bz_test.ok((select plan = 'growth' and status = 'active' and provider = 'bkash' from public.subscriptions
                      where business_id = bz_test.id('biz_a')), 'the subscription is now growth / active / bKash');
  select current_period_end into v_end from public.subscriptions where business_id = bz_test.id('biz_a');
  perform bz_test.ok(v_end between now() + interval '27 days' and now() + interval '32 days', 'paid through about one month');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'subscription.paid' and entity_id = bz_test.id('pay1')::text),
    'the payment is audited');

  r := public.complete_subscription_payment(bz_test.id('pay1'), 'TRX-001', 999.00);
  perform bz_test.ok((r ->> 'replay')::boolean, 'the same callback again is a harmless replay');
  perform bz_test.ok((select current_period_end = v_end from public.subscriptions where business_id = bz_test.id('biz_a')),
    '… and does not extend the period twice');
  perform bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'TRX-999', 999)$q$, bz_test.id('pay1')),
    'payment_already_completed', 'a paid payment cannot be claimed by another transaction');
  r := public.fail_subscription_payment(bz_test.id('pay1'), 'late failure');
  perform bz_test.ok(not (r ->> 'changed')::boolean, 'a late failure never downgrades a paid payment');
end $$;

-- Wrong amount: start a fresh checkout as the owner, then complete it with a lower amount.
select bz_test.login(bz_test.id('owner_a'));
select bz_test.put('pay2', (public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'bkash') ->> 'payment_id')::uuid);
select bz_test.as_service();
do $$
declare r jsonb; v_end timestamptz;
begin
  select current_period_end into v_end from public.subscriptions where business_id = bz_test.id('biz_a');
  r := public.complete_subscription_payment(bz_test.id('pay2'), 'TRX-002', 9.99);
  perform bz_test.ok(r ->> 'status' = 'failed' and r ->> 'reason' = 'amount_mismatch', 'a ৳9.99 callback for a ৳999 plan is rejected');
  perform bz_test.ok((select current_period_end = v_end from public.subscriptions where business_id = bz_test.id('biz_a')),
    'the rejected payment does not extend the subscription');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'subscription.amount_mismatch'), 'the mismatch is audited');
  perform bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'TRX-002', 999)$q$, bz_test.id('pay2')),
    'payment_not_pending', 'a failed payment cannot be completed afterwards');
end $$;

-- Early renewal of the same plan extends from the current end date.
select bz_test.login(bz_test.id('owner_a'));
select bz_test.put('pay3', (public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'yearly', 'sslcommerz') ->> 'payment_id')::uuid);
select bz_test.as_service();
do $$
declare r jsonb; v_end timestamptz;
begin
  select current_period_end into v_end from public.subscriptions where business_id = bz_test.id('biz_a');
  r := public.complete_subscription_payment(bz_test.id('pay3'), 'BANK-003', 9990);
  perform bz_test.ok((select current_period_end = v_end + interval '1 year' from public.subscriptions where business_id = bz_test.id('biz_a')),
    'renewing early adds a year on top of the current period');
  -- Changed in 013: a superseded checkout the customer paid anyway counts, at the exact price only.
  perform bz_test.ok(public.complete_subscription_payment(bz_test.id('pay_ssl'), 'TRX-SSL', 999) ->> 'status' = 'failed',
    'a superseded checkout still needs the exact amount');
end $$;

-- RupantorPay (014): same rules as the other gateways
select bz_test.login(bz_test.id('owner_a'));
select bz_test.put('pay_rp', (public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'rupantorpay') ->> 'payment_id')::uuid);
select bz_test.put('pay_rp2', (public.start_subscription_payment(bz_test.id('biz_a'), 'growth', 'monthly', 'rupantorpay') ->> 'payment_id')::uuid);
select bz_test.as_service();
do $$
declare r jsonb;
begin
  r := public.complete_subscription_payment(bz_test.id('pay_rp'), 'RP-TX-1', 999, 'BDT');
  perform bz_test.ok(r ->> 'status' = 'paid', 'a RupantorPay payment completes, also on an older checkout page');
  perform bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'RP-TX-1', 999)$q$, bz_test.id('pay_rp2')),
    'duplicate key', 'one RupantorPay transaction cannot pay for two checkouts');
end $$;

-- Customer cancels at the gateway
select bz_test.login(bz_test.id('owner_a'));
select bz_test.put('pay4', (public.start_subscription_payment(bz_test.id('biz_a'), 'pro', 'monthly', 'bkash') ->> 'payment_id')::uuid);
select bz_test.as_service();
do $$
declare r jsonb;
begin
  r := public.fail_subscription_payment(bz_test.id('pay4'), 'cancel', null, true);
  perform bz_test.ok(r ->> 'status' = 'canceled', 'a canceled checkout is recorded as canceled');
  perform bz_test.ok((select plan = 'growth' from public.subscriptions where business_id = bz_test.id('biz_a')), 'the plan is unchanged');
end $$;

-- Other tenants never see A's billing
select bz_test.login(bz_test.id('owner_b'));
select bz_test.eq((select count(*) from public.subscription_payments where business_id = bz_test.id('biz_a')), 0,
  'another tenant sees none of A''s subscription payments');
select bz_test.login(bz_test.id('manager_a'));
select bz_test.eq((select count(*) from public.subscription_payments), 0, 'a manager sees no subscription payments (owner only)');

select bz_test.as_admin();
do $$ begin raise notice '================  ALL PHASE 5 CHECKS PASSED  ================'; end $$;
rollback;
