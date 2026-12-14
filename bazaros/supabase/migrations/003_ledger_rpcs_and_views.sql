-- =============================================================================
-- BazarOS · 003_ledger_rpcs_and_views.sql
-- Reporting views (security_invoker, so RLS applies) and the transactional RPCs.
-- These RPCs are the only way to write sales, payments, invoices, expenses,
-- cash_ledger, stock_movements and register sessions.
--
-- Conventions:
--   * every RPC is SECURITY DEFINER with search_path = '' (fully qualified names)
--   * each one starts with app_private.require_role(), which checks auth.uid()'s membership and role
--   * errors read '<code>: <detail>' so the app can map <code> to an EN/BN message.
--     Codes: not_authenticated, not_authorized, invalid_input, not_found,
--     invalid_item, invalid_account, payment_mismatch, due_requires_customer,
--     insufficient_stock, overpayment, already_closed, invalid_state
--   * write RPCs that have no natural key take p_client_ref (uuid) for idempotent retries
-- =============================================================================

-- =============================================================================
-- Views
-- =============================================================================

-- Account balances, computed from the ledger.
create view public.v_account_balances with (security_invoker = true) as
select
  a.business_id,
  a.id            as account_id,
  a.branch_id,
  a.name,
  a.name_bn,
  a.account_type,
  a.is_active,
  coalesce(l.balance, 0)::numeric(14,2) as balance,
  coalesce(l.entries, 0)                as entry_count,
  l.last_entry_at
from public.accounts a
left join (
  select account_id, sum(amount) as balance, count(*) as entries, max(occurred_at) as last_entry_at
  from public.cash_ledger
  group by account_id
) l on l.account_id = a.id;

-- Stock on hand per variant and branch, computed from stock_movements.
-- A variant that has never moved shows one row with branch_id null and on_hand 0.
create view public.v_product_stock with (security_invoker = true) as
select
  v.business_id,
  m.branch_id,
  p.id               as product_id,
  v.id               as variant_id,
  p.name             as product_name,
  p.name_bn          as product_name_bn,
  v.name             as variant_name,
  v.sku,
  v.barcode,
  p.unit,
  p.track_stock,
  v.cost_price,
  v.sale_price,
  v.low_stock_threshold,
  coalesce(sum(m.quantity), 0)::numeric(14,3)                         as on_hand,
  round(coalesce(sum(m.quantity), 0) * v.cost_price, 2)::numeric(14,2) as stock_value_at_cost,
  (p.track_stock and coalesce(sum(m.quantity), 0) <= v.low_stock_threshold) as is_low_stock,
  max(m.occurred_at) as last_movement_at
from public.product_variants v
join public.products p on p.id = v.product_id
left join public.stock_movements m on m.variant_id = v.id
group by v.id, p.id, m.branch_id;

-- Daily cash flow per account. Transfers between own accounts are kept apart
-- so business-wide inflow and outflow don't double count.
create view public.v_daily_cash_flow with (security_invoker = true) as
select
  d.business_id,
  d.flow_date,
  d.account_id,
  a.name         as account_name,
  a.account_type,
  d.inflow,
  d.outflow,
  d.transfers_net,
  d.net_change,
  (sum(d.net_change) over (partition by d.account_id order by d.flow_date))::numeric(14,2) as closing_balance
from (
  select
    l.business_id,
    l.entry_date as flow_date,
    l.account_id,
    coalesce(sum(l.amount) filter (where l.amount > 0 and l.entry_type not in ('transfer_in', 'transfer_out')), 0)::numeric(14,2) as inflow,
    coalesce(-sum(l.amount) filter (where l.amount < 0 and l.entry_type not in ('transfer_in', 'transfer_out')), 0)::numeric(14,2) as outflow,
    coalesce(sum(l.amount) filter (where l.entry_type in ('transfer_in', 'transfer_out')), 0)::numeric(14,2) as transfers_net,
    sum(l.amount)::numeric(14,2) as net_change
  from public.cash_ledger l
  group by l.business_id, l.entry_date, l.account_id
) d
join public.accounts a on a.id = d.account_id;

-- Daily profit and loss (accrual basis). The app sums days into months or years.
-- VAT collected on invoices is a liability, so it is not revenue.
create view public.v_profit_and_loss with (security_invoker = true) as
with facts as (
  select s.business_id, s.business_date as d,
         sum(s.subtotal - s.discount_total) as sales_revenue, sum(s.delivery_charge) as delivery_income,
         0::numeric as invoice_revenue, 0::numeric as cogs, 0::numeric as operating_expenses,
         0::numeric as inventory_losses, 0::numeric as courier_fees
  from public.sales s where s.status = 'completed'
  group by 1, 2
  union all
  select s.business_id, s.business_date, 0, 0, 0, sum(round(si.quantity * si.cost_price, 2)), 0, 0, 0
  from public.sale_items si join public.sales s on s.id = si.sale_id
  where s.status = 'completed'
  group by 1, 2
  union all
  select i.business_id, i.issue_date, 0, 0, sum(i.subtotal - i.discount_total), 0, 0, 0, 0
  from public.invoices i where i.status = 'issued'
  group by 1, 2
  union all
  select i.business_id, i.issue_date, 0, 0, 0, sum(round(ii.quantity * ii.cost_price, 2)), 0, 0, 0
  from public.invoice_items ii join public.invoices i on i.id = ii.invoice_id
  where i.status = 'issued' and ii.variant_id is not null
  group by 1, 2
  union all
  select e.business_id, e.expense_date, 0, 0, 0, 0, sum(e.amount), 0, 0
  from public.expenses e where e.status = 'recorded'
  group by 1, 2
  union all
  -- damages and negative adjustments are losses; positive adjustments (found stock) offset them
  select m.business_id, m.business_date, 0, 0, 0, 0, 0, sum(round(-m.quantity * m.unit_cost, 2)), 0
  from public.stock_movements m where m.movement_type in ('damage', 'adjustment')
  group by 1, 2
  union all
  select c.business_id, (c.settled_at at time zone b.timezone)::date, 0, 0, 0, 0, 0, 0, sum(c.courier_fee)
  from public.cod_shipments c join public.businesses b on b.id = c.business_id
  where c.status = 'settled' and c.courier_fee is not null
  group by 1, 2
)
select
  business_id,
  d                                            as period_date,
  sum(sales_revenue)::numeric(14,2)            as sales_revenue,
  sum(delivery_income)::numeric(14,2)          as delivery_income,
  sum(invoice_revenue)::numeric(14,2)          as invoice_revenue,
  sum(sales_revenue + delivery_income + invoice_revenue)::numeric(14,2) as total_revenue,
  sum(cogs)::numeric(14,2)                     as cogs,
  sum(sales_revenue + delivery_income + invoice_revenue - cogs)::numeric(14,2) as gross_profit,
  sum(operating_expenses)::numeric(14,2)       as operating_expenses,
  sum(inventory_losses)::numeric(14,2)         as inventory_losses,
  sum(courier_fees)::numeric(14,2)             as courier_fees,
  sum(sales_revenue + delivery_income + invoice_revenue - cogs
      - operating_expenses - inventory_losses - courier_fees)::numeric(14,2) as net_profit
from facts
group by business_id, d;

-- Customer dues (বাকি খাতা): POS dues plus issued invoices, minus collections.
-- COD dues are owed by the courier, not the customer, so they appear in v_cod_receivables instead.
create view public.v_contact_dues with (security_invoker = true) as
with billed as (
  select s.business_id, s.contact_id, sp.amount
  from public.sales s
  join public.sale_payments sp on sp.sale_id = s.id
  where s.status = 'completed' and sp.method = 'due' and s.contact_id is not null
    and not exists (select 1 from public.cod_shipments c where c.sale_id = s.id)
  union all
  select i.business_id, i.contact_id, i.total
  from public.invoices i where i.status = 'issued'
),
billed_sum as (
  select business_id, contact_id, sum(amount) as amount from billed group by 1, 2
),
collected as (
  select business_id, contact_id, sum(amount) as amount
  from public.cash_ledger
  where entry_type = 'due_collection' and contact_id is not null
  group by 1, 2
)
select
  c.business_id,
  c.id           as contact_id,
  c.name,
  c.name_bn,
  c.phone,
  c.credit_limit,
  coalesce(b.amount, 0)::numeric(14,2)                         as total_billed_due,
  coalesce(k.amount, 0)::numeric(14,2)                         as total_collected,
  (coalesce(b.amount, 0) - coalesce(k.amount, 0))::numeric(14,2) as outstanding
