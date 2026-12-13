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
  facebook: { label: 'Facebook', color: 'bg-[#1877F2]', unit: 'লাইক' },
  instagram: { label: 'Instagram', color: 'bg-gradient-to-br from-[#f58529] via-[#dd2a7b] to-[#8134af]', unit: 'লাইক' },
  tiktok: { label: 'TikTok', color: 'bg-gradient-to-br from-[#25F4EE] to-[#FE2C55]', unit: 'ভিউ' },
  youtube: { label: 'YouTube', color: 'bg-[#FF0000]', unit: 'ভিউ' },
  x: { label: 'X', color: 'bg-slate-700', unit: 'লাইক' },
  telegram: { label: 'Telegram', color: 'bg-[#229ED9]', unit: 'মেম্বার' },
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
    throw new ApiRequestError('unauthorized', 'অনুগ্রহ করে লগইন করুন।', 401);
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
    throw new ApiRequestError('network', 'সংযোগ করা যায়নি। ইন্টারনেট কানেকশন দেখে আবার চেষ্টা করুন।', 0);
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = /** @type {ApiError | null} */ (payload)?.error;
    if (response.status === 401) location.replace(ROUTES.login);
    throw new ApiRequestError(error?.code ?? 'internal', toBangla(error?.message ?? 'Something went wrong. Please try again.'), response.status);
  }
  return /** @type {T} */ (payload);
}

/* ------------------------------------------------------------------ */
/* Bangla copy for messages that come from the server                  */
/* ------------------------------------------------------------------ */

