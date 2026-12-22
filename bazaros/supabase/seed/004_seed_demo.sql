-- =============================================================================
-- BazarOS · 004_seed_demo.sql. LOCAL / DEMO DATA ONLY.
-- Run by `supabase db reset` (config.toml → [db.seed]). This is a seed, not a migration, so
-- `supabase db push` never sends these demo users to production.
--
-- Demo logins (local stack only; password for all: BazarOS-demo-2026):
--   rahim@bazaros.test   owner   · Rahim General Store (retail)
--   karim@bazaros.test   cashier · Rahim General Store
--   nadia@bazaros.test   owner   · Rupantorsoft Agency (service)
--   admin@bazaros.test   platform admin (/admin panel), no shop of their own
--
-- All money and stock below goes through the real RPCs, signed in as the demo user,
-- so the seed also exercises the ledger rules.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Auth users (GoTrue needs the token columns to be '' rather than NULL)
-- -----------------------------------------------------------------------------
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                        raw_app_meta_data, raw_user_meta_data, confirmation_token, email_change,
                        email_change_token_new, recovery_token, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('BazarOS-demo-2026', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', u.full_name),
       '', '', '', '', now(), now()
from (values
  ('a0000000-0000-4000-8000-000000000001'::uuid, 'rahim@bazaros.test', 'Rahim Uddin'),
  ('a0000000-0000-4000-8000-000000000002'::uuid, 'karim@bazaros.test', 'Karim Hossain'),
  ('a0000000-0000-4000-8000-000000000003'::uuid, 'nadia@bazaros.test', 'Nadia Rahman'),
  ('a0000000-0000-4000-8000-000000000009'::uuid, 'admin@bazaros.test', 'BazarOS Admin')
) as u(id, email, full_name);

insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id::text, u.id,
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       'email', now(), now(), now()
from auth.users u
where u.email like '%@bazaros.test';

insert into app_private.platform_admins (user_id, note) values ('a0000000-0000-4000-8000-000000000009', 'demo admin');

-- The plan lock (migration 009) is on locally, so it can be tried out; in production it starts off.
update app_private.plan_lock set enabled_at = now() - interval '30 days';

-- -----------------------------------------------------------------------------
-- Retail: Rahim General Store
-- -----------------------------------------------------------------------------
do $$
declare
  v_rahim  uuid := 'a0000000-0000-4000-8000-000000000001';
  v_karim  uuid := 'a0000000-0000-4000-8000-000000000002';
  v_biz    uuid;
  v_cash   uuid;
  v_bkash  uuid;
  c_groc   uuid;
  c_care   uuid;
  c_cloth  uuid;
  p_id     uuid;
  v_rice   uuid;
  v_oil    uuid;
  v_dal    uuid;
  v_soap   uuid;
  v_tee_m  uuid;
  v_tee_l  uuid;
  v_tee_xl uuid;
  v_wrap   uuid;
  v_jamal  uuid;
  v_shirin uuid;
  v_supp   uuid;
  v_sess   uuid;
  v_sale   jsonb;
begin
  -- signed in as Rahim (owner)
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_rahim, 'role', 'authenticated')::text, true);

  v_biz := (public.create_business_workspace('Rahim General Store', 'retail', 'রহিম জেনারেল স্টোর', '01711000000') ->> 'business_id')::uuid;
  update public.businesses set address = 'House 12, Road 5, Mirpur 10, Dhaka',
         receipt_footer = 'ধন্যবাদ, আবার আসবেন! Thank you, come again!'
   where id = v_biz;
  insert into public.business_members (business_id, user_id, role, display_name)
  values (v_biz, v_karim, 'cashier', 'Karim (Counter 1)');

  select id into v_cash  from public.accounts where business_id = v_biz and account_type = 'cash_drawer';
  select id into v_bkash from public.accounts where business_id = v_biz and account_type = 'bkash';
  update public.accounts set account_number = '01711000000' where id = v_bkash;

  insert into public.categories (business_id, name, name_bn) values (v_biz, 'Groceries', 'মুদি') returning id into c_groc;
  insert into public.categories (business_id, name, name_bn) values (v_biz, 'Personal Care', 'ব্যক্তিগত যত্ন') returning id into c_care;
  insert into public.categories (business_id, name, name_bn) values (v_biz, 'Clothing', 'পোশাক') returning id into c_cloth;

  insert into public.products (business_id, category_id, name, name_bn, unit) values (v_biz, c_groc, 'Miniket Rice', 'মিনিকেট চাল', 'kg') returning id into p_id;
  insert into public.product_variants (business_id, product_id, sku, barcode, cost_price, sale_price, low_stock_threshold)
  values (v_biz, p_id, 'RICE-MINI', '8901000000011', 68, 75, 20) returning id into v_rice;

  insert into public.products (business_id, category_id, name, name_bn, unit) values (v_biz, c_groc, 'Soybean Oil 1L', 'সয়াবিন তেল ১ লিটার', 'pcs') returning id into p_id;
  insert into public.product_variants (business_id, product_id, sku, barcode, cost_price, sale_price, low_stock_threshold)
  values (v_biz, p_id, 'OIL-SOY-1L', '8901000000028', 165, 175, 10) returning id into v_oil;

  insert into public.products (business_id, category_id, name, name_bn, unit) values (v_biz, c_groc, 'Masoor Dal', 'মসুর ডাল', 'kg') returning id into p_id;
  insert into public.product_variants (business_id, product_id, sku, barcode, cost_price, sale_price, low_stock_threshold)
  values (v_biz, p_id, 'DAL-MASOOR', '8901000000035', 105, 120, 10) returning id into v_dal;

  insert into public.products (business_id, category_id, name, name_bn, unit) values (v_biz, c_care, 'Bath Soap 100g', 'গোসলের সাবান ১০০ গ্রাম', 'pcs') returning id into p_id;
  insert into public.product_variants (business_id, product_id, sku, barcode, cost_price, sale_price, low_stock_threshold)
  values (v_biz, p_id, 'SOAP-100', '8901000000042', 45, 55, 12) returning id into v_soap;

  insert into public.products (business_id, category_id, name, name_bn, unit) values (v_biz, c_cloth, 'Cotton T-Shirt', 'সুতি টি-শার্ট', 'pcs') returning id into p_id;
  insert into public.product_variants (business_id, product_id, name, name_bn, sku, barcode, cost_price, sale_price, low_stock_threshold, attributes) values
    (v_biz, p_id, 'M',  'মিডিয়াম', 'TEE-COT-M',  '8901000000059', 250, 450, 3, '{"size":"M"}')  returning id into v_tee_m;
  insert into public.product_variants (business_id, product_id, name, name_bn, sku, barcode, cost_price, sale_price, low_stock_threshold, attributes) values
    (v_biz, p_id, 'L',  'লার্জ',    'TEE-COT-L',  '8901000000066', 250, 450, 3, '{"size":"L"}')  returning id into v_tee_l;
  insert into public.product_variants (business_id, product_id, name, name_bn, sku, barcode, cost_price, sale_price, low_stock_threshold, attributes) values
    (v_biz, p_id, 'XL', 'এক্সএল',   'TEE-COT-XL', '8901000000073', 260, 480, 3, '{"size":"XL"}') returning id into v_tee_xl;

  insert into public.products (business_id, category_id, name, name_bn, unit, track_stock) values (v_biz, null, 'Gift Wrapping', 'গিফট র‍্যাপিং', 'service', false) returning id into p_id;
  insert into public.product_variants (business_id, product_id, sku, cost_price, sale_price)
  values (v_biz, p_id, 'SVC-WRAP', 0, 30) returning id into v_wrap;

  insert into public.contacts (business_id, contact_type, name, name_bn, phone, credit_limit)
  values (v_biz, 'customer', 'Jamal Uddin', 'জামাল উদ্দিন', '01711000001', 5000) returning id into v_jamal;
  insert into public.contacts (business_id, contact_type, name, name_bn, phone, address)
  values (v_biz, 'customer', 'Shirin Akter', 'শিরিন আক্তার', '01811000002', 'Agrabad, Chattogram') returning id into v_shirin;
  insert into public.contacts (business_id, contact_type, name, name_bn, phone, company)
  values (v_biz, 'supplier', 'Bismillah Traders', 'বিসমিল্লাহ ট্রেডার্স', '01911000003', 'Kawran Bazar wholesale') returning id into v_supp;

  -- opening money
  perform public.record_cash_adjustment(v_biz, v_cash,  'opening_balance', 5000, 'Opening cash in drawer');
  perform public.record_cash_adjustment(v_biz, v_bkash, 'opening_balance', 10000, 'Opening bKash merchant balance');

  -- opening stock and a purchase
  perform public.record_stock_adjustment(v_biz, v_rice,   100, 'opening');
  perform public.record_stock_adjustment(v_biz, v_oil,     24, 'opening');
  perform public.record_stock_adjustment(v_biz, v_dal,     40, 'opening');
  perform public.record_stock_adjustment(v_biz, v_soap,    48, 'opening');
  perform public.record_stock_adjustment(v_biz, v_tee_m,   10, 'opening');
  perform public.record_stock_adjustment(v_biz, v_tee_l,   10, 'opening');
  perform public.record_stock_adjustment(v_biz, v_tee_xl,   6, 'opening');
  perform public.record_stock_adjustment(v_biz, v_oil,     12, 'purchase', 'Weekly restock', null, 165, v_supp);
  perform public.record_supplier_payment(v_biz, v_supp, v_bkash, 1980, null, 'Paid for 12 x Soybean Oil');

  -- counter shift, signed in as Karim (cashier)
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_karim, 'role', 'authenticated')::text, true);
  v_sess := (public.open_register_session(v_biz, v_cash, 5000) ->> 'register_session_id')::uuid;

  -- Bill 1: walk-in customer, cash, 2.5 kg rice + 1 oil + gift wrap, gives ৳500
  v_sale := public.create_pos_sale(
    p_business_id => v_biz, p_client_sale_id => 'c0000000-0000-4000-8000-000000000001',
    p_items => jsonb_build_array(
      jsonb_build_object('variant_id', v_rice, 'quantity', 2.5),
      jsonb_build_object('variant_id', v_oil,  'quantity', 1),
      jsonb_build_object('variant_id', v_wrap, 'quantity', 1)),
    p_payments => '[{"method":"cash","amount":392.50}]',
    p_register_session_id => v_sess, p_amount_tendered => 500, p_receipt_no => 'MAIN-T1-000001');

  -- Bill 2: Jamal, split payment: cash ৳200 + bKash ৳300 + due (বাকি) for the rest
  v_sale := public.create_pos_sale(
    p_business_id => v_biz, p_client_sale_id => 'c0000000-0000-4000-8000-000000000002',
    p_items => jsonb_build_array(
      jsonb_build_object('variant_id', v_dal,  'quantity', 5),
      jsonb_build_object('variant_id', v_oil,  'quantity', 2),
      jsonb_build_object('variant_id', v_soap, 'quantity', 4)),
    p_payments => jsonb_build_array(
      jsonb_build_object('method', 'cash',  'amount', 200),
      jsonb_build_object('method', 'bkash', 'amount', 300, 'reference', 'BKX8H2K1Q9'),
      jsonb_build_object('method', 'due',   'amount', 670)),
    p_contact_id => v_jamal, p_register_session_id => v_sess, p_receipt_no => 'MAIN-T1-000002');

  -- Bill 3: Facebook order for Shirin, COD outside Dhaka (৳120 delivery), ৳100 bKash advance
  v_sale := public.create_pos_sale(
    p_business_id => v_biz, p_client_sale_id => 'c0000000-0000-4000-8000-000000000003',
    p_items => jsonb_build_array(jsonb_build_object('variant_id', v_tee_l, 'quantity', 2, 'unit_price', 420)),
    p_payments => jsonb_build_array(
      jsonb_build_object('method', 'bkash', 'amount', 100, 'reference', 'BKX9J3L2R0'),
      jsonb_build_object('method', 'due',   'amount', 860)),
    p_contact_id => v_shirin, p_receipt_no => 'MAIN-T1-000003',
    p_cod => jsonb_build_object('delivery_zone', 'outside_dhaka', 'courier_name', 'Steadfast',
             'recipient_name', 'Shirin Akter', 'recipient_phone', '01811000002',
             'recipient_address', 'Agrabad, Chattogram'));

  -- Jamal pays ৳200 of the due in cash
  perform public.collect_customer_due(v_biz, v_jamal, 200, v_cash, (select id from public.sales where client_sale_id = 'c0000000-0000-4000-8000-000000000002'));

  -- back to Rahim (owner): expenses, damage, and closing Karim's shift ৳20 short
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_rahim, 'role', 'authenticated')::text, true);
  perform public.record_expense(v_biz, (select id from public.expense_categories where business_id = v_biz and name = 'Snacks & Entertainment'),
                                v_cash, 150, null, 'Tea and biscuits for staff');
  perform public.record_expense(v_biz, (select id from public.expense_categories where business_id = v_biz and name = 'Utilities'),
                                v_bkash, 1200, (now() at time zone 'Asia/Dhaka')::date - 1, 'DESCO prepaid electricity recharge');
  perform public.record_stock_adjustment(v_biz, v_soap, -1, 'damage', 'Wrapper torn, unsellable');

  perform public.close_register_session(v_sess,
    (select expected_cash_live from public.v_register_sessions where id = v_sess) - 20, 'Counted by Karim and Rahim');
