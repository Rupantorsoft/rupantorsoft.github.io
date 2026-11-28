# Rupantorsoft website

Source for [rupantorsoft.com](https://rupantorsoft.com), served by GitHub Pages from the `main` branch.

## Structure

```
index.html              Agency homepage (includes the SVG icon sprite)
post-pilot/index.html   Post Pilot product page  → /post-pilot/
privacy/index.html      Privacy policy (bn + en) → /privacy/
data-deletion/index.html  Data deletion steps (bn + en) → /data-deletion/
assets/css/styles.css   Built stylesheet — generated, do not edit by hand
assets/js/main.js       Shared: header, mobile menu, scroll reveal, contact form, year
assets/js/post-pilot.js Post Pilot studio demo, mobile tabs, sticky CTA
assets/img/             Optimised logo and favicon images
src/styles.css          Stylesheet source (Tailwind + custom components)
tailwind.config.js      Brand colours and fonts
rupantorsoft_logo.png   Full-size logo (used for social sharing previews)
```

The site has no runtime JavaScript dependencies. Fonts come from Google Fonts;
the contact form posts to Formspree.

## Making changes

Requires Node.js 18 or newer.

```bash
npm install
npm run dev     # rebuilds assets/css/styles.css on every save
```

Preview with a local server (the sub-pages use root-relative paths like
`/assets/...`, so opening the files directly won't load styles):

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

The homepage uses the dark agency theme; the Post Pilot and legal pages use
the light `pp-` components defined in `src/styles.css`.

Whenever you change classes in `index.html` / `assets/js/main.js` or edit
`src/styles.css`, rebuild and commit the CSS:

```bash
npm run build
```

A GitHub Actions check fails any pull request whose `assets/css/styles.css`
is out of date.

## Icons

Icons are inline SVG `<symbol>`s at the top of `index.html`, used as
`<svg class="icon h-5 w-5"><use href="#i-name"/></svg>`. Interface icons come
from [Lucide](https://lucide.dev) 1.60.0 (ISC licence). To add one, copy the
inner paths from the icon's SVG into a new `<symbol>`.
