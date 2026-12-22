-- Shared test helpers for verify_*.sql. Included with \ir inside each script's transaction
-- (so they are rolled back with it). Not a migration.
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
create function bz_test.ledger_rows(p_sale uuid) returns bigint language sql security definer as $$
  select count(*) from public.cash_ledger where sale_id = p_sale $$;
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
-- Clients can't write business_members (migration 010), so tests add staff as the database owner.
create function bz_test.add_member(p_business uuid, p_user uuid, p_role public.member_role) returns void language sql security definer as $$
  insert into public.business_members (business_id, user_id, role) values (p_business, p_user, p_role) $$;
create function bz_test.id(p_key text) returns uuid language sql stable as $$
  select current_setting('bz.' || p_key)::uuid $$;
create function bz_test.put(p_key text, p_val uuid) returns void language sql as $$
  select set_config('bz.' || p_key, p_val::text, true); $$;

grant execute on all functions in schema bz_test to authenticated, anon;

