// @ts-check
/**
 * ReachFlow admin (/saas/reachflow/admin/).
 * Everything goes through the reachflow-admin Edge Function, except the user
 * list (the reachflow_admin_users database function). Both check
 * reachflow_admins on the server. This page only hides itself for others.
 */

import { callFunction, esc, formatBdt, formatNumber, mountShell, PLATFORM_META, PLATFORM_ORDER, requireSession, reveal, ROUTES, setBusy, supabase, toast } from './core.js';

/**
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminOverviewResponse} AdminOverviewResponse
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminService} AdminService
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminBalanceResponse} AdminBalanceResponse
 * @typedef {import('../../../supabase/functions/_shared/types.ts').SettingsRow} SettingsRow
 * @typedef {import('../../../supabase/functions/_shared/types.ts').SyncServicesSummary} SyncServicesSummary
 *
 * One row of the reachflow_admin_users database function.
 * @typedef {{ id: string; email: string | null; full_name: string | null; created_at: string; last_sign_in_at: string | null; is_admin: boolean; balance_bdt: number; order_count: number; spent_bdt: number; total_count: number }} AdminUser
 */

const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const el = {
  low: $('[data-low-balance]'),
  lowText: $('[data-low-balance-text]'),
  balance: $('[data-provider-balance]'),
  threshold: $('[data-provider-threshold]'),
  refreshBalance: /** @type {HTMLButtonElement} */ ($('[data-refresh-balance]')),
  count: $('[data-catalog-count]'),
  detail: $('[data-catalog-detail]'),
  syncCatalog: /** @type {HTMLButtonElement} */ ($('[data-sync-catalog]')),
  runSync: /** @type {HTMLButtonElement} */ ($('[data-run-sync]')),
  creditForm: /** @type {HTMLFormElement} */ ($('[data-credit-form]')),
  settingsForm: /** @type {HTMLFormElement} */ ($('[data-settings-form]')),
  repriceAll: /** @type {HTMLButtonElement} */ ($('[data-reprice-all]')),
  search: /** @type {HTMLInputElement} */ ($('[data-svc-search]')),
  platform: /** @type {HTMLSelectElement} */ ($('[data-svc-platform]')),
  status: /** @type {HTMLSelectElement} */ ($('[data-svc-status]')),
  rows: $('[data-svc-rows]'),
  footer: $('[data-svc-footer]'),
  userSearch: /** @type {HTMLInputElement} */ ($('[data-user-search]')),
  userRows: $('[data-user-rows]'),
  userFooter: $('[data-user-footer]'),
  userMore: /** @type {HTMLButtonElement} */ ($('[data-user-more]')),
};

/** @type {{ services: AdminService[]; settings: SettingsRow | null }} */
const state = { services: [], settings: null };
const MAX_ROWS = 300;

const session = await requireSession();
const shell = await mountShell('admin', session);
if (!shell.isAdmin) location.replace(ROUTES.dashboard);

/** @param {AdminBalanceResponse | null} b */
function renderBalance(b) {
  if (!b) {
    el.balance.textContent = 'পাওয়া যায়নি';
    el.threshold.textContent = 'ডেলিভারি সিস্টেমের সাথে যোগাযোগ করা যায়নি।';
    return;
  }
  el.balance.textContent = `$${b.balance_usd.toFixed(2)}`;
  el.balance.classList.toggle('text-rose-300', b.low_balance);
  el.threshold.textContent = `$${b.threshold_usd.toFixed(2)} ${b.currency}-এর নিচে নামলে সতর্কতা`;
  el.low.classList.toggle('hidden', !b.low_balance);
  el.low.classList.toggle('flex', b.low_balance);
  el.lowText.textContent = `মাত্র $${b.balance_usd.toFixed(2)} বাকি (সতর্কতা $${b.threshold_usd.toFixed(2)}-এ)। শেষ হয়ে গেলে নতুন অর্ডার ব্যর্থ হবে আর টাকা ফেরত যাবে। ডেলিভারি অ্যাকাউন্টে টপ-আপ করুন।`;
}

/** @param {SettingsRow} s */
function renderSettings(s) {
  for (const [name, value] of Object.entries(s)) {
    const input = /** @type {HTMLInputElement | null} */ (el.settingsForm.elements.namedItem(name));
    if (input) input.value = String(value);
  }
}

function renderCatalogStats() {
  const active = state.services.filter((s) => s.is_active).length;
  const paused = state.services.filter((s) => s.paused_for_margin).length;
  el.count.textContent = `${formatNumber(active)}টি চালু`;
  el.detail.textContent = `${formatNumber(state.services.length)}টি ইমপোর্ট করা · মার্জিনের কারণে ${paused}টি বন্ধ`;
}