from public.contacts c
left join billed_sum b on b.contact_id = c.id
left join collected  k on k.contact_id = c.id
where c.contact_type = 'customer';

-- Invoice payment status, computed from the ledger.
create view public.v_invoice_balances with (security_invoker = true) as
select
  i.business_id,
  i.id         as invoice_id,
  i.invoice_no,
  i.contact_id,
  i.status,
  i.issue_date,
  i.due_date,
  i.total,
  coalesce(p.paid, 0)::numeric(14,2)           as amount_paid,
  (i.total - coalesce(p.paid, 0))::numeric(14,2) as balance_due,
  case
    when i.status <> 'issued'                    then i.status::text
    when coalesce(p.paid, 0) >= i.total          then 'paid'
    when i.due_date is not null and i.due_date < (now() at time zone b.timezone)::date then 'overdue'
    when coalesce(p.paid, 0) > 0                 then 'partially_paid'
    else 'unpaid'
  end as payment_status
from public.invoices i
join public.businesses b on b.id = i.business_id
left join (
  select invoice_id, sum(amount) as paid
  from public.cash_ledger
  where entry_type = 'due_collection' and invoice_id is not null
  group by invoice_id
) p on p.invoice_id = i.id;

-- Money the couriers still owe us.
create view public.v_cod_receivables with (security_invoker = true) as
select
  c.business_id,
  c.id          as cod_shipment_id,
  c.sale_id,
  s.receipt_no,
  s.business_date,
  c.courier_name,
  c.tracking_code,
  c.delivery_zone,
  c.status,
  c.cod_amount
from public.cod_shipments c
join public.sales s on s.id = c.sale_id
where s.status = 'completed' and c.status in ('pending', 'dispatched', 'delivered');

-- Register sessions with the live expected cash (late-synced offline sales included).
create view public.v_register_sessions with (security_invoker = true) as
select
  r.*,
  (r.opening_float + coalesce((
    select sum(l.amount) from public.cash_ledger l
    where l.register_session_id = r.id and l.entry_type <> 'register_variance'
  ), 0))::numeric(14,2) as expected_cash_live
from public.register_sessions r;

grant select on public.v_account_balances, public.v_product_stock, public.v_daily_cash_flow,
  public.v_profit_and_loss, public.v_contact_dues, public.v_invoice_balances,
  public.v_cod_receivables, public.v_register_sessions to authenticated, service_role;
revoke all on public.v_account_balances, public.v_product_stock, public.v_daily_cash_flow,
  public.v_profit_and_loss, public.v_contact_dues, public.v_invoice_balances,
  public.v_cod_receivables, public.v_register_sessions from anon;

-- =============================================================================
-- Internal helpers (app_private; not callable by clients)
-- =============================================================================

create or replace function app_private.require_role(p_business_id uuid, p_roles public.member_role[])
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated: sign in first' using errcode = '42501';
  end if;
  if p_business_id is null or not exists (
    select 1 from public.business_members m
    where m.business_id = p_business_id and m.user_id = v_uid and m.is_active and m.role = any (p_roles)
  ) then
    raise exception 'not_authorized: your role cannot do this in this business' using errcode = '42501';
  end if;
  return v_uid;
end $$;

create or replace function app_private.local_date(p_business_id uuid, p_ts timestamptz)
returns date language sql stable set search_path = '' as $$
  select (p_ts at time zone b.timezone)::date from public.businesses b where b.id = p_business_id;
$$;

