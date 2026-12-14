# BazarOS by Rupantorsoft

Multi-tenant SaaS for Bangladeshi SMEs and agencies: cash flow (ক্যাশ ফ্লো), expenses (খরচ),
invoices and dues (ইনভয়েস ও বাকি), stock (স্টক) and an offline-first POS. The architectural laws are in
[`/CLAUDE.md`](../CLAUDE.md).

```
supabase/
  config.toml                         Supabase CLI project "bazaros" (local ports 553xx)
  migrations/001_init_schema.sql      enums, tables, composite tenant FKs, append-only triggers
  migrations/002_rls_policies.sql     RLS on every table, grants, tenant-lock trigger
  migrations/003_ledger_rpcs_and_views.sql   reporting views + transactional RPCs
  seed/004_seed_demo.sql              local demo data (retail shop + service agency)
  tests/verify_phase1.sql             100+ assertions; runs in a transaction and rolls back
  tests/run_local_pg.sh               migrations + seed + tests on a throwaway Postgres (no Docker)
  tests/supabase_shim.sql             minimal auth schema/roles for plain Postgres (never on Supabase)
apps/bazaros_flutter/                 Phase 2
services/api_worker/                  Phase 5
web/landing/                          Phase 5
.env.example                          every variable, blank
```

## Run it locally

With the Supabase CLI and Docker:

```bash
cd bazaros
supabase start          # API http://127.0.0.1:55321 · DB port 55322 · Studio http://127.0.0.1:55323
supabase db reset       # re-applies 001–003 and the demo seed
psql "postgresql://postgres:postgres@127.0.0.1:55322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verify_phase1.sql
supabase db lint --level warning
```

Without Docker (needs PostgreSQL 15+ server binaries):

```bash
cd bazaros
./supabase/tests/run_local_pg.sh
```

Demo logins on the local stack (password `BazarOS-demo-2026`): `rahim@bazaros.test` (retail owner),
`karim@bazaros.test` (cashier), `nadia@bazaros.test` (service owner).

## Data model in one paragraph

Each tenant is a `businesses` row. Every other table carries `business_id`, and RLS lets a user see only
the businesses they belong to (`business_members`). There are no balance or stock columns anywhere:
money lives in the append-only `cash_ledger`, goods in the append-only `stock_movements`, and every
total is a view over them. Clients can read documents and ledgers but cannot write them. Each write is
one RPC call, which runs in a single transaction.

## RPCs (all `SECURITY DEFINER`, called as `supabase.rpc(...)`)

| RPC | Roles | What it writes |
|---|---|---|
| `create_business_workspace(name, business_type, …)` | any signed-in user | business, owner membership, MAIN branch, default accounts, expense categories, trial |
| `set_business_type(business_id, type)` | owner | switches retail ↔ service (audited) |
| `create_pos_sale(business_id, client_sale_id, items, payments, …)` | all members | sale, items, `sale_payments` (split), stock out, ledger in, optional COD shipment, price-override audit. Idempotent on `client_sale_id`. |
| `void_pos_sale(sale_id, reason)` | owner, manager | reversing stock and ledger rows, audit |
| `collect_customer_due(business_id, contact_id, amount, account_id, sale_id?, invoice_id?, …)` | all members | ledger `due_collection`; rejects overpayment |
| `record_expense(business_id, category_id, account_id, amount, expense_date?, …)` | owner, manager, accountant | expense + ledger outflow; backdated entries audited |
| `record_supplier_payment(…)` | owner, manager, accountant | ledger outflow |
| `transfer_between_accounts(…)` | owner, manager, accountant | paired `transfer_out` / `transfer_in` |
| `record_cash_adjustment(…)` | owner, manager | opening balance, owner capital or drawing, correction (audited) |
| `record_stock_adjustment(business_id, variant_id, quantity, type, reason, …)` | owner, manager | opening, purchase, return, damage or count correction (audited except purchase/opening) |
| `open_register_session` / `close_register_session` | owner, manager, cashier | shift open; at close: expected vs counted, variance posted to the ledger and audited |
| `create_invoice(business_id, contact_id, items, …)` | owner, manager, accountant | invoice + items (+ stock out for product lines) |
| `settle_cod_shipment(cod_shipment_id, account_id, amount_received, courier_fee)` | owner, manager, accountant | ledger `cod_settlement`; courier fee goes to the P&L |
| `purge_business(business_id)` | service_role only | erases a tenant (data-deletion requests) |

Write RPCs without a natural key accept `p_client_ref uuid` and return the same result if retried.
Errors read `code: detail` (`not_authorized`, `invalid_item`, `payment_mismatch`, `insufficient_stock`,
`overpayment`, …), so the app can show an EN/BN message for each code.

## Views (`security_invoker`, so RLS applies)

`v_account_balances`, `v_product_stock`, `v_daily_cash_flow`, `v_profit_and_loss`, `v_contact_dues` (বাকি খাতা),
`v_invoice_balances`, `v_cod_receivables`, `v_register_sessions`.

## Going live

```bash
cd bazaros
supabase link --project-ref <bazaros-project-ref>
supabase db push        # applies migrations only; the demo seed is never pushed
```

Then add `https://bazaros.rupantorsoft.com/**` to Authentication → URL Configuration → Redirect URLs.
