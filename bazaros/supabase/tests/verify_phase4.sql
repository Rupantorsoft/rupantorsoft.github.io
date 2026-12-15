-- =============================================================================
-- BazarOS · Phase 4 verification: create_product, void_expense, void_invoice, the customer statement
-- (বাকি খাতা) and sales by payment method. Runs in one transaction and ROLLS BACK.
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_phase4.sql
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

\ir helpers.sql

insert into auth.users (id, email, aud, role) values
  ('c0000000-0000-4000-8000-0000000000a1', 'p4-owner-a@test.local',   'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-0000000000a2', 'p4-cashier-a@test.local', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-0000000000b1', 'p4-owner-b@test.local',   'authenticated', 'authenticated');
select bz_test.put('owner_a',   'c0000000-0000-4000-8000-0000000000a1');
select bz_test.put('cashier_a', 'c0000000-0000-4000-8000-0000000000a2');
select bz_test.put('owner_b',   'c0000000-0000-4000-8000-0000000000b1');

select bz_test.login(bz_test.id('owner_b'));
select bz_test.put('biz_b', (public.create_business_workspace('P4 Shop B', 'retail') ->> 'business_id')::uuid);

select bz_test.login(bz_test.id('owner_a'));
do $$
declare v_biz uuid := (public.create_business_workspace('P4 Shop A', 'retail') ->> 'business_id')::uuid;
begin
  perform bz_test.put('biz_a', v_biz);
  perform bz_test.put('cash_a', (select id from public.accounts where business_id = v_biz and account_type = 'cash_drawer'));
  insert into public.business_members (business_id, user_id, role) values (v_biz, bz_test.id('cashier_a'), 'cashier');
  perform public.record_cash_adjustment(v_biz, bz_test.id('cash_a'), 'opening_balance', 5000, 'float');
end $$;

-- =============================================================================
-- 1. create_product: product + variants + opening stock, atomically
-- =============================================================================
do $$
declare r jsonb; v_before bigint;
begin
  r := public.create_product(bz_test.id('biz_a'), 'Cotton Panjabi',
         '[{"name":"M","sku":"PNJ-M","barcode":"200000000001","cost_price":"650","sale_price":"1200","opening_stock":"5"},
           {"name":"L","sku":"PNJ-L","cost_price":"650","sale_price":"1250","low_stock_threshold":"2","opening_stock":"3"}]',
         p_name_bn => 'সুতি পাঞ্জাবি');
  perform bz_test.put('var_m', ((r -> 'variant_ids') ->> 0)::uuid);
  perform bz_test.put('var_l', ((r -> 'variant_ids') ->> 1)::uuid);
  perform bz_test.eq(jsonb_array_length(r -> 'variant_ids'), 2, 'create_product made two variants');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_m')), 5, 'opening stock M = 5 via stock_movements');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_l')), 3, 'opening stock L = 3');
  perform bz_test.ok((select is_low_stock = false from public.v_product_stock where variant_id = bz_test.id('var_l')), 'L is above its low-stock threshold');

  v_before := bz_test.cnt('products', bz_test.id('biz_a'));
  perform bz_test.throws(format(
    $q$select public.create_product(%L, 'Dup', '[{"sku":"NEW-1","sale_price":"10","opening_stock":"4"},{"sku":"PNJ-M","sale_price":"10"}]')$q$,
    bz_test.id('biz_a')), 'SKU or barcode already used', 'a duplicate SKU is rejected');
  perform bz_test.eq(bz_test.cnt('products', bz_test.id('biz_a')), v_before, 'the failed product left no product row behind');
  perform bz_test.eq(bz_test.cnt('product_variants', bz_test.id('biz_a')), 2, '… and no variant row (NEW-1 rolled back too)');
  perform bz_test.throws(format(
    $q$select public.create_product(%L, 'X', '[{"sku":"Y","sale_price":"1","opening_stock":"-1"}]')$q$, bz_test.id('biz_a')),
    'opening stock cannot be negative', 'negative opening stock is rejected');
end $$;

select bz_test.login(bz_test.id('cashier_a'));
select bz_test.throws(format($q$select public.create_product(%L, 'X', '[{"sku":"Z","sale_price":"1"}]')$q$, bz_test.id('biz_a')),
  'not_authorized', 'a cashier cannot create products');
select bz_test.login(bz_test.id('owner_b'));
select bz_test.throws(format($q$select public.create_product(%L, 'X', '[{"sku":"Z","sale_price":"1"}]')$q$, bz_test.id('biz_a')),
  'not_authorized', 'another tenant cannot create products in A');

-- =============================================================================
-- 2. void_expense
-- =============================================================================
select bz_test.login(bz_test.id('owner_a'));
do $$
declare r jsonb; v_cat uuid;
begin
  select id into v_cat from public.expense_categories where business_id = bz_test.id('biz_a') and name = 'Rent';
  r := public.record_expense(bz_test.id('biz_a'), v_cat, bz_test.id('cash_a'), 800, null, 'Shop rent');
  perform bz_test.put('exp', (r ->> 'expense_id')::uuid);
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 4200, 'expense ৳800 leaves the drawer');
end $$;

select bz_test.login(bz_test.id('cashier_a'));
select bz_test.throws(format($q$select public.void_expense(%L, 'mistake')$q$, bz_test.id('exp')), 'not_authorized', 'a cashier cannot void an expense');

