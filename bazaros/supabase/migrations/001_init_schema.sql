-- =============================================================================
-- BazarOS by Rupantorsoft · 001_init_schema.sql
-- Tables, enums, constraints and the append-only guards.
--
-- Laws (see /CLAUDE.md):
--   * every business table carries business_id UUID NOT NULL → businesses(id)
--   * references inside a tenant are composite (x_id, business_id) FKs
--   * money NUMERIC(14,2), quantities NUMERIC(14,3), never FLOAT
--   * there are no balance or stock columns; cash_ledger and stock_movements are the
--     only source of truth, and both are append-only
-- =============================================================================

create schema if not exists app_private;   -- internal helpers, never exposed through the API
revoke all on schema app_private from public;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.business_type        as enum ('retail', 'service');
create type public.member_role          as enum ('owner', 'manager', 'cashier', 'accountant');
create type public.subscription_plan    as enum ('free', 'starter', 'growth', 'pro');
create type public.subscription_status  as enum ('trialing', 'active', 'past_due', 'canceled', 'expired');
create type public.billing_provider     as enum ('bkash', 'sslcommerz', 'manual');
create type public.account_type         as enum ('cash_drawer', 'bkash', 'nagad', 'bank');
create type public.payment_method       as enum ('cash', 'bkash', 'nagad', 'bank', 'due');
create type public.contact_type         as enum ('customer', 'supplier');
create type public.ledger_entry_type    as enum (
  'opening_balance',   -- starting money in an account
  'sale',              -- POS sale payment received (cash / bkash / nagad / bank)
  'sale_void',         -- reversal of a voided sale's payments
  'due_collection',    -- customer pays an old due (বাকি আদায়) or an invoice
  'expense',           -- operating expense paid
  'supplier_payment',  -- paid a supplier
  'transfer_out',      -- internal transfer, source side
  'transfer_in',       -- internal transfer, destination side
  'cod_settlement',    -- courier remitted COD money
  'register_variance', -- cash over / short found at shift close
  'owner_capital',     -- owner put money in
  'owner_drawing',     -- owner took money out
  'adjustment'         -- manual correction (always audited)
);
create type public.stock_movement_type  as enum (
  'opening', 'purchase', 'sale', 'sale_return', 'sale_void',
  'purchase_return', 'damage', 'adjustment', 'invoice_sale'
);
create type public.sale_status          as enum ('completed', 'voided');
create type public.invoice_status       as enum ('draft', 'issued', 'void');
create type public.register_status      as enum ('open', 'closed');
create type public.delivery_zone        as enum ('inside_dhaka', 'outside_dhaka');
create type public.cod_status           as enum ('pending', 'dispatched', 'delivered', 'returned', 'settled');
create type public.expense_status       as enum ('recorded', 'voided');

-- -----------------------------------------------------------------------------
-- Generic triggers
-- -----------------------------------------------------------------------------
create or replace function app_private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Append-only guard for ledgers and the audit log. The only way past it is
-- app_private.purge_business() (service role), which sets bazaros.purge_mode
-- for its own transaction so a whole tenant can be erased on request.
create or replace function app_private.forbid_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('bazaros.purge_mode', true), '') = 'on' and tg_op = 'DELETE' then
    return old;
  end if;
  raise exception 'immutable_ledger: % on %.% is not allowed; append a reversing row instead',
    tg_op, tg_table_schema, tg_table_name
    using errcode = 'P0001';
end $$;

-- =============================================================================
-- Tenancy & auth
-- =============================================================================
create table public.businesses (
  id                        uuid primary key default gen_random_uuid(),
  name                      text not null check (length(trim(name)) between 1 and 120),
  name_bn                   text,
  business_type             public.business_type not null,
  currency                  char(3) not null default 'BDT' check (currency = 'BDT'),
  default_locale            text not null default 'bn' check (default_locale in ('bn', 'en')),
  timezone                  text not null default 'Asia/Dhaka',
  phone                     text,
  email                     text,
  address                   text,
  logo_url                  text,
  -- retail settings
  allow_negative_stock      boolean not null default true,   -- offline sales must never be rejected at sync
  cod_inside_dhaka_charge   numeric(14,2) not null default 60  check (cod_inside_dhaka_charge  >= 0),
  cod_outside_dhaka_charge  numeric(14,2) not null default 120 check (cod_outside_dhaka_charge >= 0),
  receipt_footer            text,
  created_by                uuid references auth.users(id) on delete set null,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now()
);
create trigger businesses_touch before update on public.businesses
  for each row execute function app_private.touch_updated_at();

