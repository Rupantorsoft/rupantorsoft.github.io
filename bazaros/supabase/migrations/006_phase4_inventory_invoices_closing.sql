-- =============================================================================
-- BazarOS · 006_phase4_inventory_invoices_closing.sql
-- Phase 4: product creation, voiding expenses and invoices, the customer statement (বাকি খাতা),
-- sales by payment method (daily closing) and Realtime for the live cash-flow screen.
-- Same conventions as 003: SECURITY DEFINER, search_path = '', role checks via app_private.require_role,
-- errors as '<code>: <detail>'.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Products: product + variants + opening stock in one transaction
-- -----------------------------------------------------------------------------
-- p_variants: [{"name": "Default"|"L", "name_bn"?, "sku", "barcode"?, "cost_price", "sale_price",
--               "low_stock_threshold"?, "opening_stock"?}]
create or replace function public.create_product(
  p_business_id uuid,
  p_name text,
  p_variants jsonb,
  p_name_bn text default null,
  p_category_id uuid default null,
  p_unit text default 'pcs',
  p_track_stock boolean default true,
  p_description text default null,
  p_client_ref uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid      uuid := app_private.require_role(p_business_id, '{owner,manager}');
  v_replay   jsonb;
  v_product  uuid;
  v_branch   uuid;
  v_variant  uuid;
  v_ids      jsonb := '[]'::jsonb;
  v          jsonb;
  v_opening  numeric(14,3);
  v_now      timestamptz := now();
begin
  v_replay := app_private.idem_begin(p_business_id, p_client_ref, 'create_product');
  if v_replay is not null then return v_replay; end if;

  if coalesce(trim(p_name), '') = '' then
    raise exception 'invalid_input: product name is required' using errcode = '22023';
  end if;
  if p_variants is null or jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) = 0 then
    raise exception 'invalid_input: at least one variant (price) is required' using errcode = '22023';
  end if;
  if p_category_id is not null and not exists (
    select 1 from public.categories c where c.id = p_category_id and c.business_id = p_business_id) then
    raise exception 'not_found: category' using errcode = '22023';
  end if;
  v_branch := app_private.resolve_branch(p_business_id, null);

  insert into public.products (business_id, category_id, name, name_bn, unit, track_stock, description)
  values (p_business_id, p_category_id, trim(p_name), nullif(trim(p_name_bn), ''), coalesce(p_unit, 'pcs'),
          coalesce(p_track_stock, true), p_description)
  returning id into v_product;

  for v in select * from jsonb_array_elements(p_variants) loop
    if coalesce(trim(v ->> 'sku'), '') = '' or (v ->> 'sale_price') is null then
      raise exception 'invalid_input: every variant needs a SKU and a sale price' using errcode = '22023';
    end if;
    begin
      insert into public.product_variants (business_id, product_id, name, name_bn, sku, barcode,
                                           cost_price, sale_price, low_stock_threshold)
      values (p_business_id, v_product, coalesce(nullif(trim(v ->> 'name'), ''), 'Default'), nullif(trim(v ->> 'name_bn'), ''),
              trim(v ->> 'sku'), nullif(trim(v ->> 'barcode'), ''),
              round(coalesce((v ->> 'cost_price')::numeric, 0), 2), round((v ->> 'sale_price')::numeric, 2),
              coalesce((v ->> 'low_stock_threshold')::numeric, 0))
      returning id into v_variant;
    exception when unique_violation then
      raise exception 'invalid_input: SKU or barcode already used: %', coalesce(v ->> 'barcode', v ->> 'sku') using errcode = '22023';
    end;
    v_ids := v_ids || to_jsonb(v_variant);

    v_opening := coalesce((v ->> 'opening_stock')::numeric, 0);
    if v_opening < 0 then
      raise exception 'invalid_input: opening stock cannot be negative' using errcode = '22023';
    end if;
    if v_opening > 0 and coalesce(p_track_stock, true) then
      insert into public.stock_movements (business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
                                          occurred_at, business_date, reason, created_by)
      values (p_business_id, v_branch, v_variant, 'opening', v_opening,
              round(coalesce((v ->> 'cost_price')::numeric, 0), 2),
              v_now, app_private.local_date(p_business_id, v_now), 'Opening stock', v_uid);
    end if;
  end loop;

  return app_private.idem_finish(p_business_id, p_client_ref,
    jsonb_build_object('product_id', v_product, 'variant_ids', v_ids));
end $$;

