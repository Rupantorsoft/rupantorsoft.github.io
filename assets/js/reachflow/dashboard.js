// @ts-check
/**
 * ReachFlow order builder (/saas/reachflow/dashboard/).
 * Prices shown here are a preview; the reachflow-order Edge Function
 * re-validates and prices every order on the server.
 */

import {
  callFunction,
  categoryLabel,
  describeSchedule,
  esc,
  fetchServices,
  formatBdt,
  formatDuration,
  formatNumber,
  mountShell,
  PLATFORM_META,
  PLATFORM_ORDER,
  platformDot,
  priceOrder,
  requireSession,
  reveal,
  ROUTES,
  setBusy,
  toast,
  unitFor,
} from './core.js';

/**
 * @typedef {import('./core.js').PublicService} PublicService
 * @typedef {import('./core.js').Platform} Platform
 * @typedef {import('../../../supabase/functions/_shared/types.ts').PlaceOrderRequest} PlaceOrderRequest
 * @typedef {import('../../../supabase/functions/_shared/types.ts').PlaceOrderResponse} PlaceOrderResponse
 */

const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const el = {
  platforms: $('[data-platforms]'),
  categories: $('[data-categories]'),
  services: $('[data-services]'),
  servicesEmpty: $('[data-services-empty]'),
  url: /** @type {HTMLInputElement} */ ($('[data-url]')),
  urlError: $('[data-url-error]'),
  qtyWrap: $('[data-qty-wrap]'),
  qty: /** @type {HTMLInputElement} */ ($('[data-qty]')),
  qtyRange: /** @type {HTMLInputElement} */ ($('[data-qty-range]')),
  qtyLimits: $('[data-qty-limits]'),
  qtyError: $('[data-qty-error]'),
  perDrop: $('[data-per-drop]'),
  commentsWrap: $('[data-comments-wrap]'),
  comments: /** @type {HTMLTextAreaElement} */ ($('[data-comments]')),
  commentsCount: $('[data-comments-count]'),
  flow: $('[data-flow]'),
  flowToggle: $('[data-flow-toggle]'),
  flowFields: $('[data-flow-fields]'),
  flowUnavailable: $('[data-flow-unavailable]'),
  runs: /** @type {HTMLInputElement} */ ($('[data-runs]')),
  interval: /** @type {HTMLSelectElement} */ ($('[data-interval]')),
  flowSummary: $('[data-flow-summary]'),
  flowBars: $('[data-flow-bars]'),
  flowDetail: $('[data-flow-detail]'),
  flowError: $('[data-flow-error]'),
  sumService: $('[data-summary-service]'),
  sumRate: $('[data-sum-rate]'),
  sumQty: $('[data-sum-qty]'),
  sumFlowRow: $('[data-sum-flow-row]'),
  sumFlow: $('[data-sum-flow]'),
  sumTotal: $('[data-sum-total]'),
  sumBalance: $('[data-sum-balance]'),
  sumAfter: $('[data-sum-after]'),
  sumLow: $('[data-sum-low]'),
  alert: $('[data-order-alert]'),
  alertText: $('[data-order-alert-text]'),
  submit: /** @type {HTMLButtonElement} */ ($('[data-place-order]')),
};

/** @type {{ services: PublicService[]; platform: Platform | null; category: string | null; service: PublicService | null; flow: boolean; balance: number | null; loadFailed: boolean; busy: boolean }} */
const state = { services: [], platform: null, category: null, service: null, flow: false, balance: null, loadFailed: false, busy: false };

const session = await requireSession();
const shell = await mountShell('dashboard', session);
state.balance = await shell.refreshBalance();

try {
  state.services = await fetchServices();
} catch (error) {
  state.loadFailed = true;
  console.error('[reachflow] services', error);
  toast('সার্ভিসগুলো লোড করা যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।', 'error');
}

const params = new URLSearchParams(location.search);
let available = PLATFORM_ORDER.filter((p) => state.services.some((s) => s.platform === p));
const wanted = /** @type {Platform | null} */ (params.get('platform'));
state.platform = wanted && available.includes(wanted) ? wanted : available[0] ?? null;
state.category = params.get('category');

/* ---------- rendering ---------- */

function renderPlatforms() {
  const list = available.length ? available : PLATFORM_ORDER;
  el.platforms.innerHTML = list.map((p) =>
    `<button type="button" role="tab" class="rf-chip" aria-selected="${p === state.platform}" data-platform="${p}" ${available.includes(p) ? '' : 'disabled'}>
      ${platformDot(p, 'h-5 w-5 text-[10px]')} ${esc(PLATFORM_META[p].label)}
    </button>`
  ).join('');
}

