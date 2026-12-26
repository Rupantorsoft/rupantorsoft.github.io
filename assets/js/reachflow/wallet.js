// @ts-check
/**
 * ReachFlow wallet & ledger (/saas/reachflow/wallet/).
 * Balance and transactions are read through RLS; credits only ever happen
 * on the server (refunds, admin top-ups, confirmed online payments).
 */

import { esc, formatBdt, formatDateTime, formatNumber, mountShell, requireSession, reveal, setBusy, supabase, toast, toBangla, TRANSACTION_COLUMNS } from './core.js';
import { checkTopups, ONLINE_PROVIDERS, TOPUP_PROVIDERS } from './topup.js';

/** @typedef {import('./core.js').PublicWalletTransaction} PublicWalletTransaction */

const PAGE = 25;
const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const el = {
  balance: $('[data-wallet-balance]'),
  amounts: $('[data-topup-amounts]'),
  amount: /** @type {HTMLInputElement} */ ($('[data-topup-amount]')),
  methods: $('[data-topup-methods]'),
  start: /** @type {HTMLButtonElement} */ ($('[data-topup-start]')),
  result: $('[data-topup-result]'),
  ledger: $('[data-ledger]'),
  ledgerEmpty: $('[data-ledger-empty]'),
  ledgerMore: /** @type {HTMLButtonElement} */ ($('[data-ledger-more]')),
  ledgerFilters: $('[data-ledger-filters]'),
};

