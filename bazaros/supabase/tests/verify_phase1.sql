-- =============================================================================
-- BazarOS · Phase 1 verification
-- Proves the architectural laws hold: tenant isolation, an immutable ledger, atomic
-- and idempotent POS sales, split payments and dues, the role gates and register reconciliation.
--
-- Run it against a database with migrations 001–003 applied (seed optional):
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/verify_phase1.sql
-- It runs in one transaction and ROLLS BACK, so it leaves nothing behind.
-- Every check prints "PASS ..."; the first failure raises "FAIL ..." and psql exits non-zero.
-- =============================================================================
\set ON_ERROR_STOP 1
\o /dev/null
set client_min_messages = notice;
begin;

-- -----------------------------------------------------------------------------
-- Test helpers (in a throwaway schema; rolled back at the end)
-- -----------------------------------------------------------------------------
create schema bz_test;
grant usage on schema bz_test to authenticated, anon;

-- Signs in as a user: switches to the 'authenticated' role with their JWT sub, like PostgREST does.
create function bz_test.login(p_user uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end $$;

-- Back to the migration owner (RLS bypassed): used to read the true state.
create function bz_test.as_admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

create function bz_test.ok(p_cond boolean, p_label text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'FAIL  %', p_label;
  end if;
  raise notice 'PASS  %', p_label;
end $$;

create function bz_test.eq(p_got numeric, p_want numeric, p_label text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAIL  % (got %, want %)', p_label, p_got, p_want;
  end if;
  raise notice 'PASS  % (= %)', p_label, p_want;
end $$;

-- Runs p_sql as the current role and requires an error whose message matches p_pattern (regex).
-- The statement runs in a subtransaction, which the error rolls back.
create function bz_test.throws(p_sql text, p_pattern text, p_label text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ~* p_pattern then
      raise notice 'PASS  % [%]', p_label, left(sqlerrm, 90);
      return;
    end if;
    raise exception 'FAIL  % (expected /%/, got: %)', p_label, p_pattern, sqlerrm;
  end;
  raise exception 'FAIL  % (expected an error matching /%/, but it succeeded)', p_label, p_pattern;
end $$;

-- Ground truth, read with RLS bypassed (SECURITY DEFINER, owned by the migration owner)
create function bz_test.balance(p_account uuid) returns numeric language sql security definer as $$
  select balance from public.v_account_balances where account_id = p_account $$;
create function bz_test.on_hand(p_variant uuid) returns numeric language sql security definer as $$
  select coalesce(sum(quantity), 0) from public.stock_movements where variant_id = p_variant $$;
create function bz_test.outstanding(p_contact uuid) returns numeric language sql security definer as $$
  select outstanding from public.v_contact_dues where contact_id = p_contact $$;
create function bz_test.cnt(p_table text, p_business uuid) returns bigint language plpgsql security definer as $$
declare n bigint;
begin
  execute format('select count(*) from public.%I where business_id = $1', p_table) into n using p_business;
  return n;
end $$;
create function bz_test.footprint(p_business uuid) returns text language sql security definer as $$
  select concat_ws('/',
    bz_test.cnt('sales', p_business), bz_test.cnt('sale_items', p_business), bz_test.cnt('sale_payments', p_business),
    bz_test.cnt('stock_movements', p_business), bz_test.cnt('cash_ledger', p_business),
    bz_test.cnt('cod_shipments', p_business), bz_test.cnt('audit_logs', p_business)) $$;
create function bz_test.id(p_key text) returns uuid language sql stable as $$
  select current_setting('bz.' || p_key)::uuid $$;
create function bz_test.put(p_key text, p_val uuid) returns void language sql as $$
  select set_config('bz.' || p_key, p_val::text, true); $$;

grant execute on all functions in schema bz_test to authenticated, anon;

-- =============================================================================
-- 0. Schema laws (static checks)
-- =============================================================================
do $$
declare v text;
begin
  select string_agg(c.relname, ', ') into v
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  perform bz_test.ok(v is null, 'RLS is enabled on every public table' || coalesce(' (missing: ' || v || ')', ''));

  select string_agg(t.table_name, ', ') into v
  from information_schema.tables t
  where t.table_schema = 'public' and t.table_type = 'BASE TABLE' and t.table_name <> 'businesses'
    and not exists (select 1 from information_schema.columns c
                    where c.table_schema = 'public' and c.table_name = t.table_name
                      and c.column_name = 'business_id' and c.data_type = 'uuid' and c.is_nullable = 'NO');
  perform bz_test.ok(v is null, 'every business table has business_id uuid NOT NULL' || coalesce(' (missing: ' || v || ')', ''));

  select string_agg(table_name || '.' || column_name, ', ') into v
  from information_schema.columns
  where table_schema = 'public' and data_type in ('real', 'double precision');
  perform bz_test.ok(v is null, 'no FLOAT/REAL/DOUBLE columns' || coalesce(' (found: ' || v || ')', ''));

  select string_agg(table_name || '.' || column_name, ', ') into v
  from information_schema.columns
  where table_schema = 'public' and data_type = 'numeric'
    and table_name in (select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE')
    and not ((numeric_precision, numeric_scale) in ((14, 2), (14, 3)));
  perform bz_test.ok(v is null, 'money is NUMERIC(14,2), quantities NUMERIC(14,3)' || coalesce(' (found: ' || v || ')', ''));

  select string_agg(c.relname, ', ') into v
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'v'
    and not coalesce('security_invoker=true' = any (c.reloptions), false);
  perform bz_test.ok(v is null, 'every view is security_invoker' || coalesce(' (missing: ' || v || ')', ''));

  select string_agg(column_name, ', ') into v
  from information_schema.columns
  where table_schema = 'public' and table_name = 'sales' and column_name = 'payment_method';
  perform bz_test.ok(v is null, 'sales has no payment_method column (split payments live in sale_payments)');
end $$;

-- =============================================================================
-- 1. Fixtures: two tenants, A (retail) and B (retail), set up through the API as real users would
-- =============================================================================
insert into auth.users (id, email, aud, role) values
  ('b0000000-0000-4000-8000-0000000000a1', 'owner-a@test.local',   'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000a2', 'cashier-a@test.local', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000b1', 'owner-b@test.local',   'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000c1', 'outsider@test.local',  'authenticated', 'authenticated');
select bz_test.put('owner_a',   'b0000000-0000-4000-8000-0000000000a1');
select bz_test.put('cashier_a', 'b0000000-0000-4000-8000-0000000000a2');
select bz_test.put('owner_b',   'b0000000-0000-4000-8000-0000000000b1');
select bz_test.put('outsider',  'b0000000-0000-4000-8000-0000000000c1');

-- Tenant A, signed in as owner A
select bz_test.login(bz_test.id('owner_a'));
do $$
declare
  v_biz uuid := (public.create_business_workspace('Test Shop A', 'retail') ->> 'business_id')::uuid;
  v_prod uuid; v_cat uuid; v_tmp uuid;
begin
  perform bz_test.put('biz_a', v_biz);
  perform bz_test.put('cash_a',  (select id from public.accounts where business_id = v_biz and account_type = 'cash_drawer'));
  perform bz_test.put('bkash_a', (select id from public.accounts where business_id = v_biz and account_type = 'bkash'));
  insert into public.categories (business_id, name) values (v_biz, 'Grocery A') returning id into v_cat;
  perform bz_test.put('cat_a', v_cat);
  insert into public.products (business_id, category_id, name) values (v_biz, v_cat, 'Rice A') returning id into v_prod;
  insert into public.product_variants (business_id, product_id, sku, cost_price, sale_price) values (v_biz, v_prod, 'A-RICE', 50, 80) returning id into v_tmp;
  perform bz_test.put('var_a', v_tmp);
  insert into public.contacts (business_id, contact_type, name, phone) values (v_biz, 'customer', 'Customer A', '01700000001') returning id into v_tmp;
  perform bz_test.put('cust_a', v_tmp);
  insert into public.business_members (business_id, user_id, role) values (v_biz, bz_test.id('cashier_a'), 'cashier');

  perform public.record_stock_adjustment(v_biz, bz_test.id('var_a'), 10, 'opening');
  perform public.record_cash_adjustment(v_biz, bz_test.id('cash_a'), 'opening_balance', 1000, 'float');
end $$;

-- Tenant B, signed in as owner B
select bz_test.login(bz_test.id('owner_b'));
do $$
declare
  v_biz uuid := (public.create_business_workspace('Test Shop B', 'retail') ->> 'business_id')::uuid;
  v_prod uuid; v_tmp uuid;
begin
  perform bz_test.put('biz_b', v_biz);
  perform bz_test.put('cash_b', (select id from public.accounts where business_id = v_biz and account_type = 'cash_drawer'));
  insert into public.products (business_id, name) values (v_biz, 'Oil B') returning id into v_prod;
  insert into public.product_variants (business_id, product_id, sku, cost_price, sale_price) values (v_biz, v_prod, 'B-OIL', 100, 150) returning id into v_tmp;
  perform bz_test.put('var_b', v_tmp);
  insert into public.contacts (business_id, contact_type, name) values (v_biz, 'customer', 'Customer B') returning id into v_tmp;
  perform bz_test.put('cust_b', v_tmp);
  perform public.record_stock_adjustment(v_biz, bz_test.id('var_b'), 5, 'opening');
end $$;

-- =============================================================================
-- 2. Tenant isolation (owner B attacks tenant A)
-- =============================================================================
select bz_test.login(bz_test.id('owner_b'));
do $$
declare
  t text; n bigint; leaks text;
begin
  perform bz_test.ok(not public.is_business_member(bz_test.id('biz_a')), 'is_business_member(A) is false for owner B');
  perform bz_test.ok((select count(*) from public.businesses) = 1, 'owner B sees exactly one business');

  -- every table and view with a business_id: zero of A's rows visible to B
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'business_id'
    order by 1
  loop
    begin
      execute format('select count(*) from public.%I where business_id = $1', t) into n using bz_test.id('biz_a');
    exception when insufficient_privilege then
      n := 0;   -- no grant at all = no leak
    end;
    if n > 0 then leaks := concat_ws(', ', leaks, t || '=' || n); end if;
  end loop;
  perform bz_test.ok(leaks is null, 'owner B sees 0 rows of tenant A in every table and view' || coalesce(' (LEAK: ' || leaks || ')', ''));
  perform bz_test.ok((select count(*) from public.businesses where id = bz_test.id('biz_a')) = 0, 'businesses row of A is invisible to B');

  update public.products set name = 'hacked' where business_id = bz_test.id('biz_a');
  get diagnostics n = row_count;
  perform bz_test.ok(n = 0, 'B cannot UPDATE A''s products (0 rows affected)');
  delete from public.contacts where business_id = bz_test.id('biz_a');
  get diagnostics n = row_count;
  perform bz_test.ok(n = 0, 'B cannot DELETE A''s contacts (0 rows affected)');
end $$;

select bz_test.throws(
  format($q$insert into public.products (business_id, name) values (%L, 'planted')$q$, bz_test.id('biz_a')),
  'row-level security', 'B cannot INSERT a product into A');
select bz_test.throws(
  format($q$insert into public.business_members (business_id, user_id, role) values (%L, %L, 'owner')$q$,
         bz_test.id('biz_a'), bz_test.id('owner_b')),
  'row-level security', 'B cannot make itself a member of A');
select bz_test.throws(
  format($q$insert into public.products (business_id, category_id, name) values (%L, %L, 'x')$q$,
         bz_test.id('biz_b'), bz_test.id('cat_a')),
  'foreign key', 'composite FK: B''s product cannot point at A''s category');
select bz_test.throws(
  format($q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":1}]', '[{"method":"cash","amount":80}]')$q$,
         bz_test.id('biz_a'), bz_test.id('var_a')),
  'not_authorized', 'B cannot create a sale in A');
select bz_test.throws(
  format($q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":1}]', '[{"method":"cash","amount":80}]')$q$,
         bz_test.id('biz_b'), bz_test.id('var_a')),
  'invalid_item', 'B cannot sell A''s variant from its own shop');
select bz_test.throws(
  format($q$select public.collect_customer_due(%L, %L, 10, %L)$q$, bz_test.id('biz_b'), bz_test.id('cust_a'), bz_test.id('cash_b')),
  'not_found', 'B cannot collect a due from A''s customer');
select bz_test.throws(
  format($q$select public.record_stock_adjustment(%L, %L, -5, 'damage', 'sabotage')$q$, bz_test.id('biz_a'), bz_test.id('var_a')),
  'not_authorized', 'B cannot adjust A''s stock');
select bz_test.throws(
  format($q$select public.record_expense(%L, (select id from public.expense_categories where business_id = %L limit 1), %L, 10)$q$,
         bz_test.id('biz_b'), bz_test.id('biz_b'), bz_test.id('cash_a')),
  'foreign key|invalid_account', 'B cannot pay an expense out of A''s cash account');

select bz_test.login(bz_test.id('outsider'));
select bz_test.ok((select count(*) from public.businesses) = 0, 'a user with no membership sees no businesses');
select bz_test.ok((select count(*) from public.v_account_balances) = 0, 'a user with no membership sees no balances (views obey RLS)');

select bz_test.as_admin();
set local role anon;
select bz_test.throws('select count(*) from public.products', 'permission denied', 'anon cannot read products');
select bz_test.throws($q$select public.create_business_workspace('x', 'retail')$q$, 'permission denied', 'anon cannot call RPCs');
reset role;

select bz_test.as_admin();
select bz_test.ok((select name from public.products where business_id = bz_test.id('biz_a') limit 1) = 'Rice A',
  'A''s product name is unchanged after B''s attack');

-- =============================================================================
-- 3. The ledger is append-only and clients cannot write it
-- =============================================================================
select bz_test.login(bz_test.id('owner_a'));
select bz_test.throws(
  format($q$insert into public.cash_ledger (business_id, account_id, entry_type, amount, entry_date) values (%L, %L, 'adjustment', 99999, current_date)$q$,
         bz_test.id('biz_a'), bz_test.id('cash_a')),
  'permission denied', 'owner cannot INSERT into cash_ledger directly');
select bz_test.throws(
  format($q$insert into public.stock_movements (business_id, branch_id, variant_id, movement_type, quantity, business_date)
            values (%L, (select id from public.branches where business_id = %L), %L, 'adjustment', 500, current_date)$q$,
         bz_test.id('biz_a'), bz_test.id('biz_a'), bz_test.id('var_a')),
  'permission denied', 'owner cannot INSERT into stock_movements directly');
select bz_test.throws('update public.cash_ledger set amount = amount * 10', 'permission denied', 'owner cannot UPDATE cash_ledger');
select bz_test.throws('delete from public.stock_movements', 'permission denied', 'owner cannot DELETE stock_movements');
select bz_test.throws(
  format($q$insert into public.sales (business_id, branch_id, client_sale_id, receipt_no, sold_at, business_date, subtotal, total)
            values (%L, (select id from public.branches where business_id = %L), gen_random_uuid(), 'X', now(), current_date, 0, 0)$q$,
         bz_test.id('biz_a'), bz_test.id('biz_a')),
  'permission denied', 'owner cannot INSERT a sale bypassing create_pos_sale');
select bz_test.throws(
  format($q$update public.products set business_id = %L where business_id = %L$q$, bz_test.id('biz_b'), bz_test.id('biz_a')),
  'tenant_locked|row-level security', 'owner cannot move a product to another tenant');
select bz_test.throws(
  format($q$update public.businesses set business_type = 'service' where id = %L$q$, bz_test.id('biz_a')),
  'permission denied', 'business_type is changed only through set_business_type()');

select bz_test.as_admin();   -- even the database owner cannot rewrite history
select bz_test.throws('update public.cash_ledger set amount = 1', 'immutable_ledger', 'trigger blocks UPDATE on cash_ledger (even for the DB owner)');
select bz_test.throws('delete from public.cash_ledger', 'immutable_ledger', 'trigger blocks DELETE on cash_ledger');
select bz_test.throws('update public.stock_movements set quantity = 1', 'immutable_ledger', 'trigger blocks UPDATE on stock_movements');
select bz_test.throws('truncate public.stock_movements cascade', 'immutable_ledger', 'trigger blocks TRUNCATE on stock_movements');
select bz_test.throws('delete from public.audit_logs', 'immutable_ledger', 'trigger blocks DELETE on audit_logs');

-- =============================================================================
-- 4. Atomic POS sale with split payment (Cash + bKash + Due), as the cashier
-- =============================================================================
select bz_test.login(bz_test.id('cashier_a'));
do $$
declare
  r jsonb;
  v_sale uuid;
begin
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 10, 'stock before sale');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1000, 'cash before sale');

  r := public.create_pos_sale(
    p_business_id    => bz_test.id('biz_a'),
    p_client_sale_id => 'd0000000-0000-4000-8000-000000000001',
    p_items          => jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_a'), 'quantity', 3)),
    p_payments       => '[{"method":"cash","amount":100},{"method":"bkash","amount":50,"reference":"TRX1"},{"method":"due","amount":90}]',
    p_contact_id     => bz_test.id('cust_a'),
    p_amount_tendered => 120);
  v_sale := (r ->> 'sale_id')::uuid;
  perform bz_test.put('sale1', v_sale);
  perform bz_test.ok((r ->> 'replayed')::boolean = false, 'first sync creates the sale');
  perform bz_test.eq((r ->> 'total')::numeric, 240, 'bill total = 3 × ৳80');
  perform bz_test.eq((r ->> 'change_due')::numeric, 20, 'change (ফেরত) for ৳120 tendered on ৳100 cash');

  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 7, 'stock 10 → 7 via stock_movements');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1100, 'cash drawer +৳100 via cash_ledger');
  perform bz_test.eq(bz_test.balance(bz_test.id('bkash_a')), 50, 'bKash +৳50 via cash_ledger');
  perform bz_test.eq(bz_test.outstanding(bz_test.id('cust_a')), 90, 'customer due (বাকি) = ৳90');
  perform bz_test.eq((select count(*) from public.sale_payments where sale_id = v_sale), 3, 'three sale_payments rows');
  perform bz_test.eq((select count(*) from public.cash_ledger where sale_id = v_sale), 2, 'two ledger rows (due is not cash)');
end $$;

-- =============================================================================
-- 5. Offline sync idempotency: replaying the same client_sale_id changes nothing
-- =============================================================================
do $$
declare
  fp_before text := bz_test.footprint(bz_test.id('biz_a'));
  r jsonb;
begin
  -- the device retries (even with a different payload): the original sale wins
  r := public.create_pos_sale(
    p_business_id    => bz_test.id('biz_a'),
    p_client_sale_id => 'd0000000-0000-4000-8000-000000000001',
    p_items          => jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_a'), 'quantity', 9)),
    p_payments       => '[{"method":"cash","amount":720}]');
  perform bz_test.ok((r ->> 'replayed')::boolean, 'retry with same client_sale_id returns replayed = true');
  perform bz_test.ok((r ->> 'sale_id')::uuid = bz_test.id('sale1'), 'retry returns the original sale_id');
  r := public.create_pos_sale(bz_test.id('biz_a'), 'd0000000-0000-4000-8000-000000000001',
         '[]'::jsonb, '[]'::jsonb);
  perform bz_test.ok((r ->> 'replayed')::boolean, 'third retry also replays');
  perform bz_test.ok(bz_test.footprint(bz_test.id('biz_a')) = fp_before,
    'no duplicate bill, stock or ledger rows after retries (' || fp_before || ')');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 7, 'stock not double-deducted');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1100, 'cash not double-counted');
