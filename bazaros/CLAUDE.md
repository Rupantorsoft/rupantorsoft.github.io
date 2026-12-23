# CLAUDE.md: BazarOS by Rupantorsoft

BazarOS is a **web-first, multi-tenant SaaS (installable PWA)** for Bangladeshi SMEs and service businesses:
Cash Flow (ক্যাশ ফ্লো), Expenses (খরচ), Invoicing & Dues (ইনভয়েস ও বাকি), Stock (স্টক) and a Counter POS.
There is **no mobile app yet**. All business logic lives in PostgreSQL RPCs and clean API endpoints, so a
future Flutter app can use the same Supabase backend unchanged.

This folder (`bazaros/`) is a self-contained Next.js app inside the Rupantorsoft website repository. The rest
of the repo (static site, Post Pilot, ReachFlow and the root `supabase/` folder) is NOT BazarOS. Never mix
BazarOS migrations into the root `supabase/` folder, or the other way round.

## 1. URL, routing and base path

| | |
|---|---|
| Production URL | `https://rupantorsoft.com/saas/bazaros` |
| Next.js `basePath` | `/saas/bazaros`, defined once in `src/lib/base-path.ts` and imported by `next.config.ts` |
| Landing | `/saas/bazaros` |
| Auth | The shared login at `/auth/login` (`../console`). `/saas/bazaros/login` and `/signup` lead there |
| Workspace | `/saas/bazaros/app/{pos,inventory,invoices,contacts,expenses,cashflow,closing,audit,settings}`, `/app/pos/bills`, `/app/settings/billing` |
| Platform admin | `/saas/bazaros/admin`, `/admin/businesses` (+ `/[id]`), `/admin/payments` (Rupantorsoft staff only, §4d) |
| API | `/saas/bazaros/api/...` (Route Handlers; webhooks under `/saas/bazaros/api/webhooks/...`) |
| PWA | `manifest.webmanifest`: `start_url: /saas/bazaros/app/pos`, `scope: /saas/bazaros/` |

- Next.js auto-prefixes `basePath` on `<Link>`, `router.push`, `redirect()` and `/_next` assets. It does NOT
  prefix raw `fetch()` URLs, `<img src>`, `next/image` src, cookie paths or the service-worker scope. Use
  `withBasePath()` from `src/lib/config.ts` for those, and never hand-write a root `/...` URL for them.
- Never pass `withBasePath()` output to `<Link>` or the router (that would double the prefix).
- `redirect()` from `next/navigation` adds `basePath` in Server Components and Server Actions, but NOT inside
  Route Handlers (`route.ts`). There, return `NextResponse.redirect(publicAppUrl(path, request.nextUrl.origin))`.
- Absolute redirects (Route Handlers, `src/proxy.ts`) use `publicAppUrl()`/`publicOrigin()`: behind the
  rupantorsoft.com rewrite the request's own host can be the deployment's `*.vercel.app` host, so the public
  origin comes from `NEXT_PUBLIC_SITE_URL`. `next.config.ts` trusts Server Actions from that host only.
- `request.nextUrl.pathname` (proxy, Route Handlers) and `usePathname()` exclude the base path.
- Post-login `?next=` targets always go through `safeNext()` (no open redirects).
- Supabase Auth redirects come from `NEXT_PUBLIC_SITE_URL` (must end with `/saas/bazaros`);
  the callback is `authCallbackUrl()` = `${NEXT_PUBLIC_SITE_URL}/auth/callback`.
- **Session:** the shared HttpOnly cookie `rs-session` of rupantorsoft.com (`src/lib/supabase/session-cookie.ts`).
  `src/proxy.ts` checks and renews it. The browser can't read it: `getSupabaseBrowserClient()` asks `/auth/token` for a
  short-lived token. Never call `supabase.auth.*` in a Client Component; use `getAccessToken()`.