create table public.branches (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 120),
  name_bn     text,
  code        text not null default 'MAIN' check (code ~ '^[A-Z0-9-]{1,12}$'), -- prefix for offline receipt numbers
  address     text,
  phone       text,
  is_default  boolean not null default false,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, code)
);
create unique index branches_one_default on public.branches (business_id) where is_default;
create trigger branches_touch before update on public.branches
  for each row execute function app_private.touch_updated_at();

create table public.business_members (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  role        public.member_role not null,
  branch_id   uuid,                              -- null = every branch
  display_name text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (business_id, user_id),
  foreign key (branch_id, business_id) references public.branches (id, business_id) on delete set null (branch_id)
);
create index business_members_user on public.business_members (user_id) where is_active;
create trigger business_members_touch before update on public.business_members
  for each row execute function app_private.touch_updated_at();

-- A business must always keep at least one active owner.
create or replace function app_private.keep_one_owner()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_business uuid := old.business_id;
begin
  if coalesce(current_setting('bazaros.purge_mode', true), '') = 'on' then
    return coalesce(new, old);
  end if;
  if old.role = 'owner' and old.is_active
     and (tg_op = 'DELETE' or new.role <> 'owner' or not new.is_active) then
    if not exists (
      select 1 from public.business_members m
      where m.business_id = v_business and m.role = 'owner' and m.is_active and m.id <> old.id
    ) then
      raise exception 'last_owner: a business must keep at least one active owner' using errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger business_members_keep_owner before update or delete on public.business_members
  for each row execute function app_private.keep_one_owner();

create table public.subscriptions (
  id                    uuid primary key default gen_random_uuid(),
  business_id           uuid not null references public.businesses(id) on delete cascade,
  plan                  public.subscription_plan not null default 'free',
  status                public.subscription_status not null default 'trialing',
  provider              public.billing_provider,
  provider_customer_ref text,
  provider_payment_ref  text,
  amount                numeric(14,2) not null default 0 check (amount >= 0),
  trial_ends_at         timestamptz,
  current_period_start  timestamptz,
  current_period_end    timestamptz,
  canceled_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (business_id)                                 -- one live subscription row per business
);
create trigger subscriptions_touch before update on public.subscriptions
  for each row execute function app_private.touch_updated_at();

-- Per-tenant counters for human-readable numbers (S-000001, INV-000001).
create table public.document_counters (
  business_id uuid not null references public.businesses(id) on delete cascade,
  doc_type    text not null check (doc_type in ('sale', 'invoice', 'expense')),
  next_value  bigint not null default 1 check (next_value > 0),
  primary key (business_id, doc_type)
);

-- Results of idempotent RPC calls (keyed by the client's p_client_ref).
create table public.rpc_idempotency (
  business_id uuid not null references public.businesses(id) on delete cascade,
  client_ref  uuid not null,
  rpc_name    text not null,
  result      jsonb,
  created_at  timestamptz not null default now(),
  primary key (business_id, client_ref)
);

-- =============================================================================
-- Accounts & cash flow
-- =============================================================================
create table public.accounts (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid,
  name           text not null check (length(trim(name)) between 1 and 80),
  name_bn        text,
  account_type   public.account_type not null,
  account_number text,                    -- bKash/Nagad wallet number or bank account number
  bank_name      text,
  is_default     boolean not null default false,   -- default account for this type in POS
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, name),
  foreign key (branch_id, business_id) references public.branches (id, business_id) on delete set null (branch_id)
);
create unique index accounts_one_default_per_type on public.accounts (business_id, account_type) where is_default;
create trigger accounts_touch before update on public.accounts
  for each row execute function app_private.touch_updated_at();

