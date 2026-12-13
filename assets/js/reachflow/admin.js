// @ts-check
/**
 * ReachFlow admin (/saas/reachflow/admin/).
 * Everything goes through the reachflow-admin Edge Function, which checks
 * reachflow_admins on the server. This page only hides itself for others.
 */

import { callFunction, esc, formatBdt, formatNumber, mountShell, PLATFORM_META, PLATFORM_ORDER, requireSession, reveal, ROUTES, setBusy, toast } from './core.js';

/**
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminOverviewResponse} AdminOverviewResponse
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminService} AdminService
 * @typedef {import('../../../supabase/functions/_shared/types.ts').AdminBalanceResponse} AdminBalanceResponse
 * @typedef {import('../../../supabase/functions/_shared/types.ts').SettingsRow} SettingsRow
 * @typedef {import('../../../supabase/functions/_shared/types.ts').SyncServicesSummary} SyncServicesSummary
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
    el.balance.textContent = 'Unavailable';
    el.threshold.textContent = 'Could not reach the fulfilment provider.';
    return;
  }
  el.balance.textContent = `$${b.balance_usd.toFixed(2)}`;
  el.balance.classList.toggle('text-rose-300', b.low_balance);
  el.threshold.textContent = `Alert below $${b.threshold_usd.toFixed(2)} ${b.currency}`;
  el.low.classList.toggle('hidden', !b.low_balance);
  el.low.classList.toggle('flex', b.low_balance);
  el.lowText.textContent = `Only $${b.balance_usd.toFixed(2)} left (alert at $${b.threshold_usd.toFixed(2)}). New orders will fail and be refunded when it runs out. Top up the provider account.`;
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
  el.count.textContent = `${formatNumber(active)} active`;
  el.detail.textContent = `${formatNumber(state.services.length)} imported · ${paused} paused for margin`;
}

/** @param {AdminService} s */
function row(s) {
  const marginTone = s.margin_pct < (state.settings?.min_margin_pct ?? 0) ? 'text-rose-300' : s.margin_pct < (state.settings?.markup_pct ?? 0) ? 'text-amber-200' : 'text-emerald-300';
  const check = (/** @type {string} */ field, /** @type {boolean} */ on) =>
    `<button type="button" role="switch" aria-checked="${on}" class="rf-switch scale-90" data-toggle="${field}" aria-label="${field}"></button>`;
  return `<tr data-id="${s.id}" class="${s.is_active ? '' : 'opacity-70'}">
    <td>${check('is_active', s.is_active)}${s.paused_for_margin ? '<span class="ml-1 text-xs text-rose-300" title="Paused automatically: margin below floor">⏸</span>' : ''}</td>
    <td class="min-w-[240px]">
      <input class="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 text-white hover:border-white/10 focus:border-brand-400 focus:outline-none" value="${esc(s.display_name)}" data-field="display_name" aria-label="Display name">
      <span class="block truncate px-1.5 text-xs text-slate-500" title="${esc(s.provider_name ?? '')}">#${s.provider_service_id} · ${esc(s.provider_name ?? '')}</span>
    </td>
    <td><select class="rounded-md border border-white/10 bg-ink-900 px-1.5 py-1 text-sm" data-field="platform" aria-label="Platform">${PLATFORM_ORDER.map((p) => `<option value="${p}" ${p === s.platform ? 'selected' : ''}>${PLATFORM_META[p].label}</option>`).join('')}</select></td>
    <td><input class="w-28 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-sm" value="${esc(s.category_label)}" data-field="category_label" aria-label="Category"></td>
    <td class="whitespace-nowrap text-xs text-slate-400">${esc(s.service_type)}</td>
    <td class="text-right tabular-nums text-slate-400">$${Number(s.provider_rate_usd).toFixed(4)}</td>
    <td class="text-right"><input type="number" step="0.01" min="0.01" class="w-24 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-right text-sm tabular-nums" value="${Number(s.sell_rate_bdt).toFixed(2)}" data-field="sell_rate_bdt" aria-label="Price per 1,000 in BDT"></td>
    <td class="text-right tabular-nums ${marginTone}">${s.margin_pct.toFixed(0)}%</td>
    <td class="whitespace-nowrap text-xs tabular-nums text-slate-400">${formatNumber(s.min_qty)}–${formatNumber(s.max_qty)}</td>
    <td>${check('supports_dripfeed', s.supports_dripfeed)}</td>
    <td>${check('supports_refill', s.supports_refill)}</td>
    <td><input type="number" class="w-16 rounded-md border border-white/10 bg-transparent px-1.5 py-1 text-sm tabular-nums" value="${s.sort_order}" data-field="sort_order" aria-label="Sort order"></td>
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
    ? `Showing ${MAX_ROWS} of ${formatNumber(filtered.length)}. Search or filter to narrow down.`
    : `${formatNumber(filtered.length)} services`;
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
    toast('Saved', 'success');
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
    renderServices();
  }
}

/* ---------- events ---------- */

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
    toast(`Catalog synced: ${s.fetched} fetched, ${s.inserted} new (inactive), ${s.updated} updated, ${s.repriced} repriced, ${s.paused} paused, ${s.missing_upstream} removed upstream.`, 'success');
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
    toast(`Checked ${s.checked} orders: ${s.updated} updated, ${s.refunds} refunds (${formatBdt(s.refunded_bdt)}), ${s.errors} errors.`, 'success');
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
    toast('Pricing rules saved. Use “Reprice all” to apply the new markup to every service.', 'success');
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
    toast(`${repriced} services repriced from the current markup.`, 'success');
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
    toast(`Credited ${formatBdt(credited_bdt)}.`, 'success');
    el.creditForm.reset();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(button, false);
  }
});

try {
  await loadOverview();
} catch (error) {
  console.error('[reachflow] admin', error);
  toast(/** @type {Error} */ (error).message, 'error');
}
reveal();
