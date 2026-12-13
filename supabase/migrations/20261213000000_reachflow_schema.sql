-- =====================================================================
-- ReachFlow: schema, Row Level Security and wallet RPCs
--
-- Every object is prefixed `reachflow_` so it can live in the shared
-- Rupantorsoft Supabase project next to other products.
--
-- Security model
--   * The browser (anon / authenticated roles) can only READ its own rows,
--     and only the columns granted below. Provider service IDs, wholesale
--     USD rates, provider order IDs and raw provider errors are never
--     granted to client roles.
--   * Every write (orders, wallet, catalog, settings) happens in Edge
--     Functions using the service_role key, through the security-definer
--     functions at the bottom of this file.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public.reachflow_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Admins and settings
-- ---------------------------------------------------------------------

create table public.reachflow_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.reachflow_admins is
  'Users allowed to use the ReachFlow admin endpoints. Add rows from the SQL editor.';

-- True when the signed-in user is a ReachFlow admin (used by the admin page).
create or replace function public.reachflow_is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.reachflow_admins a where a.user_id = auth.uid());
$$;

-- Single-row settings table (id is always true).
create table public.reachflow_settings (
  id                       boolean primary key default true check (id),
  usd_to_bdt               numeric(10, 4) not null default 125 check (usd_to_bdt > 0),
  markup_pct               numeric(6, 2)  not null default 60  check (markup_pct >= 0),
  -- Minimum acceptable margin. When a wholesale price rise pushes a service
  -- below this, sync-services applies `margin_policy`.
  min_margin_pct           numeric(6, 2)  not null default 20  check (min_margin_pct >= 0),
  margin_policy            text           not null default 'reprice' check (margin_policy in ('reprice', 'pause')),
  low_balance_usd          numeric(10, 2) not null default 20  check (low_balance_usd >= 0),
  updated_at               timestamptz    not null default now()
);

insert into public.reachflow_settings (id) values (true);

create trigger reachflow_settings_touch
  before update on public.reachflow_settings
  for each row execute function public.reachflow_touch_updated_at();

-- ---------------------------------------------------------------------
-- Service catalog
-- ---------------------------------------------------------------------