end $$;

-- =============================================================================
-- 6. Atomicity: a sale that fails half-way leaves no trace.
--    create_pos_sale inserts the header, items, stock movements and ledger rows BEFORE it
--    checks the payment total, so these failures prove the whole RPC rolls back as one unit.
-- =============================================================================
do $$
declare
  fp_before text := bz_test.footprint(bz_test.id('biz_a'));
begin
  perform bz_test.throws(format(
    $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":2}]', '[{"method":"cash","amount":100}]')$q$,
    bz_test.id('biz_a'), bz_test.id('var_a')),
    'payment_mismatch', 'payments ≠ total is rejected');
  perform bz_test.throws(format(
    $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":1},{"variant_id":"%s","quantity":1}]', '[{"method":"cash","amount":230}]')$q$,
    bz_test.id('biz_a'), bz_test.id('var_a'), bz_test.id('var_b')),
    'invalid_item', 'a cart with one foreign item is rejected whole');
  perform bz_test.throws(format(
    $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":1}]', '[{"method":"cash","amount":30},{"method":"due","amount":50}]')$q$,
    bz_test.id('biz_a'), bz_test.id('var_a')),
    'due_requires_customer', 'a due (বাকি) without a customer is rejected');
  perform bz_test.throws(format(
    $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":-1}]', '[{"method":"cash","amount":-80}]')$q$,
    bz_test.id('biz_a'), bz_test.id('var_a')),
    'invalid_input', 'negative quantity is rejected');
  perform bz_test.throws(format(
    $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":1}]', '[{"method":"nagad","amount":80,"account_id":"%s"}]')$q$,
    bz_test.id('biz_a'), bz_test.id('var_a'), bz_test.id('bkash_a')),
    'invalid_account', 'paying "nagad" into the bKash account is rejected');

  perform bz_test.ok(bz_test.footprint(bz_test.id('biz_a')) = fp_before,
    'failed sales left no sales/items/payments/stock/ledger/COD/audit rows (' || fp_before || ')');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 7, 'stock unchanged after failed sales');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1100, 'cash unchanged after failed sales');
