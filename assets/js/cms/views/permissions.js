// @ts-check
/** RBAC matrix, read from the same database table that the permission checks use. */

import { api } from '../api.js';
import { ACTIONS, RESOURCES, ROLES } from '../schema.js';
import { t } from '../text.js';
import { icon, pageHeader, roleBadge } from '../ui.js';

/** @type {import('../app.js').ViewFactory} */
export default async function permissionsView(root) {
  const { matrix } = await api.users();
  const roles = /** @type {import('../api.js').Role[]} */ (Object.keys(ROLES));

  /** @param {string} role @param {string} resource @param {string} action */
  function cell(role, resource, action) {
    const scope = matrix.find((p) => p.role === role && p.resource === resource && p.action === action)?.scope;
    if (!scope) return `<span class="text-cms-muted" aria-label="${t('No', 'না')}">–</span>`;
    const note = { any: '', own: t('Own', 'নিজের'), published: t('Shared', 'শেয়ার করা') }[scope];
    return `<span class="inline-flex items-center gap-1 font-medium ${scope === 'any' ? 'text-cms-ok' : 'text-cms-warn'}">${icon('check')}${note || `<span class="sr-only">${t('Yes', 'হ্যাঁ')}</span>`}</span>`;
  }

  function render() {
    root.innerHTML = `${pageHeader(t('Permissions', 'পারমিশন'), t('What each role can do. The server checks this same table on every request, so it always matches what really happens.', 'কোন রোল কী করতে পারে। সার্ভার প্রতিটি কাজে এই একই তালিকা দেখে, তাই এখানে যা আছে সেটিই সত্যি।'))}
      <div class="space-y-6">${roles.map((role) => `<section class="cms-panel overflow-x-auto"><div class="flex flex-wrap items-center gap-3 px-4 pt-4"><h2>${roleBadge(role)}</h2><p class="text-sm text-cms-muted">${ROLES[role].hint()}</p></div>
        <table class="cms-table mt-2 table-fixed" style="min-width:40rem"><thead><tr><th scope="col" class="w-1/4">${t('Area', 'বিভাগ')}</th>${ACTIONS.map(([, label]) => `<th scope="col">${label()}</th>`).join('')}</tr></thead>
        <tbody>${RESOURCES.map(([resource, label]) => `<tr><th scope="row" class="border-t border-cms-line text-sm font-medium text-cms-strong">${label()}</th>${ACTIONS.map(([action]) => `<td>${cell(role, resource, action)}</td>`).join('')}</tr>`).join('')}</tbody></table></section>`).join('')}</div>
      <p class="cms-hint mt-4">${t('Own: only items the person wrote, while they are drafts. Shared: published pages they may open, and client-only pages and previews assigned to them.', 'নিজের: শুধু নিজের লেখা কনটেন্ট, ড্রাফট থাকা অবস্থায়। শেয়ার করা: দেখার অনুমতি থাকা পাবলিশড পেজ, আর তাঁকে দেওয়া ক্লায়েন্ট পেজ ও প্রিভিউ।')}</p>`;
  }

  render();
  return { render };
}
