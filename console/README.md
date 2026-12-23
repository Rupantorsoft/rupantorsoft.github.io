# Rupantorsoft console

The shared login of rupantorsoft.com, a Next.js app with its own Vercel project. It owns `/auth` now. The customer
console (`/app`) and the internal admin (`/admin`) will be added here.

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
| `/auth` | Who is signed in |

## Work on it

```bash
npm install
npm run dev                     # uses the live accounts; see .env.example to point it at a local Supabase
npm run check                   # types, lint, unit tests, build
npm run e2e                     # the login flow against a stand-in for Supabase Auth; build first
```

## Going live

1. Run `../supabase/migrations/20261224000100_iam_access_token_hook.sql` in the Supabase SQL editor.
2. Supabase, Authentication, URL Configuration: add `https://rupantorsoft.com/auth/**` to the redirect URLs.
3. Vercel: new project from this repository, Root Directory `console`. No variables are needed.
4. The root `vercel.json` forwards `/auth`, `/auth/:path*` and `/_next/:path*` to that project's production address,
   `rupantorsoft-console.vercel.app`. If the project is renamed, change it there too. Use the exact address Vercel
   shows: someone else may own a similar one.
5. Supabase, Authentication, Hooks: turn on "Customize Access Token (JWT) Claims" with the Postgres function
   `iam.access_token_hook`. Log in once and check that `/auth` lists your apps. To undo, turn it off.
