# Deploying BazarOS to `https://rupantorsoft.com/saas/bazaros`

BazarOS runs as its **own Vercel project** and is served on the main domain through a rewrite in the
website's root `vercel.json`, the same way Post Pilot is. The visitor only ever sees `rupantorsoft.com`.

```
browser ──► rupantorsoft.com/saas/bazaros/…  (website project, root vercel.json rewrite)
                         │
                         ▼
            <bazaros project>.vercel.app/saas/bazaros/…  (this folder, basePath /saas/bazaros)
                         │
                         ▼
                 Supabase (Postgres + Auth + Realtime)
```

Because of `basePath`, every BazarOS URL (pages, `/_next` assets, the manifest, `sw.js`, the API) lives
under `/saas/bazaros`, so nothing collides with the static site, Post Pilot or ReachFlow.

## Current production setup

| | |
|---|---|
| Database | Supabase project **Rupantorsoft Database** (`byekvckxvsqsxpsiefzl`), shared with Post Pilot and ReachFlow. BazarOS adds its own tables, functions and the `app_private` schema; no names clash. |
| App | Vercel project **bazaros** in the rupantorsoft team, Root Directory `bazaros`, production `https://bazaros.vercel.app` |
| Public URL | `https://rupantorsoft.com/saas/bazaros` through the root `vercel.json` rewrite |
| Auth redirect | `https://rupantorsoft.com/saas/bazaros/**` is in the allowed redirect URLs. The Site URL stays Post Pilot's. |

Sharing the database has two side effects: Post Pilot's sign-up trigger gives every BazarOS user an empty Post
Pilot workspace, and the free plan's limits (500 MB, and 2 auth emails/hour with the built-in mailer) are shared.
Set up custom SMTP in Supabase → Authentication → Emails before inviting real users.

New migrations: this database has no migration history table, so do NOT use `supabase db push` against it.
Apply each new `supabase/migrations/NNN_*.sql` in the Supabase SQL editor (or the Management API
`database/query` endpoint), in order, inside `begin; … commit;`.

## 1. Supabase (if BazarOS ever gets its own project)

1. Create a Supabase project (region close to Bangladesh, e.g. Singapore).
2. Apply the migrations, **not** the demo seed:
   ```bash
   npx supabase link --project-ref <project-ref>
   npx supabase db push
   ```
   This applies `supabase/migrations/001` … `007`. `supabase/seed/004_seed_demo.sql` is local demo data
   and is never pushed.
3. Authentication → URL Configuration:
   - **Site URL:** `https://rupantorsoft.com/saas/bazaros`
   - **Redirect URLs:** `https://rupantorsoft.com/saas/bazaros/auth/callback`
4. Copy the project URL, the anon (publishable) key and the service-role key for step 2.

## 2. Vercel project for BazarOS

1. New Project → import this repository → **Root Directory: `bazaros`** (framework: Next.js).
2. Environment variables (Production), from `.env.example`:

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_SITE_URL` | `https://rupantorsoft.com/saas/bazaros` (must end with `/saas/bazaros`) |
   | `NEXT_PUBLIC_SUPABASE_URL` | the Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the anon / publishable key (the only key the browser gets) |
   | `NEXT_PUBLIC_SHARED_SESSION` | empty = the shared login at `/auth`; `off` = BazarOS's own login pages (redeploy after changing it) |
   | `SUPABASE_SERVICE_ROLE_KEY` | service-role key (**server only**; used by payment webhooks) |
   | `RUPANTORPAY_API_KEY` | from rupantorpay.com → Brands (§12); leave `RUPANTORPAY_BASE_URL` empty |
   | `BKASH_BASE_URL`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`, `BKASH_USERNAME`, `BKASH_PASSWORD` | from bKash (sandbox first; the default URL is the sandbox) |
   | `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_SANDBOX` | from SSLCommerz (`SSLCOMMERZ_IS_SANDBOX=false` for live) |

   Leave a gateway's variables empty to hide it on the billing page. With none set, the billing page says
   online payment isn't set up yet.
3. `NEXT_PUBLIC_SITE_URL` is read at **build** time too (Server Action origin check, public redirects), so
   redeploy after changing it.
4. Deploy, and note the project's production URL, e.g. `https://<bazaros-project>.vercel.app`.
   Check it directly: `https://<bazaros-project>.vercel.app/saas/bazaros/api/health` → `{"ok":true,…}`.

## 3. The rupantorsoft.com rewrite (root `vercel.json`) — done

