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
 * @typedef {{ access_token: string, user: Pick<import('@supabase/supabase-js').User, 'id' | 'email' | 'user_metadata'> }} Session
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as shared from '../session.js';

/**
 * The switch between the shared Rupantorsoft login (/auth) and ReachFlow's own login page.
 * Set it to false to go back; everyone then logs in once more.
 */
export const SHARED_SESSION = true;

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
export const supabase = SHARED_SESSION ? shared.supabase : createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Separate from other Rupantorsoft products on this domain.
    storageKey: 'reachflow-auth',
  },
});

// ReachFlow's own session from before the switch: nothing uses it, so don't leave it where scripts can read it.
if (SHARED_SESSION) {
  try {
    localStorage.removeItem('reachflow-auth');
  } catch { /* storage is blocked, so there is nothing in it */ }
}

/** @param {string} token */
const sessionFrom = (token) => ({ access_token: token, user: shared.userFrom(token) });

/**
 * Current session, or null.
 * @returns {Promise<Session | null>}
 */
export async function getSession() {
  if (SHARED_SESSION) {
    const token = await shared.accessToken();
    return token ? sessionFrom(token) : null;
  }
  const { data } = await supabase.auth.getSession();
  return data.session;
}

/** To the login page, and back to this page afterwards. */
function toLogin() {
  if (SHARED_SESSION) shared.goToLogin();
  else location.replace(`${ROUTES.login}?next=${encodeURIComponent(location.pathname + location.search)}`);
}

/** Returns the session or sends the visitor to the login page (coming back here afterwards). */
export async function requireSession() {
  let session;
  try {
    session = await getSession();
  } catch (error) {
    stopPage('লগইন যাচাই করা যায়নি', 'ইন্টারনেট কানেকশন দেখে পেজটি রিফ্রেশ করুন।');
    throw error;
  }
  if (!session) {
    toLogin();
    throw new Error('redirecting to login');
  }
  if (SHARED_SESSION) {
    shared.watchSession(session.user.id);
  } else {
    supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') location.replace(ROUTES.login);
    });
  }
  return session;
}

/**
 * Shows a message in place of the page.
 * @param {string} title
 * @param {string} text
 */
