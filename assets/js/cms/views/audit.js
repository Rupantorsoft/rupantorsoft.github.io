// @ts-check
/** Audit log (Super Admin): who did what, to which item, and when. */

import { api } from '../api.js';
import { AUDIT, ROLES } from '../schema.js';
import { formatDateTime, formatNumber, t } from '../text.js';
import { emptyState, esc, onAction, optionsHtml, pageHeader, roleBadge, toastError } from '../ui.js';

const PAGE = 50;

/** @param {import('../api.js').AuditEntry} e */
function details(e) {
  const d = /** @type {Record<string, any>} */ (e.details);
  const role = (/** @type {import('../api.js').Role} */ r) => ROLES[r]?.label() ?? r;
  if (e.action === 'user.role') return `${role(d.from)} → ${role(d.to)}`;
  if (e.action === 'user.invite') return role(d.role);
  if (e.action === 'content.rollback') return `v${formatNumber(d.from_version)} → v${formatNumber(d.version)}`;
  if (e.action === 'content.access') {
    return [d.added && `${t('Added', 'যোগ')}: ${d.added}`, d.removed && `${t('Removed', 'বাদ')}: ${d.removed}`].filter(Boolean).join(' · ');
  }
  if (e.action === 'settings.update') {
    const on = (/** @type {boolean} */ value) => (value ? t('on', 'চালু') : t('off', 'বন্ধ'));
    return `${t('Publishing', 'পাবলিশ')}: ${on(d.publishing_enabled)}, ${t('client access', 'ক্লায়েন্ট অ্যাক্সেস')}: ${on(d.client_access_enabled)}, $1 = ৳${formatNumber(Number(d.usd_to_bdt))}`;
  }
  return [d.version && `v${formatNumber(d.version)}`, d.note].filter(Boolean).join(' · ');
}

/** @type {import('../app.js').ViewFactory} */
export default async function auditView(root, ctx) {
  const query = { group: '', search: '' };
  let entries = await api.audit(query);
  let more = entries.length === PAGE;
  let request = 0;

  async function load(append = false) {
    const turn = ++request;
    const page = await api.audit({ ...query, before: append ? entries.at(-1)?.id : undefined });
    if (turn !== request) return; // a newer search is on its way
    entries = append ? [...entries, ...page] : page;
    more = page.length === PAGE;
    renderRows();
  }

  function renderRows() {
    /** @type {HTMLElement} */ (root.querySelector('[data-table]')).innerHTML = entries.length
      ? `<table class="cms-table"><thead><tr>${[t('When', 'কখন'), t('Who', 'কে'), t('What', 'কী'), t('Item', 'কোনটি')].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${entries.map((e) => `<tr>
        <td class="whitespace-nowrap text-cms-muted">${formatDateTime(e.at)}</td>
        <td class="whitespace-nowrap"><span class="mr-2 font-medium text-cms-strong">${esc(e.actor_name)}</span>${roleBadge(e.actor_role)}</td>
        <td class="whitespace-nowrap">${AUDIT[e.action]?.() ?? esc(e.action)}</td>
        <td class="min-w-48">${e.entity === 'settings' ? '' : `<span class="text-cms-strong">${esc(e.label)}</span>`}<span class="block text-xs text-cms-muted">${esc(details(e))}</span></td></tr>`).join('')}</tbody></table>`
      : emptyState(t('No entries match.', 'কিছু পাওয়া যায়নি।'));
    root.querySelector('[data-do=more]')?.classList.toggle('hidden', !more);
  }

  function render() {
    root.innerHTML = `${pageHeader(t('Audit log', 'অডিট লগ'), t('Every key action. Entries cannot be edited or deleted.', 'সব গুরুত্বপূর্ণ কাজের রেকর্ড। এগুলো বদলানো বা মোছা যায় না।'))}
      <div class="mb-4 flex flex-wrap gap-2"><select class="cms-input w-auto" data-group aria-label="${t('Area', 'বিভাগ')}">${optionsHtml([['', t('All areas', 'সব বিভাগ')], ['content', t('Content', 'কনটেন্ট')], ['user', t('Users', 'ইউজার')], ['media', t('Media', 'মিডিয়া')], ['term', t('Categories and tags', 'ক্যাটাগরি ও ট্যাগ')], ['settings', t('Settings', 'সেটিংস')]], query.group)}</select>
        <input class="cms-input max-w-xs" type="search" data-search value="${esc(query.search)}" placeholder="${t('Search person or item', 'ব্যক্তি বা কনটেন্ট খুঁজুন')}" aria-label="${t('Search', 'খুঁজুন')}"></div>
      <div class="cms-panel overflow-x-auto" data-table></div>
      <p class="mt-4 text-center"><button type="button" class="cms-btn" data-do="more">${t('Show older', 'আরও পুরোনো দেখুন')}</button></p>`;
    renderRows();
  }

  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  root.addEventListener('input', (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    if (el.matches('[data-group]')) query.group = el.value;
    if (el.matches('[data-search]')) query.search = el.value.trim();
    clearTimeout(timer);
    timer = setTimeout(() => load().catch(toastError), 250);
  }, { signal: ctx.signal });
  onAction(root, { more: () => load(true) }, ctx.signal);

  render();
  return { render };
}