-- -----------------------------------------------------------------------------
-- Voiding an expense: the money comes back into the same account (expense_void), audited
-- -----------------------------------------------------------------------------
create or replace function public.void_expense(p_expense_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_e   public.expenses%rowtype;
  v_uid uuid;
begin
  select * into v_e from public.expenses e where e.id = p_expense_id;
  if not found then
    raise exception 'not_found: expense' using errcode = '22023';
  end if;
  v_uid := app_private.require_role(v_e.business_id, '{owner,manager}');
  select * into v_e from public.expenses e where e.id = p_expense_id for update;
  if v_e.status = 'voided' then
    return jsonb_build_object('expense_id', v_e.id, 'status', 'voided', 'replayed', true);
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'invalid_input: a reason is required to void an expense' using errcode = '22023';
  end if;

  perform app_private.post_ledger(
    p_business_id => v_e.business_id, p_account_id => v_e.account_id, p_entry_type => 'expense_void',
    p_amount => v_e.amount, p_occurred_at => now(), p_actor => v_uid,
    p_memo => 'Void ' || v_e.expense_no, p_expense_id => v_e.id, p_contact_id => v_e.contact_id);
  update public.expenses set status = 'voided' where id = v_e.id;
  perform app_private.audit(v_e.business_id, v_uid, 'expense.voided', 'expense', v_e.id::text,
    jsonb_build_object('expense_no', v_e.expense_no, 'amount', v_e.amount, 'status', 'recorded'),
    jsonb_build_object('status', 'voided'), p_reason);
  return jsonb_build_object('expense_id', v_e.id, 'status', 'voided', 'replayed', false);
end $$;

-- -----------------------------------------------------------------------------
-- Voiding an invoice (only while nothing has been paid against it). Product lines go back to stock.
-- -----------------------------------------------------------------------------
create or replace function public.void_invoice(p_invoice_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_i   public.invoices%rowtype;
  v_uid uuid;
  v_now timestamptz := now();
begin
  select * into v_i from public.invoices i where i.id = p_invoice_id;
  if not found then
    raise exception 'not_found: invoice' using errcode = '22023';
  end if;
  v_uid := app_private.require_role(v_i.business_id, '{owner,manager}');
  select * into v_i from public.invoices i where i.id = p_invoice_id for update;
  if v_i.status = 'void' then
    return jsonb_build_object('invoice_id', v_i.id, 'status', 'void', 'replayed', true);
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'invalid_input: a reason is required to void an invoice' using errcode = '22023';
  end if;
  if exists (select 1 from public.cash_ledger l where l.invoice_id = p_invoice_id) then
    raise exception 'invalid_state: payments were already recorded on this invoice' using errcode = 'P0001';
  end if;

  insert into public.stock_movements (business_id, branch_id, variant_id, movement_type, quantity, unit_cost,
                                      occurred_at, business_date, invoice_id, contact_id, reason, created_by)
  select m.business_id, m.branch_id, m.variant_id, 'sale_void', -m.quantity, m.unit_cost,
         v_now, app_private.local_date(m.business_id, v_now), m.invoice_id, m.contact_id, p_reason, v_uid
  from public.stock_movements m
  where m.invoice_id = p_invoice_id and m.movement_type = 'invoice_sale';

  update public.invoices set status = 'void', voided_at = v_now, voided_by = v_uid, void_reason = p_reason
   where id = p_invoice_id;
  perform app_private.audit(v_i.business_id, v_uid, 'invoice.voided', 'invoice', v_i.id::text,
    jsonb_build_object('invoice_no', v_i.invoice_no, 'total', v_i.total, 'status', 'issued'),
    jsonb_build_object('status', 'void'), p_reason);
  return jsonb_build_object('invoice_id', v_i.id, 'status', 'void', 'replayed', false);
end $$;

-- -----------------------------------------------------------------------------
-- Views
-- -----------------------------------------------------------------------------

-- One customer's বাকি খাতা: everything that raised (debit) or lowered (credit) what they owe.
-- The app sorts by occurred_at and keeps a running balance. COD dues are owed by the courier, so excluded.
create view public.v_customer_statement with (security_invoker = true) as
select s.business_id, s.contact_id, s.sold_at as occurred_at, 'sale'::text as kind, s.receipt_no as reference,
       s.id as sale_id, null::uuid as invoice_id, sum(sp.amount)::numeric(14,2) as debit, 0::numeric(14,2) as credit,
       null::text as memo
from public.sales s
join public.sale_payments sp on sp.sale_id = s.id and sp.method = 'due'
where s.status = 'completed' and s.contact_id is not null
  and not exists (select 1 from public.cod_shipments c where c.sale_id = s.id)
group by s.business_id, s.contact_id, s.sold_at, s.receipt_no, s.id
union all
select i.business_id, i.contact_id, (i.issue_date::timestamp at time zone b.timezone), 'invoice', i.invoice_no,
       null, i.id, i.total, 0, i.notes
from public.invoices i join public.businesses b on b.id = i.business_id
where i.status = 'issued'
union all
select l.business_id, l.contact_id, l.occurred_at, 'collection', null, l.sale_id, l.invoice_id, 0, l.amount, l.memo
from public.cash_ledger l
where l.entry_type = 'due_collection' and l.contact_id is not null;

-- Completed sales per day and payment method (daily closing, dashboards).
create view public.v_sales_by_method with (security_invoker = true) as
select s.business_id, s.branch_id, s.business_date, sp.method,
       count(distinct s.id) as sale_count, sum(sp.amount)::numeric(14,2) as amount
from public.sales s
join public.sale_payments sp on sp.sale_id = s.id
where s.status = 'completed'
group by s.business_id, s.branch_id, s.business_date, sp.method;

grant select on public.v_customer_statement, public.v_sales_by_method to authenticated, service_role;
revoke all on public.v_customer_statement, public.v_sales_by_method from anon;

-- -----------------------------------------------------------------------------
-- Privileges
-- -----------------------------------------------------------------------------
revoke all on function
  public.create_product(uuid, text, jsonb, text, uuid, text, boolean, text, uuid),
  public.void_expense(uuid, text),
  public.void_invoice(uuid, text)
from public, anon;
grant execute on function
  public.create_product(uuid, text, jsonb, text, uuid, text, boolean, text, uuid),
  public.void_expense(uuid, text),
  public.void_invoice(uuid, text)
to authenticated;

-- -----------------------------------------------------------------------------
-- Realtime: the cash-flow and closing screens refresh when money moves. Supabase Realtime applies
-- RLS to postgres_changes, so a member only ever hears about their own business.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cash_ledger, public.register_sessions;
  end if;
end $$;
