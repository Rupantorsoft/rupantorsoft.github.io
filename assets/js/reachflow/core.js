// @ts-check
/**
 * ReachFlow browser core: Supabase client, session guard, Edge Function
 * calls, formatting and the signed-in app shell.
 *
 * Only the publishable key lives here. Everything that touches money or the
 * fulfilment provider runs in Supabase Edge Functions; the browser can only
 * read its own rows through Row Level Security.
 *
 * @typedef {import('../../../supabase/functions/_shared/types.ts').PublicService} PublicService
 * @typedef {import('../../../supabase/functions/_shared/types.ts').PublicOrder} PublicOrder
 * @typedef {import('../../../supabase/functions/_shared/types.ts').PublicWalletTransaction} PublicWalletTransaction
 * @typedef {import('../../../supabase/functions/_shared/types.ts').Platform} Platform
 * @typedef {import('../../../supabase/functions/_shared/types.ts').OrderStatus} OrderStatus
 * @typedef {import('../../../supabase/functions/_shared/types.ts').ApiError} ApiError
 * @typedef {import('@supabase/supabase-js').SupabaseClient} SupabaseClient
 * @typedef {import('@supabase/supabase-js').Session} Session
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';

export const ROUTES = {
  home: '/saas/reachflow',
  login: '/saas/reachflow/login/',
  dashboard: '/saas/reachflow/dashboard/',
  orders: '/saas/reachflow/orders/',
  wallet: '/saas/reachflow/wallet/',
  admin: '/saas/reachflow/admin/',
};

/* Column lists must match the grants in the migration (select('*') is refused). */
export const SERVICE_COLUMNS =
  'id,display_name,description,platform,category_label,service_type,sell_rate_bdt,min_qty,max_qty,supports_dripfeed,supports_refill,is_active,sort_order';
export const ORDER_COLUMNS =
  'id,service_id,target_url,quantity,total_quantity,comments_payload,drip_runs,drip_interval_mins,sell_total_bdt,refunded_bdt,start_count,remains,status,refill_status,refill_requested_at,created_at,updated_at';
export const TRANSACTION_COLUMNS = 'id,type,amount_bdt,balance_after,reference_id,note,created_at';

/** @type {Record<Platform, { label: string; color: string; unit: string }>} */
export const PLATFORM_META = {
  facebook: { label: 'Facebook', color: 'bg-[#1877F2]', unit: 'likes' },
  instagram: { label: 'Instagram', color: 'bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af]', unit: 'likes' },
  tiktok: { label: 'TikTok', color: 'bg-gradient-to-br from-[#25F4EE] to-[#FE2C55]', unit: 'views' },
  youtube: { label: 'YouTube', color: 'bg-[#FF0000]', unit: 'views' },
  x: { label: 'X', color: 'bg-slate-700', unit: 'likes' },
  telegram: { label: 'Telegram', color: 'bg-[#229ED9]', unit: 'members' },
};

/** @type {Platform[]} */
export const PLATFORM_ORDER = ['facebook', 'instagram', 'tiktok', 'youtube', 'x', 'telegram'];

/* ------------------------------------------------------------------ */
/* Supabase                                                            */
/* ------------------------------------------------------------------ */

/** @type {SupabaseClient} */
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Separate from other Rupantorsoft products on this domain.
    storageKey: 'reachflow-auth',
  },
});

/** Current session, or null. */
export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** Returns the session or sends the visitor to the login page (coming back here afterwards). */
export async function requireSession() {
  const session = await getSession();
  if (!session) {
    const next = encodeURIComponent(location.pathname + location.search);
    location.replace(`${ROUTES.login}?next=${next}`);
    throw new Error('redirecting to login');
  }
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') location.replace(ROUTES.login);
  });
  return session;
}

export class ApiRequestError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {number} status
   */
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Calls a ReachFlow Edge Function with the signed-in user's token.
 * @template T
 * @param {string} name
 * @param {unknown} body
 * @returns {Promise<T>}
 */
export async function callFunction(name, body) {
  const session = await getSession();
  if (!session) {
    location.replace(ROUTES.login);
    throw new ApiRequestError('unauthorized', 'Please sign in.', 401);
  }
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new ApiRequestError('network', 'Could not connect. Check your internet connection and try again.', 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = /** @type {ApiError | null} */ (payload)?.error;
    if (response.status === 401) location.replace(ROUTES.login);
    throw new ApiRequestError(error?.code ?? 'internal', error?.message ?? 'Something went wrong. Please try again.', response.status);
  }
  return /** @type {T} */ (payload);
}