create table public.reachflow_services (
  id                   uuid primary key default gen_random_uuid(),
  provider_service_id  integer not null unique,
  -- Raw provider data, admin only (never granted to client roles).
  provider_name        text,
  provider_category    text,
  provider_type        text,
  -- Curated, customer-facing fields.
  display_name         text not null,
  description          text,
  platform             text not null check (platform in ('facebook', 'instagram', 'tiktok', 'youtube', 'x', 'telegram')),
  category_label       text not null,
  service_type         text not null default 'Default' check (service_type in ('Default', 'Custom Comments')),
  provider_rate_usd    numeric(10, 5) not null check (provider_rate_usd >= 0),
  sell_rate_bdt        numeric(10, 2) not null check (sell_rate_bdt >= 0),
  min_qty              integer not null check (min_qty > 0),
  max_qty              integer not null check (max_qty >= min_qty),
  supports_dripfeed    boolean not null default false,
  supports_refill      boolean not null default false,
  is_active            boolean not null default false,
  sort_order           integer not null default 100,
  -- true when sync-services paused the service to protect the margin.
  paused_for_margin    boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create index reachflow_services_active_platform_idx
  on public.reachflow_services (platform, sort_order)
  where is_active;

create trigger reachflow_services_touch
  before update on public.reachflow_services
  for each row execute function public.reachflow_touch_updated_at();

-- ---------------------------------------------------------------------
-- Wallets and ledger
-- ---------------------------------------------------------------------

create table public.reachflow_wallets (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  balance_bdt  numeric(12, 2) not null default 0 check (balance_bdt >= 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create trigger reachflow_wallets_touch
  before update on public.reachflow_wallets
  for each row execute function public.reachflow_touch_updated_at();

create table public.reachflow_wallet_transactions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users (id) on delete cascade,
  type             text not null check (type in ('topup', 'order_debit', 'order_refund', 'partial_refund', 'admin_adjustment')),
  -- Signed: debits are negative, credits positive.
  amount_bdt       numeric(12, 2) not null check (amount_bdt <> 0),
  balance_after    numeric(12, 2) not null check (balance_after >= 0),
  reference_id     uuid,
  -- `<type>:<reference_id>`; makes every debit / refund / top-up apply at most once.
  idempotency_key  text not null unique,
  note             text,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now()
);

create index reachflow_wallet_tx_user_idx
  on public.reachflow_wallet_transactions (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------

create table public.reachflow_orders (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  service_id           uuid not null references public.reachflow_services (id),
  provider_order_id    bigint unique,
  target_url           text not null check (char_length(target_url) between 8 and 2048),
  -- Per-run quantity (what the customer typed).
  quantity             integer not null check (quantity > 0),
  -- quantity * drip_runs; used for pricing and partial refunds.
  total_quantity       integer not null check (total_quantity >= quantity),
  comments_payload     text,
  drip_runs            integer check (drip_runs is null or drip_runs > 1),
  drip_interval_mins   integer check (drip_interval_mins is null or drip_interval_mins >= 5),
  sell_total_bdt       numeric(12, 2) not null check (sell_total_bdt > 0),
  refunded_bdt         numeric(12, 2) not null default 0 check (refunded_bdt >= 0 and refunded_bdt <= sell_total_bdt),
  provider_charge_usd  numeric(12, 5),
  provider_error       text,
  start_count          integer,
  remains              integer,
  status               text not null default 'Pending'
                         check (status in ('Pending', 'Processing', 'In progress', 'Partial', 'Completed', 'Canceled', 'Failed')),
  refill_id            bigint,
  refill_status        text,
  refill_requested_at  timestamptz,
  last_synced_at       timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check ((drip_runs is null) = (drip_interval_mins is null))
);

create index reachflow_orders_user_idx
  on public.reachflow_orders (user_id, created_at desc);

-- Only active orders are polled by the status sync job.
create index reachflow_orders_active_provider_idx
  on public.reachflow_orders (provider_order_id)
  where status in ('Pending', 'In progress', 'Processing') and provider_order_id is not null;

create trigger reachflow_orders_touch
  before update on public.reachflow_orders
  for each row execute function public.reachflow_touch_updated_at();

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------

alter table public.reachflow_admins              enable row level security;
alter table public.reachflow_settings            enable row level security;
alter table public.reachflow_services            enable row level security;
alter table public.reachflow_wallets             enable row level security;
alter table public.reachflow_wallet_transactions enable row level security;
alter table public.reachflow_orders              enable row level security;

-- Start from nothing, then grant exactly what the browser may read.
revoke all on public.reachflow_admins,
              public.reachflow_settings,
              public.reachflow_services,
              public.reachflow_wallets,
              public.reachflow_wallet_transactions,
              public.reachflow_orders
  from anon, authenticated;

-- Admins: a user may check whether they are an admin.
grant select on public.reachflow_admins to authenticated;
create policy "reachflow_admins: read own row"
  on public.reachflow_admins for select to authenticated
  using (user_id = (select auth.uid()));

-- Settings: only the exchange rate is public (the landing page shows BDT prices).
grant select (usd_to_bdt, updated_at) on public.reachflow_settings to anon, authenticated;
create policy "reachflow_settings: public read"
  on public.reachflow_settings for select to anon, authenticated
  using (true);

-- Services: active services, curated columns only.
grant select (id, display_name, description, platform, category_label, service_type,
              sell_rate_bdt, min_qty, max_qty, supports_dripfeed, supports_refill,
              is_active, sort_order)
  on public.reachflow_services to anon, authenticated;
create policy "reachflow_services: read active"
  on public.reachflow_services for select to anon, authenticated
  using (is_active);

-- Wallets: own wallet only.
grant select (user_id, balance_bdt, updated_at) on public.reachflow_wallets to authenticated;
create policy "reachflow_wallets: read own"
  on public.reachflow_wallets for select to authenticated
  using (user_id = (select auth.uid()));

-- Ledger: own transactions only.
grant select (id, type, amount_bdt, balance_after, reference_id, note, created_at)
  on public.reachflow_wallet_transactions to authenticated;
create policy "reachflow_wallet_transactions: read own"
  on public.reachflow_wallet_transactions for select to authenticated
  using (user_id = (select auth.uid()));

-- Orders: own orders, without provider IDs, provider cost or raw errors.
grant select (id, service_id, target_url, quantity, total_quantity, comments_payload,
              drip_runs, drip_interval_mins, sell_total_bdt, refunded_bdt, start_count,
              remains, status, refill_status, refill_requested_at, created_at, updated_at)
  on public.reachflow_orders to authenticated;
create policy "reachflow_orders: read own"
  on public.reachflow_orders for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Wallet RPCs (service_role only)
-- ---------------------------------------------------------------------

-- Atomic check + debit + ledger insert. Raises `insufficient_funds` when the
-- balance is too low; the conditional UPDATE takes the row lock, so two
-- concurrent debits can never take the balance below zero.
create or replace function public.reachflow_debit_wallet(
  p_user_id  uuid,
  p_amount   numeric,
  p_order_id uuid
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance numeric(12, 2);
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;

  insert into public.reachflow_wallets (user_id) values (p_user_id)
    on conflict (user_id) do nothing;

  update public.reachflow_wallets
     set balance_bdt = balance_bdt - p_amount
   where user_id = p_user_id
     and balance_bdt >= p_amount
  returning balance_bdt into v_balance;

  if not found then
    raise exception 'insufficient_funds' using errcode = 'P0001';
  end if;

  -- Unique idempotency key: a second debit for the same order fails and
  -- rolls back the balance change above.
  insert into public.reachflow_wallet_transactions
    (user_id, type, amount_bdt, balance_after, reference_id, idempotency_key, note)
  values
    (p_user_id, 'order_debit', -p_amount, v_balance, p_order_id, 'order_debit:' || p_order_id, 'Order placed');

  return v_balance;
end;
$$;

-- Idempotent credit (top-up, refund, admin adjustment). Returns true when the
-- credit was applied, false when `<type>:<reference_id>` was already applied.
create or replace function public.reachflow_credit_wallet(
  p_user_id      uuid,
  p_amount       numeric,
  p_type         text,
  p_reference_id uuid,
  p_note         text default null,
  p_metadata     jsonb default '{}'::jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key     text := p_type || ':' || p_reference_id;
  v_balance numeric(12, 2);
begin
  if p_type not in ('topup', 'order_refund', 'partial_refund', 'admin_adjustment') then
    raise exception 'invalid_credit_type: %', p_type using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_reference_id is null then
    raise exception 'reference_required' using errcode = '22023';
  end if;

  insert into public.reachflow_wallets (user_id) values (p_user_id)
    on conflict (user_id) do nothing;

  -- Serialise credits per user; after the lock we see any committed duplicate.
  perform 1 from public.reachflow_wallets where user_id = p_user_id for update;

  if exists (select 1 from public.reachflow_wallet_transactions where idempotency_key = v_key) then
    return false;
  end if;

  update public.reachflow_wallets
     set balance_bdt = balance_bdt + p_amount
   where user_id = p_user_id
  returning balance_bdt into v_balance;

  insert into public.reachflow_wallet_transactions
    (user_id, type, amount_bdt, balance_after, reference_id, idempotency_key, note, metadata)
  values
    (p_user_id, p_type, p_amount, v_balance, p_reference_id, v_key, p_note, coalesce(p_metadata, '{}'::jsonb));

  return true;
end;
$$;

-- Creates a Pending order and debits the wallet in one transaction.
-- Raises `insufficient_funds` (and creates nothing) when the balance is short.
create or replace function public.reachflow_create_order(
  p_user_id            uuid,
  p_service_id         uuid,
  p_target_url         text,
  p_quantity           integer,
  p_total_quantity     integer,
  p_comments           text,
  p_drip_runs          integer,
  p_drip_interval_mins integer,
  p_sell_total_bdt     numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
begin
  insert into public.reachflow_orders
    (user_id, service_id, target_url, quantity, total_quantity, comments_payload,
     drip_runs, drip_interval_mins, sell_total_bdt, status)
  values
    (p_user_id, p_service_id, p_target_url, p_quantity, p_total_quantity, p_comments,
     p_drip_runs, p_drip_interval_mins, p_sell_total_bdt, 'Pending')
  returning id into v_order_id;

  perform public.reachflow_debit_wallet(p_user_id, p_sell_total_bdt, v_order_id);

  return v_order_id;
end;
$$;

-- Refunds part or all of an order, at most once per refund type, capped at
-- what has not been refunded yet. Returns the amount credited (0 if none).
create or replace function public.reachflow_refund_order(
  p_order_id uuid,
  p_amount   numeric,
  p_type     text,
  p_note     text default null
)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order  public.reachflow_orders%rowtype;
  v_amount numeric(12, 2);
begin
  if p_type not in ('order_refund', 'partial_refund') then
    raise exception 'invalid_refund_type: %', p_type using errcode = '22023';
  end if;

  select * into v_order from public.reachflow_orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found' using errcode = 'P0002';
  end if;

  v_amount := round(least(coalesce(p_amount, 0), v_order.sell_total_bdt - v_order.refunded_bdt), 2);
  if v_amount <= 0 then
    return 0;
  end if;

  if not public.reachflow_credit_wallet(
       v_order.user_id, v_amount, p_type, p_order_id, p_note,
       jsonb_build_object('order_id', p_order_id, 'status', v_order.status)) then
    return 0;
  end if;

  update public.reachflow_orders
     set refunded_bdt = refunded_bdt + v_amount
   where id = p_order_id;

  return v_amount;
end;
$$;

revoke all on function public.reachflow_debit_wallet(uuid, numeric, uuid)                                         from public, anon, authenticated;
revoke all on function public.reachflow_credit_wallet(uuid, numeric, text, uuid, text, jsonb)                     from public, anon, authenticated;
revoke all on function public.reachflow_create_order(uuid, uuid, text, integer, integer, text, integer, integer, numeric) from public, anon, authenticated;
revoke all on function public.reachflow_refund_order(uuid, numeric, text, text)                                  from public, anon, authenticated;
revoke all on function public.reachflow_is_admin()                                                               from public, anon;

grant execute on function public.reachflow_debit_wallet(uuid, numeric, uuid)                                         to service_role;
grant execute on function public.reachflow_credit_wallet(uuid, numeric, text, uuid, text, jsonb)                     to service_role;
grant execute on function public.reachflow_create_order(uuid, uuid, text, integer, integer, text, integer, integer, numeric) to service_role;
grant execute on function public.reachflow_refund_order(uuid, numeric, text, text)                                  to service_role;
grant execute on function public.reachflow_is_admin()                                                               to authenticated, service_role;