- BazarOS's own session from before (`sb-bazaros-auth`, `Path=/saas/bazaros`) is accepted until `OWN_SESSIONS_END`, so
  counters stay signed in, and is removed once the shared one is there. `NEXT_PUBLIC_SHARED_SESSION=off` goes back to
  BazarOS's own login pages; use it for local development and e2e, which run without the console.
- Deployment (`DEPLOY.md`): BazarOS is its own Vercel project `bazaros` (Root Directory `bazaros`, production
  `https://bazaros.vercel.app`). `bazaros/vercel.json` pins its functions to `hnd1` (Tokyo), next to the Supabase
  database (`ap-northeast-1`): every page makes several database round trips, so the two must stay in one region. The website's root `vercel.json` rewrites `/saas/bazaros` and
  `/saas/bazaros/:path*` there, as it does for Post Pilot, and redirects `/bazaros/*` to `/saas/bazaros` so the
  source folder is never served as files. Never list `bazaros/` in the root `.vercelignore`: Vercel applies
  that file to every project built from this repo, and the BazarOS build would get no files.
- Production database: the shared Supabase project "Rupantorsoft Database" (also used by Post Pilot and
  ReachFlow; nothing clashes). It has no migration history table, so apply new BazarOS migrations with the
  SQL editor or the Management API `database/query` endpoint, NOT `supabase db push`. Its Post Pilot
  sign-up trigger also gives every new user an empty Post Pilot workspace.

## 2. Product identity and workspace modes

- Brand: **BazarOS by Rupantorsoft**. Public pages use the shared rupantorsoft.com navbar
  (`src/components/site-header.tsx`: software and games dropdowns, mobile menu) and footer, plus a breadcrumb
  back to `https://rupantorsoft.com/saas`. Auth pages show both logos (Rupantorsoft | BazarOS). The app shows a
  subtle "Rupantorsoft SaaS" footer badge. Links to the rest of the site are absolute (`site-links.ts`).
- **Design system = rupantorsoft.com.** Dark "ink" surfaces (`ink-950 #060b18`), cyan brand (`brand-400 #22cdf0`),
  cyan→violet `.text-gradient`, `bg-grid` + `bg-glow` backdrops, pill buttons, glass cards, `auth-card`/`auth-seg`,
  `icon-tile`, `pill-live`. Fonts: **Hind Siliguri** (body, Bangla + Latin) and **Space Grotesk** (display).
  The tokens and component classes in `src/app/globals.css` are ported from the repo-root `src/styles.css`
  and `tailwind.config.js`: keep them in step, and reuse those classes instead of inventing new styles.
  New pages copy the structure of the existing product pages (Post Pilot, ReachFlow).
- **App shell = the Rupantorsoft app bar** shared with ReachFlow and Post Pilot (`src/app/app/layout.tsx`, ported
  from ReachFlow's `mountShell` in `assets/js/reachflow/core.js`): Rupantorsoft logo | product chip (BazarOS +
  business name) on the left, a segmented pill menu in the middle (`AppNav`; a scrollable row under the bar below
  `xl`), and the main action ("নতুন বিক্রি"/"নতুন ইনভয়েস") plus the avatar account menu (`AccountMenu`: business,
  mode, role, switch business, settings, billing, audit log, all software, logout) on the right. Fixed glow + grid
  backdrop, content `max-w-7xl`. No sidebar.
- **Bangla first.** The whole product is in Bangla by default for every visitor (whatever the browser language),
  with wording matching the main site ("লগইন", "ফ্রি শুরু করুন"; product names stay in English). English is an
  opt-in toggle. Every user-facing string lives in `src/i18n/dictionaries/{bn,en}.ts` (typed against each other,
  so a missing key fails the build). Server components use `getI18n()`, client components `useI18n()`. The
  choice is the `bazaros-lang` cookie (Path=/saas/bazaros). Numbers inside Bangla text use Bangla digits
  (`localDigits()`, `formatBDT(…, { lang })`). Mark Bangla text `lang="bn"` on English pages.