/** Wallet balance in BDT for the signed-in user (0 when no wallet yet). */
export async function fetchBalance() {
  const { data, error } = await supabase.from('reachflow_wallets').select('balance_bdt').maybeSingle();
  if (error) throw error;
  return Number(data?.balance_bdt ?? 0);
}

/** @returns {Promise<PublicService[]>} */
export async function fetchServices() {
  const { data, error } = await supabase
    .from('reachflow_services')
    .select(SERVICE_COLUMNS)
    .eq('is_active', true)
    .order('sort_order')
    .order('display_name');
  if (error) throw error;
  return /** @type {PublicService[]} */ ((data ?? []).map((s) => ({ ...s, sell_rate_bdt: Number(s.sell_rate_bdt) })));
}

/* ------------------------------------------------------------------ */
/* Pricing (mirrors supabase/functions/_shared/pricing.ts; the server is authoritative) */
/* ------------------------------------------------------------------ */

/** @param {number} value */
export function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * @param {number} quantity per run
 * @param {number} runs
 * @param {number} sellRateBdt per 1,000
 */
export function priceOrder(quantity, runs, sellRateBdt) {
  const totalQuantity = quantity * Math.max(1, runs);
  return { totalQuantity, totalBdt: Math.max(0.01, round2((totalQuantity / 1000) * sellRateBdt)) };
}

