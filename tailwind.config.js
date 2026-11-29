/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './index.html',
    './saas/**/*.html',
    './privacy/**/*.html',
    './data-deletion/**/*.html',
    './assets/js/**/*.js',
  ],
  theme: {
    extend: {
      fontFamily: {
        // Agency homepage (dark theme)
        sans: ['"Hind Siliguri"', 'system-ui', 'sans-serif'],
        display: ['"Space Grotesk"', '"Hind Siliguri"', 'sans-serif'],
        // SaaS pages (light theme). Plus Jakarta Sans has no Bengali glyphs, so it
        // renders English terms and Latin numbers, and Bangla text falls through
        // to the Bengali font that follows it.
        head: ['"Plus Jakarta Sans"', '"Hind Siliguri"', 'system-ui', 'sans-serif'],
        bn: ['"Plus Jakarta Sans"', '"Noto Sans Bengali"', 'system-ui', 'sans-serif'],
      },
      colors: {
        ink: { 950: '#060b18', 900: '#0a1224', 800: '#111b33', 700: '#1b2847' },
        brand: {
          50: '#ecfcff', 100: '#cff7fe', 200: '#a5effc', 300: '#67e3f9',
          400: '#22cdf0', 500: '#13b4d6', 600: '#0b8fb4', 700: '#0f7292',
        },
        // SaaS palette: canvas #F8FAFC (slate-50), cards #FFFFFF with #E2E8F0
        // border (slate-200), CTA #4F46E5 -> #7C3AED (indigo-600 -> violet-600),
        // demo frame #0F172A (slate-900), status #10B981 (emerald-500).
      },
    },
  },
  plugins: [],
};