end $$;

-- Oversell protection when the shop turns off negative stock
select bz_test.login(bz_test.id('owner_a'));
update public.businesses set allow_negative_stock = false where id = bz_test.id('biz_a');
select bz_test.throws(format(
  $q$select public.create_pos_sale(%L, gen_random_uuid(), '[{"variant_id":"%s","quantity":8}]', '[{"method":"cash","amount":640}]')$q$,
  bz_test.id('biz_a'), bz_test.id('var_a')),
  'insufficient_stock', 'selling 8 with 7 on hand is rejected when negative stock is off');
select bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 7, 'stock unchanged after the rejected oversell');
update public.businesses set allow_negative_stock = true where id = bz_test.id('biz_a');

-- =============================================================================
-- 7. Role gates, price-override audit, voiding
-- =============================================================================
select bz_test.login(bz_test.id('cashier_a'));
select bz_test.throws(format($q$select public.void_pos_sale(%L, 'oops')$q$, bz_test.id('sale1')),
  'not_authorized', 'a cashier cannot void a bill');
select bz_test.throws(format(
  $q$select public.record_expense(%L, (select id from public.expense_categories where business_id = %L limit 1), %L, 50)$q$,
  bz_test.id('biz_a'), bz_test.id('biz_a'), bz_test.id('cash_a')),
  'not_authorized', 'a cashier cannot record an expense');