-- Shift closing (ক্যাশ মিলানো).
create table public.register_sessions (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid not null,
  account_id     uuid not null,                    -- the cash_drawer account being counted
  status         public.register_status not null default 'open',
  opened_by      uuid not null,
  opened_at      timestamptz not null default now(),
  opening_float  numeric(14,2) not null check (opening_float >= 0),
  closed_by      uuid,
  closed_at      timestamptz,
  expected_cash  numeric(14,2),                    -- opening_float + this session's cash_ledger net
  counted_cash   numeric(14,2) check (counted_cash >= 0),
  variance       numeric(14,2) generated always as (counted_cash - expected_cash) stored,
  closing_note   text,
  created_at     timestamptz not null default now(),
  unique (id, business_id),
  foreign key (branch_id, business_id)  references public.branches (id, business_id),
  foreign key (account_id, business_id) references public.accounts (id, business_id),
  check (
    (status = 'open'   and closed_at is null and counted_cash is null and expected_cash is null)
 or (status = 'closed' and closed_at is not null and counted_cash is not null and expected_cash is not null)
  )
);
create unique index register_sessions_one_open_per_drawer
  on public.register_sessions (account_id) where status = 'open';

-- =============================================================================
-- Contacts
-- =============================================================================
create table public.contacts (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  contact_type public.contact_type not null,
  name         text not null check (length(trim(name)) between 1 and 120),
  name_bn      text,
  phone        text check (phone is null or phone ~ '^\+?[0-9]{6,15}$'),
  email        text,
  address      text,
  company      text,
  credit_limit numeric(14,2) check (credit_limit is null or credit_limit >= 0),
  notes        text,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, business_id)
);
create unique index contacts_phone_unique on public.contacts (business_id, contact_type, phone) where phone is not null;
create index contacts_name on public.contacts (business_id, contact_type, name);
create trigger contacts_touch before update on public.contacts
  for each row execute function app_private.touch_updated_at();

-- =============================================================================
-- Catalog & stock
-- =============================================================================
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  parent_id   uuid,
  name        text not null check (length(trim(name)) between 1 and 80),
  name_bn     text,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, name),
  foreign key (parent_id, business_id) references public.categories (id, business_id) on delete set null (parent_id)
);
create trigger categories_touch before update on public.categories
  for each row execute function app_private.touch_updated_at();

create table public.products (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid,
  name        text not null check (length(trim(name)) between 1 and 160),
  name_bn     text,
  description text,
  unit        text not null default 'pcs' check (unit in ('pcs', 'kg', 'g', 'litre', 'ml', 'dozen', 'box', 'pack', 'metre', 'hour', 'service')),
  track_stock boolean not null default true,      -- false for services / made-to-order lines
  image_url   text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, business_id),
  foreign key (category_id, business_id) references public.categories (id, business_id) on delete set null (category_id)
);
create index products_name on public.products (business_id, name);
create trigger products_touch before update on public.products
  for each row execute function app_private.touch_updated_at();

-- Every product has at least one variant; price, SKU and barcode live here.
create table public.product_variants (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  product_id    uuid not null,
  name          text not null default 'Default',   -- e.g. "Red / XL", "1 kg"
  name_bn       text,
  sku           text not null check (length(trim(sku)) between 1 and 64),
  barcode       text check (barcode is null or length(barcode) between 4 and 64),
  cost_price    numeric(14,2) not null default 0 check (cost_price >= 0),
  sale_price    numeric(14,2) not null check (sale_price >= 0),
  low_stock_threshold numeric(14,3) not null default 0 check (low_stock_threshold >= 0),
  attributes    jsonb not null default '{}'::jsonb,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, sku),
  foreign key (product_id, business_id) references public.products (id, business_id) on delete cascade
);
create unique index product_variants_barcode on public.product_variants (business_id, barcode) where barcode is not null;
create index product_variants_product on public.product_variants (product_id);
create trigger product_variants_touch before update on public.product_variants
  for each row execute function app_private.touch_updated_at();

