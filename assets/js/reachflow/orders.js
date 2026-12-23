// @ts-check
/**
 * ReachFlow orders & tracking (/saas/reachflow/orders/).
 * Reads the user's own orders (RLS) and refreshes them every 30 seconds
 * while any order is still running. Refills go through reachflow-refill.
 */

import {
  callFunction,
  esc,
  fetchServicesById,
  formatBdt,
  formatDateTime,
  formatDuration,
  formatNumber,
  mountShell,
  STATUS_LABEL,
  ORDER_COLUMNS,
  platformDot,
  requireSession,
  reveal,
  setBusy,
  statusBadge,
  supabase,
  timeAgo,
  toast,
  unitFor,
} from './core.js';

/**
 * @typedef {import('./core.js').PublicOrder} PublicOrder
 * @typedef {import('./core.js').PublicService} PublicService
 * @typedef {import('../../../supabase/functions/_shared/types.ts').RefillResponse} RefillResponse
 */

const PAGE = 20;
const ACTIVE = ['Pending', 'Processing', 'In progress'];
const list = /** @type {HTMLElement} */ (document.querySelector('[data-orders]'));
const empty = /** @type {HTMLElement} */ (document.querySelector('[data-orders-empty]'));
const more = /** @type {HTMLButtonElement} */ (document.querySelector('[data-load-more]'));
const filters = /** @type {HTMLElement} */ (document.querySelector('[data-filters]'));
const updated = /** @type {HTMLElement} */ (document.querySelector('[data-updated]'));

/** @type {{ orders: PublicOrder[]; services: Map<string, PublicService>; filter: string; limit: number; hasMore: boolean }} */
const state = { orders: [], services: new Map(), filter: 'all', limit: PAGE, hasMore: false };
const highlight = new URLSearchParams(location.search).get('new');

const session = await requireSession();
const shell = await mountShell('orders', session);

/** Loads the services of the listed orders, once each. */
async function loadServices() {
  const missing = [...new Set(state.orders.map((o) => o.service_id))].filter((id) => !state.services.has(id));
  try {
    for (const s of await fetchServicesById(missing)) state.services.set(s.id, s);
  } catch (error) {
    console.error('[reachflow] services', error);
  }
}

async function load() {
  let query = supabase.from('reachflow_orders').select(ORDER_COLUMNS).order('created_at', { ascending: false }).limit(state.limit + 1);
  if (state.filter === 'active') query = query.in('status', ACTIVE);
  else if (state.filter === 'Completed') query = query.eq('status', 'Completed');
  else if (state.filter === 'refunded') query = query.gt('refunded_bdt', 0);
  const { data, error } = await query;
  if (error) throw error;
  const rows = /** @type {PublicOrder[]} */ (data ?? []);
  state.hasMore = rows.length > state.limit;
  state.orders = rows.slice(0, state.limit);
  await loadServices();
  render();
}

/** Bangla label for a refill status reported by the delivery system. */
function refillLabel(/** @type {string} */ status) {
  const s = status.toLowerCase();
  if (s === 'completed') return 'সম্পন্ন';
  if (s === 'rejected') return 'প্রত্যাখ্যাত';
  if (s === 'canceled' || s === 'cancelled') return 'বাতিল';
  if (s === 'error' || s === 'failed') return 'ব্যর্থ';
  if (s === 'unknown') return 'জানা যায়নি';
  if (s === 'pending' || s === 'requested') return 'অপেক্ষমাণ';
  if (s === 'in progress' || s === 'processing') return 'চলছে';
  return STATUS_LABEL[/** @type {import('./core.js').OrderStatus} */ (status)] ?? status;
}

/** @param {PublicOrder} o */
function progress(o) {
  if (o.status === 'Completed') return 100;
  if (o.status === 'Pending' || o.remains === null) return 0;
  const total = o.total_quantity || o.quantity;
  return Math.max(0, Math.min(100, Math.round(((total - o.remains) / total) * 100)));
}

