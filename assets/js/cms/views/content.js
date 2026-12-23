// @ts-check
/** Content table: every item the member may work on, with filters and quick approval. */

import { api } from '../api.js';
import { STATUSES, TYPES } from '../schema.js';
import { formatDate, formatNumber, t } from '../text.js';
import { emptyState, esc, icon, onAction, optionsHtml, pageHeader, statusBadge, toast, visibilityLabel } from '../ui.js';

/** Filters survive opening an item and coming back. */
const filter = { type: '', status: '', search: '' };

/** @type {import('../app.js').ViewFactory} */
export default async function contentView(root, ctx) {
  let items = await api.contentList();

  const matches = (/** @type {import('../api.js').ContentRow} */ c, ignoreStatus = false) =>
    (!filter.type || c.type === filter.type) &&
    (ignoreStatus || (filter.status === 'deleted' ? c.deleted_at : !c.deleted_at && (!filter.status || c.status === filter.status))) &&
    (!filter.search || `${c.title} ${c.slug} ${c.author}`.toLowerCase().includes(filter.search.toLowerCase()));

  const row = (/** @type {import('../api.js').ContentRow} */ c) => `<tr>
    <td class="min-w-56">
      <a class="font-semibold text-cms-strong hover:text-cms-accent" href="#/content/${c.id}">${esc(c.title)}</a>
      <span class="mt-0.5 flex items-center gap-1.5 text-xs text-cms-muted">${icon(TYPES[c.type].icon, 'h-3.5 w-3.5')}${TYPES[c.type].label()} · ${esc(c.slug)}</span>
    </td>
    <td><span class="flex flex-wrap items-center gap-1.5">${c.deleted_at ? `<span class="cms-badge text-cms-bad">${t('Deleted', 'ডিলিট করা')}</span>` : statusBadge(c.status)}${
      c.live_version && c.status !== 'published' ? `<span class="cms-badge text-cms-ok" title="${t('Visitors still see the last approved version', 'ভিজিটররা আগের অনুমোদিত ভার্সন দেখছেন')}">${t('Live', 'লাইভ')}</span>` : ''}${
      c.preview_shared && c.status !== 'published' ? `<span class="cms-badge text-cms-info">${t('Preview shared', 'প্রিভিউ দেওয়া')}</span>` : ''}</span></td>
    <td class="text-cms-muted">${visibilityLabel(c.visibility)}</td>
    <td class="whitespace-nowrap">${esc(c.author)}</td>
    <td class="whitespace-nowrap text-cms-muted">${formatDate(c.updated_at)}</td>
    <td class="text-right"><span class="inline-flex gap-2">${
      c.can.publish ? `<button type="button" class="cms-btn-primary px-3 py-1.5" data-do="publish" data-id="${c.id}">${t('Approve', 'অনুমোদন')}</button>` : ''}
      <a class="cms-btn px-3 py-1.5" href="#/content/${c.id}">${c.can.edit ? t('Edit', 'এডিট') : t('Open', 'খুলুন')}</a></span></td>
  </tr>`;

  function renderRows() {
    const shown = items.filter((c) => matches(c));
    const table = /** @type {HTMLElement} */ (root.querySelector('[data-table]'));
    table.innerHTML = shown.length
      ? `<table class="cms-table"><thead><tr>${[t('Title', 'শিরোনাম'), t('Status', 'অবস্থা'), t('Who can read', 'কারা পড়বেন'), t('Author', 'লেখক'), t('Updated', 'আপডেট')].map((h) => `<th scope="col">${h}</th>`).join('')}<th><span class="sr-only">${t('Actions', 'কাজ')}</span></th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table>`
      : emptyState(items.length ? t('Nothing matches these filters.', 'এই ফিল্টারে কিছু পাওয়া যায়নি।') : t('No content yet. Create your first draft.', 'এখনো কোনো কনটেন্ট নেই। প্রথম ড্রাফট তৈরি করুন।'));
    const chips = /** @type {[string, string][]} */ ([['', t('All', 'সব')], ...Object.entries(STATUSES).map(([key, s]) => [key, s.label()])]);
    if (items.some((c) => c.deleted_at)) chips.push(['deleted', t('Deleted', 'ডিলিট করা')]);
    /** @type {HTMLElement} */ (root.querySelector('[data-statuses]')).innerHTML = chips.map(([key, label]) => {
      const count = items.filter((c) => matches(c, true) && (key === 'deleted' ? c.deleted_at : !c.deleted_at && (!key || c.status === key))).length;
      return `<button type="button" class="cms-chip" aria-pressed="${filter.status === key}" data-status="${key}">${label}<span class="tabular-nums">${formatNumber(count)}</span></button>`;
    }).join('');
  }

  function render() {
    const create = ctx.has('content', 'create')
      ? `<label class="relative"><span class="sr-only">${t('New content', 'নতুন কনটেন্ট')}</span><select class="cms-btn-primary cursor-pointer appearance-none text-center" data-new><option value="">+ ${t('New content', 'নতুন কনটেন্ট')}</option>${optionsHtml(Object.entries(TYPES).map(([key, type]) => [key, type.label()]), '')}</select></label>` : '';
    root.innerHTML = `${pageHeader(t('Content', 'কনটেন্ট'), ctx.has('content', 'publish')
      ? t('Every page, post, case study and pricing tier. Items in review wait for your approval.', 'সব পেজ, পোস্ট, কেস স্টাডি ও প্রাইসিং প্ল্যান। রিভিউতে থাকা কনটেন্ট আপনার অনুমোদনের অপেক্ষায়।')
      : t('Your own content. Send a draft for review and an Editor will publish it.', 'আপনার নিজের কনটেন্ট। ড্রাফট রিভিউতে পাঠান, একজন Editor পাবলিশ করবেন।'), create)}
      ${ctx.settings.publishing_enabled ? '' : `<p class="mb-4 rounded-xl border border-cms-warn px-4 py-3 text-sm text-cms-warn">${t('Publishing is paused in Settings. You can still write and review.', 'সেটিংসে পাবলিশ করা বন্ধ রাখা আছে। লেখা ও রিভিউ চালানো যাবে।')}</p>`}
      <div class="mb-4 flex flex-wrap items-center gap-2"><div class="flex flex-wrap gap-2" role="group" aria-label="${t('Status', 'অবস্থা')}" data-statuses></div>
        <div class="flex w-full gap-2 lg:ml-auto lg:w-auto">
          <select class="cms-input lg:w-44" data-type aria-label="${t('Type', 'ধরন')}">${optionsHtml([['', t('All types', 'সব ধরন')], ...Object.entries(TYPES).map(([key, type]) => /** @type {[string, string]} */ ([key, type.plural()]))], filter.type)}</select>
          <input class="cms-input lg:w-56" type="search" data-search value="${esc(filter.search)}" placeholder="${t('Search', 'খুঁজুন')}" aria-label="${t('Search', 'খুঁজুন')}">
        </div></div>
      <div class="cms-panel overflow-x-auto" data-table></div>`;
    renderRows();
  }

  root.addEventListener('input', (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    if (el.matches('[data-new]')) {
      if (el.value) ctx.go(`#/content/new/${el.value}`);
      return;
    }
    if (el.matches('[data-type]')) filter.type = el.value;
    if (el.matches('[data-search]')) filter.search = el.value.trim();
    renderRows();
  }, { signal: ctx.signal });
  root.addEventListener('click', (event) => {
    const chip = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[data-status]'));
    if (!chip) return;
    filter.status = chip.dataset.status ?? '';
    renderRows();
  }, { signal: ctx.signal });
  onAction(root, {
    publish: async (el) => {
      const item = items.find((c) => c.id === el.dataset.id);
      if (!item) return;
      try {
        await api.contentAction(item, 'publish');
        toast(t('Approved and published.', 'অনুমোদন করে পাবলিশ করা হয়েছে।'));
      } finally {
        items = await api.contentList();
        renderRows();
      }
    },
  }, ctx.signal);

  render();
  return { render };
}