-- =============================================================================
-- POS & invoicing
-- =============================================================================
create table public.sales (
  id                  uuid primary key default gen_random_uuid(),
  business_id         uuid not null references public.businesses(id) on delete cascade,
  branch_id           uuid not null,
  register_session_id uuid,
  client_sale_id      uuid not null,               -- generated in the browser POS (UUIDv4), also for offline (Dexie) sales
  receipt_no          text not null,               -- e.g. MAIN-T1-000042 (POS terminal prefix) or S-000042 (server)
  contact_id          uuid,
  status              public.sale_status not null default 'completed',
  sold_at             timestamptz not null,        -- POS clock at checkout (offline sales sync later)
  business_date       date not null,               -- sold_at in the business timezone
  subtotal            numeric(14,2) not null check (subtotal >= 0),
  discount_total      numeric(14,2) not null default 0 check (discount_total >= 0),
  delivery_charge     numeric(14,2) not null default 0 check (delivery_charge >= 0),
  total               numeric(14,2) not null check (total >= 0),
  amount_tendered     numeric(14,2) check (amount_tendered >= 0),   -- for the receipt (cash given)
  change_due          numeric(14,2) check (change_due >= 0),        -- ফেরত
  notes               text,
  created_by          uuid,
  synced_at           timestamptz not null default now(),
  voided_at           timestamptz,
  voided_by           uuid,
  void_reason         text,
  unique (id, business_id),
  constraint sales_client_sale_id_unique unique (business_id, client_sale_id),   -- idempotent sync
  unique (business_id, receipt_no),
  foreign key (branch_id, business_id)           references public.branches (id, business_id),
  foreign key (register_session_id, business_id) references public.register_sessions (id, business_id) on delete set null (register_session_id),
  foreign key (contact_id, business_id)          references public.contacts (id, business_id),
  check (total = subtotal - discount_total + delivery_charge),
  check (discount_total <= subtotal),
  check ((status = 'voided') = (voided_at is not null))
);
create index sales_business_date on public.sales (business_id, business_date desc);
create index sales_contact on public.sales (contact_id) where contact_id is not null;

create table public.sale_items (
  id            uuid primary key default gen_random_uuid(),
  business_id   uuid not null references public.businesses(id) on delete cascade,
  sale_id       uuid not null,
  variant_id    uuid not null,
  line_no       int not null check (line_no > 0),
  item_name     text not null,                      -- snapshot for receipts
  item_name_bn  text,
  quantity      numeric(14,3) not null check (quantity > 0),
  unit_price    numeric(14,2) not null check (unit_price >= 0),
  list_price    numeric(14,2) not null check (list_price >= 0),   -- variant sale_price at checkout
  cost_price    numeric(14,2) not null check (cost_price >= 0),   -- snapshot for COGS
  discount      numeric(14,2) not null default 0 check (discount >= 0),
  line_total    numeric(14,2) not null check (line_total >= 0),
  unique (id, business_id),
  unique (sale_id, line_no),
  foreign key (sale_id, business_id)    references public.sales (id, business_id) on delete cascade,
  foreign key (variant_id, business_id) references public.product_variants (id, business_id),
  check (line_total = round(quantity * unit_price, 2) - discount)
);
create index sale_items_variant on public.sale_items (variant_id);

create table public.sale_payments (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  sale_id     uuid not null,
  method      public.payment_method not null,
  account_id  uuid,                                 -- null only for 'due'
  amount      numeric(14,2) not null check (amount > 0),
  reference   text,                                 -- bKash/Nagad TrxID, bank ref
  foreign key (sale_id, business_id)    references public.sales (id, business_id) on delete cascade,
  foreign key (account_id, business_id) references public.accounts (id, business_id),
  check ((method = 'due') = (account_id is null))
);
create index sale_payments_sale on public.sale_payments (sale_id);

create table public.invoices (
  id             uuid primary key default gen_random_uuid(),
  business_id    uuid not null references public.businesses(id) on delete cascade,
  branch_id      uuid,
  contact_id     uuid not null,
  invoice_no     text not null,
  status         public.invoice_status not null default 'issued',
  issue_date     date not null,
  due_date       date,
  subtotal       numeric(14,2) not null check (subtotal >= 0),
  discount_total numeric(14,2) not null default 0 check (discount_total >= 0),
  tax_total      numeric(14,2) not null default 0 check (tax_total >= 0),   -- VAT
  total          numeric(14,2) not null check (total >= 0),
  notes          text,
  terms          text,
  created_by     uuid,
  created_at     timestamptz not null default now(),
  voided_at      timestamptz,
  voided_by      uuid,
  void_reason    text,
  unique (id, business_id),
  unique (business_id, invoice_no),
  foreign key (branch_id, business_id)  references public.branches (id, business_id) on delete set null (branch_id),
  foreign key (contact_id, business_id) references public.contacts (id, business_id),
  check (total = subtotal - discount_total + tax_total),
  check (discount_total <= subtotal),
  check (due_date is null or due_date >= issue_date)
);
create index invoices_contact on public.invoices (contact_id);