function servicesForPlatform() {
  return state.services.filter((s) => s.platform === state.platform);
}

function renderCategories() {
  const cats = [...new Set(servicesForPlatform().map((s) => s.category_label))];
  if (!state.category || !cats.includes(state.category)) state.category = cats[0] ?? null;
  el.categories.innerHTML = cats.map((c) =>
    `<button type="button" class="rf-chip px-3 py-1.5 text-xs" aria-pressed="${c === state.category}" data-category="${esc(c)}">${esc(categoryLabel(c))}</button>`
  ).join('');
  el.categories.classList.toggle('hidden', cats.length < 2);
}

function renderServices() {
  const list = servicesForPlatform().filter((s) => s.category_label === state.category);
  el.servicesEmpty.classList.toggle('hidden', list.length > 0);
  if (state.loadFailed) {
    el.servicesEmpty.textContent = 'সার্ভিসগুলো লোড করা যায়নি। পেজটি রিফ্রেশ করে আবার চেষ্টা করুন।';
  } else if (!state.services.length) {
    el.servicesEmpty.innerHTML = shell.isAdmin
      ? `<span>এখনো কোনো সার্ভিস চালু করা হয়নি, তাই অর্ডার দেওয়া যাচ্ছে না।</span> <a href="${ROUTES.admin}" class="font-semibold text-brand-300 underline underline-offset-2">অ্যাডমিন পেজ থেকে সার্ভিস চালু করুন</a>`
      : 'সব সার্ভিস এখন বন্ধ আছে, তাই অর্ডার দেওয়া যাচ্ছে না। শীঘ্রই আবার দেখুন।';
  }
  state.service = list.find((s) => s.id === state.service?.id) ?? list[0] ?? null;
  el.services.innerHTML = list.map((s) => `
    <button type="button" class="rf-option" aria-pressed="${s.id === state.service?.id}" data-service="${s.id}">
      <span class="flex items-start justify-between gap-3">
        <span class="font-semibold text-white">${esc(s.display_name)}</span>
        <span class="shrink-0 text-sm font-bold tabular-nums text-brand-200">${formatBdt(s.sell_rate_bdt)}<span class="font-normal text-slate-400">/1k</span></span>
      </span>
      ${s.description ? `<span class="mt-1 block text-sm text-slate-400">${esc(s.description)}</span>` : ''}
      <span class="mt-3 flex flex-wrap gap-1.5 text-xs">
        <span class="rounded-full bg-white/5 px-2 py-0.5 text-slate-400">${formatNumber(s.min_qty)}–${formatNumber(s.max_qty)}</span>
        ${s.supports_refill ? '<span class="rounded-full bg-emerald-400/10 px-2 py-0.5 text-emerald-300">রিফিল</span>' : ''}
        ${s.supports_dripfeed ? '<span class="rounded-full bg-brand-400/10 px-2 py-0.5 text-brand-200">Natural Flow</span>' : ''}
        ${s.service_type === 'Custom Comments' ? '<span class="rounded-full bg-violet-400/10 px-2 py-0.5 text-violet-200">নিজের লেখা কমেন্ট</span>' : ''}
      </span>
    </button>`).join('');
  applyService();
}

/** Updates the form for the chosen service. */
function applyService() {
  const s = state.service;
  const custom = s?.service_type === 'Custom Comments';
  el.commentsWrap.classList.toggle('hidden', !custom);
  el.qtyWrap.classList.toggle('hidden', custom);
  if (s) {
    el.url.placeholder = {
      facebook: 'https://facebook.com/…',
      instagram: 'https://instagram.com/p/…',
      tiktok: 'https://tiktok.com/@you/video/…',
      youtube: 'https://youtube.com/watch?v=…',
      x: 'https://x.com/you/status/…',
      telegram: 'https://t.me/yourchannel',
    }[s.platform];
    el.qtyRange.min = el.qty.min = String(s.min_qty);
    el.qtyRange.max = el.qty.max = String(s.max_qty);
    el.qtyRange.step = String(s.max_qty - s.min_qty >= 10000 ? 100 : s.max_qty - s.min_qty >= 1000 ? 10 : 1);
    const current = Number(el.qty.value);
    if (!current || current < s.min_qty || current > s.max_qty) {
      el.qty.value = String(Math.min(s.max_qty, Math.max(s.min_qty, 1000)));
    }
    el.qtyRange.value = el.qty.value;
    el.qtyLimits.textContent = `সর্বনিম্ন ${formatNumber(s.min_qty)} · সর্বোচ্চ ${formatNumber(s.max_qty)}`;
  }
  const flowAllowed = Boolean(s?.supports_dripfeed) && !custom;
  if (!flowAllowed) state.flow = false;
  el.flowToggle.toggleAttribute('disabled', !flowAllowed);
  el.flowUnavailable.classList.toggle('hidden', flowAllowed || !s);
  el.flow.classList.toggle('opacity-60', !flowAllowed);
  update();
}