The root `vercel.json` has these rewrites (and redirects `/bazaros/*` to `/saas/bazaros`, because the website
deployment includes the `bazaros/` source folder). Never add `bazaros/` to the root `.vercelignore`: Vercel applies
it to the BazarOS project too, and the build then fails with "No Next.js version detected".

Original instructions, for reference:

Add these two rewrites next to the Post Pilot ones, using **the exact production URL from step 2.4**
(a guessed `*.vercel.app` name could belong to someone else):

```json
{ "source": "/saas/bazaros", "destination": "https://<bazaros-project>.vercel.app/saas/bazaros" },
{ "source": "/saas/bazaros/:path*", "destination": "https://<bazaros-project>.vercel.app/saas/bazaros/:path*" }
```

Notes:
- The website must not contain a static `saas/bazaros/` folder: Vercel serves static files before rewrites.
- Redirects that BazarOS issues are built from `NEXT_PUBLIC_SITE_URL`, never from the deployment's own
  host, so users stay on `rupantorsoft.com`.
- Auth cookies are `sb-bazaros-auth` with `Path=/saas/bazaros`, so they are never sent to the other apps
  on the domain.
- `next.config.ts` trusts Server Actions whose Origin is the `NEXT_PUBLIC_SITE_URL` host.

## 4. Payment gateways

Register these URLs with the gateway where it asks for them:

| | URL |
|---|---|
| bKash callback (sent with each payment; whitelist the domain if bKash asks) | `https://rupantorsoft.com/saas/bazaros/api/webhooks/bkash/callback` |
| SSLCommerz IPN (server-to-server; set in the merchant panel too) | `https://rupantorsoft.com/saas/bazaros/api/webhooks/sslcommerz/ipn` |
| SSLCommerz success / fail / cancel (sent with each session) | `https://rupantorsoft.com/saas/bazaros/api/webhooks/sslcommerz/return?result=…` |
| RupantorPay success / cancel / webhook (sent with each payment) | `https://rupantorsoft.com/saas/bazaros/api/webhooks/rupantorpay/…` |

How a payment is trusted:
- The **price comes from the database** (`app_private.billing_plans`, migration 007), never from the browser.
- bKash: the callback's query string is only a hint. The server EXECUTEs (or QUERYs) the payment with
  bKash, and checks the invoice number, amount and currency before `complete_subscription_payment()` runs.
- SSLCommerz: a VALID notification is re-checked with the validation API (tran_id, amount, currency).
  Failure notifications must carry a valid `verify_sign` to be recorded.
- RupantorPay: its redirect and webhook are unsigned, so they only name a transaction. The server asks its
  verify endpoint, which must answer COMPLETED with our own payment id in `metadata`, then the amount and currency are checked.
- `complete_subscription_payment()` is idempotent and service-role only. A replayed callback or the IPN
  arriving after the browser return changes nothing, and a wrong amount is refused and audited.

Prices live in two places that a unit test keeps equal: `app_private.billing_plans` (what is charged) and
`src/features/landing/pricing.ts` (what the landing page shows). To change a price, add a new migration
that updates `app_private.billing_plans` and update `pricing.ts` in the same commit.

Test in the gateways' sandboxes before switching to live keys.

## 5. After deploying: checklist

- [ ] `https://rupantorsoft.com/saas/bazaros` shows the landing page (Bangla by default), styled, with no 404s for `/_next/…`.
- [ ] `https://rupantorsoft.com/saas/bazaros/api/health` answers `ok`.
- [ ] Sign up, confirm the email link, and land on onboarding (the link returns to `rupantorsoft.com`, not `*.vercel.app`).
- [ ] `/saas/bazaros/manifest.webmanifest` has `scope: /saas/bazaros/` and the browser offers "Install app" in the workspace.
- [ ] DevTools → Application → Service workers: `sw.js` with scope `https://rupantorsoft.com/saas/bazaros/`.
- [ ] Open the POS once online, go offline, reload: the POS still opens.
- [ ] A sandbox bKash payment and a sandbox SSLCommerz payment both end on "Payment received", and the
      audit log shows "Subscription paid".
- [ ] The rest of rupantorsoft.com (home, `/saas`, Post Pilot, ReachFlow) is unchanged.

## 6. Platform admin panel (`/saas/bazaros/admin`)

1. In the Supabase SQL editor, run `supabase/migrations/008_platform_admin.sql` once. Until then the panel answers
   404 for everyone and the rest of BazarOS works as before.
