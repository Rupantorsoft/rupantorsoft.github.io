-- =============================================================================
-- BazarOS · 002_rls_policies.sql
-- Row Level Security on every table, plus table grants.
--
-- Access model:
--   * catalog / master data (branches, accounts, categories, products, variants,
--     contacts, expense categories): readable by members, writable by the roles below
--   * documents and ledgers (sales, invoices, expenses, cash_ledger,
--     stock_movements, register_sessions, audit_logs): SELECT only. Every write goes
--     through the SECURITY DEFINER RPCs in 003, which check membership and role themselves.
--   * anon gets nothing.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Membership helpers (SECURITY DEFINER so policies on business_members don't recurse)
-- -----------------------------------------------------------------------------
create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.is_active
  );
$$;

create or replace function public.has_business_role(p_business_id uuid, p_roles public.member_role[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_members m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.is_active
      and m.role = any (p_roles)
  );
$$;

revoke all on function public.is_business_member(uuid) from public, anon;
revoke all on function public.has_business_role(uuid, public.member_role[]) from public, anon;
grant execute on function public.is_business_member(uuid) to authenticated, service_role;
grant execute on function public.has_business_role(uuid, public.member_role[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Enable RLS everywhere
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'businesses', 'branches', 'business_members', 'subscriptions', 'document_counters', 'rpc_idempotency',
    'accounts', 'register_sessions', 'contacts', 'categories', 'products', 'product_variants',
    'sales', 'sale_items', 'sale_payments', 'invoices', 'invoice_items', 'cod_shipments',
    'expense_categories', 'expenses', 'cash_ledger', 'stock_movements', 'audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- anon never touches BazarOS data; authenticated starts from nothing and is granted below
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- businesses: members read; owners edit settings. Created only by create_business_workspace().
-- -----------------------------------------------------------------------------
grant select on public.businesses to authenticated;
grant update (name, name_bn, default_locale, timezone, phone, email, address, logo_url,
              allow_negative_stock, cod_inside_dhaka_charge, cod_outside_dhaka_charge, receipt_footer)
  on public.businesses to authenticated;      -- business_type & currency are not client-editable

create policy businesses_select on public.businesses
  for select to authenticated using (public.is_business_member(id));
create policy businesses_update on public.businesses
  for update to authenticated
  using (public.has_business_role(id, '{owner}'))
  with check (public.has_business_role(id, '{owner}'));

-- -----------------------------------------------------------------------------
-- business_members: members see the team; owners manage it
-- -----------------------------------------------------------------------------
grant select, insert, delete on public.business_members to authenticated;
grant update (role, branch_id, display_name, is_active) on public.business_members to authenticated;

create policy business_members_select on public.business_members
  for select to authenticated using (public.is_business_member(business_id));
create policy business_members_insert on public.business_members
  for insert to authenticated with check (public.has_business_role(business_id, '{owner}'));
create policy business_members_update on public.business_members
  for update to authenticated
  using (public.has_business_role(business_id, '{owner}'))
  with check (public.has_business_role(business_id, '{owner}'));
create policy business_members_delete on public.business_members
  for delete to authenticated using (public.has_business_role(business_id, '{owner}'));

-- -----------------------------------------------------------------------------
-- subscriptions: members read; only billing webhooks (service_role) write
-- -----------------------------------------------------------------------------
grant select on public.subscriptions to authenticated;
create policy subscriptions_select on public.subscriptions
  for select to authenticated using (public.is_business_member(business_id));

-- document_counters / rpc_idempotency: internal to the RPCs, no client policies (deny all).

-- -----------------------------------------------------------------------------
-- Master data: members read, listed roles write
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      -- table,               writer roles
      ('branches',            '{owner,manager}'),
      ('accounts',            '{owner,manager,accountant}'),
      ('categories',          '{owner,manager}'),
      ('products',            '{owner,manager}'),
      ('product_variants',    '{owner,manager}'),
      ('contacts',            '{owner,manager,cashier,accountant}'),   -- cashiers add customers at the counter
      ('expense_categories',  '{owner,manager,accountant}')
    ) as v(tbl, writers)
  loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tbl);
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (public.is_business_member(business_id))', r.tbl);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (public.has_business_role(business_id, %2$L))', r.tbl, r.writers);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (public.has_business_role(business_id, %2$L))
         with check (public.has_business_role(business_id, %2$L))', r.tbl, r.writers);
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated
         using (public.has_business_role(business_id, %2$L))', r.tbl, r.writers);
  end loop;
end $$;

-- Ids and tenant ownership never change. (A column-level REVOKE can't override a
-- table-level UPDATE grant, so this is a trigger.)
create or replace function app_private.lock_tenant_columns()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.business_id is distinct from old.business_id then
    raise exception 'tenant_locked: id and business_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'branches', 'business_members', 'accounts', 'categories', 'products', 'product_variants',
    'contacts', 'expense_categories', 'cod_shipments', 'subscriptions', 'register_sessions',
    'sales', 'invoices', 'expenses'
  ] loop
    execute format(
      'create trigger %1$s_lock_tenant before update on public.%1$I
         for each row execute function app_private.lock_tenant_columns()', t);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- Read-only for clients: documents, ledgers, sessions
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'register_sessions', 'sales', 'sale_items', 'sale_payments', 'invoices', 'invoice_items',
    'expenses', 'cash_ledger', 'stock_movements'
  ] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (public.is_business_member(business_id))', t);
  end loop;
end $$;

-- audit_logs: owners, managers and accountants only (cashiers can't see who flagged them)
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (public.has_business_role(business_id, '{owner,manager,accountant}'));

-- -----------------------------------------------------------------------------
-- cod_shipments: members read and update delivery progress. Created inside
-- create_pos_sale(); settlement ('settled') goes through settle_cod_shipment().
-- -----------------------------------------------------------------------------
grant select on public.cod_shipments to authenticated;
grant update (courier_name, tracking_code, recipient_name, recipient_phone, recipient_address,
              status, dispatched_at, delivered_at, returned_at, notes)
  on public.cod_shipments to authenticated;

create policy cod_shipments_select on public.cod_shipments
  for select to authenticated using (public.is_business_member(business_id));
create policy cod_shipments_update on public.cod_shipments
  for update to authenticated
  using (public.is_business_member(business_id) and status <> 'settled')
  with check (public.is_business_member(business_id) and status <> 'settled');