function commentLines() {
  return el.comments.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Recomputes the preview, summary and validation messages. */
function update() {
  const s = state.service;
  const custom = s?.service_type === 'Custom Comments';
  el.flowToggle.setAttribute('aria-checked', String(state.flow));
  el.flowFields.classList.toggle('hidden', !state.flow);
  el.perDrop.hidden = !state.flow;

  const quantity = custom ? commentLines().length : Math.trunc(Number(el.qty.value) || 0);
  const runs = state.flow ? Math.trunc(Number(el.runs.value) || 0) : 1;
  const interval = Number(el.interval.value);
  el.commentsCount.classList.toggle('text-rose-400', Boolean(custom && s && quantity && (quantity < s.min_qty || quantity > s.max_qty)));
  if (custom) el.commentsCount.textContent = `${formatNumber(quantity)}টি কমেন্ট${s ? ` · সর্বনিম্ন ${formatNumber(s.min_qty)}, সর্বোচ্চ ${formatNumber(s.max_qty)}` : ''}`;

  /** @type {string | null} */
  let qtyError = null;
  /** @type {string | null} */
  let flowError = null;
  if (s && quantity && (quantity < s.min_qty || quantity > s.max_qty)) {
    qtyError = `${formatNumber(s.min_qty)} থেকে ${formatNumber(s.max_qty)}-এর মধ্যে একটি সংখ্যা দিন।`;
  }
  if (state.flow && (runs < 2 || runs > 1000)) flowError = 'ধাপের সংখ্যা ২ থেকে ১,০০০-এর মধ্যে দিন।';
  el.qtyError.hidden = !qtyError || custom;
  el.qtyError.textContent = qtyError ?? '';
  el.flowError.hidden = !flowError;
  el.flowError.textContent = flowError ?? '';

  const unit = s ? unitFor(s.category_label) : 'টি';
  if (state.flow && runs >= 2) {
    el.flowSummary.textContent = describeSchedule(quantity, runs, interval, unit);
    el.flowDetail.textContent = `মোট ${formatNumber(quantity * runs)} ${unit} · প্রথম ধাপ কয়েক মিনিটের মধ্যেই শুরু হবে, সব শেষ হবে প্রায় ${formatDuration(runs * interval)} পর`;
    const bars = Math.min(runs, 24);
    el.flowBars.innerHTML = Array.from({ length: bars }, (_, i) =>
      `<span class="flex-1 rounded-sm bg-gradient-to-t from-brand-500/60 to-brand-300/80" style="height:${45 + ((i * 37) % 50)}%"></span>`
    ).join('') + (runs > bars ? `<span class="self-center pl-1 text-xs text-slate-400">+${formatNumber(runs - bars)}</span>` : '');
  }

  if (!s) {
    el.sumService.innerHTML = '<span class="text-sm text-slate-400">দাম দেখতে একটি সার্ভিস বেছে নিন।</span>';
  } else {
    el.sumService.innerHTML = `${platformDot(s.platform, 'h-8 w-8 text-xs')}
      <span class="min-w-0"><span class="block truncate text-sm font-semibold text-white">${esc(s.display_name)}</span>
      <span class="block text-xs text-slate-400">${esc(PLATFORM_META[s.platform].label)} · ${esc(categoryLabel(s.category_label))}</span></span>`;
  }

  const valid = Boolean(s && quantity && !qtyError && !flowError && el.url.value.trim());
  const price = s && quantity ? priceOrder(quantity, state.flow ? runs : 1, s.sell_rate_bdt) : null;
  el.sumRate.textContent = s ? formatBdt(s.sell_rate_bdt) : '—';
  el.sumQty.textContent = price ? `${formatNumber(price.totalQuantity)} ${unit}` : '—';
  el.sumFlowRow.classList.toggle('hidden', !(state.flow && runs >= 2));
  el.sumFlow.textContent = `${formatNumber(runs)} ধাপে, প্রতি ${formatDuration(interval)} পর পর`;
  el.sumTotal.textContent = formatBdt(price?.totalBdt ?? 0);
  // Unknown balance: let the order through, the server checks the wallet.
  const after = state.balance === null ? null : state.balance - (price?.totalBdt ?? 0);
  el.sumBalance.textContent = state.balance === null ? '—' : formatBdt(state.balance);
  el.sumAfter.textContent = after === null ? '—' : formatBdt(Math.max(0, after));
  el.sumAfter.className = `tabular-nums ${after !== null && after < 0 ? 'text-rose-300' : 'text-white'}`;
  const short = Boolean(price) && after !== null && after < 0;
  el.sumLow.classList.toggle('hidden', !short);
  el.sumLow.classList.toggle('flex', short);
  el.submit.disabled = state.busy || !valid || short;
}

function showAlert(/** @type {string | null} */ message) {
  el.alert.classList.toggle('hidden', !message);
  el.alert.classList.toggle('flex', Boolean(message));
  el.alertText.textContent = message ?? '';
}

/** Reloads the catalog after the server says a price or service changed. */
async function reloadServices() {
  try {
    state.services = await fetchServices();
  } catch (error) {
    console.error('[reachflow] services', error);
    return;
  }
  available = PLATFORM_ORDER.filter((p) => state.services.some((s) => s.platform === p));
  if (!state.platform || !available.includes(state.platform)) state.platform = available[0] ?? null;
  renderPlatforms();
  renderCategories();
  renderServices();
}

/* ---------- events ---------- */

el.platforms.addEventListener('click', (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-platform]');
  if (!button || button.hasAttribute('disabled')) return;
  state.platform = /** @type {Platform} */ (button.getAttribute('data-platform'));
  state.category = null;
  renderPlatforms();
  renderCategories();
  renderServices();
});