2. Give a person access (they need a BazarOS login first):

   ```sql
   insert into app_private.platform_admins (user_id, note)
   select id, 'owner' from auth.users where email = 'person@example.com';
   ```

   To remove access: `delete from app_private.platform_admins where user_id = (select id from auth.users where email = '…');`
3. They open `https://rupantorsoft.com/saas/bazaros/admin`, or "Admin panel" in the account menu.

## 7. Plan lock (locks shops whose trial or plan has ended)

Needs §6 first. The lock starts OFF: applying the migration and deploying changes nothing for any shop.

1. In the Supabase SQL editor, run `supabase/migrations/009_plan_lock.sql` once, and deploy the app.
2. See which shops it would lock in the next 30 days if you turned it on now:

   ```sql
   select * from app_private.plan_lock_preview(30);
   ```

   To keep a shop open for good (e.g. Rupantorsoft's own), set it to plan **Free**, status **Active**, no last day,
   in the admin panel.
3. Make sure owners can pay: online gateways set up (§4), or someone ready to record payments in the admin panel.
4. Turn it on:

   ```sql
   update app_private.plan_lock set enabled_at = now();
   ```

   Shops whose trial or plan has already ended see a notice and are locked 3 days later. Shops marked canceled
   are locked at once.

Settings (they apply immediately):

| | |
|---|---|
| Turn it off again; every shop opens | `update app_private.plan_lock set enabled_at = null;` |
| Days between the end date and the lock (default 3) | `update app_private.plan_lock set grace_days = 7;` |
| Don't lock shops whose free trial ended | `update app_private.plan_lock set lock_trials = false;` |

## 8. Team management (Settings → Team)

1. In the Supabase SQL editor, run `supabase/migrations/010_team_management.sql` once, inside `begin; … commit;`. Until
   then the Team section says it couldn't load, and the rest of BazarOS works as before.
2. Supabase → Authentication → Providers → Email: keep **Confirm email** ON. A new team member joins by proving they own
   the email address; without confirmation anyone could sign up with it.
3. Supabase → Authentication → Emails: set up custom SMTP before adding real staff. BazarOS sends no invitation email, but
   new staff need Supabase's confirmation email to sign up, and the built-in mailer sends only 2 an hour.

No new environment variables.

## 9. Product photos

In the Supabase SQL editor, run `supabase/migrations/011_product_photos.sql` once, inside `begin; … commit;`. It creates
the storage bucket `bazaros-products` and its access rules. Until then, saving a product with a photo shows an error and
saves nothing; products without a photo work as before.

Photos are shrunk in the browser (usually under 150 KB), and count towards the Supabase plan's storage limit.
No new environment variables.

## 10. Several businesses per owner

In the Supabase SQL editor, run `supabase/migrations/012_multiple_businesses.sql` once, inside `begin; … commit;`, right AFTER the
app is deployed (the older app doesn't know the "no plan yet" state). From then on only an owner's first business gets the
14-day trial, and each later one stays locked until its plan is paid, whether or not the plan lock (§7) is on. Owners need a way
to pay: a gateway (§4), or you recording the payment in the admin panel. Until it is run, a second business also gets a trial,
and renaming a business isn't recorded in its audit log. Existing businesses are not changed. No new environment variables.

## 11. Cashier dues and late payments

In the Supabase SQL editor, run `supabase/migrations/013_cashier_dues_and_late_payments.sql` once, inside `begin; … commit;`,
before or after deploying the app. Until then cashiers still see dues without the bKash / Nagad / bank collections, and a
payment made on an older SSLCommerz page after starting a second checkout is not counted. No rows are changed. No new
environment variables.

"Forgot password?" sends Supabase's **Reset password** email through the same mailer as sign-up (see §8: the built-in one
sends only 2 an hour, so set up custom SMTP).

## 12. RupantorPay

1. In the Supabase SQL editor, run `supabase/migrations/014_rupantorpay.sql` once, inside `begin; … commit;`. It changes no rows.
2. At rupantorpay.com: buy a plan, add `rupantorsoft.com` as a brand, connect the wallets and their phone app, and copy the
   brand's API key.
3. Vercel → the BazarOS project → Settings → Environment Variables: add `RUPANTORPAY_API_KEY` for Production, then redeploy.
4. Pay for the cheapest plan yourself. It must end on "Payment received". If it ends on "the amount doesn't match", RupantorPay
   adds its fee to the amount: turn that off there, or tell whoever maintains this code.

Without the key the option is hidden. Removing the key turns it off again. RupantorPay documents no sandbox, webhook format or
webhook retries, so a payment that isn't confirmed at once stays "Waiting" with a "Check again" link for the owner.