- Currency BDT (`৳`) with lakh/crore grouping (`৳1,23,456.50`, `৳১,২৩,৪৫৬.৫০`); use `formatBDT()`.
  Timezone `Asia/Dhaka`.
- `businesses.business_type` decides the workspace mode (same database for both):
  - `retail`: Counter POS, USB/keyboard barcode scanner input, product variants, stock movements, 58mm/80mm
    Bangla thermal receipts, COD tracking (Inside/Outside Dhaka area, a delivery charge typed per order or free delivery, courier receivables).
  - `service`: hides POS, barcode and stock screens. Puts client invoicing, recurring retainers, operating
    expenses and multi-account cash flow first. Rupantorsoft uses this mode for its own books.

## 3. Stack

- Next.js 16 (App Router, TypeScript `strict`, `basePath`). Next 16 differs from older versions you may know:
  middleware is now `src/proxy.ts` (`export function proxy`). Before writing Next.js code, read the relevant
  guide in `node_modules/next/dist/docs/`.
- Tailwind CSS v4 + shadcn/ui (`components.json`, restyled to the Rupantorsoft dark theme) + Lucide icons + Recharts.
- Supabase: Postgres, Auth, RLS, RPCs, Realtime. Use `@supabase/ssr` clients in `src/lib/supabase/`
  (`client.ts` for the browser, `server.ts` for the server, `proxy.ts` refreshes the session).
  Typed by `src/lib/database.types.ts` (regenerate with `npm run db:types` after any schema change).
- Offline-resilient POS: PWA + Dexie.js (IndexedDB) for the cached catalog and the offline sale queue, with
  automatic background sync on reconnect.
- Server endpoints: Route Handlers under `/saas/bazaros/api/...` for A4/A5 Bangla PDF invoices, SMS
  due reminders and bKash/SSLCommerz subscription webhooks. Keep them thin: logic stays in SQL RPCs.

## 4. Non-negotiable rules

1. **Strict multi-tenancy (RLS).** Every tenant table has `business_id UUID NOT NULL REFERENCES
   businesses(id)`. RLS is on for every table, via `public.is_business_member(business_id)`
   (`business_members` × `auth.uid()`). References inside a tenant are composite `(x_id, business_id)`
   foreign keys. Views are `security_invoker`. The browser only ever holds the anon key. The service-role
   key is server-only and used only for webhooks and cron.
2. **Immutable, ledger-first accounting.**
   - Frontend code NEVER changes balances or stock. No such columns exist.
   - Every money inflow or outflow (POS sales, invoice payments, due collections, expenses, supplier
     payments, transfers, COD settlements, register variances) appends to `cash_ledger`. Every inventory
     change appends to `stock_movements`. Both, and `audit_logs`, refuse UPDATE/DELETE/TRUNCATE (triggers).
     A correction is a reversing row.
   - Clients can only SELECT documents and ledgers. Writes go through atomic `SECURITY DEFINER` RPCs
     (`create_pos_sale`, `void_pos_sale`, `record_expense`, `collect_customer_due`, `record_stock_adjustment`,
     `transfer_between_accounts`, `create_invoice`, `open/close_register_session`, …). Each RPC checks the
     caller's role and uses `SET search_path = ''`.
   - Balances, stock, dues, cash flow and P&L come from views (`v_account_balances`, `v_product_stock`,
     `v_daily_cash_flow`, `v_profit_and_loss`, `v_contact_dues`, …).
3. **Idempotent web POS.** Every browser sale has a client-generated `client_sale_id` (UUIDv4, from
   `crypto.randomUUID()`), created once when the bill is started and stored with it in Dexie. Postgres has
   `UNIQUE (business_id, client_sale_id)`, so retries, double clicks and offline re-syncs return the same
   sale. Other write RPCs take an optional `p_client_ref` UUID for the same guarantee. The offline queue must
   be empty before a shift (register session) is closed (parked `failed` bills only warn: they may never sync).