el.categories.addEventListener('click', (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-category]');
  if (!button) return;
  state.category = button.getAttribute('data-category');
  renderCategories();
  renderServices();
});

el.services.addEventListener('click', (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-service]');
  if (!button) return;
  state.service = state.services.find((s) => s.id === button.getAttribute('data-service')) ?? null;
  el.services.querySelectorAll('[data-service]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
  applyService();
});

el.qtyRange.addEventListener('input', () => {
  el.qty.value = el.qtyRange.value;
  update();
});
el.qty.addEventListener('input', () => {
  el.qtyRange.value = el.qty.value;
  update();
});
el.flowToggle.addEventListener('click', () => {
  if (el.flowToggle.hasAttribute('disabled')) return;
  state.flow = !state.flow;
  update();
});
for (const input of [el.url, el.comments, el.runs, el.interval]) input.addEventListener('input', update);
el.url.addEventListener('input', () => (el.urlError.hidden = true));

el.submit.addEventListener('click', async () => {
  const s = state.service;
  if (!s || state.busy) return;
  showAlert(null);
  state.busy = true;
  setBusy(el.submit, true);

  /** @type {PlaceOrderRequest} */
  const body = { service_id: s.id, target_url: el.url.value.trim(), quantity: Math.trunc(Number(el.qty.value)) };
  if (s.service_type === 'Custom Comments') body.comments = el.comments.value;
  if (state.flow) {
    body.runs = Math.trunc(Number(el.runs.value));
    body.interval = Number(el.interval.value);
  }
  const quantity = s.service_type === 'Custom Comments' ? commentLines().length : body.quantity;
  body.expected_total_bdt = priceOrder(quantity, body.runs ?? 1, s.sell_rate_bdt).totalBdt;

  try {
    /** @type {PlaceOrderResponse} */
    const result = await callFunction('reachflow-order', body);
    state.balance = result.balance_bdt;
    shell.setBalance(result.balance_bdt);
    toast('অর্ডার সফল হয়েছে! অগ্রগতি দেখতে “আমার অর্ডার” পেজে যান।', 'success');
    setTimeout(() => location.assign(`${ROUTES.orders}?new=${result.order.id}`), 700);
  } catch (error) {
    const e = /** @type {import('./core.js').ApiRequestError} */ (error);
    if (e.code === 'invalid_url') {
      el.urlError.hidden = false;
      el.urlError.textContent = e.message;
      el.url.focus();
    }
    showAlert(e.message);
    if (e.code === 'fulfilment_failed' || e.code === 'insufficient_funds') state.balance = await shell.refreshBalance();
    if (e.code === 'price_changed' || e.code === 'service_unavailable') await reloadServices();
    state.busy = false;
    setBusy(el.submit, false);
    update();
  }
});

renderPlatforms();
renderCategories();
renderServices();
reveal();