create table public.invoice_items (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  invoice_id   uuid not null,
  line_no      int not null check (line_no > 0),
  variant_id   uuid,                                -- optional product line (retail wholesale)
  description  text not null,
  quantity     numeric(14,3) not null check (quantity > 0),
  unit_price   numeric(14,2) not null check (unit_price >= 0),
  cost_price   numeric(14,2) not null default 0 check (cost_price >= 0),
  line_total   numeric(14,2) not null check (line_total >= 0),
  unique (invoice_id, line_no),
  foreign key (invoice_id, business_id) references public.invoices (id, business_id) on delete cascade,
  foreign key (variant_id, business_id) references public.product_variants (id, business_id),
  check (line_total = round(quantity * unit_price, 2))
);

create table public.cod_shipments (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses(id) on delete cascade,
  sale_id         uuid not null,
  courier_name    text not null,                    -- Pathao, Steadfast, RedX, Sundarban …
  tracking_code   text,
  delivery_zone   public.delivery_zone not null,
  recipient_name  text,
  recipient_phone text,
  recipient_address text,
  cod_amount      numeric(14,2) not null check (cod_amount >= 0),   -- courier must collect this
  courier_fee     numeric(14,2) check (courier_fee >= 0),           -- known at settlement
  status          public.cod_status not null default 'pending',
  dispatched_at   timestamptz,
  delivered_at    timestamptz,
  returned_at     timestamptz,
  settled_at      timestamptz,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (id, business_id),
  unique (sale_id),
  foreign key (sale_id, business_id) references public.sales (id, business_id) on delete cascade
);
create index cod_shipments_status on public.cod_shipments (business_id, status);
create trigger cod_shipments_touch before update on public.cod_shipments
  for each row execute function app_private.touch_updated_at();

-- =============================================================================
-- Expenses
-- =============================================================================
create table public.expense_categories (
  id          uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name        text not null check (length(trim(name)) between 1 and 80),
  name_bn     text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, name)
);

create table public.expenses (
  id           uuid primary key default gen_random_uuid(),
  business_id  uuid not null references public.businesses(id) on delete cascade,
  branch_id    uuid,
  category_id  uuid not null,
  account_id   uuid not null,
  contact_id   uuid,                               -- optional payee
  expense_no   text not null,
  amount       numeric(14,2) not null check (amount > 0),
  expense_date date not null,
  description  text,
  receipt_url  text,
  status       public.expense_status not null default 'recorded',
  created_by   uuid,
  created_at   timestamptz not null default now(),
  unique (id, business_id),
  unique (business_id, expense_no),
  foreign key (branch_id, business_id)   references public.branches (id, business_id) on delete set null (branch_id),
  foreign key (category_id, business_id) references public.expense_categories (id, business_id),
  foreign key (account_id, business_id)  references public.accounts (id, business_id),
  foreign key (contact_id, business_id)  references public.contacts (id, business_id)
);
create index expenses_business_date on public.expenses (business_id, expense_date desc);