4. **Split payments and partial dues.** `sales` has no `payment_method`. Payments live in `sale_payments`
   (`cash`, `bkash`, `nagad`, `bank`, `due`), so one bill can be Cash + bKash + Due (বাকি). Payments must add
   up exactly to the total. A due needs a customer.
5. **Browser-native Bangla printing.** 58mm/80mm thermal receipts are HTML with `@media print` CSS
   (`@page { size: 58mm auto }` / `80mm`) and the app's Bangla font (Hind Siliguri), printed with `window.print()`, so Bangla is
   rendered by the browser. Never send ESC/POS text commands. A4/A5 invoices are print-ready HTML (shop logo,
   Bangla/English labels, payment history) and can also be downloaded as PDF from the API.
6. **Cash reconciliation and fraud audit.** `register_sessions` record opening float, expected cash (from
   the ledger), counted cash and variance for shift closing (ক্যাশ মিলানো). The variance is posted to the
   ledger. `audit_logs` (append-only) records voids, price overrides, backdated expenses, stock adjustments,
   manual cash entries and register variances.
7. **Money precision.** Postgres: money `NUMERIC(14,2)`, quantities `NUMERIC(14,3)`; never FLOAT. TypeScript:
   money is integer **poisha** (`Poisha`) and quantities integer **milli-units** (`Milli`) from
   `src/lib/money.ts`. Convert at the boundary with `toPoisha()`/`toMilli()`, send amounts to RPCs as decimal
   strings (`toDecimalString()`), never do arithmetic on taka floats, and never use `parseFloat` for money.

## 4a. Counter POS architecture (Phase 3; `src/features/pos/`)

- **Write to the device first.** A completed sale goes into the Dexie `outbox` in ONE IndexedDB transaction,
  together with its receipt number and the clearing of the saved bill (`enqueueSale`). Only then is it pushed
  to `create_pos_sale`. Never call the sale RPC directly from UI code.
- **Receipt numbers are made on the device:** `<branch code>-<terminal code>-<6-digit sequence>` (e.g.
  `MAIN-K7Q2-000042`), so an offline receipt prints its final number. The terminal code is random per browser.
- **Sync (`syncOutbox`)** is at-least-once and strictly oldest-first. Network errors / 5xx / timeouts back off
  and stop the run (order matters: a customer created offline must reach the server before the sale that uses
  it). Business errors (`isPermanent`) are parked as `failed` for a manager and the run continues. Retries are
  safe because sales are idempotent on `client_sale_id` and contacts are inserted with their own id +
  `ON CONFLICT DO NOTHING`. A signed-out device (`isSignedOut`) and a locked shop (`isPlanEnded`) keep the queue as it is
  until the next login or renewal. A new customer whose phone the shop already has becomes the existing one
  (`mergedInto`; unsent sales are pointed at it). Synced entries are dropped after 30 days.
- Two POS tabs start from the same saved bill and `client_sale_id`: `enqueueSale` treats the same content as a double
  submit and gives a different bill its own id.
- The bill on screen (with its `client_sale_id`) is saved in Dexie on every change, so a reload or crash never
  loses it or creates a second sale. Holds are separate Dexie rows.
- Cart maths (`cart.ts`) must stay identical to the RPC: `round(qty × price, 2) − discount`, integer poisha.
  `checkoutProblem()` mirrors the RPC's checks so the UI never sends a sale the server would reject.
- The catalog, customers and this branch's stock are downloaded into Dexie (on open, every 5 min, and on
  demand). Shown stock = downloaded stock − this device's unsynced sales.
- The POS renders client-side only (`pos-loader.tsx`, `ssr: false`): Dexie needs IndexedDB.
- The service worker (§4c) keeps the POS page and its assets, so the installed POS also STARTS offline.
- **Bills** (`/app/pos/bills`, `bills-view.tsx`): the day's synced bills by date. Owners/managers void a bill
  there (`voidSaleAction` → `void_pos_sale`, reason required); cashiers only see the list.
  The same list (`DayBills`) is the "Counter bills" tab of `/app/invoices` in retail mode. Bills are not invoices:
  they never count in the invoice totals, filters or export.
