# CLAUDE.md

This repository holds two separate things:

1. **The Rupantorsoft website** (repo root: `index.html`, `saas/`, `games/`, `assets/`, `src/`) plus the
   **ReachFlow** Supabase backend in the root `supabase/` folder. See `README.md`.
2. **BazarOS** in `bazaros/`, a monorepo with its own Supabase project (`bazaros/supabase/`).
   Never mix BazarOS migrations into the root `supabase/` folder, or the other way round.

Every rule below applies to all work under `bazaros/`, and to the BazarOS marketing page.

---

# BazarOS by Rupantorsoft: architectural laws

## 1. Product identity and the two workspace modes

| | |
|---|---|
| Product | **BazarOS** by **Rupantorsoft** |
| App ID | `com.rupantorsoft.bazaros` |
| Web app | `bazaros.rupantorsoft.com` |
| Marketing page | `rupantorsoft.com/saas/bazaros` (served from this repo's `saas/bazaros/`; its source is `bazaros/web/landing/`) |
| Currency / locale | BDT (`৳`), bilingual English + Bengali (বাংলা). Default timezone `Asia/Dhaka`. |

Modules: Cash Flow (ক্যাশ ফ্লো), Expenses (খরচ), Invoicing & dues (ইনভয়েস ও বাকি), Stock (স্টক), offline-first POS.

`businesses.business_type` decides the workspace mode:

- **`retail`**: Counter POS, barcode lookup, product variants, stock movements, thermal receipt printing,
  COD delivery tracking (Inside Dhaka / Outside Dhaka delivery charges, courier receivables).
- **`service`**: hides the POS, barcode and stock UI. Shows client invoicing, recurring retainers,
  operating expenses and multi-account cash flow. Rupantorsoft uses this mode for its own books.

The database is the same for both modes. The mode changes only what the app shows.

## 2. Monorepo layout (`bazaros/`)

```
bazaros/supabase/            PostgreSQL migrations, RLS, RPCs, views, seed, SQL tests (Supabase CLI workdir)
bazaros/apps/bazaros_flutter Flutter app (Android, Web, macOS, Windows): Riverpod, GoRouter, Drift
bazaros/services/api_worker  Node.js + TypeScript: Bangla-safe A4/A5 PDF invoices, SMS due reminders,
                             bKash / SSLCommerz subscription billing webhooks
bazaros/web/landing          Bilingual HTML + Tailwind landing page for rupantorsoft.com/saas/bazaros
```

`bazaros/` is excluded from the Vercel website deployment (`.vercelignore`). To publish the landing page,
copy its build into `saas/bazaros/`.

## 3. Non-negotiable rules

1. **Strict multi-tenancy (RLS).**
   - Every business table has `business_id UUID NOT NULL REFERENCES businesses(id)`.
   - RLS is enabled on every table. Policies use `public.is_business_member(business_id)`, which checks
     `business_members` for `auth.uid()`.
   - References inside a tenant use **composite foreign keys** `(x_id, business_id)`, so a row can never
     point at another tenant's row, even through a buggy RPC.
   - Views are created `WITH (security_invoker = true)`, so a view never bypasses RLS.
2. **The ledger comes first, and it is immutable.**
   - Client code NEVER updates a cash balance or a stock count. No such columns exist.
   - Every money inflow or outflow (POS sales, due collections, expenses, supplier payments, transfers,
     COD settlements, register variances) appends a row to `cash_ledger`.
   - Every inventory change (purchases, POS sales, returns, damages, adjustments) appends a row to
     `stock_movements`.
   - `cash_ledger`, `stock_movements` and `audit_logs` refuse UPDATE and DELETE (by trigger). A correction
     is a new reversing row.
   - Clients can only SELECT ledger and document tables. All writes go through transactional
     `SECURITY DEFINER` RPCs (`create_pos_sale`, `record_expense`, `collect_customer_due`,
     `record_stock_adjustment`, and others), so the stock, invoice, payment and ledger rows commit together.
     Each RPC checks membership and role itself and uses `SET search_path = ''`.
   - Balances, stock on hand, dues, cash flow and P&L are always computed from the ledgers in views.
3. **Offline-first POS and idempotency.**
   - Every sale made offline in Flutter/Drift carries a client-generated `client_sale_id` (UUIDv4).
     Postgres enforces `UNIQUE (business_id, client_sale_id)`. Replaying a sync returns the existing sale
     and never duplicates a bill or deducts stock twice.
   - Other write RPCs take an optional `p_client_ref` UUID for the same guarantee (`rpc_idempotency`).
   - The local Drift sync queue must be flushed before a register session is closed.
4. **Split payments and partial dues.** `sales` has no `payment_method` column. Payments live in
   `sale_payments` (`cash`, `bkash`, `nagad`, `bank`, `due`), so one bill can combine Cash + bKash + Due (বাকি).
   Payment amounts must add up exactly to the bill total. A due needs a customer contact.
5. **Bangla thermal receipts.** ESC/POS 58mm/80mm printers garble Bengali Unicode. The Flutter receipt module
   renders each receipt as a high-contrast monochrome PNG bitmap and sends ESC/POS raster bytes over
   Bluetooth or USB. Never send Bengali text with ESC/POS text commands.
6. **Fraud control and cash reconciliation.**
   - `register_sessions` record opening float, expected cash (from the ledger), counted cash and variance
     for shift closing (ক্যাশ মিলানো). Any variance is posted to the ledger and audited.
   - `audit_logs` is append-only. It records voided bills, price overrides, stock adjustments, backdated
     expenses, manual cash adjustments and register variances.

## 4. Engineering standards

- Money is `NUMERIC(14,2)`. Quantities are `NUMERIC(14,3)` (loose goods are sold by kg or litre).
  Never use `FLOAT`/`REAL`/`DOUBLE` for money, in SQL, Dart or TypeScript. In Dart and TypeScript, carry
  money as integer poisha or as a decimal type, never as a binary float.
- Node.js: TypeScript with `strict: true`.
- Flutter: sound null safety, feature-first folders `lib/features/<module>/{data,domain,presentation}`,
  Riverpod, GoRouter, Drift.
- Every user-facing string has both English and Bengali.
- Secrets never go in the repo. List every variable, with an empty value, in `bazaros/.env.example`, and
  never make up a placeholder key. Browsers only ever get the Supabase anon (publishable) key.
- Schema changes go in a new numbered migration. Never edit a migration that has already been applied.
- `bazaros/supabase/seed/004_seed_demo.sql` is local and demo data only. It is a seed, not a migration,
  so `supabase db push` never sends demo users to production.

## 5. Phase plan

1. **Phase 1:** repo structure, this file, Supabase migrations 001–003, demo seed 004, SQL verification
   tests (tenant isolation, atomic stock and cash).
2. **Phase 2:** `apps/bazaros_flutter` scaffold: Supabase auth, workspace onboarding (retail or service),
   EN/BN localization, Drift schema and sync queue.
3. **Phase 3:** Counter POS (barcode and search, cart hold, split payments, offline checkout) and the
   monochrome bitmap thermal receipt generator.
4. **Phase 4:** Inventory, invoicing and the due ledger (বাকি খাতা), expenses, the real-time cash flow
   dashboard and daily closing (ক্যাশ মিলানো).
5. **Phase 5:** `services/api_worker` (Bangla PDF invoices, SMS reminders, bKash/SSLCommerz webhooks) and
   `web/landing`.

Stop for review at the end of each phase.

## 6. Commands

```bash
cd bazaros
supabase start                       # local stack on ports 553xx (separate from ReachFlow)
supabase db reset                    # apply migrations 001–003, then seed 004
psql "postgresql://postgres:postgres@127.0.0.1:55322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verify_phase1.sql
./supabase/tests/run_local_pg.sh     # the same tests on a throwaway plain Postgres 15+ (no Docker)
```
