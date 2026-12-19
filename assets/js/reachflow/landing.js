// @ts-check
/**
 * ReachFlow landing page (/saas/reachflow): live BDT price preview from the
 * public catalog, starter-pack prices, and "Open app" links for visitors
 * who are already signed in. The page works without this script.
 */

import { categoryLabel, esc, fetchServices, formatBdt, getSession, PLATFORM_META, PLATFORM_ORDER, platformDot, priceOrder, ROUTES } from './core.js';

/** @typedef {import('./core.js').PublicService} PublicService */
/** @typedef {import('./core.js').Platform} Platform */

const tabs = /** @type {HTMLElement} */ (document.querySelector('[data-price-tabs]'));
const grid = /** @type {HTMLElement} */ (document.querySelector('[data-price-grid]'));

/* Signed in? Point the calls to action at the app. */
getSession().then((session) => {
  if (!session) return;
  // The navbar stays exactly like the Post Pilot navbar; only the page buttons change.
  document.querySelectorAll('main [data-app-cta], body > div [data-app-cta]').forEach((a) => {
    a.setAttribute('href', ROUTES.dashboard);
    const label = [...a.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    if (label) label.textContent = 'ReachFlow খুলুন ';
  });
}).catch(() => {});

/** @type {PublicService[]} */
let services = [];
try {
  services = await fetchServices();
} catch (error) {
  console.error('[reachflow] prices', error);
}

/** Cheapest rate per platform + category. */
function cheapest(/** @type {Platform} */ platform) {
  /** @type {Map<string, PublicService>} */
  const best = new Map();
  for (const s of services.filter((x) => x.platform === platform)) {
    const current = best.get(s.category_label);
    if (!current || s.sell_rate_bdt < current.sell_rate_bdt) best.set(s.category_label, s);
  }
  return [...best.values()].sort((a, b) => a.category_label.localeCompare(b.category_label));
}

const platforms = PLATFORM_ORDER.filter((p) => services.some((s) => s.platform === p));

function render(/** @type {Platform} */ platform) {
  tabs.querySelectorAll('[data-tab]').forEach((t) => t.setAttribute('aria-selected', String(t.getAttribute('data-tab') === platform)));
  grid.innerHTML = cheapest(platform).map((s) => `
    <a href="${ROUTES.dashboard}?platform=${s.platform}&category=${encodeURIComponent(s.category_label)}" class="rf-option flex items-center gap-3">
      ${platformDot(s.platform, 'h-9 w-9 text-xs rounded-lg')}
      <span class="flex-1"><span class="block font-semibold text-white">${esc(categoryLabel(s.category_label))}</span><span class="block text-xs text-slate-400">${esc(PLATFORM_META[s.platform].label)}${s.supports_refill ? ' · রিফিল আছে' : ''}</span></span>
      <span class="text-right"><span class="block text-xs text-slate-400">প্রতি ১,০০০</span><span class="font-bold tabular-nums text-brand-200">${formatBdt(s.sell_rate_bdt)}</span></span>
    </a>`).join('');
}

if (platforms.length) {
  tabs.innerHTML = platforms.map((p) => `<button type="button" role="tab" class="rf-chip" data-tab="${p}">${platformDot(p, 'h-5 w-5 text-[10px]')} ${esc(PLATFORM_META[p].label)}</button>`).join('');
  tabs.addEventListener('click', (event) => {
    const tab = /** @type {HTMLElement} */ (event.target).closest('[data-tab]');
    if (tab) render(/** @type {Platform} */ (tab.getAttribute('data-tab')));
  });
  render(platforms[0]);
} else {
  grid.innerHTML = '<p class="col-span-full text-sm text-slate-400">সার্ভিস চালু হলেই এখানে লাইভ দাম দেখা যাবে। পুরো তালিকা দেখতে লগইন করুন।</p>';
}

/* Starter pack prices from the cheapest matching service. */
document.querySelectorAll('[data-pack]').forEach((card) => {
  const platform = card.getAttribute('data-pack-platform');
  const category = card.getAttribute('data-pack-category');
  const qty = Number(card.getAttribute('data-pack-qty'));
  const match = services.filter((s) => s.platform === platform && s.category_label === category).sort((a, b) => a.sell_rate_bdt - b.sell_rate_bdt)[0];
  const target = card.querySelector('[data-pack-price]');
  if (match && target) {
    target.innerHTML = `<span class="font-display text-xl font-bold text-white">${formatBdt(priceOrder(qty, 1, match.sell_rate_bdt).totalBdt)}</span> <span class="text-slate-400">থেকে শুরু</span>`;
  }
});