create or replace function app_private.next_doc_no(p_business_id uuid, p_doc_type text, p_prefix text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_n bigint;
begin
  insert into public.document_counters as c (business_id, doc_type, next_value)
  values (p_business_id, p_doc_type, 2)
  on conflict (business_id, doc_type) do update set next_value = c.next_value + 1
  returning c.next_value - 1 into v_n;
  return p_prefix || lpad(v_n::text, 6, '0');
end $$;

create or replace function app_private.audit(
  p_business_id uuid, p_actor uuid, p_action text, p_entity_type text, p_entity_id text,
  p_old jsonb default null, p_new jsonb default null, p_reason text default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_logs (business_id, actor_id, action, entity_type, entity_id, old_data, new_data, reason)
  values (p_business_id, p_actor, p_action, p_entity_type, p_entity_id, p_old, p_new, p_reason);
$$;

-- Returns the stored result if this client_ref was already used (a replay), otherwise claims it and returns null.
create or replace function app_private.idem_begin(p_business_id uuid, p_client_ref uuid, p_rpc text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_rows int;
  v_row public.rpc_idempotency%rowtype;
begin
  if p_client_ref is null then
    return null;
  end if;
  insert into public.rpc_idempotency (business_id, client_ref, rpc_name)
  values (p_business_id, p_client_ref, p_rpc)
  on conflict (business_id, client_ref) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 1 then
    return null;
  end if;
  select * into v_row from public.rpc_idempotency
  where business_id = p_business_id and client_ref = p_client_ref;
  if v_row.rpc_name <> p_rpc or v_row.result is null then
    raise exception 'invalid_input: client_ref % was already used by %', p_client_ref, v_row.rpc_name
      using errcode = '22023';
  end if;
  return v_row.result || jsonb_build_object('replayed', true);
end $$;

create or replace function app_private.idem_finish(p_business_id uuid, p_client_ref uuid, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_client_ref is not null then
    update public.rpc_idempotency set result = p_result
    where business_id = p_business_id and client_ref = p_client_ref;
  end if;
  return p_result || jsonb_build_object('replayed', false);
end $$;

create or replace function app_private.resolve_branch(p_business_id uuid, p_branch_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v_id uuid;
begin
  select b.id into v_id from public.branches b
  where b.business_id = p_business_id and b.is_active
    and (b.id = p_branch_id or (p_branch_id is null and b.is_default));
  if v_id is null then
    raise exception 'not_found: branch' using errcode = '22023';
  end if;
  return v_id;
end $$;

-- Payment method → account. Uses the given account, or the default account of the matching type.
create or replace function app_private.resolve_payment_account(
  p_business_id uuid, p_method public.payment_method, p_account_id uuid)
returns public.accounts language plpgsql stable security definer set search_path = '' as $$
declare
  v_type public.account_type := case p_method
    when 'cash'  then 'cash_drawer'::public.account_type
    when 'bkash' then 'bkash'::public.account_type
    when 'nagad' then 'nagad'::public.account_type
    when 'bank'  then 'bank'::public.account_type
  end;
  v_acc public.accounts%rowtype;
begin
  if v_type is null then
    raise exception 'invalid_input: payment method % has no account', p_method using errcode = '22023';
  end if;
  select * into v_acc from public.accounts a
  where a.business_id = p_business_id and a.is_active and a.account_type = v_type
    and (a.id = p_account_id or (p_account_id is null and a.is_default));
  if not found then
    raise exception 'invalid_account: % payments need an active % account of this business', p_method, v_type using errcode = '22023';
  end if;
  return v_acc;
end $$;

-- The single place that writes cash_ledger rows.
create or replace function app_private.post_ledger(
  p_business_id uuid,
  p_account_id uuid,
  p_entry_type public.ledger_entry_type,
  p_amount numeric,
  p_occurred_at timestamptz,
  p_actor uuid,
  p_memo text default null,
  p_sale_id uuid default null,
  p_invoice_id uuid default null,
  p_expense_id uuid default null,
  p_contact_id uuid default null,
  p_cod_shipment_id uuid default null,
  p_transfer_group_id uuid default null,
  p_register_session_id uuid default null,
  p_entry_date date default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_acc public.accounts%rowtype;
  v_session uuid := p_register_session_id;
  v_id bigint;
begin
  select * into v_acc from public.accounts a where a.id = p_account_id and a.business_id = p_business_id;
  if not found then
    raise exception 'invalid_account: account not found in this business' using errcode = '22023';
  end if;
  if not v_acc.is_active then
    raise exception 'invalid_account: account "%" is inactive', v_acc.name using errcode = '22023';
  end if;
  -- Cash moving through a drawer is part of that drawer's open shift.
  if v_session is null and v_acc.account_type = 'cash_drawer' then
    select r.id into v_session from public.register_sessions r
    where r.account_id = p_account_id and r.status = 'open';
  end if;

  insert into public.cash_ledger (
    business_id, account_id, entry_type, amount, occurred_at, entry_date, register_session_id,
    sale_id, invoice_id, expense_id, contact_id, cod_shipment_id, transfer_group_id, memo, created_by)
  values (
    p_business_id, p_account_id, p_entry_type, round(p_amount, 2), p_occurred_at,
    coalesce(p_entry_date, app_private.local_date(p_business_id, p_occurred_at)), v_session,
    p_sale_id, p_invoice_id, p_expense_id, p_contact_id, p_cod_shipment_id, p_transfer_group_id, p_memo, p_actor)
  returning id into v_id;
  return v_id;
end $$;

-- Refuses to continue if any of the variants would go below zero at the branch, unless the business allows negative stock.
create or replace function app_private.assert_stock_not_negative(p_business_id uuid, p_branch_id uuid, p_variant_ids uuid[])
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_bad jsonb;
begin
  if (select b.allow_negative_stock from public.businesses b where b.id = p_business_id) then
    return;
  end if;
  select jsonb_agg(jsonb_build_object('variant_id', t.variant_id, 'on_hand', t.on_hand)) into v_bad
  from (
    select m.variant_id, sum(m.quantity) as on_hand
    from public.stock_movements m
    where m.business_id = p_business_id and m.branch_id = p_branch_id and m.variant_id = any (p_variant_ids)
    group by m.variant_id
    having sum(m.quantity) < 0
  ) t;
  if v_bad is not null then
    raise exception 'insufficient_stock: %', v_bad::text using errcode = 'P0001';
  end if;
end $$;

-- =============================================================================
-- Workspace RPCs
-- =============================================================================

-- Onboarding: creates the business, makes the caller its owner, and adds the default branch,
-- accounts, expense categories and a 14-day trial in one transaction.
create or replace function public.create_business_workspace(
  p_name text,
  p_business_type public.business_type,
  p_name_bn text default null,
  p_phone text default null,
  p_default_locale text default 'bn')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_biz uuid;
  v_branch uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated: sign in first' using errcode = '42501';
  end if;
  if p_business_type is null then
    raise exception 'invalid_input: business_type is required' using errcode = '22023';
  end if;

  insert into public.businesses (name, name_bn, business_type, phone, default_locale, created_by)
  values (trim(p_name), p_name_bn, p_business_type, p_phone, coalesce(p_default_locale, 'bn'), v_uid)
  returning id into v_biz;

  insert into public.business_members (business_id, user_id, role) values (v_biz, v_uid, 'owner');

  insert into public.branches (business_id, name, name_bn, code, is_default)
  values (v_biz, 'Main Branch', 'প্রধান শাখা', 'MAIN', true)
  returning id into v_branch;

  if p_business_type = 'retail' then
    insert into public.accounts (business_id, branch_id, name, name_bn, account_type, is_default) values
      (v_biz, v_branch, 'Cash Drawer', 'ক্যাশ ড্রয়ার', 'cash_drawer', true),
      (v_biz, null,     'bKash',       'বিকাশ',        'bkash',       true),
      (v_biz, null,     'Nagad',       'নগদ',          'nagad',       true);
  else
    insert into public.accounts (business_id, branch_id, name, name_bn, account_type, is_default) values
      (v_biz, v_branch, 'Office Cash', 'অফিস ক্যাশ',  'cash_drawer', true),
      (v_biz, null,     'Bank',        'ব্যাংক',       'bank',        true),
      (v_biz, null,     'bKash',       'বিকাশ',        'bkash',       true);
  end if;

  insert into public.expense_categories (business_id, name, name_bn) values
    (v_biz, 'Rent',                 'ভাড়া'),
    (v_biz, 'Salaries',             'বেতন'),
    (v_biz, 'Utilities',            'বিদ্যুৎ, গ্যাস ও পানি'),
    (v_biz, 'Internet & Mobile',    'ইন্টারনেট ও মোবাইল'),
    (v_biz, 'Transport',            'যাতায়াত'),
    (v_biz, 'Marketing',            'মার্কেটিং'),
    (v_biz, 'Courier & Delivery',   'কুরিয়ার ও ডেলিভারি'),
    (v_biz, 'Office Supplies',      'অফিস সামগ্রী'),
    (v_biz, 'Snacks & Entertainment','নাস্তা ও আপ্যায়ন'),
    (v_biz, 'Miscellaneous',        'বিবিধ');

  insert into public.subscriptions (business_id, plan, status, trial_ends_at)
  values (v_biz, 'starter', 'trialing', now() + interval '14 days');

  perform app_private.audit(v_biz, v_uid, 'business.created', 'business', v_biz::text, null,
    jsonb_build_object('name', p_name, 'business_type', p_business_type));

  return jsonb_build_object('business_id', v_biz, 'branch_id', v_branch);
end $$;

-- Switches between retail and service mode (owner only, audited). Data is kept; only the UI changes.
create or replace function public.set_business_type(p_business_id uuid, p_business_type public.business_type)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app_private.require_role(p_business_id, '{owner}');
  v_old public.business_type;
begin
  select business_type into v_old from public.businesses where id = p_business_id for update;
  if v_old is distinct from p_business_type then
    update public.businesses set business_type = p_business_type where id = p_business_id;
    perform app_private.audit(p_business_id, v_uid, 'business.mode_changed', 'business', p_business_id::text,
      jsonb_build_object('business_type', v_old), jsonb_build_object('business_type', p_business_type));
  end if;
end $$;

-- =============================================================================
-- POS
-- =============================================================================

-- Creates a POS sale atomically: the sale, its items, stock movements, split
-- payments, ledger rows, an optional COD shipment and audit rows.
-- Idempotent on (business_id, client_sale_id): a replay returns the original sale.
--
-- p_items:    [{"variant_id": uuid, "quantity": 1.5, "unit_price": 120.00?, "discount": 0?}]
-- p_payments: [{"method": "cash|bkash|nagad|bank|due", "amount": 100.00, "account_id": uuid?, "reference": "TrxID"?}]
-- p_cod:      {"delivery_zone": "inside_dhaka|outside_dhaka", "courier_name": "...", "tracking_code"?,
--              "recipient_name"?, "recipient_phone"?, "recipient_address"?}
create or replace function public.create_pos_sale(
  p_business_id uuid,
  p_client_sale_id uuid,
  p_items jsonb,
  p_payments jsonb,
  p_branch_id uuid default null,
  p_contact_id uuid default null,
  p_discount_total numeric default 0,
  p_delivery_charge numeric default null,
  p_sold_at timestamptz default null,
  p_receipt_no text default null,
  p_register_session_id uuid default null,
  p_amount_tendered numeric default null,
  p_notes text default null,
  p_cod jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid       uuid;
  v_biz       public.businesses%rowtype;
  v_existing  public.sales%rowtype;
  v_branch    uuid;
  v_sale_id   uuid;
  v_sold_at   timestamptz := coalesce(p_sold_at, now());
  v_date      date;
  v_count     int;
  v_matched   int;
  v_bad_qty   int;
  v_subtotal  numeric(14,2);
  v_discount  numeric(14,2) := round(coalesce(p_discount_total, 0), 2);
  v_delivery  numeric(14,2);
  v_total     numeric(14,2);
  v_cash      numeric(14,2);
  v_change    numeric(14,2);
  v_paid      numeric(14,2) := 0;
  v_due       numeric(14,2) := 0;
  v_receipt   text;
  v_zone      public.delivery_zone;
  v_pay       record;
  v_acc       public.accounts%rowtype;
  v_variants  uuid[];
  v_overrides jsonb;
begin
  v_uid := app_private.require_role(p_business_id, '{owner,manager,cashier,accountant}');

  if p_client_sale_id is null then
    raise exception 'invalid_input: client_sale_id is required' using errcode = '22023';
  end if;

  -- 1. Idempotent replay (fast path)
  select * into v_existing from public.sales s
  where s.business_id = p_business_id and s.client_sale_id = p_client_sale_id;
  if found then
    return jsonb_build_object('sale_id', v_existing.id, 'receipt_no', v_existing.receipt_no,
      'total', v_existing.total, 'status', v_existing.status, 'replayed', true);
  end if;

  -- 2. Validate the input
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_input: the cart is empty' using errcode = '22023';
  end if;
  if p_payments is null or jsonb_typeof(p_payments) <> 'array' or jsonb_array_length(p_payments) = 0 then
    raise exception 'invalid_input: at least one payment is required' using errcode = '22023';
  end if;
  if v_discount < 0 then
    raise exception 'invalid_input: discount cannot be negative' using errcode = '22023';
  end if;

  select * into v_biz from public.businesses b where b.id = p_business_id;
  v_branch := app_private.resolve_branch(p_business_id, p_branch_id);

  if p_contact_id is not null and not exists (
    select 1 from public.contacts c
    where c.id = p_contact_id and c.business_id = p_business_id and c.contact_type = 'customer') then
    raise exception 'not_found: customer' using errcode = '22023';
  end if;
  if p_register_session_id is not null and not exists (
    select 1 from public.register_sessions r
    where r.id = p_register_session_id and r.business_id = p_business_id and r.branch_id = v_branch) then
    raise exception 'not_found: register session' using errcode = '22023';
  end if;

  if p_cod is not null then
    if v_biz.business_type <> 'retail' then
      raise exception 'invalid_input: COD delivery is a retail feature' using errcode = '22023';
    end if;
    v_zone := (p_cod ->> 'delivery_zone')::public.delivery_zone;
    if v_zone is null then
      raise exception 'invalid_input: cod.delivery_zone is required' using errcode = '22023';
    end if;
  end if;

  -- 3. Lock the variants in id order (stops oversell races and deadlocks), then price the cart
  select array_agg(distinct (e ->> 'variant_id')::uuid) into v_variants
  from jsonb_array_elements(p_items) e;

  perform 1 from public.product_variants v
  where v.business_id = p_business_id and v.id = any (v_variants)
  order by v.id
  for update;

  select count(*),
         count(v.id),
         count(*) filter (where x.qty is null or x.qty <= 0 or coalesce(x.price, 0) < 0 or coalesce(x.disc, 0) < 0),
         coalesce(sum(round(x.qty * coalesce(x.price, v.sale_price), 2) - coalesce(x.disc, 0)), 0)
    into v_count, v_matched, v_bad_qty, v_subtotal
  from (
    select (e ->> 'variant_id')::uuid               as vid,
           ((e ->> 'quantity')::numeric)::numeric(14,3)  as qty,
           ((e ->> 'unit_price')::numeric)::numeric(14,2) as price,
           ((e ->> 'discount')::numeric)::numeric(14,2)   as disc
    from jsonb_array_elements(p_items) e
  ) x
  left join public.product_variants v
    on v.id = x.vid and v.business_id = p_business_id and v.is_active;

  if v_matched <> v_count then
    raise exception 'invalid_item: % cart line(s) are not active products of this business', v_count - v_matched
      using errcode = '22023';
  end if;
  if v_bad_qty > 0 then
    raise exception 'invalid_input: quantities must be > 0 and prices/discounts >= 0' using errcode = '22023';
  end if;

  v_delivery := round(coalesce(p_delivery_charge,
    case v_zone
      when 'inside_dhaka'  then v_biz.cod_inside_dhaka_charge
      when 'outside_dhaka' then v_biz.cod_outside_dhaka_charge
      else 0 end), 2);
  if v_discount > v_subtotal then
    raise exception 'invalid_input: discount % is larger than the subtotal %', v_discount, v_subtotal using errcode = '22023';
  end if;
  v_total := v_subtotal - v_discount + v_delivery;
  v_date  := app_private.local_date(p_business_id, v_sold_at);

  select coalesce(sum((e ->> 'amount')::numeric), 0) into v_cash
  from jsonb_array_elements(p_payments) e where e ->> 'method' = 'cash';
  if p_amount_tendered is not null then
    v_change := round(p_amount_tendered, 2) - v_cash;
    if v_change < 0 then
      raise exception 'invalid_input: cash tendered % is less than cash paid %', p_amount_tendered, v_cash using errcode = '22023';
    end if;
  end if;

  v_receipt := coalesce(nullif(trim(p_receipt_no), ''), app_private.next_doc_no(p_business_id, 'sale', 'S-'));

  -- 4. Sale header (a race with a concurrent replay lands in ON CONFLICT)
  insert into public.sales (
    business_id, branch_id, register_session_id, client_sale_id, receipt_no, contact_id, status,
    sold_at, business_date, subtotal, discount_total, delivery_charge, total,
    amount_tendered, change_due, notes, created_by)
  values (
    p_business_id, v_branch, p_register_session_id, p_client_sale_id, v_receipt, p_contact_id, 'completed',
    v_sold_at, v_date, v_subtotal, v_discount, v_delivery, v_total,
    round(p_amount_tendered, 2), v_change, p_notes, v_uid)
  on conflict on constraint sales_client_sale_id_unique do nothing
  returning id into v_sale_id;

  if v_sale_id is null then
    select * into v_existing from public.sales s
    where s.business_id = p_business_id and s.client_sale_id = p_client_sale_id;
    return jsonb_build_object('sale_id', v_existing.id, 'receipt_no', v_existing.receipt_no,
      'total', v_existing.total, 'status', v_existing.status, 'replayed', true);
  end if;

  -- 5. Line items (with snapshots of name, list price and cost)
  insert into public.sale_items (
    business_id, sale_id, variant_id, line_no, item_name, item_name_bn,
    quantity, unit_price, list_price, cost_price, discount, line_total)
  select p_business_id, v_sale_id, v.id, x.line_no::int,
         p.name || case when v.name <> 'Default' then ' - ' || v.name else '' end,
         coalesce(p.name_bn, p.name) || case when v.name <> 'Default' then ' - ' || coalesce(v.name_bn, v.name) else '' end,
         x.qty, coalesce(x.price, v.sale_price), v.sale_price, v.cost_price, coalesce(x.disc, 0),
         round(x.qty * coalesce(x.price, v.sale_price), 2) - coalesce(x.disc, 0)
  from (
    select (e ->> 'variant_id')::uuid                     as vid,
           ((e ->> 'quantity')::numeric)::numeric(14,3)   as qty,
           ((e ->> 'unit_price')::numeric)::numeric(14,2) as price,
           ((e ->> 'discount')::numeric)::numeric(14,2)   as disc,
           n                                              as line_no
    from jsonb_array_elements(p_items) with ordinality as t(e, n)
  ) x
  join public.product_variants v on v.id = x.vid and v.business_id = p_business_id
  join public.products p on p.id = v.product_id;

  -- 6. Stock out (only for products that track stock)
  insert into public.stock_movements (
    business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
    occurred_at, business_date, sale_id, sale_item_id, contact_id, created_by)
  select p_business_id, v_branch, si.variant_id, 'sale', -si.quantity, si.cost_price,
         v_sold_at, v_date, v_sale_id, si.id, p_contact_id, v_uid
  from public.sale_items si
  join public.product_variants v on v.id = si.variant_id
  join public.products p on p.id = v.product_id
  where si.sale_id = v_sale_id and p.track_stock;

  perform app_private.assert_stock_not_negative(p_business_id, v_branch, v_variants);

  -- 7. Split payments → sale_payments + cash_ledger (due → receivable only)
  for v_pay in
    select (e ->> 'method')::public.payment_method          as method,
           round((e ->> 'amount')::numeric, 2)              as amount,
           nullif(e ->> 'account_id', '')::uuid             as account_id,
           e ->> 'reference'                                as reference
    from jsonb_array_elements(p_payments) e
  loop
    if v_pay.method is null or v_pay.amount is null or v_pay.amount <= 0 then
      raise exception 'invalid_input: every payment needs a method and an amount > 0' using errcode = '22023';
    end if;

    if v_pay.method = 'due' then
      insert into public.sale_payments (business_id, sale_id, method, account_id, amount, reference)
      values (p_business_id, v_sale_id, 'due', null, v_pay.amount, v_pay.reference);
      v_due := v_due + v_pay.amount;
    else
      v_acc := app_private.resolve_payment_account(p_business_id, v_pay.method, v_pay.account_id);
      insert into public.sale_payments (business_id, sale_id, method, account_id, amount, reference)
      values (p_business_id, v_sale_id, v_pay.method, v_acc.id, v_pay.amount, v_pay.reference);
      perform app_private.post_ledger(
        p_business_id         => p_business_id,
        p_account_id          => v_acc.id,
        p_entry_type          => 'sale',
        p_amount              => v_pay.amount,
        p_occurred_at         => v_sold_at,
        p_actor               => v_uid,
        p_memo                => 'Sale ' || v_receipt,
        p_sale_id             => v_sale_id,
        p_contact_id          => p_contact_id,
        p_register_session_id => case when v_acc.account_type = 'cash_drawer' then p_register_session_id end,
        p_entry_date          => v_date);
    end if;
    v_paid := v_paid + v_pay.amount;
  end loop;

  if v_paid <> v_total then
    raise exception 'payment_mismatch: payments total % but the bill is %', v_paid, v_total using errcode = 'P0001';
  end if;
  if v_due > 0 and p_contact_id is null and p_cod is null then
    raise exception 'due_requires_customer: choose a customer for a due (বাকি) sale' using errcode = 'P0001';
  end if;

  -- 8. COD shipment: the courier owes the unpaid part of the bill
  if p_cod is not null then
    insert into public.cod_shipments (
      business_id, sale_id, courier_name, tracking_code, delivery_zone,
      recipient_name, recipient_phone, recipient_address, cod_amount)
    values (
      p_business_id, v_sale_id, coalesce(nullif(p_cod ->> 'courier_name', ''), 'Self delivery'),
      p_cod ->> 'tracking_code', v_zone,
      p_cod ->> 'recipient_name', p_cod ->> 'recipient_phone', p_cod ->> 'recipient_address', v_due);
  end if;

  -- 9. Audit price overrides and discounts
  select jsonb_agg(jsonb_build_object('line_no', si.line_no, 'variant_id', si.variant_id,
           'list_price', si.list_price, 'unit_price', si.unit_price, 'discount', si.discount))
    into v_overrides
  from public.sale_items si
  where si.sale_id = v_sale_id and (si.unit_price <> si.list_price or si.discount > 0);
  if v_overrides is not null or v_discount > 0 then
    perform app_private.audit(p_business_id, v_uid, 'sale.price_override', 'sale', v_sale_id::text, null,
      jsonb_build_object('receipt_no', v_receipt, 'lines', coalesce(v_overrides, '[]'::jsonb), 'bill_discount', v_discount));
  end if;

  return jsonb_build_object('sale_id', v_sale_id, 'receipt_no', v_receipt, 'total', v_total,
    'due', v_due, 'change_due', v_change, 'status', 'completed', 'replayed', false);
end $$;

-- Voids a completed sale: stock goes back, the money paid is reversed out of the
-- same accounts, and an audit row is written. Owners and managers only. Calling it again is harmless.
create or replace function public.void_pos_sale(p_sale_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_uid  uuid;
  v_now  timestamptz := now();
  r      record;
begin
  select * into v_sale from public.sales s where s.id = p_sale_id;
  if not found then
    raise exception 'not_found: sale' using errcode = '22023';
  end if;
  v_uid := app_private.require_role(v_sale.business_id, '{owner,manager}');

  select * into v_sale from public.sales s where s.id = p_sale_id for update;
  if v_sale.status = 'voided' then
    return jsonb_build_object('sale_id', v_sale.id, 'status', 'voided', 'replayed', true);
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'invalid_input: a reason is required to void a bill' using errcode = '22023';
  end if;
  if exists (select 1 from public.cash_ledger l where l.sale_id = p_sale_id and l.entry_type = 'due_collection') then
    raise exception 'invalid_state: dues were already collected on this bill; record a return instead' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.cod_shipments c where c.sale_id = p_sale_id and c.status = 'settled') then
    raise exception 'invalid_state: the courier already settled this COD bill' using errcode = 'P0001';
  end if;

  -- stock back in
  insert into public.stock_movements (
    business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
    occurred_at, business_date, sale_id, sale_item_id, reason, created_by)
  select m.business_id, m.branch_id, m.variant_id, 'sale_void', -m.quantity, m.unit_cost,
         v_now, app_private.local_date(m.business_id, v_now), m.sale_id, m.sale_item_id, p_reason, v_uid
  from public.stock_movements m
  where m.sale_id = p_sale_id and m.movement_type = 'sale';

  -- money back out
  for r in
    select l.account_id, l.amount from public.cash_ledger l
    where l.sale_id = p_sale_id and l.entry_type = 'sale'
  loop
    perform app_private.post_ledger(
      p_business_id => v_sale.business_id, p_account_id => r.account_id, p_entry_type => 'sale_void',
      p_amount => -r.amount, p_occurred_at => v_now, p_actor => v_uid,
      p_memo => 'Void ' || v_sale.receipt_no, p_sale_id => p_sale_id, p_contact_id => v_sale.contact_id);
  end loop;

  update public.sales
     set status = 'voided', voided_at = v_now, voided_by = v_uid, void_reason = p_reason
   where id = p_sale_id;

  update public.cod_shipments set status = 'returned', returned_at = coalesce(returned_at, v_now)
   where sale_id = p_sale_id and status <> 'settled';

  perform app_private.audit(v_sale.business_id, v_uid, 'sale.voided', 'sale', p_sale_id::text,
    jsonb_build_object('receipt_no', v_sale.receipt_no, 'total', v_sale.total, 'status', 'completed'),
    jsonb_build_object('status', 'voided'), p_reason);

  return jsonb_build_object('sale_id', p_sale_id, 'status', 'voided', 'replayed', false);
end $$;

-- =============================================================================
-- Dues, expenses, suppliers, transfers, manual cash entries
-- =============================================================================

-- Collects a customer's due (বাকি আদায়), optionally against a specific bill or invoice.
create or replace function public.collect_customer_due(
  p_business_id uuid,
  p_contact_id uuid,
  p_amount numeric,
  p_account_id uuid,
  p_sale_id uuid default null,
  p_invoice_id uuid default null,
  p_collected_at timestamptz default null,
  p_memo text default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid        uuid := app_private.require_role(p_business_id, '{owner,manager,cashier,accountant}');
  v_replay     jsonb;
  v_amount     numeric(14,2) := round(p_amount, 2);
  v_at         timestamptz := coalesce(p_collected_at, now());
  v_outstanding numeric(14,2);
  v_remaining  numeric(14,2);
  v_ledger_id  bigint;
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'collect_customer_due');
  if v_replay is not null then return v_replay; end if;

  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_input: amount must be > 0' using errcode = '22023';
  end if;
  if p_sale_id is not null and p_invoice_id is not null then
    raise exception 'invalid_input: give a sale or an invoice, not both' using errcode = '22023';
  end if;

  -- serialise collections for this customer
  perform 1 from public.contacts c
  where c.id = p_contact_id and c.business_id = p_business_id and c.contact_type = 'customer'
  for update;
  if not found then
    raise exception 'not_found: customer' using errcode = '22023';
  end if;

  select d.outstanding into v_outstanding from public.v_contact_dues d where d.contact_id = p_contact_id;
  if v_amount > coalesce(v_outstanding, 0) then
    raise exception 'overpayment: collecting % but the customer owes %', v_amount, coalesce(v_outstanding, 0)
      using errcode = 'P0001';
  end if;

  if p_sale_id is not null then
    select coalesce((select sum(sp.amount) from public.sale_payments sp where sp.sale_id = s.id and sp.method = 'due'), 0)
         - coalesce((select sum(l.amount) from public.cash_ledger l where l.sale_id = s.id and l.entry_type = 'due_collection'), 0)
      into v_remaining
    from public.sales s
    where s.id = p_sale_id and s.business_id = p_business_id and s.contact_id = p_contact_id and s.status = 'completed';
    if v_remaining is null then
      raise exception 'not_found: this customer has no completed bill with that id' using errcode = '22023';
    end if;
    if v_amount > v_remaining then
      raise exception 'overpayment: the bill has only % due', v_remaining using errcode = 'P0001';
    end if;
  elsif p_invoice_id is not null then
    select ib.balance_due into v_remaining from public.v_invoice_balances ib
    where ib.invoice_id = p_invoice_id and ib.business_id = p_business_id
      and ib.contact_id = p_contact_id and ib.status = 'issued';
    if v_remaining is null then
      raise exception 'not_found: this customer has no issued invoice with that id' using errcode = '22023';
    end if;
    if v_amount > v_remaining then
      raise exception 'overpayment: the invoice has only % due', v_remaining using errcode = 'P0001';
    end if;
  end if;

  v_ledger_id := app_private.post_ledger(
    p_business_id => p_business_id, p_account_id => p_account_id, p_entry_type => 'due_collection',
    p_amount => v_amount, p_occurred_at => v_at, p_actor => v_uid,
    p_memo => coalesce(p_memo, 'Due collection'), p_sale_id => p_sale_id, p_invoice_id => p_invoice_id,
    p_contact_id => p_contact_id);

  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object(
    'ledger_id', v_ledger_id, 'amount', v_amount, 'outstanding_after', coalesce(v_outstanding, 0) - v_amount));
end $$;

-- Records an operating expense and its ledger outflow. A backdated expense is audited.
create or replace function public.record_expense(
  p_business_id uuid,
  p_category_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_expense_date date default null,
  p_description text default null,
  p_branch_id uuid default null,
  p_contact_id uuid default null,
  p_receipt_url text default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := app_private.require_role(p_business_id, '{owner,manager,accountant}');
  v_replay   jsonb;
  v_amount   numeric(14,2) := round(p_amount, 2);
  v_today    date := app_private.local_date(p_business_id, now());
  v_date     date := coalesce(p_expense_date, app_private.local_date(p_business_id, now()));
  v_no       text;
  v_id       uuid;
  v_ledger   bigint;
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'record_expense');
  if v_replay is not null then return v_replay; end if;

  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_input: amount must be > 0' using errcode = '22023';
  end if;
  if v_date > v_today then
    raise exception 'invalid_input: an expense cannot be dated in the future' using errcode = '22023';
  end if;
  if not exists (select 1 from public.expense_categories c
                 where c.id = p_category_id and c.business_id = p_business_id and c.is_active) then
    raise exception 'not_found: expense category' using errcode = '22023';
  end if;

  v_no := app_private.next_doc_no(p_business_id, 'expense', 'E-');
  insert into public.expenses (business_id, branch_id, category_id, account_id, contact_id, expense_no,
                               amount, expense_date, description, receipt_url, created_by)
  values (p_business_id, p_branch_id, p_category_id, p_account_id, p_contact_id, v_no,
          v_amount, v_date, p_description, p_receipt_url, v_uid)
  returning id into v_id;

  v_ledger := app_private.post_ledger(
    p_business_id => p_business_id, p_account_id => p_account_id, p_entry_type => 'expense',
    p_amount => -v_amount, p_occurred_at => now(), p_actor => v_uid,
    p_memo => coalesce(p_description, 'Expense ' || v_no), p_expense_id => v_id,
    p_contact_id => p_contact_id, p_entry_date => v_date);

  if v_date < v_today then
    perform app_private.audit(p_business_id, v_uid, 'expense.backdated', 'expense', v_id::text, null,
      jsonb_build_object('expense_no', v_no, 'amount', v_amount, 'expense_date', v_date, 'recorded_on', v_today));
  end if;

  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object(
    'expense_id', v_id, 'expense_no', v_no, 'ledger_id', v_ledger));
end $$;

-- Records a payment to a supplier.
create or replace function public.record_supplier_payment(
  p_business_id uuid,
  p_contact_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_paid_at timestamptz default null,
  p_memo text default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := app_private.require_role(p_business_id, '{owner,manager,accountant}');
  v_replay jsonb;
  v_amount numeric(14,2) := round(p_amount, 2);
  v_ledger bigint;
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'record_supplier_payment');
  if v_replay is not null then return v_replay; end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_input: amount must be > 0' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contacts c
                 where c.id = p_contact_id and c.business_id = p_business_id and c.contact_type = 'supplier') then
    raise exception 'not_found: supplier' using errcode = '22023';
  end if;
  v_ledger := app_private.post_ledger(
    p_business_id => p_business_id, p_account_id => p_account_id, p_entry_type => 'supplier_payment',
    p_amount => -v_amount, p_occurred_at => coalesce(p_paid_at, now()), p_actor => v_uid,
    p_memo => coalesce(p_memo, 'Supplier payment'), p_contact_id => p_contact_id);
  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object('ledger_id', v_ledger));
end $$;

-- Moves money between two of the business's own accounts (e.g. drawer → bank deposit, bKash cash-out).
create or replace function public.transfer_between_accounts(
  p_business_id uuid,
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount numeric,
  p_memo text default null,
  p_occurred_at timestamptz default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := app_private.require_role(p_business_id, '{owner,manager,accountant}');
  v_replay jsonb;
  v_amount numeric(14,2) := round(p_amount, 2);
  v_group  uuid := gen_random_uuid();
  v_at     timestamptz := coalesce(p_occurred_at, now());
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'transfer_between_accounts');
  if v_replay is not null then return v_replay; end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_input: amount must be > 0' using errcode = '22023';
  end if;
  if p_from_account_id = p_to_account_id then
    raise exception 'invalid_input: choose two different accounts' using errcode = '22023';
  end if;
  perform app_private.post_ledger(p_business_id => p_business_id, p_account_id => p_from_account_id,
    p_entry_type => 'transfer_out', p_amount => -v_amount, p_occurred_at => v_at, p_actor => v_uid,
    p_memo => p_memo, p_transfer_group_id => v_group);
  perform app_private.post_ledger(p_business_id => p_business_id, p_account_id => p_to_account_id,
    p_entry_type => 'transfer_in', p_amount => v_amount, p_occurred_at => v_at, p_actor => v_uid,
    p_memo => p_memo, p_transfer_group_id => v_group);
  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object('transfer_group_id', v_group));
end $$;

-- Opening balances, owner capital and drawings, and corrections. Owners and managers; always audited.
create or replace function public.record_cash_adjustment(
  p_business_id uuid,
  p_account_id uuid,
  p_entry_type public.ledger_entry_type,
  p_amount numeric,
  p_memo text,
  p_occurred_at timestamptz default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := app_private.require_role(p_business_id, '{owner,manager}');
  v_replay jsonb;
  v_ledger bigint;
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'record_cash_adjustment');
  if v_replay is not null then return v_replay; end if;
  if p_entry_type not in ('opening_balance', 'owner_capital', 'owner_drawing', 'adjustment') then
    raise exception 'invalid_input: % is not a manual entry type', p_entry_type using errcode = '22023';
  end if;
  if coalesce(trim(p_memo), '') = '' then
    raise exception 'invalid_input: a note is required for manual cash entries' using errcode = '22023';
  end if;
  v_ledger := app_private.post_ledger(
    p_business_id => p_business_id, p_account_id => p_account_id, p_entry_type => p_entry_type,
    p_amount => p_amount, p_occurred_at => coalesce(p_occurred_at, now()), p_actor => v_uid, p_memo => p_memo);
  perform app_private.audit(p_business_id, v_uid, 'cash.' || p_entry_type::text, 'cash_ledger', v_ledger::text, null,
    jsonb_build_object('account_id', p_account_id, 'amount', round(p_amount, 2)), p_memo);
  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object('ledger_id', v_ledger));
end $$;

-- =============================================================================
-- Stock
-- =============================================================================

-- Purchases, opening stock, returns, damage and count corrections. p_quantity is signed:
-- + adds stock, − removes it. The sign must suit p_movement_type (the table checks it).
create or replace function public.record_stock_adjustment(
  p_business_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_movement_type public.stock_movement_type default 'adjustment',
  p_reason text default null,
  p_branch_id uuid default null,
  p_unit_cost numeric default null,
  p_contact_id uuid default null,
  p_occurred_at timestamptz default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := app_private.require_role(p_business_id, '{owner,manager}');
  v_replay  jsonb;
  v_branch  uuid;
  v_variant public.product_variants%rowtype;
  v_track   boolean;
  v_qty     numeric(14,3) := p_quantity;
  v_at      timestamptz := coalesce(p_occurred_at, now());
  v_id      bigint;
  v_on_hand numeric(14,3);
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'record_stock_adjustment');
  if v_replay is not null then return v_replay; end if;

  if p_movement_type in ('sale', 'sale_void', 'invoice_sale') then
    raise exception 'invalid_input: % movements are created by sales and invoices only', p_movement_type
      using errcode = '22023';
  end if;
  if v_qty is null or v_qty = 0 then
    raise exception 'invalid_input: quantity must not be 0' using errcode = '22023';
  end if;
  if p_movement_type in ('damage', 'adjustment', 'sale_return', 'purchase_return') and coalesce(trim(p_reason), '') = '' then
    raise exception 'invalid_input: a reason is required for %', p_movement_type using errcode = '22023';
  end if;

  v_branch := app_private.resolve_branch(p_business_id, p_branch_id);

  select * into v_variant from public.product_variants v
  where v.id = p_variant_id and v.business_id = p_business_id
  for update;
  if not found then
    raise exception 'invalid_item: variant not found in this business' using errcode = '22023';
  end if;
  select p.track_stock into v_track from public.products p where p.id = v_variant.product_id;
  if not v_track then
    raise exception 'invalid_item: this product does not track stock' using errcode = '22023';
  end if;

  insert into public.stock_movements (
    business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
    occurred_at, business_date, contact_id, reason, created_by)
  values (
    p_business_id, v_branch, p_variant_id, p_movement_type, v_qty,
    round(coalesce(p_unit_cost, v_variant.cost_price), 2),
    v_at, app_private.local_date(p_business_id, v_at), p_contact_id, p_reason, v_uid)
  returning id into v_id;

  perform app_private.assert_stock_not_negative(p_business_id, v_branch, array[p_variant_id]);

  select coalesce(sum(m.quantity), 0) into v_on_hand from public.stock_movements m
  where m.variant_id = p_variant_id and m.branch_id = v_branch;

  if p_movement_type not in ('purchase', 'opening') then
    perform app_private.audit(p_business_id, v_uid, 'stock.' || p_movement_type::text, 'stock_movement', v_id::text,
      null, jsonb_build_object('variant_id', p_variant_id, 'sku', v_variant.sku, 'quantity', v_qty,
                               'branch_id', v_branch, 'on_hand_after', v_on_hand), p_reason);
  end if;

  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object(
    'movement_id', v_id, 'on_hand', v_on_hand));