/** Server error messages and wallet notes are written in English; show them in Bangla. */
const MESSAGE_BN = new Map([
  ['Please sign in.', 'অনুগ্রহ করে লগইন করুন।'],
  ['Missing credentials.', 'অনুগ্রহ করে লগইন করুন।'],
  ['Your session has expired. Please sign in again.', 'আপনার সেশনের মেয়াদ শেষ। আবার লগইন করুন।'],
  ['Something went wrong. Please try again.', 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।'],
  ['Choose a service.', 'একটি সার্ভিস বেছে নিন।'],
  ['Choose an order.', 'একটি অর্ডার বেছে নিন।'],
  ['Enter a quantity.', 'পরিমাণ লিখুন।'],
  ['Add at least one comment, one per line.', 'অন্তত একটি কমেন্ট লিখুন, প্রতি লাইনে একটি।'],
  ['Too many comments.', 'কমেন্টের সংখ্যা অনেক বেশি।'],
  ['This service is not available right now.', 'এই সার্ভিসটি এখন পাওয়া যাচ্ছে না।'],
  ['Your wallet balance is too low for this order. Top up and try again.', 'এই অর্ডারের জন্য ওয়ালেটে যথেষ্ট ব্যালেন্স নেই। টপ-আপ করে আবার চেষ্টা করুন।'],
  ['Paste the link to your post, profile or video.', 'আপনার পোস্ট, প্রোফাইল বা ভিডিওর লিংক দিন।'],
  ['That link does not look right. Check it and try again.', 'লিংকটি সঠিক মনে হচ্ছে না। একবার দেখে আবার চেষ্টা করুন।'],
  ['Only web links (https://) are supported.', 'শুধু ওয়েব লিংক (https://) দেওয়া যাবে।'],
  ['Runs must be a whole number.', 'ধাপের সংখ্যা পূর্ণসংখ্যা হতে হবে।'],
  ['Natural Flow is not available for this service.', 'এই সার্ভিসে Natural Flow নেই।'],
  ['Natural Flow is not available for custom comments.', 'নিজের লেখা কমেন্টের অর্ডারে Natural Flow ব্যবহার করা যায় না।'],
  ['That schedule is too long.', 'শিডিউলটি অনেক লম্বা হয়ে গেছে।'],
  ['Order not found.', 'অর্ডারটি পাওয়া যায়নি।'],
  ['This service does not include refills.', 'এই সার্ভিসে রিফিল নেই।'],
  ['Refills are available once an order is completed.', 'অর্ডার সম্পন্ন হওয়ার পরই রিফিল চাওয়া যায়।'],
  ['A refill for this order is already in progress.', 'এই অর্ডারের একটি রিফিল এখন চলছে।'],
  ['You can request one refill per order every 24 hours.', 'প্রতিটি অর্ডারে ২৪ ঘণ্টায় একবার রিফিল চাওয়া যায়।'],
  ['This order is not eligible for a refill yet.', 'এই অর্ডারটি এখনো রিফিলের যোগ্য হয়নি।'],
  ['We could not request a refill right now. Please try again later.', 'এই মুহূর্তে রিফিল চাওয়া গেল না। একটু পরে আবার চেষ্টা করুন।'],
  ['No refill has been requested for this order.', 'এই অর্ডারে কোনো রিফিল চাওয়া হয়নি।'],
  ['Could not check the refill right now.', 'এই মুহূর্তে রিফিলের অবস্থা দেখা গেল না।'],
  ['Admins only.', 'শুধু অ্যাডমিনদের জন্য।'],
  ['No account with that email.', 'এই ইমেইলে কোনো অ্যাকাউন্ট নেই।'],
  ['Enter the customer email.', 'কাস্টমারের ইমেইল লিখুন।'],
  ['Could not reach the fulfilment provider.', 'ডেলিভারি সিস্টেমের সাথে যোগাযোগ করা যায়নি।'],
  ['Could not fetch the catalog from the fulfilment provider.', 'ডেলিভারি সিস্টেম থেকে সার্ভিসের তালিকা আনা যায়নি।'],
  ['Order placed', 'অর্ডার করা হয়েছে'],
  ['Order canceled; refunded in full', 'অর্ডার বাতিল হয়েছে; পুরো টাকা ফেরত'],
  ['Order could not be started; refunded in full', 'অর্ডার শুরু করা যায়নি; পুরো টাকা ফেরত'],
  ['Wallet top-up', 'ওয়ালেট টপ-আপ'],
]);

/** @type {[RegExp, string][]} */
const PATTERN_BN = [
  [/^Quantity must be between ([\d,]+) and ([\d,]+)\.$/, 'পরিমাণ $1 থেকে $2-এর মধ্যে হতে হবে।'],
  [/^This service needs an? (.+) link\.$/, 'এই সার্ভিসের জন্য $1-এর লিংক দিন।'],
  [/^The gap between drops must be at least (\d+) minutes\.$/, 'প্রতি ধাপের মাঝে অন্তত $1 মিনিট বিরতি দিন।'],
  [/^Partially delivered; refunded ([\d,]+) undelivered$/, 'আংশিক ডেলিভারি হয়েছে; বাকি $1টির টাকা ফেরত'],
];

/** Returns the Bangla version of a known server message, or the message unchanged. */
export function toBangla(/** @type {string} */ message) {
  const exact = MESSAGE_BN.get(message);
  if (exact) return exact;
  for (const [pattern, replacement] of PATTERN_BN) {
    if (pattern.test(message)) return bnDigits(message.replace(pattern, replacement));
  }
  return message;
}

/** @type {Record<string, string>} */
const CATEGORY_BN = {
  likes: 'লাইক',
  followers: 'ফলোয়ার',
  views: 'ভিউ',
  comments: 'কমেন্ট',
  members: 'মেম্বার',
  subscribers: 'সাবস্ক্রাইবার',
  shares: 'শেয়ার',
  reactions: 'রিঅ্যাকশন',
  'page likes': 'পেজ লাইক',
  saves: 'সেভ',
  retweets: 'রিপোস্ট',
  reposts: 'রিপোস্ট',
  'live views': 'লাইভ ভিউ',
  'story views': 'স্টোরি ভিউ',
  'watch time': 'ওয়াচ টাইম',
  other: 'অন্যান্য',
};

/** Bangla name for a catalog category such as "Followers" (unknown labels are shown as they are). */
export function categoryLabel(/** @type {string} */ category) {
  return CATEGORY_BN[category.trim().toLowerCase()] ?? category;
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
  if (totalMins < 60) return `${bnDigits(totalMins)} মিনিট`;
  if (totalMins >= 1440 && totalMins % 1440 === 0) return `${bnDigits(totalMins / 1440)} দিন`;
  return `${bnDigits(round2(totalMins / 60))} ঘণ্টা`;
}

/**
 * "প্রতি ১ ঘণ্টা পর পর ২০০ লাইক, মোট ৫ ঘণ্টা ধরে"
 * @param {number} quantity
 * @param {number} runs
 * @param {number} intervalMins
 * @param {string} unit
 */
export function describeSchedule(quantity, runs, intervalMins, unit) {
  return `প্রতি ${formatDuration(intervalMins)} পর পর ${formatNumber(quantity)} ${unit}, মোট ${formatDuration(runs * intervalMins)} ধরে`;
}

/** Unit for a category label in Bangla, e.g. "Followers" -> "ফলোয়ার". */
export function unitFor(/** @type {string} */ category) {
  const c = category.trim().toLowerCase();
  return c && c !== 'other' ? categoryLabel(category) : 'টি';
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

const bdt = new Intl.NumberFormat('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat('bn-BD');
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Writes the digits 0-9 in a value as Bangla digits. */
export function bnDigits(/** @type {unknown} */ value) {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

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
  return new Date(iso).toLocaleString('bn-BD', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** @param {string} iso */
export function timeAgo(iso) {
  const secs = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return 'এইমাত্র';
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${bnDigits(mins)} মিনিট আগে`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${bnDigits(hours)} ঘণ্টা আগে`;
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

/** @type {Record<OrderStatus, string>} */
export const STATUS_LABEL = {
  Pending: 'অপেক্ষমাণ',
  Processing: 'প্রসেসিং',
  'In progress': 'চলছে',
  Partial: 'আংশিক',
  Completed: 'সম্পন্ন',
  Canceled: 'বাতিল',
  Failed: 'ব্যর্থ',
};

/** @param {OrderStatus} status */
export function statusBadge(status) {
  const live = status === 'In progress' || status === 'Processing';
  return `<span class="rf-badge ${STATUS_STYLE[status] ?? STATUS_STYLE.Pending}">${live ? '<span class="rf-live-dot"></span>' : ''}${esc(STATUS_LABEL[status] ?? status)}</span>`;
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
  { key: 'dashboard', href: ROUTES.dashboard, label: 'নতুন অর্ডার', icon: 'i-plus' },
  { key: 'orders', href: ROUTES.orders, label: 'আমার অর্ডার', icon: 'i-list' },
  { key: 'wallet', href: ROUTES.wallet, label: 'ওয়ালেট', icon: 'i-wallet' },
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
  const items = isAdmin ? [...NAV, { key: 'admin', href: ROUTES.admin, label: 'অ্যাডমিন', icon: 'i-sliders' }] : NAV;
  const email = session.user.email ?? '';

  const meta = /** @type {Record<string, unknown>} */ (session.user.user_metadata ?? {});
  const name = String(meta.full_name ?? meta.name ?? email.split('@')[0] ?? '').trim();

  // Same header as the Post Pilot dashboard: Rupantorsoft logo and a logout button.
  host.innerHTML = `
    <div class="container-page flex items-center justify-between gap-4 py-4">
      <a href="/" class="flex shrink-0 items-center gap-3" aria-label="Rupantorsoft — হোম">
        <img src="/assets/img/logo-96.webp" alt="" width="40" height="40" class="h-10 w-10">
        <span class="font-display text-xl font-bold tracking-tight text-white">Rupantor<span class="text-brand-400">soft</span></span>
      </a>
      <button type="button" class="btn-ghost px-4 py-2 text-sm" title="${esc(email)}" data-rf-signout>লগআউট</button>
    </div>`;

  // Welcome card with the wallet balance and the app menu, in the Post Pilot dashboard style.
  const hero = document.createElement('section');
  hero.className = 'mb-6 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6 sm:p-8';
  hero.setAttribute('aria-label', 'ReachFlow অ্যাকাউন্ট');
  hero.innerHTML = `
    <div class="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
      <div class="min-w-0">
        <a href="${ROUTES.home}" class="mb-2 inline-flex items-center gap-2 text-sm font-semibold text-brand-300 hover:text-brand-200">${icon('i-waves', 'h-4 w-4')} ReachFlow <span class="pill-live">নতুন</span></a>
        <p class="text-2xl font-bold text-white md:text-3xl">স্বাগতম, <span>${esc(name)}</span>!</p>
        <p class="mt-1 break-all text-sm text-slate-400">${esc(email)}</p>
      </div>
      <div class="flex shrink-0 items-center gap-4 rounded-2xl border border-white/10 bg-ink-950/70 p-4">
        <span class="icon-tile h-11 w-11 shrink-0 rounded-2xl">${icon('i-wallet', 'h-5 w-5')}</span>
        <div>
          <p class="text-xs text-slate-400">ওয়ালেট ব্যালেন্স</p>
          <p class="font-display text-2xl font-bold tabular-nums text-white" data-rf-balance>…</p>
        </div>
        <a href="${ROUTES.wallet}" class="btn-primary ml-auto whitespace-nowrap px-4 py-2 text-sm">টাকা যোগ করুন</a>
      </div>
    </div>
    <nav class="mt-6 flex flex-wrap gap-2 border-t border-white/10 pt-5" aria-label="ReachFlow মেনু">
      ${
    items.map((item) =>
      `<a href="${item.href}" class="rf-tab" ${item.key === active ? 'aria-current="page"' : ''}>${icon(item.icon, 'h-4 w-4')} ${item.label}</a>`
    ).join('')
  }
    </nav>`;
  document.querySelector('#main')?.prepend(hero);

  host.querySelector('[data-rf-signout]')?.addEventListener('click', async () => {
    await supabase.auth.signOut().catch(() => {});
    location.replace(ROUTES.login);
  });

  const balanceEl = /** @type {HTMLElement} */ (hero.querySelector('[data-rf-balance]'));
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