select bz_test.throws(format($q$select public.record_stock_adjustment(%L, %L, 5, 'adjustment', 'found')$q$, bz_test.id('biz_a'), bz_test.id('var_a')),
  'not_authorized', 'a cashier cannot adjust stock');
do $$
declare n int;
begin
  update public.product_variants set sale_price = 1 where id = bz_test.id('var_a');
  get diagnostics n = row_count;
  perform bz_test.ok(n = 0, 'a cashier cannot change prices (0 rows affected)');
end $$;

do $$
declare r jsonb;
begin
  -- the cashier sells below the list price: allowed, but audited
  r := public.create_pos_sale(bz_test.id('biz_a'), 'd0000000-0000-4000-8000-000000000002',
         jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_a'), 'quantity', 1, 'unit_price', 70)),
         '[{"method":"cash","amount":70}]');
  perform bz_test.put('sale2', (r ->> 'sale_id')::uuid);
  perform bz_test.ok((select count(*) from public.audit_logs) = 0, 'a cashier cannot read audit_logs');
end $$;

select bz_test.login(bz_test.id('owner_a'));
select bz_test.ok(exists (select 1 from public.audit_logs where action = 'sale.price_override' and entity_id = bz_test.id('sale2')::text),
  'the price override (৳80 → ৳70) is in audit_logs, visible to the owner');