/** @type {Record<string, { label: string; tone: string }>} */
const TYPE = {
  topup: { label: 'টপ-আপ', tone: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/30' },
  order_debit: { label: 'অর্ডার', tone: 'bg-white/5 text-slate-300 ring-white/15' },
  order_refund: { label: 'ফেরত', tone: 'bg-brand-400/10 text-brand-200 ring-brand-400/30' },
  partial_refund: { label: 'আংশিক ফেরত', tone: 'bg-violet-400/10 text-violet-200 ring-violet-400/30' },
  admin_adjustment: { label: 'সমন্বয়', tone: 'bg-amber-400/10 text-amber-200 ring-amber-400/30' },
};

const state = { limit: PAGE, filter: 'all', method: 'manual', providers: TOPUP_PROVIDERS };

const session = await requireSession();
const shell = await mountShell('wallet', session);

async function loadBalance() {
  const balance = await shell.refreshBalance();
  if (balance === null) throw new Error('could not read the balance');
  el.balance.textContent = formatBdt(balance);
}

async function loadLedger() {
  let query = supabase.from('reachflow_wallet_transactions').select(TRANSACTION_COLUMNS).order('created_at', { ascending: false }).limit(state.limit + 1);
  if (state.filter === 'in') query = query.gt('amount_bdt', 0);
  if (state.filter === 'out') query = query.lt('amount_bdt', 0);
  const { data, error } = await query;
  if (error) throw error;
  const rows = /** @type {PublicWalletTransaction[]} */ (data ?? []);
  const shown = rows.slice(0, state.limit);
  el.ledger.innerHTML = shown.map((t) => {
    const type = TYPE[t.type] ?? TYPE.admin_adjustment;
    const amount = Number(t.amount_bdt);
    return `<tr>
      <td class="whitespace-nowrap text-slate-400">${esc(formatDateTime(t.created_at))}</td>
      <td><span class="rf-badge ${type.tone}">${esc(type.label)}</span></td>
      <td class="max-w-[240px] truncate text-slate-300">${esc(toBangla(t.note ?? ''))}${
      t.reference_id && t.type !== 'topup' ? ` <a class="text-xs text-brand-300 hover:underline" href="/saas/reachflow/orders/">অর্ডার দেখুন</a>` : ''
    }</td>
      <td class="whitespace-nowrap text-right font-semibold tabular-nums ${amount > 0 ? 'text-emerald-300' : 'text-white'}">${amount > 0 ? '+' : '−'}${formatBdt(Math.abs(amount))}</td>
      <td class="whitespace-nowrap text-right tabular-nums text-slate-400">${formatBdt(Number(t.balance_after))}</td>
    </tr>`;
  }).join('');
  el.ledgerEmpty.classList.toggle('hidden', shown.length > 0);
  el.ledgerMore.classList.toggle('hidden', rows.length <= state.limit);
}

/* ---------- Top-up ---------- */

el.amounts.innerHTML = [500, 1000, 2000, 5000, 10000, 20000].map((a) =>
  `<button type="button" class="rf-chip justify-center px-2 py-2 text-sm tabular-nums" aria-pressed="${a === 500}" data-amount="${a}">৳${formatNumber(a)}</button>`
).join('');
el.amounts.addEventListener('click', (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-amount]');
  if (!button) return;
  el.amount.value = button.getAttribute('data-amount') ?? '';
  el.amounts.querySelectorAll('[data-amount]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
});
el.amount.addEventListener('input', () => el.amounts.querySelectorAll('[data-amount]').forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-amount') === el.amount.value))));

function renderMethods() {
  el.methods.innerHTML = state.providers.map((p) =>
    `<label class="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 transition has-[:checked]:border-brand-400 has-[:checked]:bg-brand-400/10 ${p.available ? '' : 'cursor-not-allowed opacity-50'}">
    <input type="radio" name="method" value="${p.id}" class="mt-1 accent-[#22cdf0]" ${p.id === state.method ? 'checked' : ''} ${p.available ? '' : 'disabled'}>
    <span><span class="block text-sm font-semibold text-white">${esc(p.label)}</span><span class="block text-xs text-slate-400">${esc(p.hint)}</span></span>
    </label>`
  ).join('');
}
renderMethods();
el.methods.addEventListener('change', (event) => (state.method = /** @type {HTMLInputElement} */ (event.target).value));

el.start.addEventListener('click', async () => {
  const amount = Math.round(Number(el.amount.value));
  if (!Number.isFinite(amount) || amount < 100) {
    toast('কমপক্ষে ৳১০০ যোগ করতে হবে।', 'error');
    el.amount.focus();
    return;
  }
  const provider = state.providers.find((p) => p.id === state.method);
  if (!provider) return;
  setBusy(el.start, true);
  try {
    const result = await provider.start(amount, session.user.email ?? '');
    if (result.kind === 'redirect') {
      location.assign(result.url);
      return;
    }
    el.result.innerHTML = result.html;
    el.result.classList.remove('hidden');
  } catch (error) {
    toast(/** @type {Error} */ (error).message, 'error');
  } finally {
    setBusy(el.start, false);
  }
});

/** @param {string} message */
function showResult(message) {
  el.result.textContent = message;
  el.result.classList.remove('hidden');
}

/** Coming back from the payment page (?topup=...). This only picks the message; the balance comes from the server. */
const returned = new URLSearchParams(location.search).get('topup');
if (returned) history.replaceState(null, '', location.pathname);
if (returned === 'paid') toast('পেমেন্ট পাওয়া গেছে। ব্যালেন্স যোগ হয়েছে।', 'success');
if (returned === 'canceled') toast('পেমেন্ট বাতিল করা হয়েছে।');
if (returned === 'review') showResult('একটি পেমেন্ট পেয়েছি, কিন্তু টাকার পরিমাণ মেলেনি। ট্রানজ্যাকশন আইডিসহ Facebook-এ আমাদের মেসেজ দিন।');
if (returned === 'pending') showResult('পেমেন্ট এখনো নিশ্চিত হয়নি। টাকা কাটা হলে নিশ্চিত হওয়ার পর ব্যালেন্স যোগ হবে।');

/** Offers online payment when it is set up, and picks up payments that were confirmed late. */
async function syncOnlineTopups() {
  // After a payment, ask a few more times: the confirmation can take a minute.
  for (const wait of returned === 'pending' ? [0, 5, 15, 40] : [0]) {
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    const { available, paid } = await checkTopups();
    if (available && state.providers !== ONLINE_PROVIDERS) {
      state.providers = ONLINE_PROVIDERS;
      state.method = ONLINE_PROVIDERS[0].id;
      renderMethods();
    }
    // The webhook may have added the balance meanwhile, so show the latest either way.
    if (paid > 0 || wait > 0) await Promise.all([loadBalance(), loadLedger()]);
    if (paid > 0) {
      el.result.classList.add('hidden');
      toast('পেমেন্ট পাওয়া গেছে। ব্যালেন্স যোগ হয়েছে।', 'success');
      return;
    }
  }
}

/* ---------- Ledger ---------- */

el.ledgerFilters.addEventListener('click', async (event) => {
  const button = /** @type {HTMLElement} */ (event.target).closest('[data-ledger-filter]');
  if (!button) return;
  state.filter = button.getAttribute('data-ledger-filter') ?? 'all';
  state.limit = PAGE;
  el.ledgerFilters.querySelectorAll('[data-ledger-filter]').forEach((b) => b.setAttribute('aria-selected', String(b === button)));
  await loadLedger().catch(() => toast('লেনদেনগুলো লোড করা যায়নি।', 'error'));
});
el.ledgerMore.addEventListener('click', async () => {
  state.limit += PAGE;
  await loadLedger().catch(() => toast('লেনদেনগুলো লোড করা যায়নি।', 'error'));
});

try {
  await Promise.all([loadBalance(), loadLedger()]);
} catch (error) {
  console.error('[reachflow] wallet', error);
  toast('আপনার ওয়ালেট লোড করা যায়নি। রিফ্রেশ করে আবার চেষ্টা করুন।', 'error');
}
reveal();
syncOnlineTopups().catch((error) => console.warn('[reachflow] online top-up is not available', error));