/** @param {AdminService} s */
function row(s) {
  const marginTone = s.margin_pct < (state.settings?.min_margin_pct ?? 0) ? 'text-rose-300' : s.margin_pct < (state.settings?.markup_pct ?? 0) ? 'text-amber-200' : 'text-emerald-300';
  const check = (/** @type {string} */ field, /** @type {boolean} */ on) =>
    `<button type="button" role="switch" aria-checked="${on}" class="rf-switch scale-90" data-toggle="${field}" aria-label="${field}"></button>`;
  return `<tr data-id="${s.id}" class="${s.is_active ? '' : 'opacity-80'}">
    <td>${check('is_active', s.is_active)}${s.paused_for_margin ? '<span class="ml-1 text-xs text-rose-300" title="মার্জিন ফ্লোরের নিচে, তাই নিজে থেকে বন্ধ">⏸</span>' : ''}</td>
    <td class="min-w-[240px]">
      <input class="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-white hover:border-white/10 focus:border-brand-400 focus:outline-none" value="${esc(s.display_name)}" data-field="display_name" aria-label="সার্ভিসের নাম">
      <span class="block truncate px-1.5 text-xs text-slate-400" title="${esc(s.provider_name ?? '')}">#${s.provider_service_id} · ${esc(s.provider_name ?? '')}</span>
    </td>
    <td><select class="rounded-md border border-white/10 bg-ink-900 px-1.5 py-1 text-sm" data-field="platform" aria-label="প্ল্যাটফর্ম">${PLATFORM_ORDER.map((p) => `<option value="${p}" ${p === s.platform ? 'selected' : ''}>${PLATFORM_META[p].label}</option>`).join('')}</select></td>
    <td><input class="w-28 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-sm" value="${esc(s.category_label)}" data-field="category_label" aria-label="ক্যাটাগরি"></td>
    <td class="whitespace-nowrap text-xs text-slate-400">${esc(s.service_type)}</td>
    <td class="text-right tabular-nums text-slate-400">$${Number(s.provider_rate_usd).toFixed(4)}</td>
    <td class="text-right"><input type="number" step="0.01" min="0.01" class="w-24 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-right text-sm tabular-nums" value="${Number(s.sell_rate_bdt).toFixed(2)}" data-field="sell_rate_bdt" aria-label="প্রতি ১,০০০-এর দাম (টাকা)"></td>
    <td class="text-right tabular-nums ${marginTone}">${s.margin_pct.toFixed(0)}%</td>
    <td class="whitespace-nowrap text-xs tabular-nums text-slate-400">${formatNumber(s.min_qty)}–${formatNumber(s.max_qty)}</td>
    <td>${check('supports_dripfeed', s.supports_dripfeed)}</td>
    <td>${check('supports_refill', s.supports_refill)}</td>
    <td><input type="number" class="w-16 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-sm tabular-nums" value="${s.sort_order}" data-field="sort_order" aria-label="ক্রম"></td>
  </tr>`;
}

function renderServices() {
  const q = el.search.value.trim().toLowerCase();
  const filtered = state.services.filter((s) =>
    (!q || s.display_name.toLowerCase().includes(q) || (s.provider_name ?? '').toLowerCase().includes(q) || String(s.provider_service_id) === q) &&
    (!el.platform.value || s.platform === el.platform.value) &&
    (!el.status.value ||
      (el.status.value === 'active' && s.is_active) ||
      (el.status.value === 'inactive' && !s.is_active) ||
      (el.status.value === 'paused' && s.paused_for_margin))
  );
  el.rows.innerHTML = filtered.slice(0, MAX_ROWS).map(row).join('');
  el.footer.textContent = filtered.length > MAX_ROWS
    ? `${formatNumber(filtered.length)}টির মধ্যে ${MAX_ROWS}টি দেখানো হচ্ছে। খুঁজে বা ফিল্টার করে তালিকা ছোট করুন।`
    : `${formatNumber(filtered.length)}টি সার্ভিস`;
}

/* ---------- users ---------- */

const USERS_PER_PAGE = 50;
/** @type {AdminUser[]} */
let users = [];
let usersRequest = 0;

const formatDate = (/** @type {string} */ iso) =>
  new Date(iso).toLocaleDateString(/** @type {any} */ (globalThis).rsI18n?.lang === 'en' ? 'en-US' : 'bn-BD', { day: 'numeric', month: 'short', year: 'numeric' });