do $$
declare r jsonb;
begin
  r := public.void_pos_sale(bz_test.id('sale1'), 'Customer returned everything');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 9, 'void puts 3 units back (6 → 9)');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1070, 'void reverses ৳100 cash (1170 → 1070)');
  perform bz_test.eq(bz_test.balance(bz_test.id('bkash_a')), 0, 'void reverses ৳50 bKash');
  perform bz_test.eq(bz_test.outstanding(bz_test.id('cust_a')), 0, 'void clears the ৳90 due');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'sale.voided' and entity_id = bz_test.id('sale1')::text),
    'the void is in audit_logs');
  perform bz_test.eq((select count(*) from public.cash_ledger where sale_id = bz_test.id('sale1')), 4,
    'void appended reversing rows; the original ledger rows are still there (2 + 2)');
  r := public.void_pos_sale(bz_test.id('sale1'), 'double tap');
  perform bz_test.ok((r ->> 'replayed')::boolean, 'voiding twice is harmless');
  perform bz_test.eq(bz_test.on_hand(bz_test.id('var_a')), 9, 'second void did not add stock again');
end $$;

-- =============================================================================
-- 8. Due collection (বাকি আদায়), expenses, transfers
-- =============================================================================
do $$
declare r jsonb; v_sale uuid; v_cat uuid;
begin
  r := public.create_pos_sale(bz_test.id('biz_a'), 'd0000000-0000-4000-8000-000000000003',
         jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_a'), 'quantity', 2)),
         '[{"method":"due","amount":160}]', p_contact_id => bz_test.id('cust_a'));
  v_sale := (r ->> 'sale_id')::uuid;
  perform bz_test.eq(bz_test.outstanding(bz_test.id('cust_a')), 160, 'full-due sale: customer owes ৳160');

  r := public.collect_customer_due(bz_test.id('biz_a'), bz_test.id('cust_a'), 100, bz_test.id('cash_a'), v_sale,
         p_client_ref => 'e0000000-0000-4000-8000-000000000001');
  perform bz_test.eq((r ->> 'outstanding_after')::numeric, 60, 'collect ৳100 → ৳60 left');
  r := public.collect_customer_due(bz_test.id('biz_a'), bz_test.id('cust_a'), 100, bz_test.id('cash_a'), v_sale,
         p_client_ref => 'e0000000-0000-4000-8000-000000000001');
  perform bz_test.ok((r ->> 'replayed')::boolean, 'retrying the collection with the same client_ref replays');
  perform bz_test.eq(bz_test.outstanding(bz_test.id('cust_a')), 60, 'the retry did not collect twice');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 1170, 'collection is in the cash drawer (1070 + 100)');
  perform bz_test.throws(format($q$select public.collect_customer_due(%L, %L, 61, %L)$q$,
    bz_test.id('biz_a'), bz_test.id('cust_a'), bz_test.id('cash_a')), 'overpayment', 'collecting more than the due is rejected');

  select id into v_cat from public.expense_categories where business_id = bz_test.id('biz_a') and name = 'Rent';
  r := public.record_expense(bz_test.id('biz_a'), v_cat, bz_test.id('cash_a'), 500,
         (now() at time zone 'Asia/Dhaka')::date - 3, 'Shop rent (late entry)');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 670, 'expense ৳500 leaves the drawer via cash_ledger');
  perform bz_test.ok(exists (select 1 from public.audit_logs where action = 'expense.backdated' and entity_id = r ->> 'expense_id'),
    'the backdated expense is in audit_logs');
  perform bz_test.throws(format($q$select public.record_expense(%L, %L, %L, 10, (now() at time zone 'Asia/Dhaka')::date + 2)$q$,
    bz_test.id('biz_a'), v_cat, bz_test.id('cash_a')), 'future', 'a future-dated expense is rejected');

  r := public.transfer_between_accounts(bz_test.id('biz_a'), bz_test.id('cash_a'), bz_test.id('bkash_a'), 200, 'cash-in');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')) + bz_test.balance(bz_test.id('bkash_a')), 670,
    'a transfer moves money without creating or destroying any');