- **Receipts** (`receipt.tsx`) are HTML in a `#bazaros-print` portal, the only thing visible under
  `@media print`; width 58mm or 80mm per device (`usePrinterSettings`); printed in the shop's receipt language
  (`businesses.default_locale`), not the cashier's UI language. Black on white only.

## 4b. Back-office screens (Phase 4)

- Screens: `/app/inventory` (retail), `/app/invoices` (+ `/new`, `/[id]`), `/app/contacts` (+ `/[id]` = বাকি খাতা),
  `/app/expenses`, `/app/cashflow`, `/app/closing`. Each lives in `src/features/<module>/` (`actions.ts` +
  client views); the page is a Server Component that reads through RLS.
- **Writes are Server Actions** that call an RPC (or a plain RLS-guarded insert/update for master data) and
  return `ActionState`. Map RPC errors with `rpcErrorMessage(t, error)` so users see their language. Amounts
  go to RPCs as exact decimal strings (`toDecimalString`) — never JS floats. Money-moving forms carry a
  per-open `client_ref` UUID (retries are idempotent).
- Role checks in the UI (`canManage`, `canAccount` in `src/lib/permissions.ts`) only hide buttons; the
  database is the real gate.
- **Removing a stock item** (`removeVariantAction`) sets `product_variants.is_active = false`, never a delete: bills,
  invoices and `stock_movements` refer to the row. `v_product_stock` still returns removed variants, so every screen
  that reads it filters with `removedVariantIds()`. Restore from "Removed items" on `/app/inventory`. A counter sale made
  from an old catalog is parked as failed (`invalid_item`) until the item is restored and the sync retried.
- **Removing a customer or supplier** (`removeContactAction`, owner/manager) sets `contacts.is_active = false`, never a
  delete: bills, invoices and `cash_ledger` refer to the row. `v_contact_dues` still returns removed customers, so the
  contacts page filters them (their due leaves the total too). Restore from "Removed contacts". They keep their phone
  number (unique per shop and type), so the POS catalog downloads them flagged `removed`: the picker hides them, and adding
  that number again restores the same customer through the outbox (`enqueueCustomerRestore`).
- **Product photos** (migration 011): one per product, shared by its variants. The browser shrinks the photo first
  (`preparePhoto`, 800 px, WebP/JPEG), the Server Action uploads it to the public-read bucket `bazaros-products` as
  `<business_id>/<random>.webp`, and `products.image_url` keeps that PATH, never a URL. Show it with `<ProductPhoto>`.
  A changed photo gets a new name, so browsers may keep each file for a year.
- New SQL for this phase: `create_product`, `void_expense` (+ `expense_void` ledger type), `void_invoice`,
  views `v_customer_statement` and `v_sales_by_method` (migrations 005–006, tested by `verify_phase4.sql`).
- **Realtime** (`LiveRefresh`): call `supabase.realtime.setAuth(session.access_token)` BEFORE joining a
  channel. A channel joined with the anon key reports "SUBSCRIBED" but RLS silently drops every row.
  "SUBSCRIBED" also doesn't mean changes are streaming yet: an idle Realtime starts its change stream during the
  first join and drops changes from those seconds. `LiveRefresh` therefore catches up by itself (refresh 4 s and
  12 s after subscribing, on tab focus, and every 30 s while not live).
- Every workspace route shows `src/app/app/loading.tsx` instantly while the next page's data loads; keep it.
- After an action whose result would vanish on revalidation (closing a shift), `redirect()` to a URL that
  carries the result (`/app/closing?closed=<id>`) and render it on the server.
- Invoices (A4/A5) print through the same `#bazaros-print` portal as receipts; labels are bilingual
  ("মোট / Total"), amounts and dates use the shop's language.
