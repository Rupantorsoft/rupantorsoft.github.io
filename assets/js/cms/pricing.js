// @ts-check
/** Pricing tiers and their USD / BDT switch, used by the reader and the editor preview. */

import { BILLING } from './schema.js';
import { formatPrice, t } from './text.js';
import { esc, icon, safeUrl } from './ui.js';

const KEY = 'rs-currency';

/** @returns {'usd' | 'bdt'} */
export function currency() {
  try {
    return localStorage.getItem(KEY) === 'usd' ? 'usd' : 'bdt';
  } catch {
    return 'bdt';
  }
}

export const currencyToggle = () => `
  <div class="inline-flex gap-2" role="group" aria-label="${t('Currency', 'মুদ্রা')}">
    ${/** @type {const} */ (['bdt', 'usd']).map((c) => `<button type="button" class="cms-chip" data-currency="${c}" aria-pressed="${currency() === c}">${c === 'usd' ? '$ USD' : '৳ BDT'}</button>`).join('')}
  </div>`;

/**
 * Calls render after someone picks a currency inside root.
 * @param {HTMLElement} root
 * @param {() => void} render
 * @param {AbortSignal} [signal]
 */
export function onCurrency(root, render, signal) {
  root.addEventListener('click', (event) => {
    const button = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[data-currency]'));
    if (!button) return;
    try {
      localStorage.setItem(KEY, button.dataset.currency ?? 'bdt');
    } catch {
      return;
    }
    render();
    /** @type {HTMLElement | null} */ (root.querySelector(`[data-currency="${button.dataset.currency}"]`))?.focus();
  }, { signal });
}

/** @param {{ title: string, excerpt: string, data: import('./api.js').ContentData }} tier */
export function tierCard({ title, excerpt, data }) {
  const amount = data[currency() === 'usd' ? 'price_usd' : 'price_bdt'];
  const billing = BILLING.find(([key]) => key === data.billing)?.[1]() ?? '';
  const custom = data.billing === 'custom' || amount === undefined;
  const link = safeUrl(data.cta_url);
  const features = String(data.features ?? '').split('\n').map((f) => f.trim()).filter(Boolean);
  return `<article class="cms-panel flex flex-col p-6 ${data.highlighted ? 'border-brand-400 ring-1 ring-brand-400' : ''}">
    <h3 class="text-xl font-bold">${esc(title)}</h3>
    <p class="mt-1 text-sm leading-6 text-cms-muted">${esc(excerpt)}</p>
    <p class="mt-5 font-display text-3xl font-bold text-cms-strong">${custom ? t('Let’s talk', 'আলোচনা করুন') : formatPrice(Number(amount), currency())}</p>
    <p class="mt-1 text-sm text-cms-muted">${custom ? '' : billing}</p>
    <ul class="mb-6 mt-5 space-y-2 text-sm">${features.map((f) => `<li class="flex gap-2">${icon('check', 'mt-0.5 h-4 w-4 text-cms-ok')}<span>${esc(f)}</span></li>`).join('')}</ul>
    ${link && data.cta_label ? `<a class="${data.highlighted ? 'cms-btn-primary' : 'cms-btn'} mt-auto" href="${esc(link)}">${esc(data.cta_label)}</a>` : ''}
  </article>`;
}
