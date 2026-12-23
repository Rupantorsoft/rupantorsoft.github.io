/**
 * Rupantorsoft language toggle (Bangla ⇄ English), matching BazarOS.
 *
 * The site is written in Bangla, which stays the default. When a visitor picks
 * English, every Bangla text and attribute on the page is swapped for its
 * English version from window.RS_I18N_EN (assets/js/i18n-en.js, loaded only
 * when English is needed), including text that page scripts add later.
 * Picking Bangla puts the original text back.
 *
 * - Any element with [data-lang-toggle] becomes the toggle button. Its label
 *   names the other language ("English" / "বাংলা"), like BazarOS.
 *   Add data-compact to show only the icon on small screens.
 * - The choice is saved in localStorage ("rs-lang"); ?lang=en or ?lang=bn sets it.
 * - Elements with data-i18n-only="bn" are hidden in English (and vice versa).
 * - Elements with data-i18n-skip are never translated.
 * - Fires "rs:langchange" on window with detail { lang } after a switch.
 *
 * Load it in <head> without defer or async, so an English page never flashes Bangla.
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'rs-lang';
  const DICT_URL = '/assets/js/i18n-en.js?v=5';
  const root = document.documentElement;

  // Bangla script, minus the taka sign (৳), which English uses as well.
  const BANGLA = /[\u0980-\u09F2\u09F4-\u09FF]/;
  // Bangla letters only (no digits, no ৳): text left with none of these only needs its digits changed.
  const BANGLA_LETTERS = /[\u0980-\u09E5\u09F0-\u09F2\u09F4-\u09FF]/;
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'content'];
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE']);

  const readSaved = () => {
    try {
      const fromUrl = new URLSearchParams(location.search).get('lang');
      if (fromUrl === 'en' || fromUrl === 'bn') {
        localStorage.setItem(STORAGE_KEY, fromUrl);
        return fromUrl;
      }
      return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  };

  let lang = readSaved();
  const missing = new Set();

  let dictLoading = null;
  /** Loads the English text once; resolves even if it fails, so the page still shows. */
  function loadDict() {
    if (window.RS_I18N_EN) return Promise.resolve();
    if (!dictLoading) {
      dictLoading = new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = DICT_URL;
        script.onload = script.onerror = () => resolve();
        document.head.appendChild(script);
      });
    }
    return dictLoading;
  }

  /* ---------------------------------------------------------------- */
  /* Translation lookup                                                */
  /* ---------------------------------------------------------------- */

  const DIGITS = '০১২৩৪৫৬৭৮৯';
  const latinDigits = (s) => s.replace(/[০-৯]/g, (d) => String(DIGITS.indexOf(d)));
  const norm = (s) => s.replace(/\s+/g, ' ').trim();

  let dict = null;
  const getDict = () => {
    if (dict) return dict;
    const src = window.RS_I18N_EN;
    if (!src) return null;
    dict = new Map();
    for (const [bn, en] of Object.entries(src.strings || {})) dict.set(norm(bn), en);
    return dict;
  };

  /** English for one normalised Bangla string, or null when unknown. */
  function lookup(key) {
    const d = getDict();
    if (!d) return null;
    if (d.has(key)) return d.get(key);
    const latin = latinDigits(key);
    if (latin !== key && d.has(latin)) return d.get(latin);
    for (const [re, to] of window.RS_I18N_EN.patterns || []) {
      const m = latin.match(re);
      if (!m) continue;
      const out = typeof to === 'function' ? to(m, part) : latin.replace(re, to);
      if (out != null) return out;
    }
    if (!BANGLA_LETTERS.test(key)) return latin;
    return null;
  }

  /** Translates a fragment captured by a pattern; falls back to the fragment itself. */
  function part(s) {
    const key = norm(s);
    if (!BANGLA.test(key)) return key;
    return lookup(key) ?? key;
  }

  /** English for raw text (keeps its outer whitespace), or null when unknown. */
  function translate(raw) {
    const key = norm(raw);
    if (!key || !BANGLA.test(key)) return null;
    const out = lookup(key);
    if (out == null) {
      if (window.RS_I18N_EN) missing.add(key);
      return null;
    }
    const lead = /^\s/.test(raw) && !/^[.,;:!?]/.test(out) ? ' ' : '';
    const trail = /\s$/.test(raw) ? ' ' : '';
    return lead + out + trail;
  }

  /* ---------------------------------------------------------------- */
  /* DOM                                                               */
  /* ---------------------------------------------------------------- */

  /** Text node -> { bn, en } and element -> { attr: { bn, en } }. */
  const textMemo = new WeakMap();
  const attrMemo = new WeakMap();

  // Text the page hides in English (data-i18n-only="bn") already has an English twin, so leave it.
  const SKIP_WITHIN = '[data-i18n-skip],[data-i18n-only="bn"],[contenteditable="true"]';
  const skipped = (el) => !el || SKIP_TAGS.has(el.tagName) || el.closest(SKIP_WITHIN);
  const attrSkipped = (el) => el.closest(SKIP_WITHIN);

  function doText(node) {
    const value = node.nodeValue;
    const memo = textMemo.get(node);
    if (lang === 'en') {
      if (memo && value === memo.en) return;
      if (!BANGLA.test(value) || skipped(node.parentElement)) return;
      const en = translate(value);
      if (en == null) return;
      textMemo.set(node, { bn: value, en });
      node.nodeValue = en;
    } else if (memo && value === memo.en) {
      node.nodeValue = memo.bn;
    }
  }

  function doAttr(el, name) {
    const value = el.getAttribute(name);
    if (value == null) return;
    let memo = attrMemo.get(el);
    const m = memo?.[name];
    if (lang === 'en') {
      if (m && value === m.en) return;
      if (!BANGLA.test(value) || attrSkipped(el)) return;
      if (name === 'content' && el.tagName !== 'META') return;
      const en = translate(value);
      if (en == null) return;
      if (!memo) attrMemo.set(el, (memo = {}));
      memo[name] = { bn: value, en: en.trim() };
      el.setAttribute(name, en.trim());
    } else if (m && value === m.en) {
      el.setAttribute(name, m.bn);
    }
  }

  function walk(start) {
    if (start.nodeType === Node.TEXT_NODE) return doText(start);
    if (start.nodeType !== Node.ELEMENT_NODE) return;
    const walker = document.createTreeWalker(start, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) doText(n);
    const els = [start, ...start.querySelectorAll('*')];
    for (const el of els) {
      for (const a of ATTRS) if (el.hasAttribute(a)) doAttr(el, a);
      if (el.hasAttribute('data-lang-toggle')) renderToggle(el);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Toggle button                                                     */
  /* ---------------------------------------------------------------- */

  const ICON =
    '<svg class="icon h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="m5 8 6 6"/><path d="m4 14 6-6 2-3"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="m22 22-5-10-5 10"/><path d="M14 18h6"/></svg>';

  function renderToggle(btn) {
    const next = lang === 'bn' ? 'en' : 'bn';
    const label = next === 'en' ? 'English' : 'বাংলা';
    if (btn.dataset.langRendered !== lang) {
      const compact = btn.hasAttribute('data-compact');
      btn.innerHTML = `${ICON}<span${compact ? ' class="hidden sm:inline"' : ''}>${label}</span>`;
      btn.dataset.langRendered = lang;
    }
    if (btn.tagName === 'BUTTON' && !btn.hasAttribute('type')) btn.type = 'button';
    btn.setAttribute('data-i18n-skip', '');
    btn.setAttribute('lang', next);
    btn.setAttribute('aria-label', lang === 'bn' ? 'ভাষা: English' : 'Language: বাংলা');
    btn.title = lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন';
  }

  /* ---------------------------------------------------------------- */
  /* Switching                                                         */
  /* ---------------------------------------------------------------- */

  function applyRootState() {
    root.lang = lang;
    root.dataset.lang = lang;
  }

  function setLang(next) {
    if (next !== 'en' && next !== 'bn') return;
    if (next === lang) return;
    lang = next;
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* private mode: the choice lasts for this page only */
    }
    applyRootState();
    document.querySelectorAll('[data-lang-toggle]').forEach(renderToggle);
    const ready = lang === 'en' ? loadDict() : Promise.resolve();
    ready.then(() => {
      walk(root);
      window.dispatchEvent(new CustomEvent('rs:langchange', { detail: { lang } }));
    });
  }

  document.addEventListener('click', (event) => {
    const btn = event.target instanceof Element ? event.target.closest('[data-lang-toggle]') : null;
    if (!btn) return;
    event.preventDefault();
    setLang(lang === 'bn' ? 'en' : 'bn');
  });

  /* ---------------------------------------------------------------- */
  /* Start                                                             */
  /* ---------------------------------------------------------------- */

  const style = document.createElement('style');
  style.textContent =
    'html.i18n-pending body{visibility:hidden}' +
    'html[data-lang="en"] [data-i18n-only="bn"],html[data-lang="bn"] [data-i18n-only="en"]{display:none!important}';
  document.head.appendChild(style);

  applyRootState();
  // Hide an English page until it is translated, at most for a moment.
  if (lang === 'en') {
    root.classList.add('i18n-pending');
    setTimeout(() => root.classList.remove('i18n-pending'), 1500);
    loadDict();
  }

  function start() {
    (lang === 'en' ? loadDict() : Promise.resolve()).then(() => {
      walk(root);
      root.classList.remove('i18n-pending');
    });
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'childList') r.addedNodes.forEach(walk);
        else if (r.type === 'characterData') doText(r.target);
        else if (r.type === 'attributes') doAttr(r.target, r.attributeName);
      }
    }).observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();

  window.rsI18n = {
    get lang() {
      return lang;
    },
    setLang,
    /** English for a Bangla string (or the string itself in Bangla mode). */
    t: (s) => (lang === 'en' ? translate(s) ?? s : s),
    /** Bangla strings on this page that have no English yet (for development). */
    missing,
  };
})();