- Ledger memos written by the RPCs are fixed English strings ("Sale MAIN-…", "Due collection", "Cash short at
  shift close", …) and stay that way in the database (append-only, and the API keeps them). Show memos through
  `localizeMemo(memo, t)` (`src/lib/ledger-memo.ts`); a new system memo pattern needs an entry there.
- Exports: `ExportMenu` → CSV (UTF-8 BOM, Excel-safe Bangla) and a dependency-free single-sheet `.xlsx`
  (`src/lib/export.ts`). Export money as numbers so spreadsheets can sum it.
- Charts: Recharts, colours validated with the dataviz palette validator against the dark panel surface
  (money in `#0b8fb4`, money out `#8b5cf6`); always a legend for 2+ series, a hover tooltip and a table view.

## 4c. Roles, audit, billing, PWA (Phase 5)

- **Role guards.** `src/features/workspace/sections.ts` maps each section to workspace modes AND member roles.
  Every page and Server Action under `/app/<section>` starts with `requireSection("<section>")`
  (`src/features/workspace/guard.ts`), which redirects to `/app` when the mode or role doesn't allow it.
  The app bar's pill menu shows `navSectionsFor(mode, role)` (audit and settings are in the avatar menu);
  `/app` lands on `homeSection(mode, role)`.
  Cashiers get the counter only: POS, contacts (due collection), closing, settings.
  The database matches this: since migration 007, cashiers can't read `expenses` or `cash_ledger` rows outside
  the cash drawer, except `due_collection` rows (migration 013), or a due paid by bKash would look unpaid to them. Product cost prices are still readable by every member through the API (the POS catalog);
  hiding them needs a column-level redesign, which is not done.
- **Audit log** (`/app/audit`, owner/manager/accountant): read-only view of `audit_logs` with group filters,
  paging and export. Labels and one-line details come from `src/features/audit/describe.ts`. A new
  `app_private.audit(...)` action needs a label in `audit.actions.<group>.<name>` (both dictionaries).
- **Subscription billing** (`/app/settings/billing`, owner only):
  - Prices: `app_private.billing_plans` (read through `get_billing_plans()`) is what is charged;
    `src/features/landing/pricing.ts` is what the landing page shows. `pricing.test.ts` keeps them equal.
  - Flow: `POST /api/billing/checkout` (same-origin form) → `start_subscription_payment()` as the owner (the
    database prices it) → gateway session → 303 to bKash / SSLCommerz → back to
    `/api/webhooks/bkash/callback` or `/api/webhooks/sslcommerz/{ipn,return}` → `src/lib/billing/settle.ts`.
  - Trust: nothing a browser or callback sends is believed. bKash is EXECUTEd/QUERYd server-side;
    RupantorPay is asked through verify-payment and must return our payment id; SSLCommerz VALID is re-checked with the validation API, and failures need a valid `verify_sign`. Only
    then does the service-role client (`src/lib/supabase/admin.ts`, server-only) call
    `complete_subscription_payment()` / `fail_subscription_payment()`, which are idempotent, re-check amount
    and currency, never downgrade a paid payment, and write the audit log. A checkout canceled only because a
    newer one was started (`superseded`) can still be completed if the gateway confirms it was paid (migration 013).
  - The service-role key is used ONLY in `src/lib/billing/` and the `/api/billing` + `/api/webhooks` routes.
  - e2e billing tests run against `e2e/mock-gateway.mjs` (see `playwright.config.ts` for the test-only env).
- **PWA.** `public/sw.js` (scope `/saas/bazaros/`): cache-first for `/_next/static`, network-first for pages,
  keeps only the POS page (+ `/offline`), never caches `/api` or `/auth`. The login page posts `clear-pages`
  so a signed-out counter PC can't reopen the last user's POS offline. Registered in production builds only
  (`ServiceWorkerRegistrar` in the workspace layout). Bump `VERSION` in `sw.js` when its caching rules change.
  Icons: `public/icons/` (generated from `bazaros.svg`, the same mark as `BazarosMark`).

## 4d. Platform admin panel (`/admin`; `src/features/admin/`)

- Rupantorsoft's own view of BazarOS customers: overview, businesses, subscription payments. It is NOT a tenant
  role: access is a row in `app_private.platform_admins`, added from the SQL editor only (`DEPLOY.md` §6).
- Every page and Server Action starts with `requirePlatformAdmin()` (404 for anyone else), and every
  `bazaros_admin_*` RPC (migration 008) checks again. Admins act as themselves; never use the service-role key here.
- **Tenant privacy:** admins see identity, plan and row COUNTS, never a shop's amounts, contacts or ledgers. Admin
  rights add no RLS access. Keep it that way.
- Writes: `bazaros_admin_record_payment` (money received by hand, provider `manual`, settled through
  `complete_subscription_payment()`, unique reference) and `bazaros_admin_set_subscription` (plan, status, last day;
  reason required). Both go to the shop's own audit log, shown there as done by "Rupantorsoft" (`isPlatformAction`).
- The stored status stays `trialing`/`active` after the end date; the RPCs work out `expired` from the dates.
- These changes lock or unlock the shop at once when the plan lock is on (§4e).

## 4e. Plan lock (migration 009)

- A shop without a running trial or plan is locked until it renews. OFF in production until
  `app_private.plan_lock.enabled_at` is set (`DEPLOY.md` §7); on in the local demo seed. `grace_days` (3) and
  `lock_trials` (true) are in the same row. Canceled locks at once; Free with no end date never locks.
- The state is worked out from the dates on every call (`app_private.plan_lock_at`); nothing is stored or scheduled.
- **Database = the gate, writes only:** `app_private.require_role()` raises `plan_ended: …`, and a trigger does the
  same for direct table writes. A new write RPC gets this by starting with `require_role()`; a new client-writable
  tenant table needs the `forbid_write_when_locked` trigger. Only `start_subscription_payment` uses
  `require_member_role()` (no lock check), so owners can pay. Reads are never refused; nothing is deleted.
- **App:** `requireSection()` sends a locked shop to `/app/locked`; only billing passes `allowLocked`. `PlanNoticeBar`
  shows from 7 days before the lock. If the lock state can't be read, the app stays open (the database still refuses).
- **POS:** `plan_ended` is never a failed sale. It stays `pending`, the POS goes to `/app/locked` once open dialogs
  are closed, and the queue is sent after the renewal.

## 4f. Team (Settings → Team; `src/features/team/`, migration 010)

- The shop's `owner` is shown as **Admin**. Only owners manage the team; managers see it read-only; cashiers and
  accountants don't see it. Assignable roles: manager, cashier, accountant. Owner rows are protected (`N/A`).
- `business_members` is written ONLY by `bazaros_invite_member`, `bazaros_set_member_role`, `bazaros_remove_member` and
  `bazaros_accept_invites`: clients have no write grant. All are audited (`team.*`), and the first three obey the plan lock.
- Adding someone always creates a `business_invites` row, never an account or an email, and never says whether that email
  is registered. `acceptInvites()` (on `/app` and `/onboarding`) turns it into a membership once the person is signed in
  with that CONFIRMED email. Email confirmation must stay on in Supabase Auth, or anyone could claim an invite.
- The `?` help lists screens from `sections.ts`; what a role can't do is in `t.team.notes`. Update it when a role changes.

## 4g. Business name and several businesses per login

- Owners rename a business in Settings (`renameBusinessAction`, a plain RLS-guarded update of `name`/`name_bn`). Receipts and
  invoices read the name live, so old documents print with the new one. The trigger in migration 012 audits it (`business.renamed`).
- One login can own several businesses. `/onboarding` doubles as "Add another business" for someone who already has one; the
  link is in the account menu and Settings, for owners of an unlocked shop. Each business is a separate tenant with its own plan.
- **One free trial per owner** (`create_business_workspace`, migration 012). Every later business starts with no plan (status
  `expired`, no dates; lock reason `no_plan`) and is locked until a plan is paid or set by an admin, even while the plan lock (§4e) is off.
- The active business is one cookie (`bazaros-biz`) shared by all tabs, and Server Actions write to it. `OtherTabGuard` covers a
  tab that still shows another business, so nothing is saved to the wrong shop. Keep it in the workspace layout.

## 5. Engineering standards

- TypeScript `strict` + `noUncheckedIndexedAccess`. No `any` in app code.
- Feature-first: `src/app/(…)/` for routes, `src/features/<module>/` for module components, hooks and
  queries, `src/lib/` for shared code, `src/components/ui/` for shadcn components.
- **PostgREST returns at most 1000 rows per request, whatever `.limit()` says.** Lists and totals that can grow use
  `fetchAll` (`src/lib/fetch-all.ts`) with a unique last `.order()`. Never read `.data ?? []` without checking `.error`
  (`rowsOf` does both): a failed query must show the error page, not ৳0.
- Secrets never go in the repo. Every variable is listed (blank) in `.env.example`. Never make up a key.
- Schema changes go in a new numbered migration in `supabase/migrations/`. Never edit an applied migration.
- `supabase/seed/004_seed_demo.sql` is local demo data: a seed, not a migration, so `supabase db push`
  never sends it to production.
- Before finishing work: `npm run check` (typecheck, lint, unit tests, build), `npm run e2e` against
  `npm run build && npm run start`, and, for SQL changes, `npm run db:reset && npm run db:verify`.
- Workspace routes: `/app/<section>`; which sections each mode shows is in `src/features/workspace/sections.ts`.
  Pages under `/app` call `requireWorkspace()` (session + active business, else redirect).

## 6. Phase plan (stop for review after each phase)

1. **Phase 1:** this file, Next.js scaffold (basePath, Tailwind, Supabase clients), SQL migrations 001–003,
   seed 004, SQL verification script.
2. **Phase 2:** bilingual landing page (BDT pricing, interactive feature preview, link to
   rupantorsoft.com/saas), Supabase Auth (login, signup, callback), workspace onboarding (retail/service).
3. **Phase 3:** Web Counter POS (`/app/pos`): keyboard/barcode lookup, cart holds, split payments, Dexie
   offline queue + sync badge, 58mm/80mm Bangla receipts.
4. **Phase 4:** Inventory, Invoices & Baki Khata, Contacts, Expenses, real-time Cash Flow + Daily Closing,
   CSV/Excel export.
5. **Phase 5:** scoped PWA (service worker, icons), role guards, audit-log viewer, bKash/SSLCommerz webhooks,
   the rupantorsoft.com reverse-proxy rewrite.

## 7. Commands (run in `bazaros/`)

```bash
npm install
npm run db:start      # local Supabase (API :55321, DB :55322, Studio :55323); applies migrations + seed
npm run db:reset      # re-apply migrations 001–013 and seed 004
npm run db:verify     # every supabase/tests/verify_*.sql (RLS, ledger, POS, Phase 4–5 RPCs) - rolls back
npm run db:lint       # Supabase database linter
npm run db:types      # regenerate src/lib/database.types.ts
npm run dev           # http://localhost:3000/saas/bazaros
npm run check         # typecheck + lint + unit tests + build
npm run e2e           # Playwright end-to-end tests (needs db:start and a running server on :3000; billing
                      # tests need the mock-gateway env from playwright.config.ts)
npm run db:test-local # migrations + seed + verification on a throwaway Postgres 15+, no Docker
```

Demo logins (local only, password `BazarOS-demo-2026`): `rahim@bazaros.test` (retail owner),
`karim@bazaros.test` (cashier), `nadia@bazaros.test` (service owner), `admin@bazaros.test` (platform admin, `/admin`).