/** @param {AdminUser} u */
function userRow(u) {
  const name = u.full_name?.trim();
  return `<tr>
    <td>
      <span class="flex items-center gap-2"><span class="text-white" data-i18n-skip>${esc(name || u.email || u.id)}</span>${u.is_admin ? '<span class="rf-badge bg-brand-400/10 text-brand-200 ring-brand-400/30">অ্যাডমিন</span>' : ''}</span>
      ${name ? `<span class="block text-xs text-slate-400" data-i18n-skip>${esc(u.email ?? '')}</span>` : ''}
    </td>
    <td class="whitespace-nowrap text-slate-400">${formatDate(u.created_at)}</td>
    <td class="whitespace-nowrap text-slate-400">${u.last_sign_in_at ? formatDate(u.last_sign_in_at) : '—'}</td>
    <td class="text-right tabular-nums text-white">${formatBdt(Number(u.balance_bdt))}</td>
    <td class="text-right tabular-nums text-slate-400">${formatNumber(Number(u.order_count))}</td>
    <td class="text-right tabular-nums text-slate-400">${formatBdt(Number(u.spent_bdt))}</td>
  </tr>`;
}

/**
 * Loads the first page of users for the current search, or the next page.
 * @param {boolean} [more]
 */
async function loadUsers(more = false) {
  const request = ++usersRequest;
  setBusy(el.userMore, true);
  const { data, error } = await supabase.rpc('reachflow_admin_users', {
    p_search: el.userSearch.value.trim(),
    p_limit: USERS_PER_PAGE,
    p_offset: more ? users.length : 0,
  });
  if (request !== usersRequest) return; // a newer search is on its way
  setBusy(el.userMore, false);
  if (error) {
    console.error('[reachflow] users', error);
    const text = error.code === 'PGRST202'
      ? 'ব্যবহারকারীর তালিকা এখনো ডাটাবেসে চালু করা হয়নি। Supabase-এ নতুন SQL ফাইলটি চালান।'
      : 'ব্যবহারকারীর তালিকা আনা যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
    if (more) {
      toast(text, 'error');
      return;
    }
    users = [];
    el.userRows.innerHTML = '';
    el.userMore.classList.add('hidden');
    el.userFooter.textContent = text;
    return;
  }
  const page = /** @type {AdminUser[]} */ (data ?? []);
  // Someone may sign up between two pages, which shifts the list by one.
  const seen = new Set(more ? users.map((u) => u.id) : []);
  users = [...(more ? users : []), ...page.filter((u) => !seen.has(u.id))];
  const total = page.length ? Number(page[0].total_count) : users.length;
  el.userRows.innerHTML = users.map(userRow).join('');
  const hasMore = page.length > 0 && users.length < total;
  el.userMore.classList.toggle('hidden', !hasMore);
  el.userFooter.textContent = !users.length
    ? 'কোনো ব্যবহারকারী পাওয়া যায়নি।'
    : hasMore
    ? `${formatNumber(total)} জনের মধ্যে ${formatNumber(users.length)} জন দেখানো হচ্ছে`
    : `মোট ${formatNumber(users.length)} জন ব্যবহারকারী`;
}

async function loadOverview() {
  /** @type {AdminOverviewResponse} */
  const data = await callFunction('reachflow-admin', { action: 'overview' });
  state.services = data.services;
  state.settings = data.settings;
  renderSettings(data.settings);
  renderBalance(data.balance);
  renderCatalogStats();
  renderServices();
}

/**
 * @param {string} id
 * @param {Record<string, unknown>} patch
 */
async function updateService(id, patch) {
  try {
    /** @type {{ service: AdminService }} */
    const { service } = await callFunction('reachflow-admin', { action: 'update-service', id, patch });
    state.services = state.services.map((s) => (s.id === id ? service : s));
    const tr = el.rows.querySelector(`tr[data-id="${id}"]`);
    if (tr) tr.outerHTML = row(service);
    renderCatalogStats();
    toast('সেভ হয়েছে', 'success');
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
    renderServices();
  }
}

/* ---------- events ---------- */

/** @type {ReturnType<typeof setTimeout> | undefined} */
let searchTimer;
el.userSearch.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => void loadUsers(), 300);
});
el.userMore.addEventListener('click', () => void loadUsers(true));

el.platform.innerHTML += PLATFORM_ORDER.map((p) => `<option value="${p}">${PLATFORM_META[p].label}</option>`).join('');
for (const input of [el.search, el.platform, el.status]) input.addEventListener('input', renderServices);