/** @param {PublicOrder} o */
function card(o) {
  const service = state.services.get(o.service_id);
  const unit = service ? unitFor(service.category_label) : 'টি';
  const pct = progress(o);
  const delivered = o.status === 'Completed' ? o.total_quantity : o.remains === null ? 0 : Math.max(0, o.total_quantity - o.remains);
  const refundable = service?.supports_refill && o.status === 'Completed';
  const refillOpen = o.refill_status && !['completed', 'rejected', 'canceled', 'cancelled', 'error', 'failed'].includes(o.refill_status.toLowerCase());
  let host = o.target_url;
  try {
    const u = new URL(o.target_url);
    host = u.hostname.replace(/^www\./, '') + u.pathname;
  } catch { /* keep raw */ }

  return `<article class="rf-panel ${o.id === highlight ? 'ring-2 ring-brand-400/60' : ''}" data-order="${o.id}">
    <div class="flex flex-wrap items-start gap-3">
      ${service ? platformDot(service.platform, 'h-10 w-10 text-sm rounded-xl') : '<span class="icon-tile h-10 w-10"></span>'}
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="font-semibold text-white">${esc(service?.display_name ?? 'সার্ভিস')}</h2>
          ${statusBadge(o.status)}
        </div>
        <a href="${esc(o.target_url)}" target="_blank" rel="noopener noreferrer nofollow" class="mt-0.5 block truncate text-sm text-slate-400 hover:text-brand-300">${esc(host)}</a>
      </div>
      <div class="text-right">
        <p class="font-semibold tabular-nums text-white">${formatBdt(o.sell_total_bdt)}</p>
        ${o.refunded_bdt > 0 ? `<p class="text-xs text-emerald-300">${formatBdt(o.refunded_bdt)} ফেরত</p>` : ''}
      </div>
    </div>

    <div class="mt-4">
      <div class="mb-1.5 flex justify-between text-xs text-slate-400">
        <span>ডেলিভারি হয়েছে ${formatNumber(delivered)} / ${formatNumber(o.total_quantity)} ${esc(unit)}</span>
        <span class="tabular-nums">${formatNumber(pct)}%</span>
      </div>
      <div class="rf-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="ডেলিভারির অগ্রগতি"><span style="width:${pct}%"></span></div>
    </div>

    <dl class="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-4">
      <div><dt class="text-slate-400">অর্ডারের সময়</dt><dd class="text-slate-300" title="${esc(formatDateTime(o.created_at))}">${esc(timeAgo(o.created_at))}</dd></div>
      <div><dt class="text-slate-400">শুরুর সংখ্যা</dt><dd class="tabular-nums text-slate-300">${o.start_count === null ? '—' : formatNumber(o.start_count)}</dd></div>
      <div><dt class="text-slate-400">বাকি</dt><dd class="tabular-nums text-slate-300">${o.remains === null ? '—' : formatNumber(o.remains)}</dd></div>
      <div><dt class="text-slate-400">ডেলিভারি</dt><dd class="text-slate-300">${o.drip_runs ? `${formatNumber(o.drip_runs)} ধাপে · প্রতি ${esc(formatDuration(o.drip_interval_mins ?? 0))} পর পর` : 'একবারে'}</dd></div>
    </dl>

    ${o.status === 'Failed' ? '<p class="mt-4 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200">এই অর্ডারটি শুরু করা যায়নি। পুরো টাকা আপনার ওয়ালেটে ফেরত দেওয়া হয়েছে।</p>' : ''}
    ${o.status === 'Partial' ? '<p class="mt-4 rounded-lg bg-violet-500/10 px-3 py-2 text-xs text-violet-200">আংশিক ডেলিভারি হয়েছে। যেটুকু ডেলিভারি হয়নি, তার টাকা আপনার ওয়ালেটে ফেরত দেওয়া হয়েছে।</p>' : ''}
    ${o.status === 'Canceled' ? '<p class="mt-4 rounded-lg bg-white/5 px-3 py-2 text-xs text-slate-300">অর্ডারটি বাতিল হয়েছে। পুরো টাকা আপনার ওয়ালেটে ফেরত দেওয়া হয়েছে।</p>' : ''}

    ${
    refundable || o.refill_status
      ? `<div class="mt-4 flex flex-wrap items-center gap-3 border-t border-white/5 pt-4">
      ${o.refill_status ? `<span class="text-xs text-slate-400">রিফিল: <span class="font-semibold text-slate-200">${esc(refillLabel(o.refill_status))}</span>${o.refill_requested_at ? ` · ${esc(timeAgo(o.refill_requested_at))}` : ''}</span>` : ''}
      ${
        refillOpen
          ? `<button type="button" class="btn-ghost px-3.5 py-1.5 text-xs" data-refill-check="${o.id}"><svg class="icon hidden h-4 w-4 animate-spin" aria-hidden="true" data-spinner><use href="/assets/img/icons.svg#i-loader"/></svg>রিফিলের অবস্থা দেখুন</button>`
          : refundable
          ? `<button type="button" class="btn-primary px-3.5 py-1.5 text-xs" data-refill="${o.id}"><svg class="icon hidden h-4 w-4 animate-spin" aria-hidden="true" data-spinner><use href="/assets/img/icons.svg#i-loader"/></svg><svg class="icon h-3.5 w-3.5" aria-hidden="true"><use href="/assets/img/icons.svg#i-refresh-cw"/></svg>রিফিল চাই</button>`
          : ''
      }
    </div>`
      : ''
  }
  </article>`;
}