function stopPage(title, text) {
  document.querySelector('[data-rf-view]')?.classList.add('hidden');
  const host = document.querySelector('[data-rf-loading]');
  if (!host) return;
  host.className = 'mx-auto max-w-md py-24 text-center text-slate-400';
  host.innerHTML = `<span class="block text-lg font-semibold text-white">${esc(title)}</span><span class="mt-2 block">${esc(text)}</span>`;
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
    toLogin();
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
    if (response.status === 401) {
      if (SHARED_SESSION) {
        // Leave only if the login really ended: the login page sends signed-in people straight back.
        if (await shared.accessToken(true).catch(() => '') === null) toLogin();
      } else {
        // Drop the rejected session first, for the same reason.
        await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        toLogin();
      }
    }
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
  ['The price of this service has changed. Check the new total and order again.', 'এই সার্ভিসের দাম বদলেছে। নতুন মোট দাম দেখে আবার অর্ডার করুন।'],
  ['We could not start this order, so the full amount is back in your wallet. Please try again in a few minutes.', 'অর্ডারটি শুরু করা যায়নি, তাই পুরো টাকা আপনার ওয়ালেটে ফেরত দেওয়া হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।'],
  ['Service not found.', 'সার্ভিসটি পাওয়া যায়নি।'],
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
  ['Online top-up', 'অনলাইন টপ-আপ'],
  ['Top up between 100 and 50,000 taka.', 'একবারে ১০০ থেকে ৫০,০০০ টাকা যোগ করা যায়।'],
  ['Your account needs an email address to pay online.', 'অনলাইনে পেমেন্ট করতে অ্যাকাউন্টে ইমেইল থাকতে হবে।'],
  ['Too many unfinished payments. Please try again in an hour.', 'অনেকগুলো পেমেন্ট অসম্পূর্ণ আছে। এক ঘণ্টা পর আবার চেষ্টা করুন।'],
  ['Could not open the payment page. Please try again in a few minutes.', 'পেমেন্ট পেজ খোলা যায়নি। কয়েক মিনিট পর আবার চেষ্টা করুন।'],
  ['Online payment is not available right now.', 'অনলাইন পেমেন্ট এখন চালু নেই।'],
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

/**
 * Services by ID, including ones that are now turned off (RLS allows those the user has ordered).
 * @param {string[]} ids
 * @returns {Promise<PublicService[]>}
 */
export async function fetchServicesById(ids) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('reachflow_services').select(SERVICE_COLUMNS).in('id', ids);
  if (error) throw error;
  return /** @type {PublicService[]} */ (data ?? []);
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

/** True when the visitor picked English with the site's language toggle (assets/js/i18n.js). */
const isEnglish = () => /** @type {any} */ (globalThis).rsI18n?.lang === 'en';
const locale = () => (isEnglish() ? 'en-US' : 'bn-BD');
const formatters = {
  bdt: { bn: new Intl.NumberFormat('bn-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), en: new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
  int: { bn: new Intl.NumberFormat('bn-BD'), en: new Intl.NumberFormat('en-US') },
};
const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/** Writes the digits 0-9 in a value as Bangla digits (left as they are in English). */
export function bnDigits(/** @type {unknown} */ value) {
  return isEnglish() ? String(value) : String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** @param {number} value */
export function formatBdt(value) {
  return `৳${formatters.bdt[isEnglish() ? 'en' : 'bn'].format(value)}`;
}

/** @param {number} value */
export function formatNumber(value) {
  return formatters.int[isEnglish() ? 'en' : 'bn'].format(value);
}

/** @param {string} iso */
export function formatDateTime(iso) {
  return new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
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
  // Numbers, dates and live data are formatted when drawn, so redraw the app in the new language.
  globalThis.addEventListener('rs:langchange', () => location.reload(), { once: true });

  const { data: isAdmin } = await supabase.rpc('reachflow_is_admin');
  const items = isAdmin ? [...NAV, { key: 'admin', href: ROUTES.admin, label: 'অ্যাডমিন', icon: 'i-sliders' }] : NAV;
  const email = session.user.email ?? '';

  const meta = /** @type {Record<string, unknown>} */ (session.user.user_metadata ?? {});
  const name = String(meta.full_name ?? meta.name ?? email.split('@')[0] ?? '').trim();
  const avatarUrl = typeof meta.avatar_url === 'string' && /^https:\/\//.test(meta.avatar_url) ? meta.avatar_url : '';
  const initials = (name.replace(/^(md|mohammad|mohammed)\.?\s+/i, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] ?? '').join('') || '?').toUpperCase();
  const avatar = (/** @type {string} */ size) =>
    avatarUrl
      ? `<img src="${esc(avatarUrl)}" alt="" aria-hidden="true" referrerpolicy="no-referrer" class="${size} shrink-0 rounded-full object-cover ring-1 ring-white/10">`
      : `<span class="flex ${size} shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-400 to-violet-500 font-display font-bold text-white" aria-hidden="true">${esc(initials)}</span>`;
  const isActive = (/** @type {string} */ key) => key === active;

  // Same top bar as the Post Pilot app: brand on the left, a segmented menu in the
  // middle (a row under the bar on phones), and the main action and account menu on the right.
  host.className = 'sticky top-0 z-40 border-b border-white/[0.06] bg-ink-950/80 backdrop-blur-xl';
  host.innerHTML = `
    <div class="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-4 sm:px-6 lg:grid-cols-[1fr_auto_1fr] lg:px-8">
      <div class="flex min-w-0 items-center gap-3">
        <a href="${ROUTES.dashboard}" class="flex items-center gap-3" aria-label="ReachFlow by Rupantorsoft — হোম">
          <img src="/assets/img/logo-96.webp" alt="" width="40" height="40" class="h-9 w-9">
          <span class="hidden flex-col leading-tight sm:flex">
            <span class="font-display text-lg font-bold tracking-tight text-white">Rupantor<span class="text-brand-300">soft</span></span>
          </span>
        </a>
        <span class="h-6 w-px shrink-0 bg-white/10" aria-hidden="true"></span>
        <a href="${ROUTES.home}" class="flex min-w-0 items-center gap-2 rounded-xl px-2 py-1.5 transition hover:bg-white/[0.05]">
          <span class="rf-logo h-7 w-7">${icon('i-waves', 'h-4 w-4')}</span>
          <span class="truncate font-display text-sm font-bold text-white">ReachFlow</span>
        </a>
      </div>

      <nav aria-label="প্রধান নেভিগেশন" class="hidden lg:block">
        <ul class="flex items-center gap-0.5 rounded-full border border-white/[0.07] bg-white/[0.03] p-1">
          ${
    items.map((item) =>
      `<li><a href="${item.href}" ${isActive(item.key) ? 'aria-current="page"' : ''} class="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm transition ${
        isActive(item.key) ? 'bg-ink-900 font-semibold text-white shadow-sm ring-1 ring-white/10' : 'text-slate-400 hover:bg-white/[0.05] hover:text-white'
      }">${icon(item.icon, `hidden h-4 w-4 xl:block ${isActive(item.key) ? 'text-brand-300' : 'text-slate-400'}`)}<span>${item.label}</span></a></li>`
    ).join('')
  }
        </ul>
      </nav>

      <div class="flex items-center justify-end gap-2 sm:gap-2.5">
        <button type="button" class="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-sm font-medium text-slate-300 transition hover:border-white/20 hover:text-white" data-lang-toggle data-compact></button>
        <a href="${ROUTES.wallet}" class="hidden items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1.5 text-sm font-semibold text-white transition hover:border-brand-400/50 sm:inline-flex" title="ওয়ালেট ব্যালেন্স">
          ${icon('i-wallet', 'h-4 w-4 text-brand-300')}<span class="tabular-nums" data-rf-balance>…</span>
        </a>
        <a href="${ROUTES.dashboard}" class="btn-primary rounded-full px-3.5 py-1.5 text-sm" aria-label="নতুন অর্ডার">
          ${icon('i-plus', 'h-4 w-4')}<span class="hidden sm:inline lg:hidden xl:inline">নতুন অর্ডার</span>
        </a>
        <div class="relative" data-rf-profile>
          <button type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="rf-account-menu" class="flex items-center rounded-full ring-2 ring-transparent transition hover:ring-brand-400/40 focus-visible:ring-brand-400" data-rf-profile-toggle>
            <span class="sr-only">অ্যাকাউন্ট মেনু</span>${avatar('h-9 w-9 text-xs')}
          </button>
          <div id="rf-account-menu" role="menu" aria-label="অ্যাকাউন্ট" hidden class="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-white/10 bg-ink-800/95 p-1.5 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl">
            <div class="flex items-center gap-3 px-3 py-3">
              ${avatar('h-10 w-10 text-sm')}
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-white">${esc(name)}</p>
                <p class="truncate text-xs text-slate-400">${esc(email)}</p>
              </div>
            </div>
            <div class="my-1 h-px bg-white/[0.06]"></div>
            <a href="${ROUTES.wallet}" role="menuitem" class="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-300 outline-none hover:bg-white/[0.05] hover:text-white focus-visible:bg-white/[0.06]">
              <span class="flex items-center gap-3">${icon('i-wallet', 'h-4 w-4 text-slate-400')}ওয়ালেট</span><span class="tabular-nums text-xs text-slate-400" data-rf-balance-menu>…</span>
            </a>
            <a href="${ROUTES.orders}" role="menuitem" class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-300 outline-none hover:bg-white/[0.05] hover:text-white focus-visible:bg-white/[0.06]">${icon('i-list', 'h-4 w-4 text-slate-400')}আমার অর্ডার</a>
            <a href="/saas" role="menuitem" class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-300 outline-none hover:bg-white/[0.05] hover:text-white focus-visible:bg-white/[0.06]">${icon('i-sparkles', 'h-4 w-4 text-slate-400')}আমাদের সব সফটওয়্যার</a>
            <div class="my-1 h-px bg-white/[0.06]"></div>
            <button type="button" role="menuitem" class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-rose-300 outline-none hover:bg-rose-500/10 focus-visible:bg-rose-500/10" data-rf-signout>
              ${icon('i-log-out', 'h-4 w-4')}লগআউট
            </button>
          </div>
        </div>
      </div>
    </div>
    <nav aria-label="প্রধান নেভিগেশন" class="px-3 pb-2 lg:hidden">
      <ul class="mx-auto grid ${isAdmin ? 'max-w-2xl grid-cols-4' : 'max-w-lg grid-cols-3'} gap-1 rounded-xl border border-white/[0.07] bg-white/[0.03] p-0.5">
        ${
    items.map((item) =>
      `<li><a href="${item.href}" ${isActive(item.key) ? 'aria-current="page"' : ''} class="flex items-center justify-center gap-1.5 rounded-[10px] px-1 py-1.5 text-[12px] transition ${
        isActive(item.key) ? 'bg-ink-900 font-semibold text-white shadow-sm ring-1 ring-white/10' : 'text-slate-400 hover:text-white'
      }">${icon(item.icon, `hidden h-4 w-4 min-[400px]:block ${isActive(item.key) ? 'text-brand-300' : 'text-slate-400'}`)}<span class="truncate">${item.label}</span></a></li>`
    ).join('')
  }
      </ul>
    </nav>`;

  // Account menu: opens below the avatar, closes on outside click or Escape.
  const profile = /** @type {HTMLElement} */ (host.querySelector('[data-rf-profile]'));
  const toggle = /** @type {HTMLButtonElement} */ (host.querySelector('[data-rf-profile-toggle]'));
  const menu = /** @type {HTMLElement} */ (host.querySelector('#rf-account-menu'));
  const setOpen = (/** @type {boolean} */ open) => {
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) /** @type {HTMLElement | null} */ (menu.querySelector('[role=menuitem]'))?.focus();
  };
  toggle.addEventListener('click', () => setOpen(menu.hidden));
  document.addEventListener('pointerdown', (e) => {
    if (!menu.hidden && !profile.contains(/** @type {Node} */ (e.target))) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    if (e.key === 'Escape') {
      setOpen(false);
      toggle.focus();
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const entries = /** @type {HTMLElement[]} */ ([...menu.querySelectorAll('[role=menuitem]')]);
      const i = entries.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      e.preventDefault();
      entries[e.key === 'ArrowDown' ? (i + 1) % entries.length : (i - 1 + entries.length) % entries.length]?.focus();
    }
  });

  host.querySelector('[data-rf-signout]')?.addEventListener('click', async () => {
    if (SHARED_SESSION) return shared.signOut();
    // This browser only: the default would end the person's sessions in every Rupantorsoft product.
    await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
    location.replace(ROUTES.login);
  });

  const balanceEls = /** @type {HTMLElement[]} */ ([...host.querySelectorAll('[data-rf-balance],[data-rf-balance-menu]')]);
  const showBalance = (/** @type {string} */ text) => balanceEls.forEach((el) => (el.textContent = text));
  /** Balance in BDT, or null when it could not be read. */
  const refreshBalance = async () => {
    try {
      const balance = await fetchBalance();
      showBalance(formatBdt(balance));
      return balance;
    } catch {
      showBalance('—');
      return null;
    }
  };
  /** @param {number} value */
  const setBalance = (value) => showBalance(formatBdt(value));
  await refreshBalance();

  // Turned off for this customer in /admin. The database refuses the order too. While its function is missing, nothing is off.
  if (active !== 'admin') {
    const { data: closed } = await supabase.rpc('app_closed', { p_app: 'reachflow' });
    if (closed === true) {
      stopPage('ReachFlow এখন আপনার জন্য বন্ধ আছে', 'আপনার ওয়ালেটের টাকা আর চলমান অর্ডার ঠিক আছে। আবার চালু করতে Facebook-এ আমাদের মেসেজ দিন।');
      throw new Error('ReachFlow is turned off for this customer');
    }
  }
  return { isAdmin: Boolean(isAdmin), refreshBalance, setBalance };
}

/** Shows the page content and hides the loading state. */
export function reveal() {
  document.querySelector('[data-rf-loading]')?.classList.add('hidden');
  document.querySelector('[data-rf-view]')?.classList.remove('hidden');
}