end $$;

-- =============================================================================
-- Register sessions (ক্যাশ মিলানো)
-- =============================================================================

create or replace function public.open_register_session(
  p_business_id uuid,
  p_account_id uuid,
  p_opening_float numeric,
  p_branch_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := app_private.require_role(p_business_id, '{owner,manager,cashier}');
  v_branch  uuid := app_private.resolve_branch(p_business_id, p_branch_id);
  v_balance numeric(14,2);
  v_id      uuid;
begin
  if not exists (select 1 from public.accounts a where a.id = p_account_id and a.business_id = p_business_id
                   and a.account_type = 'cash_drawer' and a.is_active) then
    raise exception 'invalid_account: a register session needs an active cash drawer account' using errcode = '22023';
  end if;
  if p_opening_float is null or p_opening_float < 0 then
    raise exception 'invalid_input: opening float must be >= 0' using errcode = '22023';
  end if;
  if exists (select 1 from public.register_sessions r where r.account_id = p_account_id and r.status = 'open') then
    raise exception 'invalid_state: this drawer already has an open session' using errcode = 'P0001';
  end if;

  insert into public.register_sessions (business_id, branch_id, account_id, opened_by, opening_float)
  values (p_business_id, v_branch, p_account_id, v_uid, round(p_opening_float, 2))
  returning id into v_id;

  -- The float should equal what the ledger says is in the drawer; flag any difference.
  select coalesce(sum(l.amount), 0) into v_balance from public.cash_ledger l where l.account_id = p_account_id;
  if v_balance <> round(p_opening_float, 2) then
    perform app_private.audit(p_business_id, v_uid, 'register.opening_mismatch', 'register_session', v_id::text, null,
      jsonb_build_object('ledger_balance', v_balance, 'opening_float', round(p_opening_float, 2)));
  end if;

  return jsonb_build_object('register_session_id', v_id, 'ledger_balance', v_balance);
end $$;

-- Closes a shift: expected = opening float + this session's ledger net. Any variance is
-- posted as a 'register_variance' ledger row, so the drawer balance matches the count, and audited.
create or replace function public.close_register_session(
  p_register_session_id uuid,
  p_counted_cash numeric,
  p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_s        public.register_sessions%rowtype;
  v_uid      uuid;
  v_expected numeric(14,2);
  v_counted  numeric(14,2) := round(p_counted_cash, 2);
  v_variance numeric(14,2);
begin
  select * into v_s from public.register_sessions r where r.id = p_register_session_id;
  if not found then
    raise exception 'not_found: register session' using errcode = '22023';
  end if;
  v_uid := app_private.require_role(v_s.business_id, '{owner,manager,cashier}');

  select * into v_s from public.register_sessions r where r.id = p_register_session_id for update;
  if v_s.status = 'closed' then
    return jsonb_build_object('register_session_id', v_s.id, 'expected_cash', v_s.expected_cash,
      'counted_cash', v_s.counted_cash, 'variance', v_s.variance, 'replayed', true);
  end if;
  if v_counted is null or v_counted < 0 then
    raise exception 'invalid_input: counted cash must be >= 0' using errcode = '22023';
  end if;

  select v_s.opening_float + coalesce(sum(l.amount), 0) into v_expected
  from public.cash_ledger l where l.register_session_id = v_s.id;

  update public.register_sessions
     set status = 'closed', closed_by = v_uid, closed_at = now(),
         expected_cash = v_expected, counted_cash = v_counted, closing_note = p_note
   where id = v_s.id;

  v_variance := v_counted - v_expected;
  if v_variance <> 0 then
    perform app_private.post_ledger(
      p_business_id => v_s.business_id, p_account_id => v_s.account_id, p_entry_type => 'register_variance',
      p_amount => v_variance, p_occurred_at => now(), p_actor => v_uid,
      p_memo => case when v_variance > 0 then 'Cash over at shift close' else 'Cash short at shift close' end,
      p_register_session_id => v_s.id);
    perform app_private.audit(v_s.business_id, v_uid, 'register.variance', 'register_session', v_s.id::text, null,
      jsonb_build_object('expected_cash', v_expected, 'counted_cash', v_counted, 'variance', v_variance), p_note);
  end if;

  return jsonb_build_object('register_session_id', v_s.id, 'expected_cash', v_expected,
    'counted_cash', v_counted, 'variance', v_variance, 'replayed', false);
end $$;

-- =============================================================================
-- Invoicing & COD
-- =============================================================================

-- Issues an invoice. Product lines in a retail business also move stock out.
-- p_items: [{"description": "...", "quantity": 1, "unit_price": 5000, "variant_id": uuid?}]
create or replace function public.create_invoice(
  p_business_id uuid,
  p_contact_id uuid,
  p_items jsonb,
  p_issue_date date default null,
  p_due_date date default null,
  p_discount_total numeric default 0,
  p_tax_total numeric default 0,
  p_notes text default null,
  p_terms text default null,
  p_branch_id uuid default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := app_private.require_role(p_business_id, '{owner,manager,accountant}');
  v_replay   jsonb;
  v_branch   uuid;
  v_issue    date := coalesce(p_issue_date, app_private.local_date(p_business_id, now()));
  v_subtotal numeric(14,2);
  v_discount numeric(14,2) := round(coalesce(p_discount_total, 0), 2);
  v_tax      numeric(14,2) := round(coalesce(p_tax_total, 0), 2);
  v_bad      int;
  v_no       text;
  v_id       uuid;
  v_variants uuid[];
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'create_invoice');
  if v_replay is not null then return v_replay; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'invalid_input: an invoice needs at least one line' using errcode = '22023';
  end if;
  if not exists (select 1 from public.contacts c
                 where c.id = p_contact_id and c.business_id = p_business_id and c.contact_type = 'customer') then
    raise exception 'not_found: customer' using errcode = '22023';
  end if;
  v_branch := app_private.resolve_branch(p_business_id, p_branch_id);

  select count(*) filter (where coalesce(trim(e ->> 'description'), '') = ''
                             or (e ->> 'quantity')::numeric is null or (e ->> 'quantity')::numeric <= 0
                             or (e ->> 'unit_price')::numeric is null or (e ->> 'unit_price')::numeric < 0
                             or ((e ->> 'variant_id') is not null and not exists (
                                   select 1 from public.product_variants v
                                   where v.id = (e ->> 'variant_id')::uuid and v.business_id = p_business_id))),
         coalesce(sum(round(((e ->> 'quantity')::numeric)::numeric(14,3) * ((e ->> 'unit_price')::numeric)::numeric(14,2), 2)), 0),
         array_agg(distinct (e ->> 'variant_id')::uuid) filter (where e ->> 'variant_id' is not null)
    into v_bad, v_subtotal, v_variants
  from jsonb_array_elements(p_items) e;
  if v_bad > 0 then
    raise exception 'invalid_item: % invoice line(s) are invalid', v_bad using errcode = '22023';
  end if;
  if v_discount < 0 or v_tax < 0 or v_discount > v_subtotal then
    raise exception 'invalid_input: check the discount and VAT' using errcode = '22023';
  end if;

  if v_variants is not null then
    perform 1 from public.product_variants v where v.id = any (v_variants) order by v.id for update;
  end if;

  v_no := app_private.next_doc_no(p_business_id, 'invoice', 'INV-');
  insert into public.invoices (business_id, branch_id, contact_id, invoice_no, status, issue_date, due_date,
                               subtotal, discount_total, tax_total, total, notes, terms, created_by)
  values (p_business_id, v_branch, p_contact_id, v_no, 'issued', v_issue, p_due_date,
          v_subtotal, v_discount, v_tax, v_subtotal - v_discount + v_tax, p_notes, p_terms, v_uid)
  returning id into v_id;

  insert into public.invoice_items (business_id, invoice_id, line_no, variant_id, description,
                                    quantity, unit_price, cost_price, line_total)
  select p_business_id, v_id, n::int, (e ->> 'variant_id')::uuid, trim(e ->> 'description'),
         ((e ->> 'quantity')::numeric)::numeric(14,3), ((e ->> 'unit_price')::numeric)::numeric(14,2),
         coalesce(v.cost_price, 0),
         round(((e ->> 'quantity')::numeric)::numeric(14,3) * ((e ->> 'unit_price')::numeric)::numeric(14,2), 2)
  from jsonb_array_elements(p_items) with ordinality as t(e, n)
  left join public.product_variants v on v.id = (e ->> 'variant_id')::uuid;

  insert into public.stock_movements (business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
                                      occurred_at, business_date, invoice_id, contact_id, created_by)
  select p_business_id, v_branch, ii.variant_id, 'invoice_sale', -ii.quantity, ii.cost_price,
         now(), v_issue, v_id, p_contact_id, v_uid
  from public.invoice_items ii
  join public.product_variants v on v.id = ii.variant_id
  join public.products p on p.id = v.product_id
  where ii.invoice_id = v_id and p.track_stock;

  if v_variants is not null then
    perform app_private.assert_stock_not_negative(p_business_id, v_branch, v_variants);
  end if;

  return app_private.idem_finish(p_business_id, p_client_ref, jsonb_build_object(
    'invoice_id', v_id, 'invoice_no', v_no, 'total', v_subtotal - v_discount + v_tax));
end $$;

-- The courier remits a delivered COD parcel: money received + courier fee = COD amount.
create or replace function public.settle_cod_shipment(
  p_cod_shipment_id uuid,
  p_account_id uuid,
  p_amount_received numeric,
  p_courier_fee numeric default 0,
  p_settled_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_c      public.cod_shipments%rowtype;
  v_uid    uuid;
  v_recv   numeric(14,2) := round(p_amount_received, 2);
  v_fee    numeric(14,2) := round(coalesce(p_courier_fee, 0), 2);
  v_at     timestamptz := coalesce(p_settled_at, now());
  v_ledger bigint;
begin
  select * into v_c from public.cod_shipments c where c.id = p_cod_shipment_id;
  if not found then
    raise exception 'not_found: COD shipment' using errcode = '22023';
  end if;
  v_uid := app_private.require_role(v_c.business_id, '{owner,manager,accountant}');

  select * into v_c from public.cod_shipments c where c.id = p_cod_shipment_id for update;
  if v_c.status = 'settled' then
    return jsonb_build_object('cod_shipment_id', v_c.id, 'status', 'settled', 'replayed', true);
  end if;
  if v_c.status <> 'delivered' then
    raise exception 'invalid_state: only delivered parcels can be settled (status is %)', v_c.status using errcode = 'P0001';
  end if;
  if v_recv is null or v_recv < 0 or v_fee < 0 or v_recv + v_fee <> v_c.cod_amount then
    raise exception 'invalid_input: received % + fee % must equal the COD amount %', v_recv, v_fee, v_c.cod_amount
      using errcode = '22023';
  end if;

  if v_recv > 0 then
    v_ledger := app_private.post_ledger(
      p_business_id => v_c.business_id, p_account_id => p_account_id, p_entry_type => 'cod_settlement',
      p_amount => v_recv, p_occurred_at => v_at, p_actor => v_uid,
      p_memo => 'COD ' || v_c.courier_name || coalesce(' ' || v_c.tracking_code, ''),
      p_sale_id => v_c.sale_id, p_cod_shipment_id => v_c.id);
  end if;

  update public.cod_shipments set status = 'settled', settled_at = v_at, courier_fee = v_fee where id = v_c.id;

  return jsonb_build_object('cod_shipment_id', v_c.id, 'status', 'settled', 'ledger_id', v_ledger, 'replayed', false);
end $$;

-- =============================================================================
-- Tenant erasure (service_role only; data-deletion requests)
-- =============================================================================
create or replace function public.purge_business(p_business_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('bazaros.purge_mode', 'on', true);   -- this transaction only
  delete from public.businesses where id = p_business_id;
  perform set_config('bazaros.purge_mode', 'off', true);
end $$;

-- =============================================================================
-- Function privileges
-- =============================================================================
revoke all on all functions in schema app_private from public, anon, authenticated;

revoke all on function
  public.create_business_workspace(text, public.business_type, text, text, text),
  public.set_business_type(uuid, public.business_type),
  public.create_pos_sale(uuid, uuid, jsonb, jsonb, uuid, uuid, numeric, numeric, timestamptz, text, uuid, numeric, text, jsonb),
  public.void_pos_sale(uuid, text),
  public.collect_customer_due(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz, text, uuid),
  public.record_expense(uuid, uuid, uuid, numeric, date, text, uuid, uuid, text, uuid),
  public.record_supplier_payment(uuid, uuid, uuid, numeric, timestamptz, text, uuid),
  public.transfer_between_accounts(uuid, uuid, uuid, numeric, text, timestamptz, uuid),
  public.record_cash_adjustment(uuid, uuid, public.ledger_entry_type, numeric, text, timestamptz, uuid),
  public.record_stock_adjustment(uuid, uuid, numeric, public.stock_movement_type, text, uuid, numeric, uuid, timestamptz, uuid),
  public.open_register_session(uuid, uuid, numeric, uuid),
  public.close_register_session(uuid, numeric, text),
  public.create_invoice(uuid, uuid, jsonb, date, date, numeric, numeric, text, text, uuid, uuid),
  public.settle_cod_shipment(uuid, uuid, numeric, numeric, timestamptz),
  public.purge_business(uuid)
from public, anon;

grant execute on function
  public.create_business_workspace(text, public.business_type, text, text, text),
  public.set_business_type(uuid, public.business_type),
  public.create_pos_sale(uuid, uuid, jsonb, jsonb, uuid, uuid, numeric, numeric, timestamptz, text, uuid, numeric, text, jsonb),
  public.void_pos_sale(uuid, text),
  public.collect_customer_due(uuid, uuid, numeric, uuid, uuid, uuid, timestamptz, text, uuid),
  public.record_expense(uuid, uuid, uuid, numeric, date, text, uuid, uuid, text, uuid),
  public.record_supplier_payment(uuid, uuid, uuid, numeric, timestamptz, text, uuid),
  public.transfer_between_accounts(uuid, uuid, uuid, numeric, text, timestamptz, uuid),
  public.record_cash_adjustment(uuid, uuid, public.ledger_entry_type, numeric, text, timestamptz, uuid),
  public.record_stock_adjustment(uuid, uuid, numeric, public.stock_movement_type, text, uuid, numeric, uuid, timestamptz, uuid),
  public.open_register_session(uuid, uuid, numeric, uuid),
  public.close_register_session(uuid, numeric, text),
  public.create_invoice(uuid, uuid, jsonb, date, date, numeric, numeric, text, text, uuid, uuid),
  public.settle_cod_shipment(uuid, uuid, numeric, numeric, timestamptz)
to authenticated;

revoke execute on function public.purge_business(uuid) from authenticated;
grant execute on function public.purge_business(uuid) to service_role;