end $$;

-- =============================================================================
-- 9. Register session (ক্যাশ মিলানো): expected vs counted, variance posted and audited
-- =============================================================================
select bz_test.login(bz_test.id('cashier_a'));
do $$
declare r jsonb; v_sess uuid;
begin
  r := public.open_register_session(bz_test.id('biz_a'), bz_test.id('cash_a'), bz_test.balance(bz_test.id('cash_a')));
  v_sess := (r ->> 'register_session_id')::uuid;
  perform bz_test.put('sess', v_sess);
  perform bz_test.throws(format($q$select public.open_register_session(%L, %L, 0)$q$, bz_test.id('biz_a'), bz_test.id('cash_a')),
    'already has an open session|duplicate key', 'only one open session per drawer');

  perform public.create_pos_sale(bz_test.id('biz_a'), 'd0000000-0000-4000-8000-000000000004',
    jsonb_build_array(jsonb_build_object('variant_id', bz_test.id('var_a'), 'quantity', 1)),
    '[{"method":"cash","amount":80}]', p_register_session_id => v_sess);
  perform public.collect_customer_due(bz_test.id('biz_a'), bz_test.id('cust_a'), 60, bz_test.id('cash_a'));

  -- opening float 470 + sale 80 + collection 60 = 610 expected; the cashier counts 600
  perform bz_test.eq((select expected_cash_live from public.v_register_sessions where id = v_sess), 610,
    'expected cash = float + this shift''s cash ledger (470 + 80 + 60)');
  r := public.close_register_session(v_sess, 600, 'one ৳10 note missing');
  perform bz_test.eq((r ->> 'variance')::numeric, -10, 'variance = counted 600 − expected 610');
  perform bz_test.eq(bz_test.balance(bz_test.id('cash_a')), 600, 'drawer balance now equals the physical count');
  r := public.close_register_session(v_sess, 999);
  perform bz_test.ok((r ->> 'replayed')::boolean and (r ->> 'counted_cash')::numeric = 600, 'closing twice keeps the first count');