function render() {
  list.innerHTML = state.orders.map(card).join('');
  empty.classList.toggle('hidden', state.orders.length > 0 || state.filter !== 'all');
  more.classList.toggle('hidden', !state.hasMore);
  if (!state.orders.length && state.filter !== 'all') {
    list.innerHTML = '<p class="rf-panel text-center text-sm text-slate-400">এই ফিল্টারে কোনো অর্ডার নেই।</p>';
  }
  const live = state.orders.some((o) => ACTIVE.includes(o.status));
  updated.classList.toggle('invisible', !live);
}

filters.addEventListener('click', async (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-filter]');
  if (!button) return;
  state.filter = button.getAttribute('data-filter') ?? 'all';
  state.limit = PAGE;
  filters.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-selected', String(b === button)));
  await load().catch(() => toast('অর্ডারগুলো লোড করা যায়নি।', 'error'));
});

more.addEventListener('click', async () => {
  state.limit += PAGE;
  await load().catch(() => toast('অর্ডারগুলো লোড করা যায়নি।', 'error'));
});

list.addEventListener('click', async (event) => {
  const button = /** @type {HTMLButtonElement | null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-refill],[data-refill-check]'));
  if (!button) return;
  const check = button.hasAttribute('data-refill-check');
  const orderId = button.getAttribute(check ? 'data-refill-check' : 'data-refill');
  setBusy(button, true);
  try {
    /** @type {RefillResponse} */
    const result = await callFunction('reachflow-refill', { order_id: orderId, action: check ? 'status' : 'request' });
    toast(check ? `রিফিলের অবস্থা: ${refillLabel(result.refill_status ?? 'unknown')}` : 'রিফিলের অনুরোধ পাঠানো হয়েছে। কমে যাওয়া সংখ্যা শীঘ্রই আবার পূরণ করে দেওয়া হবে।', 'success');
    await load();
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
    setBusy(button, false);
  }
});

try {
  await load();
} catch (error) {
  console.error('[reachflow] orders', error);
  toast('আপনার অর্ডারগুলো লোড করা যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।', 'error');
}
reveal();

// Live updates while anything is running.
setInterval(async () => {
  if (document.hidden || !state.orders.some((o) => ACTIVE.includes(o.status))) return;
  await load().catch(() => {});
  await shell.refreshBalance();
}, 30_000);