-- =============================================================================
-- Ledgers (append-only)
-- =============================================================================
create table public.cash_ledger (
  id                  bigint generated always as identity primary key,
  business_id         uuid not null references public.businesses(id) on delete cascade,
  account_id          uuid not null,
  entry_type          public.ledger_entry_type not null,
  amount              numeric(14,2) not null check (amount <> 0),   -- + inflow, − outflow
  occurred_at         timestamptz not null default now(),
  entry_date          date not null,                                -- occurred_at in the business timezone
  register_session_id uuid,
  sale_id             uuid,
  invoice_id          uuid,
  expense_id          uuid,
  contact_id          uuid,
  cod_shipment_id     uuid,
  transfer_group_id   uuid,                                         -- links transfer_out / transfer_in
  memo                text,
  created_by          uuid,
  created_at          timestamptz not null default now(),
  foreign key (account_id, business_id)          references public.accounts (id, business_id),
  foreign key (register_session_id, business_id) references public.register_sessions (id, business_id),
  foreign key (sale_id, business_id)             references public.sales (id, business_id),
  foreign key (invoice_id, business_id)          references public.invoices (id, business_id),
  foreign key (expense_id, business_id)          references public.expenses (id, business_id),
  foreign key (contact_id, business_id)          references public.contacts (id, business_id),
  foreign key (cod_shipment_id, business_id)     references public.cod_shipments (id, business_id),
  -- signs follow the entry type
  check (case entry_type
    when 'sale'             then amount > 0
    when 'due_collection'   then amount > 0
    when 'transfer_in'      then amount > 0
    when 'cod_settlement'   then amount > 0
    when 'owner_capital'    then amount > 0
    when 'opening_balance'  then amount > 0
    when 'sale_void'        then amount < 0
    when 'expense'          then amount < 0
    when 'supplier_payment' then amount < 0
    when 'transfer_out'     then amount < 0
    when 'owner_drawing'    then amount < 0
    else true end),
  check (entry_type not in ('transfer_in', 'transfer_out') or transfer_group_id is not null)
);
create index cash_ledger_account on public.cash_ledger (account_id, occurred_at);
create index cash_ledger_business_date on public.cash_ledger (business_id, entry_date);
create index cash_ledger_session on public.cash_ledger (register_session_id) where register_session_id is not null;
create index cash_ledger_contact on public.cash_ledger (contact_id) where contact_id is not null;
create index cash_ledger_sale on public.cash_ledger (sale_id) where sale_id is not null;
create index cash_ledger_invoice on public.cash_ledger (invoice_id) where invoice_id is not null;
create trigger cash_ledger_append_only before update or delete on public.cash_ledger
  for each row execute function app_private.forbid_mutation();
create trigger cash_ledger_no_truncate before truncate on public.cash_ledger
  for each statement execute function app_private.forbid_mutation();

create table public.stock_movements (
  id            bigint generated always as identity primary key,
  business_id   uuid not null references public.businesses(id) on delete cascade,
  branch_id     uuid not null,
  variant_id    uuid not null,
  movement_type public.stock_movement_type not null,
  quantity      numeric(14,3) not null check (quantity <> 0),   -- + in, − out
  unit_cost     numeric(14,2) not null default 0 check (unit_cost >= 0),
  occurred_at   timestamptz not null default now(),
  business_date date not null,
  sale_id       uuid,
  sale_item_id  uuid,
  invoice_id    uuid,
  contact_id    uuid,                                          -- supplier for purchases
  reason        text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  foreign key (branch_id, business_id)    references public.branches (id, business_id),
  foreign key (variant_id, business_id)   references public.product_variants (id, business_id),
  foreign key (sale_id, business_id)      references public.sales (id, business_id),
  foreign key (sale_item_id, business_id) references public.sale_items (id, business_id),
  foreign key (invoice_id, business_id)   references public.invoices (id, business_id),
  foreign key (contact_id, business_id)   references public.contacts (id, business_id),
  check (case movement_type
    when 'opening'         then quantity > 0
    when 'purchase'        then quantity > 0
    when 'sale_return'     then quantity > 0
    when 'sale_void'       then quantity > 0
    when 'sale'            then quantity < 0
    when 'invoice_sale'    then quantity < 0
    when 'purchase_return' then quantity < 0
    when 'damage'          then quantity < 0
    else true end)
);
create index stock_movements_variant on public.stock_movements (variant_id, branch_id);
create index stock_movements_business_date on public.stock_movements (business_id, business_date);
create index stock_movements_sale on public.stock_movements (sale_id) where sale_id is not null;
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function app_private.forbid_mutation();
create trigger stock_movements_no_truncate before truncate on public.stock_movements
  for each statement execute function app_private.forbid_mutation();

-- =============================================================================
-- Audit (append-only)
-- =============================================================================
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  business_id uuid not null references public.businesses(id) on delete cascade,
  actor_id    uuid,
  action      text not null,       -- sale.voided, sale.price_override, expense.backdated, stock.adjusted, …
  entity_type text not null,
  entity_id   text,
  old_data    jsonb,
  new_data    jsonb,
  reason      text,
  created_at  timestamptz not null default now()
);
create index audit_logs_business on public.audit_logs (business_id, created_at desc);
create index audit_logs_entity on public.audit_logs (entity_type, entity_id);
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function app_private.forbid_mutation();
create trigger audit_logs_no_truncate before truncate on public.audit_logs
  for each statement execute function app_private.forbid_mutation();