end $$;
select bz_test.login(bz_test.id('owner_a'));
select bz_test.ok(exists (select 1 from public.audit_logs where action = 'register.variance' and entity_id = bz_test.id('sess')::text),
  'the shift variance is in audit_logs');

-- =============================================================================
-- 10. Reporting views add up
-- =============================================================================
do $$
declare v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  perform bz_test.ok(not exists (
      select 1 from public.v_account_balances b
      where b.business_id = bz_test.id('biz_a')
        and b.balance <> coalesce((select d.closing_balance from public.v_daily_cash_flow d
                                   where d.account_id = b.account_id order by d.flow_date desc limit 1), 0)),
    'v_daily_cash_flow closing balance = v_account_balances for every account');
  perform bz_test.ok(not exists (
      select 1 from public.v_profit_and_loss p
      where p.business_id = bz_test.id('biz_a')
        and p.net_profit <> p.total_revenue - p.cogs - p.operating_expenses - p.inventory_losses - p.courier_fees),
    'P&L identity: net = revenue − COGS − expenses − losses − courier fees');
  perform bz_test.eq((select sales_revenue from public.v_profit_and_loss where business_id = bz_test.id('biz_a') and period_date = v_today),
    (select sum(subtotal - discount_total) from public.sales where business_id = bz_test.id('biz_a') and status = 'completed'),
    'P&L sales revenue excludes the voided bill (70 + 160 + 80)');
  perform bz_test.eq((select cogs from public.v_profit_and_loss where business_id = bz_test.id('biz_a') and period_date = v_today),
    (1 + 2 + 1) * 50, 'P&L COGS uses the cost snapshot (4 units × ৳50)');
  perform bz_test.eq((select on_hand from public.v_product_stock where variant_id = bz_test.id('var_a')), 6,
    'v_product_stock: 10 − 3 − 1 + 3 (void) − 2 − 1 = 6');
end $$;

-- =============================================================================
-- 11. Membership safety
-- =============================================================================
select bz_test.throws(format($q$delete from public.business_members where business_id = %L and user_id = %L$q$,
  bz_test.id('biz_a'), bz_test.id('owner_a')), 'last_owner', 'the last owner cannot remove themself');

select bz_test.as_admin();
do $$ begin raise notice '================  ALL PHASE 1 CHECKS PASSED  ================'; end $$;
rollback;
