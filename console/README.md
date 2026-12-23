# Rupantorsoft console

The shared login (`/auth`), the customer console (`/app`) and the internal admin (`/admin`) of rupantorsoft.com, a
Next.js app with its own Vercel project.

## How the shared session works

- One cookie, `rs-session` (split into `.0`, `.1`, … when long): `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, for
  rupantorsoft.com only. Set `SESSION_COOKIE_DOMAIN=.rupantorsoft.com` if a product moves to a subdomain. Never name
  it `sb-…`: Post Pilot's logout clears every `sb-` cookie.
- Supabase Auth keeps the accounts and passwords and signs the tokens. `iam.access_token_hook` (in
  `../supabase/migrations`) adds `org_id`, `global_role` (`super_admin` | `staff` | `user`) and `app_entitlements`.
- `src/lib/auth/claims.ts` reads those claims. Missing or odd claims mean the least access. Claims can be an hour old:
  use them for what a screen shows, and check admin actions, money and suspensions in the database.
- `src/proxy.ts` renews the cookie. Page scripts never see it: they get a short-lived token from `GET /auth/token`
  and keep it in memory.

| Address | What it does |
|---|---|
| `/auth/login`, `/auth/signup`, `/auth/forgot`, `/auth/reset` | Pages. `?next=` accepts paths on this site only |
| `/auth/callback` | Return from Google and from email links |
| `POST /auth/logout` | Logs out this browser |
| `GET /auth/token` | Access token for our own page scripts |
| `/auth` | Goes to `/app` |

## The customer console

| Address | What it does |
|---|---|
| `/app` | The organization's apps, and the ones it can start. The App Switcher is at the top left of every page |
| `/app/settings/team` | Everyone's roles. A BazarOS shop's owner adds people, changes roles and removes them here |
| `/app/settings/billing` | Each owned shop's plan, and the person's ReachFlow wallet. Paying happens in the product |
| `POST /app/open/{app}` | The address that opens a product. Starts that product's own session first, until it uses the shared one |

- Everything runs as the signed-in person: the console has no service key, and the database decides what they see.
- `public.console_overview()` gives the organization, its apps and its people. It copies new shops and members from
  the products first, at most once a minute. While it is missing or failing, `/app` shows the apps in the login token.
- Shop roles and plans stay BazarOS's: the team page calls the same `bazaros_*` functions as BazarOS does.

## The internal admin

| Address | What it does | Who |
|---|---|---|
| `/admin` | Overview, or just the menu for product admins. People with only the CMS go there | All staff |
| `/admin/organizations`, `/admin/organizations/{id}` | Every customer: people, shops, plans and apps | Super admins |
| `/admin/users` | Every account, and who may open a product's own admin | Super admins |
| `/admin/entitlements` | Turns an app on or off for an organization | Super admins |
| `/admin/audit` | The shared log together with those of the CMS, BazarOS and Post Pilot | Super admins |
| `/admin/bazaros`, `/admin/bazaros/{id}`, `/admin/bazaros/payments` | Shops, plans and subscription payments | BazarOS admins |
| `/admin/reachflow`, `/admin/reachflow/services` | Pricing rules, wallets, top-ups and the catalog | ReachFlow admins |
| `/admin/postpilot` | Accounts, AI token limits and suspensions | Post Pilot admins |
| `/admin/cms/` | The website CMS: a static page of the website (`../admin/cms/`), not of this app, so use `<a>` | CMS members |

- A super admin is an active `super_admin` in the CMS. The `public.admin_*` functions check that on every call, and log
  every change in `iam.audit_logs`. The login token is never trusted for this.
- Product admins stay in the products' own lists until stage 7. `/admin/users` changes those lists.
- The product pages call the products' own admin functions: `bazaros_admin_*`, the `reachflow-admin` and
  `reachflow-sync-status` Edge Functions, and `postpilot_admin_*`. Those check the product's admin list, so a super
  admin needs to be on it too. Checking or disconnecting a Facebook Page needs Post Pilot's keys and stays there.
- An app that is off disappears from `/app`. The product itself follows once it uses the shared session: it asks
  `public.app_closed(app)`. ReachFlow does, and the database also refuses its new orders. BazarOS locks the
  organization's shops, as it does when a plan ends.

## Products on the shared session

| Product | Uses it | Switch back to its own login |
|---|---|---|
| ReachFlow | Yes, through `../assets/js/session.js` | `SHARED_SESSION = false` in `../assets/js/reachflow/core.js` |
| BazarOS | Yes, in its own `src/proxy.ts` and `src/lib/supabase/` | `NEXT_PUBLIC_SHARED_SESSION=off` in its Vercel project, then redeploy |
| Post Pilot | Yes, in its own repository (`src/proxy.ts`, `src/lib/supabase/`) | `NEXT_PUBLIC_SHARED_SESSION=off` in its Vercel project, redeploy, and `SHARED_SESSION` in `assets/js/postpilot-login.js` |

Several tabs or products can renew the session at the same moment: Supabase accepts a used refresh token for 10 more
seconds and gives the same new one. `e2e/reachflow.spec.ts` checks that nobody is logged out by it. Keep "Refresh token
reuse interval" in Supabase at 10 seconds or more.

## Work on it

```bash
npm install
npm run dev                     # uses the live accounts; see .env.example to point it at a local Supabase
npm run check                   # types, lint, unit tests, build
npm run e2e                     # login, console and admin against a stand-in for Supabase; build first
```

## Going live

1. Run `../supabase/migrations/20261224000100_iam_access_token_hook.sql` in the Supabase SQL editor.
2. Supabase, Authentication, URL Configuration: add `https://rupantorsoft.com/auth/**` to the redirect URLs.
3. Vercel: new project from this repository, Root Directory `console`. No variables are needed.
4. The root `vercel.json` forwards `/auth`, `/app`, everything under them and `/_next/:path*` to that project's production address,
   `rupantorsoft-console.vercel.app`. If the project is renamed, change it there too. Use the exact address Vercel
   shows: someone else may own a similar one.
5. Supabase, Authentication, Hooks: turn on "Customize Access Token (JWT) Claims" with the Postgres function
   `iam.access_token_hook`. Log in once and check that `/app` lists your apps. To undo, turn it off.
6. Run `../supabase/migrations/20261225000000_iam_console.sql`, then `20261225000100_iam_console_update_where.sql`, in the
   SQL editor. The first one's header says how to undo both.
7. Run `../supabase/migrations/20261226000000_iam_admin.sql`, then `20261226000100_iam_admin_grant_fix.sql`. Until then `/admin`
   only leads CMS members to the CMS. The
   first one's header says how to undo it.
8. Run `../supabase/migrations/20261227000000_postpilot_admin_tools.sql`. Until then `/admin/postpilot` says so and points to
   Post Pilot's own admin. Its header says how to undo it.
9. Run `../supabase/migrations/20261228000000_app_closed.sql`. Until then turning ReachFlow off only hides it in `/app`. Its
   header says how to undo it.
10. Run `../supabase/migrations/20261229000000_bazaros_app_off.sql`. Until then turning BazarOS off only hides it in `/app`.
    Its header says how to undo it.
11. Run `../supabase/migrations/20261230000000_postpilot_app_off.sql`, after Post Pilot itself uses the shared login. Until
    then turning Post Pilot off only hides it in `/app`. Its header says how to undo it.