end $$;

-- -----------------------------------------------------------------------------
-- Service: Rupantorsoft Agency
-- -----------------------------------------------------------------------------
do $$
declare
  v_nadia  uuid := 'a0000000-0000-4000-8000-000000000003';
  v_biz    uuid;
  v_cash   uuid;
  v_bank   uuid;
  v_client1 uuid;
  v_client2 uuid;
  v_inv1   uuid;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', v_nadia, 'role', 'authenticated')::text, true);

  v_biz := (public.create_business_workspace('Rupantorsoft Agency', 'service', 'রূপান্তরসফট এজেন্সি', '01611000000', 'en') ->> 'business_id')::uuid;
  select id into v_cash from public.accounts where business_id = v_biz and account_type = 'cash_drawer';
  select id into v_bank from public.accounts where business_id = v_biz and account_type = 'bank';
  update public.accounts set bank_name = 'Demo Bank PLC', account_number = '0000-000000-000' where id = v_bank;

  insert into public.contacts (business_id, contact_type, name, phone, company)
  values (v_biz, 'customer', 'Shapla Fashion House', '01511000001', 'Shapla Fashion House') returning id into v_client1;
  insert into public.contacts (business_id, contact_type, name, phone, company)
  values (v_biz, 'customer', 'Dhaka Dental Care', '01511000002', 'Dhaka Dental Care') returning id into v_client2;

  perform public.record_cash_adjustment(v_biz, v_bank, 'owner_capital', 100000, 'Owner capital for operations');

  v_inv1 := (public.create_invoice(v_biz, v_client1,
    '[{"description":"Facebook & Instagram ads management (monthly retainer)","quantity":1,"unit_price":15000},
      {"description":"Product photo editing","quantity":20,"unit_price":150}]',
    null, (now() at time zone 'Asia/Dhaka')::date + 7, 0, 0, 'Thank you for your business.', 'Payment within 7 days.') ->> 'invoice_id')::uuid;
  perform public.create_invoice(v_biz, v_client2,
    '[{"description":"Clinic website design & development","quantity":1,"unit_price":40000}]',
    null, (now() at time zone 'Asia/Dhaka')::date + 15, 2000, 0);

  perform public.collect_customer_due(v_biz, v_client1, 15000, v_bank, null, v_inv1, null, 'Bank transfer from Shapla Fashion');

  perform public.record_expense(v_biz, (select id from public.expense_categories where business_id = v_biz and name = 'Internet & Mobile'),
                                v_bank, 1500, null, 'Office broadband (monthly)');
  perform public.record_expense(v_biz, (select id from public.expense_categories where business_id = v_biz and name = 'Salaries'),
                                v_bank, 25000, null, 'Designer salary');
  perform public.transfer_between_accounts(v_biz, v_bank, v_cash, 5000, 'Petty cash withdrawal');
end $$;

-- The demo shops' trials run long enough that an old local database doesn't lock them.
update public.subscriptions set trial_ends_at = now() + interval '1 year' where status = 'trialing';