el.rows.addEventListener('click', (event) => {
  const toggle = /** @type {HTMLElement} */ (event.target).closest('[data-toggle]');
  if (!toggle) return;
  const id = toggle.closest('tr')?.getAttribute('data-id');
  const field = toggle.getAttribute('data-toggle');
  if (!id || !field) return;
  const next = toggle.getAttribute('aria-checked') !== 'true';
  toggle.setAttribute('aria-checked', String(next));
  void updateService(id, { [field]: next });
});

el.rows.addEventListener('change', (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  const field = input.getAttribute('data-field');
  const id = input.closest('tr')?.getAttribute('data-id');
  if (!field || !id) return;
  const numeric = field === 'sell_rate_bdt' || field === 'sort_order';
  void updateService(id, { [field]: numeric ? Number(input.value) : input.value });
});

el.refreshBalance.addEventListener('click', async () => {
  setBusy(el.refreshBalance, true);
  try {
    renderBalance(await callFunction('reachflow-admin', { action: 'provider-balance' }));
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(el.refreshBalance, false);
  }
});

el.syncCatalog.addEventListener('click', async () => {
  setBusy(el.syncCatalog, true);
  try {
    /** @type {SyncServicesSummary} */
    const s = await callFunction('reachflow-admin', { action: 'sync-services' });
    toast(`ক্যাটালগ সিঙ্ক হয়েছে: ${s.fetched}টি আনা, ${s.inserted}টি নতুন (বন্ধ অবস্থায়), ${s.updated}টি আপডেট, ${s.repriced}টির দাম বদল, ${s.paused}টি বন্ধ, ${s.missing_upstream}টি উৎস থেকে সরানো।`, 'success');
    await loadOverview();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(el.syncCatalog, false);
  }
});

el.runSync.addEventListener('click', async () => {
  setBusy(el.runSync, true);
  try {
    /** @type {{ checked: number; updated: number; refunds: number; refunded_bdt: number; errors: number }} */
    const s = await callFunction('reachflow-sync-status', {});
    toast(`${s.checked}টি অর্ডার দেখা হয়েছে: ${s.updated}টি আপডেট, ${s.refunds}টি ফেরত (${formatBdt(s.refunded_bdt)}), ${s.errors}টি এরর।`, 'success');
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(el.runSync, false);
  }
});

el.settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = /** @type {HTMLButtonElement} */ (el.settingsForm.querySelector('button[type=submit]'));
  const form = new FormData(el.settingsForm);
  setBusy(button, true);
  try {
    /** @type {{ settings: SettingsRow }} */
    const { settings } = await callFunction('reachflow-admin', {
      action: 'update-settings',
      settings: {
        usd_to_bdt: Number(form.get('usd_to_bdt')),
        markup_pct: Number(form.get('markup_pct')),
        min_margin_pct: Number(form.get('min_margin_pct')),
        margin_policy: form.get('margin_policy'),
        low_balance_usd: Number(form.get('low_balance_usd')),
      },
    });
    state.settings = settings;
    renderSettings(settings);
    toast('প্রাইসিং নিয়ম সেভ হয়েছে। সব সার্ভিসে নতুন মার্কআপ বসাতে “সব দাম নতুন করে হিসাব” চাপুন।', 'success');
    await loadOverview();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(button, false);
  }
});

el.repriceAll.addEventListener('click', async () => {
  setBusy(el.repriceAll, true);
  try {
    /** @type {{ repriced: number }} */
    const { repriced } = await callFunction('reachflow-admin', { action: 'reprice-all' });
    toast(`বর্তমান মার্কআপে ${repriced}টি সার্ভিসের দাম নতুন করে হিসাব হয়েছে।`, 'success');
    await loadOverview();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(el.repriceAll, false);
  }
});

el.creditForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = /** @type {HTMLButtonElement} */ (el.creditForm.querySelector('button[type=submit]'));
  const form = new FormData(el.creditForm);
  setBusy(button, true);
  try {
    /** @type {{ credited_bdt: number }} */
    const { credited_bdt } = await callFunction('reachflow-admin', {
      action: 'credit-wallet',
      email: String(form.get('email') ?? '').trim(),
      amount_bdt: Number(form.get('amount')),
      note: String(form.get('note') ?? ''),
    });
    toast(`${formatBdt(credited_bdt)} যোগ করা হয়েছে।`, 'success');
    el.creditForm.reset();
    void loadUsers();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(button, false);
  }
});

// Not part of the overview, so the list still shows when that call fails.
void loadUsers();

try {
  await loadOverview();
} catch (error) {
  console.error('[reachflow] admin', error);
  toast(/** @type {Error} */ (error).message, 'error');
}
reveal();