/** @param {number} totalMins */
export function formatDuration(totalMins) {
  if (totalMins < 60) return `${totalMins} mins`;
  if (totalMins >= 1440 && totalMins % 1440 === 0) return `${totalMins / 1440} day${totalMins === 1440 ? '' : 's'}`;
  const hours = round2(totalMins / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/**
 * "200 likes every 60 mins for 5 hours"
 * @param {number} quantity
 * @param {number} runs
 * @param {number} intervalMins
 * @param {string} unit
 */
export function describeSchedule(quantity, runs, intervalMins, unit) {
  return `${formatNumber(quantity)} ${unit} every ${intervalMins} mins for ${formatDuration(runs * intervalMins)}`;
}

/** Lower-case unit for a category label, e.g. "Followers" -> "followers". */
export function unitFor(/** @type {string} */ category) {
  const c = category.trim().toLowerCase();
  return c && c !== 'other' ? c : 'units';
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const bdt = new Intl.NumberFormat('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat('en-US');

/** @param {number} value */
export function formatBdt(value) {
  return `৳${bdt.format(value)}`;
}

/** @param {number} value */
export function formatNumber(value) {
  return int.format(value);
}

/** @param {string} iso */
export function formatDateTime(iso) {
  return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** @param {string} iso */
export function timeAgo(iso) {
  const secs = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return 'just now';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return formatDateTime(iso);
}

/** Escapes text for insertion into HTML templates. */
export function esc(/** @type {unknown} */ value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

/** @param {string} id */
export function icon(id, cls = 'h-5 w-5') {
  const sprite = ['i-heart', 'i-waves', 'i-log-out', 'i-list', 'i-sliders', 'i-link'].includes(id)
    ? '/assets/img/reachflow-icons.svg'
    : '/assets/img/icons.svg';
  return `<svg class="icon ${cls}" aria-hidden="true"><use href="${sprite}#${id}"/></svg>`;
}

/** @param {Platform} platform */
export function platformDot(platform, size = 'h-6 w-6 text-[11px]') {
  const meta = PLATFORM_META[platform];
  return `<span class="inline-flex ${size} shrink-0 items-center justify-center rounded-md font-bold text-white ${meta.color}" aria-hidden="true">${esc(meta.label[0])}</span>`;
}

/** @type {Record<OrderStatus, string>} */
const STATUS_STYLE = {
  Pending: 'bg-amber-400/10 text-amber-200 ring-amber-400/30',
  Processing: 'bg-sky-400/10 text-sky-200 ring-sky-400/30',
  'In progress': 'bg-brand-400/10 text-brand-200 ring-brand-400/30',
  Partial: 'bg-violet-400/10 text-violet-200 ring-violet-400/30',
  Completed: 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/30',
  Canceled: 'bg-slate-400/10 text-slate-300 ring-slate-400/30',
  Failed: 'bg-rose-400/10 text-rose-200 ring-rose-400/30',
};

/** @param {OrderStatus} status */
export function statusBadge(status) {
  const live = status === 'In progress' || status === 'Processing';
  return `<span class="rf-badge ${STATUS_STYLE[status] ?? STATUS_STYLE.Pending}">${live ? '<span class="rf-live-dot"></span>' : ''}${esc(status)}</span>`;
}

/* ------------------------------------------------------------------ */
/* UI helpers                                                          */
/* ------------------------------------------------------------------ */

/**
 * @param {string} message
 * @param {'success' | 'error' | 'info'} kind
 */
export function toast(message, kind = 'info') {
  let host = document.querySelector('[data-rf-toasts]');
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('data-rf-toasts', '');
    host.setAttribute('aria-live', 'polite');
    host.className = 'fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4';
    document.body.append(host);
  }
  const el = document.createElement('div');
  const tone = kind === 'success'
    ? 'border-emerald-400/30 bg-emerald-950/95 text-emerald-100'
    : kind === 'error'
    ? 'border-rose-400/30 bg-rose-950/95 text-rose-100'
    : 'border-white/10 bg-ink-800/95 text-slate-100';
  el.className = `rf-toast max-w-md rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur ${tone}`;
  el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  el.textContent = message;
  host.append(el);
  setTimeout(() => el.remove(), 5000);
}

/**
 * @param {HTMLButtonElement} button
 * @param {boolean} busy
 */
export function setBusy(button, busy) {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  button.querySelector('[data-spinner]')?.classList.toggle('hidden', !busy);
}

/* ------------------------------------------------------------------ */
/* App shell (header for the signed-in pages)                          */
/* ------------------------------------------------------------------ */

const NAV = [
  { key: 'dashboard', href: ROUTES.dashboard, label: 'New order', icon: 'i-plus' },
  { key: 'orders', href: ROUTES.orders, label: 'Orders', icon: 'i-list' },
  { key: 'wallet', href: ROUTES.wallet, label: 'Wallet', icon: 'i-wallet' },
];

/**
 * Renders the app header into [data-rf-shell] and returns helpers.
 * @param {'dashboard' | 'orders' | 'wallet' | 'admin'} active
 * @param {Session} session
 */
export async function mountShell(active, session) {
  const host = document.querySelector('[data-rf-shell]');
  if (!host) throw new Error('missing [data-rf-shell]');

  const { data: isAdmin } = await supabase.rpc('reachflow_is_admin');
  const items = isAdmin ? [...NAV, { key: 'admin', href: ROUTES.admin, label: 'Admin', icon: 'i-sliders' }] : NAV;
  const email = session.user.email ?? '';

  host.innerHTML = `
    <div class="container-page flex items-center justify-between gap-3 py-3">
      <a href="${ROUTES.home}" class="flex items-center gap-2.5" aria-label="ReachFlow home">
        <span class="rf-logo">${icon('i-waves', 'h-4 w-4')}</span>
        <span class="font-display text-lg font-bold text-white">Reach<span class="text-brand-400">Flow</span></span>
      </a>
      <div class="flex items-center gap-2 sm:gap-3">
        <a href="${ROUTES.wallet}" class="rf-balance" title="Wallet balance">
          ${icon('i-wallet', 'h-4 w-4 text-brand-300')}
          <span data-rf-balance class="tabular-nums">…</span>
        </a>
        <button type="button" class="rounded-full border border-white/10 p-2 text-slate-400 transition hover:border-rose-400/50 hover:text-rose-200" title="Sign out ${esc(email)}" aria-label="Sign out" data-rf-signout>
          ${icon('i-log-out', 'h-4 w-4')}
        </button>
      </div>
    </div>
    <nav class="container-page -mb-px flex gap-1 overflow-x-auto" aria-label="ReachFlow">
      ${
    items.map((item) =>
      `<a href="${item.href}" class="rf-tab" ${item.key === active ? 'aria-current="page"' : ''}>${icon(item.icon, 'h-4 w-4')} ${item.label}</a>`
    ).join('')
  }
    </nav>`;

  host.querySelector('[data-rf-signout]')?.addEventListener('click', async () => {
    await supabase.auth.signOut().catch(() => {});
    location.replace(ROUTES.login);
  });

  const balanceEl = /** @type {HTMLElement} */ (host.querySelector('[data-rf-balance]'));
  const refreshBalance = async () => {
    try {
      const balance = await fetchBalance();
      balanceEl.textContent = formatBdt(balance);
      return balance;
    } catch {
      balanceEl.textContent = '—';
      return 0;
    }
  };
  /** @param {number} value */
  const setBalance = (value) => (balanceEl.textContent = formatBdt(value));
  await refreshBalance();
  return { isAdmin: Boolean(isAdmin), refreshBalance, setBalance };
}

/** Shows the page content and hides the loading state. */
export function reveal() {
  document.querySelector('[data-rf-loading]')?.classList.add('hidden');
  document.querySelector('[data-rf-view]')?.classList.remove('hidden');
}
