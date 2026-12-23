// @ts-check
/**
 * /content/: lists published content and shows one item (?type=post&slug=…).
 * The database decides what this visitor may read; a gated item arrives here
 * without any of its text.
 */

import { api } from './api.js';
import { goToLogin, isSignedIn, mountDevTools } from './backend.js';
import { renderMarkdown } from './markdown.js';
import { currencyToggle, onCurrency, tierCard } from './pricing.js';
import { TYPES } from './schema.js';
import { formatDate, t } from './text.js';
import { mountThemeToggle } from './theme.js';
import { emptyState, esc, icon, loading, safeUrl, visibilityLabel } from './ui.js';

const main = /** @type {HTMLElement} */ (document.querySelector('[data-main]'));
const params = new URLSearchParams(location.search);
const slug = params.get('slug');
const type = params.get('type') ?? '';

let render = () => {};

/** @param {string} title @param {string} [description] */
function setHead(title, description = '') {
  document.title = `${title} — Rupantorsoft`;
  document.querySelector('meta[name=description]')?.setAttribute('content', description);
}

/** @param {import('./api.js').ReaderRow[]} items */
function listPage(items) {
  const shown = items.filter((i) => !i.preview && (!type || i.type === type));
  const tiers = shown.filter((i) => i.type === 'pricing').sort((a, b) => Number(a.data.sort_order ?? 99) - Number(b.data.sort_order ?? 99));
  const cards = (/** @type {string} */ key) => shown.filter((i) => i.type === key).map((i) => {
    const cover = safeUrl(i.data.cover_url);
    return `<li><a class="cms-panel flex h-full flex-col overflow-hidden transition hover:border-brand-400" href="/content/?type=${i.type}&slug=${i.slug}">${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" class="h-40 w-full object-cover">` : ''}
      <span class="flex flex-1 flex-col p-5"><span class="text-lg font-semibold text-cms-strong">${esc(i.title)}</span><span class="mt-1 text-sm leading-6 text-cms-muted">${esc(i.excerpt)}</span><span class="mt-auto flex items-center justify-between gap-3 pt-4 text-xs text-cms-muted">${formatDate(i.date)}${i.visibility === 'public' ? '' : visibilityLabel(i.visibility)}</span></span></a></li>`;
  }).join('');
  const heading = type in TYPES ? TYPES[/** @type {import('./api.js').ContentType} */ (type)].plural() : t('From Rupantorsoft', 'Rupantorsoft থেকে');
  setHead(heading);
  main.innerHTML = `<h1 class="mb-8 text-3xl font-bold sm:text-4xl">${heading}</h1>${shown.length ? '' : `<div class="cms-panel">${emptyState(t('Nothing is published here yet.', 'এখানে এখনো কিছু পাবলিশ হয়নি।'))}</div>`}
    ${/** @type {const} */ (['case_study', 'post', 'page']).filter((key) => shown.some((i) => i.type === key)).map((key) => `<section class="mb-12">${type ? '' : `<h2 class="mb-4 text-xl font-bold">${TYPES[key].plural()}</h2>`}<ul class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">${cards(key)}</ul></section>`).join('')}
    ${tiers.length ? `<section class="mb-12"><div class="mb-4 flex flex-wrap items-center justify-between gap-3">${type ? '' : `<h2 class="text-xl font-bold">${TYPES.pricing.plural()}</h2>`}${currencyToggle()}</div><div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">${tiers.map(tierCard).join('')}</div></section>` : ''}`;
}

/** @param {import('./api.js').ReaderItem} item */
function itemPage(item) {
  setHead(item.title, String(item.data.seo_description ?? item.excerpt));
  const cover = safeUrl(item.data.cover_url);
  const live = safeUrl(item.data.live_url);
  const facts = item.type === 'case_study'
    ? TYPES.case_study.fields.filter((f) => f.kind === 'text' && item.data[f.key]).map((f) => `<div><dt class="text-xs text-cms-muted">${f.label()}</dt><dd class="mt-0.5 font-medium text-cms-strong">${esc(item.data[f.key])}</dd></div>`).join('') : '';
  main.innerHTML = `<article class="mx-auto max-w-3xl">
    ${item.preview ? `<p class="mb-6 rounded-xl border border-cms-warn px-4 py-3 text-sm text-cms-warn">${t('Preview: this version is not published yet.', 'প্রিভিউ: এই ভার্সনটি এখনো পাবলিশ হয়নি।')}</p>` : ''}
    <a class="mb-4 inline-flex items-center gap-1.5 text-sm text-cms-muted hover:text-cms-strong" href="/content/?type=${item.type}">${icon('arrow-left')}${TYPES[item.type].plural()}</a>
    ${item.type === 'pricing' ? `<div class="space-y-5">${currencyToggle()}<div class="max-w-sm">${tierCard(item)}</div></div>` : `
    <h1 class="text-3xl font-bold leading-tight sm:text-4xl">${esc(item.title)}</h1>
    <p class="mt-3 text-lg leading-8 text-cms-muted">${esc(item.excerpt)}</p>
    <p class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-cms-muted">${item.type === 'page' ? '' : `<span>${esc(item.author)}</span><span>${formatDate(item.date)}</span>`}${item.visibility === 'public' ? '' : visibilityLabel(item.visibility)}${item.terms.map((term) => `<span class="cms-badge">${esc(term)}</span>`).join('')}</p>
    ${cover ? `<img src="${esc(cover)}" alt="" class="mt-8 w-full rounded-2xl border border-cms-line">` : ''}
    ${facts ? `<dl class="cms-panel mt-8 grid gap-4 p-5 sm:grid-cols-2">${facts}</dl>` : ''}
    <div class="cms-prose mt-8">${renderMarkdown(item.body)}</div>
    ${live ? `<p class="mt-8"><a class="cms-btn-primary" href="${esc(live)}">${t('See it live', 'লাইভ দেখুন')}${icon('arrow-right')}</a></p>` : ''}`}
  </article>`;
}

/** @param {'login' | 'client' | 'not_found'} gate */
function gatePage(gate) {
  const text = {
    login: t('This page is private. Log in to continue.', 'এই পেজটি প্রাইভেট। দেখতে লগইন করুন।'),
    client: t('This page is private, and your account does not have access. Ask your contact at Rupantorsoft.', 'এই পেজটি প্রাইভেট, আপনার অ্যাকাউন্টে এটি দেখার অনুমতি নেই। Rupantorsoft-এ আপনার পরিচিত জনকে বলুন।'),
    not_found: t('This page does not exist, or you cannot open it.', 'পেজটি নেই, অথবা আপনার দেখার অনুমতি নেই।'),
  }[gate];
  setHead(gate === 'not_found' ? t('Page not found', 'পেজটি পাওয়া যায়নি') : t('Private page', 'প্রাইভেট পেজ'));
  main.innerHTML = `<div class="cms-panel mx-auto mt-10 max-w-lg p-8 text-center"><span class="icon-tile mb-4 h-12 w-12">${icon(gate === 'not_found' ? 'circle-x' : 'lock', 'h-6 w-6')}</span><p class="leading-7">${text}</p>
    <p class="mt-5">${gate === 'login' ? `<button type="button" class="cms-btn-primary" data-login>${t('Log in', 'লগইন করুন')}</button>` : `<a class="cms-btn" href="/content/">${t('See all content', 'সব কনটেন্ট দেখুন')}</a>`}</p></div>`;
}

mountDevTools(/** @type {HTMLElement} */ (document.querySelector('[data-dev]')));
mountThemeToggle(/** @type {HTMLElement} */ (document.querySelector('[data-theme-toggle]')));
onCurrency(main, () => render());
addEventListener('rs:langchange', () => render());
main.addEventListener('click', (event) => {
  if (/** @type {Element} */ (event.target).closest('[data-login]')) goToLogin();
});

main.innerHTML = loading();
try {
  // Refreshes an expired session first, so a signed-in reader is not treated as a visitor.
  await isSignedIn();
  if (slug) {
    const result = await api.read(type, slug, params.get('preview') === '1');
    render = () => ('item' in result ? itemPage(result.item) : gatePage(result.gate));
  } else {
    const items = await api.readList();
    render = () => listPage(items);
  }
  render();
} catch (error) {
  main.innerHTML = `<div class="cms-panel">${emptyState(/** @type {Error} */ (error).message)}</div>`;
}
