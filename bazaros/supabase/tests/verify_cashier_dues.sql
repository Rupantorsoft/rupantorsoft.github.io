-- =============================================================================
-- BazarOS · Migration 013 verification: a cashier's dues include collections by bKash (balances stay hidden), and a
-- checkout that was superseded but paid anyway starts the plan. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_cashier_dues.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role, email_confirmed_at, raw_user_meta_data) values
  ('f0000000-0000-4000-8000-0000000000c1', 'p13-owner@test.local',   'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000c2', 'p13-cashier@test.local', 'authenticated', 'authenticated', now(), '{}'),
  ('f0000000-0000-4000-8000-0000000000c3', 'p13-other@test.local',   'authenticated', 'authenticated', now(), '{}');
select bz_test.put('owner',   'f0000000-0000-4000-8000-0000000000c1');
select bz_test.put('cashier', 'f0000000-0000-4000-8000-0000000000c2');
select bz_test.put('other',   'f0000000-0000-4000-8000-0000000000c3');

-- 1. Dues
select bz_test.login(bz_test.id('other'));
select bz_test.put('biz2', (public.create_business_workspace('P13 Other', 'retail') ->> 'business_id')::uuid);
select bz_test.login(bz_test.id('owner'));
do $$
declare v_biz uuid := (public.create_business_workspace('P13 Shop', 'retail') ->> 'business_id')::uuid;
        v_customer uuid;
begin
  perform bz_test.put('biz', v_biz);
  perform bz_test.add_member(v_biz, bz_test.id('cashier'), 'cashier');
  perform bz_test.put('bkash', (select id from public.accounts where business_id = v_biz and account_type = 'bkash'));
  perform public.record_cash_adjustment(v_biz, bz_test.id('bkash'), 'opening_balance', 3000, 'opening');
  insert into public.contacts (business_id, contact_type, name) values (v_biz, 'customer', 'P13 Customer') returning id into v_customer;
  perform bz_test.put('customer', v_customer);
  perform public.create_invoice(v_biz, v_customer, '[{"description": "Rice", "quantity": 1, "unit_price": 1000}]'::jsonb);
  perform public.collect_customer_due(v_biz, v_customer, 600, bz_test.id('bkash'));
end $$;

select bz_test.login(bz_test.id('cashier'));
select bz_test.eq((select outstanding from public.v_contact_dues where contact_id = bz_test.id('customer')), 400,
  'a cashier sees the due left after a bKash collection');
select bz_test.eq((select sum(credit) from public.v_customer_statement where contact_id = bz_test.id('customer')), 600,
  'the statement shows the bKash collection to a cashier');
select bz_test.eq((select count(*) from public.cash_ledger where account_id = bz_test.id('bkash') and entry_type <> 'due_collection'), 0,
  'other bKash rows stay hidden from a cashier');
select bz_test.login(bz_test.id('other'));
select bz_test.eq((select count(*) from public.cash_ledger where business_id = bz_test.id('biz')), 0, 'another shop sees none of them');

-- 2. A superseded checkout, paid anyway
select bz_test.login(bz_test.id('owner'));
select bz_test.put('first',  (public.start_subscription_payment(bz_test.id('biz'), 'pro', 'yearly', 'sslcommerz') ->> 'payment_id')::uuid);
select bz_test.put('second', (public.start_subscription_payment(bz_test.id('biz'), 'growth', 'monthly', 'sslcommerz') ->> 'payment_id')::uuid);
select bz_test.as_admin();
select bz_test.ok((select status = 'canceled' and failure_reason = 'superseded' from public.subscription_payments where id = bz_test.id('first')),
  'the first checkout is superseded');
select bz_test.ok(public.complete_subscription_payment(bz_test.id('first'), 'TRX-13', 19990) ->> 'status' = 'paid', 'paying it still counts');
select bz_test.ok((select plan = 'pro' and status = 'active' from public.subscriptions where business_id = bz_test.id('biz')), 'the paid plan starts');
select bz_test.ok((public.complete_subscription_payment(bz_test.id('first'), 'TRX-13', 19990) ->> 'replay')::boolean, 'a repeated notification changes nothing');
select public.fail_subscription_payment(bz_test.id('second'), 'canceled by the customer', null, true);
select bz_test.throws(format($q$select public.complete_subscription_payment(%L, 'TRX-14', 1)$q$, bz_test.id('second')),
  'payment_not_pending', 'a checkout canceled at the gateway still cannot be completed');

select bz_test.as_admin();
rollback;
