# Rupantorsoft website

Source for [rupantorsoft.com](https://rupantorsoft.com), deployed by Vercel from the `main` branch
(Vercel's GitHub integration; the repo must stay public while the Vercel team is on the Hobby plan).

## Structure

```
index.html                          Agency homepage (dark theme)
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
assets/js/login.js      Supabase login (email, Google, Facebook); hands the session to the app at /postpilot
assets/js/dashboard.js  Dashboard: shows the signed-in user, logout
assets/img/icons.svg    Shared SVG icon sprite
assets/img/             Optimised logo and favicon images
assets/img/games/       Game icons, screenshots and feature graphics
src/styles.css          Stylesheet source (Tailwind + custom components)
tailwind.config.js      Brand colours and fonts
rupantorsoft_logo.png   Full-size logo (used for social sharing previews)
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

## Icons

Icons are SVG `<symbol>`s in `assets/img/icons.svg`, used as
`<svg class="icon h-5 w-5"><use href="/assets/img/icons.svg#i-name"/></svg>`. Interface icons come
from [Lucide](https://lucide.dev) 1.60.0 (ISC licence). To add one, copy the
inner paths from the icon's SVG into a new `<symbol>`.
