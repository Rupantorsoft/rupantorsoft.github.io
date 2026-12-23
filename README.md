# Rupantorsoft website

Source for [rupantorsoft.com](https://rupantorsoft.com), deployed by Vercel from the `main` branch
(Vercel's GitHub integration; the repo must stay public while the Vercel team is on the Hobby plan).

## Structure

```
index.html                          Agency homepage (dark theme)
404.html                            Not-found page (Vercel serves it for any unknown URL)
login/index.html                    /login — old login page, now only for returns from Google; otherwise vercel.json sends /login to /auth/login
dashboard/index.html                old product picker; vercel.json redirects it to /app
admin/cms/index.html                /admin/cms — CMS: content, users and roles, audit log (see "CMS" below); the rest of /admin is in console/
content/index.html                  /content — shows what the CMS publishes, with gated content
saas/index.html                     /saas — software hub
saas/postpilot/index.html           /saas/postpilot — Post Pilot product page
saas/postpilot/signup/index.html    /saas/postpilot/signup — live Supabase signup
saas/postpilot/login/index.html     /saas/postpilot/login/ — Supabase login
saas/postpilot/dashboard/index.html old signed-in page; vercel.json redirects it to /postpilot/dashboard
games/index.html                    /games — our games hub (আমাদের গেম)
games/tong-er-adda/index.html       /games/tong-er-adda — Tong-er Adda game page
games/tong-er-adda/play/index.html  /games/tong-er-adda/play/ — playable single-file build (generated, from the tong-er-adda repo: npm run build:single)
games/tong-er-adda/privacy/index.html /games/tong-er-adda/privacy — the game's privacy policy (URL used in Google Play Console)
privacy/index.html                  /privacy — bilingual privacy policy (Meta App Review)
data-deletion/index.html            /data-deletion — bilingual data deletion instructions
assets/css/styles.css   Built stylesheet — generated, do not edit by hand
assets/js/main.js       Header, navbar dropdown, mobile menu, scroll reveal, contact form
assets/js/postpilot-demo.js   Interactive Studio demo on /saas/postpilot
assets/js/signup.js     Supabase signup (ES module, loads supabase-js from esm.sh)
assets/js/login.js      Post Pilot's own login, used only when its shared login is switched off (postpilot-login.js)
assets/js/dashboard.js  Dashboard: shows the signed-in user, logout
assets/img/icons.svg    Shared SVG icon sprite
assets/img/             Optimised logo and favicon images
assets/img/games/       Game icons, screenshots and feature graphics
src/styles.css          Stylesheet source (Tailwind + custom components)
tailwind.config.js      Brand colours and fonts
rupantorsoft_logo.png   Full-size logo (used for social sharing previews)
saas/reachflow/         /saas/reachflow — ReachFlow landing, login, dashboard, orders, wallet, admin
assets/js/account/      Login and dashboard code (ES modules, JSDoc-typed, checked by tsc)
assets/js/cms/          CMS browser code (ES modules, JSDoc-typed, checked by tsc)
scripts/cms-dev/        Local CMS server with sample data and the Role Switcher
assets/js/reachflow/    ReachFlow browser code (ES modules, JSDoc-typed, checked by tsc)
supabase/               ReachFlow backend: migrations, Edge Functions, tests (see below)
bazaros/                BazarOS: separate Next.js app for /saas/bazaros (shares the production Supabase project).
console/                Rupantorsoft console: separate Next.js app for the shared login at /auth and the customer console at /app (see console/README.md).
                        See bazaros/README.md. Served by its own Vercel project through the rewrite in vercel.json
```

Pages use GitHub Pages clean URLs (`saas/postpilot/index.html` is served at
`/saas/postpilot`) and root-relative paths (`/assets/...`) so nested routes
load every asset. The navbar markup is repeated in each page; keep the copies
in sync when you change it.

Fonts come from Google Fonts; the contact form posts to Formspree. The only
runtime dependency is `@supabase/supabase-js`, loaded from esm.sh by the
signup page. Its publishable key is meant for browsers; never commit a
secret or `service_role` key.

## Making changes

Requires Node.js 18 or newer.

```bash
npm install
npm run dev     # rebuilds assets/css/styles.css on every save
```

Preview with a local server (root-relative paths don't work from `file://`):

```bash
python3 -m http.server 8000   # then open http://localhost:8000/
```

Whenever you change classes in any page's HTML or `assets/js/*.js`, or edit
`src/styles.css`, rebuild and commit the CSS:

```bash
npm run build
```

A GitHub Actions check fails any pull request whose `assets/css/styles.css`
is out of date.

## Language toggle (Bangla / English)

Every page is written in Bangla, which stays the default. The toggle in each
header (like the one in BazarOS) switches the whole page to English and back,
and remembers the choice. `?lang=en` in a link opens a page in English.

- `assets/js/i18n.js` runs the toggle. Every page loads it in `<head>`, without
  `defer`. Any element with `data-lang-toggle` becomes a toggle button.
- `assets/js/i18n-en.js` holds the English text, keyed by the Bangla text as
  written on the page, plus patterns for messages that scripts build with
  numbers in them. It loads only when someone picks English.
- When you add or change Bangla text, add its English to `i18n-en.js` (and bump
  `?v=` in `DICT_URL` in `i18n.js`). In English mode, `rsI18n.missing` in the
  browser console lists any text on the page that still has no English.
- `data-i18n-only="bn"` hides an element in English (the privacy and data
  deletion pages use it for their Bangla version), and `data-i18n-skip` keeps
  an element from being translated.

## Icons

Icons are SVG `<symbol>`s in `assets/img/icons.svg`, used as
`<svg class="icon h-5 w-5"><use href="/assets/img/icons.svg#i-name"/></svg>`. Interface icons come
from [Lucide](https://lucide.dev) 1.60.0 (ISC licence). To add one, copy the
inner paths from the icon's SVG into a new `<symbol>`.

## Login and dashboard

The shared login (`/auth`) and the customer console (`/app`) are in `console/`; see `console/README.md`. The
"লগইন / কনসোল" button on every public page leads to `/app`, which asks visitors to log in first.

`vercel.json` sends `/login` to `/auth/login` (the old page only answers returns from Google)
and `/dashboard` to `/app`. All products read the same session cookie. Never copy a session's refresh token into a
second place: Supabase treats the second use as theft and ends the session.

ReachFlow uses the shared login through `assets/js/session.js`. Its own login page only leads to `/auth/login`. To go
back to it, set `SHARED_SESSION = false` in `assets/js/reachflow/core.js`. BazarOS uses it too; its switch is
`NEXT_PUBLIC_SHARED_SESSION=off` (see `bazaros/DEPLOY.md`). So does Post Pilot, whose login and signup pages here lead to
`/auth`; its switch is described in `assets/js/postpilot-login.js`.

Set up once:

1. Supabase → Authentication → URL Configuration → Redirect URLs: add `https://rupantorsoft.com/login/**`.
2. `supabase functions deploy account-open` (no new secrets). Only the old `/dashboard` page still uses it.

## CMS (`/admin/cms`, `/content`)

Try it with sample data, without touching Supabase:

```bash
npm install
npm run cms:dev     # http://localhost:8000/admin/cms/ , restart to reset
npm run test:cms    # permissions, workflow and security tests for all four roles
```

The local server runs the real migrations on an in-memory Postgres (PGlite). The Role Switcher in the header
acts as a Super Admin, Editor, Author, Client, an account without a role, or a signed-out visitor. The sample
users, sample content and switcher live in `scripts/cms-dev/` and are never sent to Supabase.

- **Permissions** are rows in `cms.role_permissions`. Every `public.cms_*` function checks them, and the
  Permissions screen shows the same rows. To change what a role can do, change the rows in a new migration.
  The `cms` schema is not exposed by the Supabase API, so the functions are the only way in.
- **Workflow:** Draft → In review → Published. Only Editors and Super Admins approve, and only a Super Admin
  deletes. Editing a published item starts a new draft while visitors keep seeing the approved version.
- **Versions:** every save and publish is kept. Rolling a live item back to a version that was approved before
  puts it live at once; any other version comes back as a draft.
- **Visibility:** Public, Authenticated (any Rupantorsoft account) or Client-only (staff, and the clients
  chosen for that item with "Choose clients"; nobody else, and no client until one is chosen). A shared staging
  preview follows the same list.
- **Text** in these pages is written as `t('English', 'বাংলা')`, not through `i18n-en.js`.

The static pages (homepage, `/saas`, …) are not managed by the CMS. Published items appear on `/content`, which is
`noindex` until you decide to link it from the site.

Going live:

1. Run `supabase/migrations/20261223000200_cms_schema.sql`, then `20261223000300_cms_api.sql`,
   then `20261223000400_cms_client_access.sql` (`supabase db push`, or paste them into the SQL editor in that order).
   If the first two are already in place, run only the third.
2. Add yourself, with the email you log in with:
   `insert into cms.members (email, name, role) values ('you@example.com', 'Your name', 'super_admin');`
3. Open `/admin/cms/`. Invite others under Users and send them the link; no email goes out automatically, and an
   invitation only works for an account whose email is confirmed.

## Shared identity (`iam`)

Organizations, app access and staff roles for every product, in the `iam` schema (not exposed by the Supabase API).
Until a product uses the shared login, its own tables stay the source of truth and `iam.sync()` copies from them.

The production database has no migration history, so run files by hand in the SQL editor, never `supabase db push`:

1. Back up the database.
2. Run `supabase/reports/iam_access_report.sql` (read-only) and look over who becomes super admin, staff and customer.
3. Run `supabase/migrations/20261224000000_iam_schema.sql`. It returns the counts, or stops and changes nothing if a
   shop owner, member or admin would lose access.

4. For the console and the admin, run the later `*_iam_*.sql` files too (`console/README.md`, "Going live").

`select iam.sync();` brings it up to date at any time. The super admin is the active CMS super admin (see "Going live" above).
How to undo it is at the top of the migration. Tests: `npm run test:iam`.

## ReachFlow backend (Supabase)

ReachFlow (`/saas/reachflow`) is a static front end on this site plus a
Supabase backend in `supabase/`:

```
supabase/migrations/          Tables, RLS, wallet RPCs, pg_cron status sync
supabase/functions/_shared/   SAFollowClient, pricing, validation, order logic, types, tests
supabase/functions/reachflow-order        POST  place an order (debit → provider → refund on failure)
supabase/functions/reachflow-refill       POST  request / poll a refill
supabase/functions/reachflow-sync-status  POST  cron: batch status sync + auto refunds
supabase/functions/reachflow-topup        POST  pay for wallet balance online (RupantorPay), and its return and webhook
supabase/functions/reachflow-admin        POST  admin: catalog sync, balance, pricing, top-ups
supabase/tests/               Migration + RLS tests on an in-memory Postgres (PGlite)
```

The fulfilment provider's key, name, service IDs and wholesale rates exist
only in the Edge Functions and admin-only columns; the browser reads its
own rows through RLS and column grants.

### Checks

```bash
npm install
npm run check   # typecheck (tsc + deno check), deno lint, unit + DB tests, CSS build
```

### Going live

1. **Apply the migrations** to project `byekvckxvsqsxpsiefzl`:
   `supabase link --project-ref byekvckxvsqsxpsiefzl && supabase db push`
   (or paste the files in `supabase/migrations/` into the SQL editor, in order,
   if another repo manages this project's migration history).
2. **Set the function secrets** (never commit these):
   ```bash
   supabase secrets set SAFOLLOW_API_KEY=… REACHFLOW_CRON_SECRET=$(openssl rand -hex 32)
   # optional: REACHFLOW_ALLOWED_ORIGINS=https://rupantorsoft.com,https://www.rupantorsoft.com
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided by Supabase automatically.
3. **Deploy the functions:** `supabase functions deploy reachflow-order reachflow-refill reachflow-sync-status reachflow-admin`
   (`supabase/config.toml` turns the gateway JWT check off; each function verifies the caller itself).
4. **Enable the cron job's secrets** in the SQL editor (pg_cron and pg_net must be enabled):
   ```sql
   select vault.create_secret('https://byekvckxvsqsxpsiefzl.supabase.co', 'reachflow_project_url');
   select vault.create_secret('<REACHFLOW_CRON_SECRET>', 'reachflow_cron_secret');
   ```
5. **Auth redirect URL:** add `https://rupantorsoft.com/saas/reachflow/login/**` under
   Authentication → URL Configuration → Redirect URLs. Only ReachFlow's own login page needs it (see `SHARED_SESSION`).
6. **Make yourself an admin:**
   `insert into reachflow_admins (user_id) select id from auth.users where email = 'you@…';`
7. **Online top-ups (RupantorPay, optional):** run `supabase/migrations/20261231000000_reachflow_topups.sql`, save the
   brand's API key from rupantorpay.com as the function secret `RUPANTORPAY_API_KEY` (Supabase → Edge Functions →
   Secrets), and deploy `reachflow-topup`. The wallet page offers it by itself once the key is there. Make a real ৳100
   top-up to check it. A payment with a wrong amount is kept in `reachflow_topups` with status `review`, and not credited.
8. Open `/saas/reachflow/admin/`, set the USD→BDT rate and markup, press **Sync catalog**,
   then rename and activate the services you want to sell (new services arrive inactive).