select bz_test.login(bz_test.id('owner_a'));
select bz_test.throws(format($q$select public.void_expense(%L, '  ')$q$, bz_test.id('exp')), 'reason is required', 'voiding needs a reason');
do $$
declare r jsonb;
begin
  r := public.void_expense(bz_test.id('exp'), 'Entered twice');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 5000, 'void puts ৳800 back via an expense_void ledger row');
  perform bz_test.ok((select status = 'voided' from public.expenses where id = bz_test.id('exp')), 'the expense is marked voided');
  perform bz_test.eq((select count(*) from public.cash_ledger where expense_id = bz_test.id('exp')), 2, 'the original ledger row is kept (2 rows)');
  perform bz_test.eq(coalesce((select sum(operating_expenses) from public.v_profit_and_loss where business_id = bz_test.id('biz_a')), 0), 0,
    'P&L no longer counts the voided expense');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'expense.voided' and entity_id = bz_test.id('exp')::text), 'the void is audited');
  r := public.void_expense(bz_test.id('exp'), 'again');
  perform bz_test.ok((r ->> 'replayed')::boolean, 'voiding twice is harmless');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 5000, 'and does not refund twice');
end $$;

-- =============================================================================
-- 3. void_invoice and the customer statement (বাকি খাতা)
-- =============================================================================
do $$
declare r jsonb; v_cust uuid; v_inv uuid; v_sale uuid; v_paid uuid;
begin
  insert into public.contacts (business_id, contact_type, name, phone) values (bz_test.id('biz_a'), 'customer', 'Karim Traders', '01900000001')
  returning id into v_cust;
  perform bz_test.put('cust', v_cust);

  -- An invoice with a product line moves stock out; voiding it brings the stock back.
  r := public.create_invoice(bz_test.id('biz_a'), v_cust,
         jsonb_build_array(jsonb_build_object('description', 'Panjabi M', 'quantity', 2, 'unit_price', 1200, 'variant_id', bz_test.id('var_m'))));
  v_inv := (r ->> 'invoice_id')::uuid;
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_m')), 3, 'invoice product line: stock 5 → 3');
  perform bz_test.eq(bz_test.outstanding(v_cust), 2400, 'the customer owes the invoice ৳2,400');
  r := public.void_invoice(v_inv, 'Wrong customer');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_m')), 5, 'void_invoice puts the stock back (3 → 5)');
  perform bz_test.eq(bz_test.outstanding(v_cust), 0, 'a void invoice is no longer owed');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'invoice.voided' and entity_id = v_inv::text), 'the invoice void is audited');

  -- Statement: a due sale (৳1,250) + an invoice (৳1,000) − a collection (৳300)
  r := public.create_pos_sale(bz_test.id('biz_a'), gen_random_uuid(),
         jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_l'), 'quantity', 1)),
         '[{"method":"due","amount":1250}]', p_contact_id => v_cust);
  r := public.create_invoice(bz_test.id('biz_a'), v_cust, '[{"description":"Alteration","quantity":1,"unit_price":1000}]');
  v_paid := (r ->> 'invoice_id')::uuid;
  perform public.collect_customer_due(bz_test.id('biz_a'), v_cust, 300, bz_test.id('cash_a'), null, v_paid);
  perform bz_test.eq((select sum(debit - credit) from public.v_customer_statement where contact_id = v_cust), 1950,
    'statement balance = 1250 + 1000 − 300');
  perform bz_test.eq((select sum(debit - credit) from public.v_customer_statement where contact_id = v_cust), bz_test.outstanding(v_cust),
    'statement balance matches v_contact_dues');
  perform bz_test.eq((select count(*) from public.v_customer_statement where contact_id = v_cust), 3,
    'statement lines: sale, invoice, collection (the void invoice is gone)');
  perform bz_test.throws(format($q$select public.void_invoice(%L, 'oops')$q$, v_paid), 'payments were already recorded', 'an invoice with payments cannot be voided');

  -- Sales by payment method (daily closing)
  r := public.create_pos_sale(bz_test.id('biz_a'), gen_random_uuid(),
         jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_m'), 'quantity', 1)),
         '[{"method":"cash","amount":700},{"method":"bkash","amount":500}]');
  perform bz_test.eq((select amount from public.v_sales_by_method where business_id = bz_test.id('biz_a') and method = 'cash'), 700, 'v_sales_by_method: cash ৳700');
  perform bz_test.eq((select amount from public.v_sales_by_method where business_id = bz_test.id('biz_a') and method = 'due'), 1250, 'v_sales_by_method: due ৳1,250');
end $$;

select bz_test.login(bz_test.id('owner_b'));
select bz_test.ok((select count(*) from public.v_customer_statement where contact_id = bz_test.id('cust')) = 0,
  'another tenant sees none of A''s statement');
select bz_test.ok((select count(*) from public.v_sales_by_method where business_id = bz_test.id('biz_a')) = 0,
  'another tenant sees none of A''s sales by method');
select bz_test.throws(format($q$select public.void_expense(%L, 'x')$q$, bz_test.id('exp')), 'not_authorized', 'another tenant cannot void A''s expense');

select bz_test.as_admin();
do $$ begin raise notice '================  ALL PHASE 4 CHECKS PASSED  ================'; end $$;
rollback;
