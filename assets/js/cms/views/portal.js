// @ts-check
/** Client portal: the gated pages and staging previews a client / partner may open. */

import { api } from '../api.js';
import { TYPES } from '../schema.js';
import { formatDate, t } from '../text.js';
import { emptyState, esc, icon, pageHeader, visibilityLabel } from '../ui.js';

/** @type {import('../app.js').ViewFactory} */
export default async function portalView(root, ctx) {
  const items = (await api.readList()).filter((i) => i.preview || i.visibility !== 'public');

  const card = (/** @type {import('../api.js').ReaderRow} */ i) => `<li><a class="cms-panel flex h-full flex-col p-5 transition hover:border-brand-400" href="/content/?type=${i.type}&slug=${i.slug}${i.preview ? '&preview=1' : ''}">
    <span class="flex items-center justify-between gap-3 text-xs text-cms-muted"><span class="inline-flex items-center gap-1.5">${icon(TYPES[i.type].icon, 'h-3.5 w-3.5')}${TYPES[i.type].label()}</span>${visibilityLabel(i.visibility)}</span>
    <span class="mt-3 text-lg font-semibold text-cms-strong">${esc(i.title)}</span><span class="mt-1 text-sm leading-6 text-cms-muted">${esc(i.excerpt)}</span><span class="mt-auto pt-4 text-xs text-cms-muted">${formatDate(i.date)}</span></a></li>`;

  const section = (/** @type {string} */ title, /** @type {boolean} */ preview, /** @type {string} */ empty) => {
    const shown = items.filter((i) => i.preview === preview);
    return `<section class="mb-8"><h2 class="mb-3 text-lg font-semibold">${title}</h2>${shown.length ? `<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${shown.map(card).join('')}</ul>` : `<div class="cms-panel">${emptyState(empty)}</div>`}</section>`;
  };

  function render() {
    root.innerHTML = `${pageHeader(t('Client portal', 'ক্লায়েন্ট পোর্টাল'), t('Private pages and previews shared with clients and partners.', 'ক্লায়েন্ট ও পার্টনারদের জন্য প্রাইভেট পেজ আর প্রিভিউ।'))}
      ${ctx.settings.client_access_enabled ? '' : `<p class="mb-6 rounded-xl border border-cms-warn px-4 py-3 text-sm text-cms-warn">${t('Client access is turned off for now.', 'ক্লায়েন্ট অ্যাক্সেস আপাতত বন্ধ আছে।')}</p>`}
      ${section(t('Documents and dashboards', 'ডকুমেন্ট ও ড্যাশবোর্ড'), false, t('Nothing has been shared yet.', 'এখনো কিছু শেয়ার করা হয়নি।'))}
      ${section(t('Staging previews', 'স্টেজিং প্রিভিউ'), true, t('No previews are waiting for you.', 'এখন কোনো প্রিভিউ নেই।'))}`;
  }

  render();
  return { render };
}
