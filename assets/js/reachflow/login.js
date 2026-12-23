// @ts-check
/**
 * ReachFlow sign in / sign up (/saas/reachflow/login/).
 * Uses Supabase Auth (PKCE). Google sign-in and email confirmation links
 * come back to this page with ?code=…, which the client exchanges for a
 * session before we send the user on to `next` (or the dashboard).
 *
 * While ReachFlow uses the shared login (SHARED_SESSION in core.js), this page only leads there.
 */

import { ROUTES, setBusy, SHARED_SESSION, supabase } from './core.js';

const $ = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const form = /** @type {HTMLFormElement} */ ($('[data-form]'));
const submit = /** @type {HTMLButtonElement} */ ($('[data-submit]'));
const oauth = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-oauth]'));
const alertBox = $('[data-alert]');
const notice = $('[data-notice]');

const LOGIN_URL = `${location.origin.replace('://www.', '://')}${ROUTES.login}`;
const params = new URLSearchParams(location.search);
const rawNext = params.get('next') ?? '';
// Only same-site ReachFlow paths, never an open redirect.
const next = /^\/saas\/reachflow\/[\w\-/]*$/.test(rawNext) ? rawNext : ROUTES.dashboard;

if (SHARED_SESSION) {
  location.replace(`/auth/${params.get('mode') === 'signup' ? 'signup' : 'login'}?next=${encodeURIComponent(next)}`);
  await new Promise(() => {}); // the rest of this page is for ReachFlow's own login
}

let mode = /** @type {'signin' | 'signup'} */ (params.get('mode') === 'signup' ? 'signup' : 'signin');

/** @param {string | null} message */
function showAlert(message) {
  alertBox.classList.toggle('hidden', !message);
  alertBox.classList.toggle('flex', Boolean(message));
  $('[data-alert-text]').textContent = message ?? '';
}

/** @param {string | null} message */
function showNotice(message) {
  notice.classList.toggle('hidden', !message);
  notice.classList.toggle('flex', Boolean(message));
  $('[data-notice-text]').textContent = message ?? '';
}

function applyMode() {
  const signup = mode === 'signup';
  $('[data-title]').textContent = signup ? 'ফ্রি অ্যাকাউন্ট খুলুন' : 'আবার স্বাগতম!';
  $('[data-subtitle]').textContent = signup ? 'অ্যাকাউন্ট খোলা সম্পূর্ণ ফ্রি। অর্ডার দেওয়ার সময় ওয়ালেটে টাকা যোগ করলেই হবে।' : 'লগইন করুন, আপনার অর্ডার আর ওয়ালেট অপেক্ষা করছে।';
  $('[data-label]').textContent = signup ? 'অ্যাকাউন্ট খুলুন' : 'লগইন করুন';
  document.querySelectorAll('[data-mode]').forEach((tab) => {
    if (/** @type {HTMLElement} */ (tab).dataset.mode === mode) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  $('[data-switch-text]').textContent = signup ? 'আগে থেকেই অ্যাকাউন্ট আছে?' : 'ReachFlow-এ নতুন?';
  $('[data-switch]').textContent = signup ? 'লগইন করুন' : 'অ্যাকাউন্ট খুলুন';
  document.title = `${signup ? 'অ্যাকাউন্ট খুলুন' : 'লগইন'} — ReachFlow`;
  $('[data-password-hint]').classList.toggle('hidden', !signup);
  /** @type {HTMLInputElement} */ (form.elements.namedItem('password')).autocomplete = signup ? 'new-password' : 'current-password';
}

/** @param {unknown} error */
function translate(error) {
  const e = /** @type {{ code?: string; message?: string; status?: number }} */ (error ?? {});
  const msg = (e.message ?? '').toLowerCase();
  if (e.code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।';
  if (e.code === 'email_not_confirmed') return 'আগে আপনার ইমেইল কনফার্ম করুন। ইনবক্স (আর স্প্যাম ফোল্ডার) দেখুন।';
  if (e.code === 'user_already_exists' || msg.includes('already registered')) return 'এই ইমেইলে আগেই অ্যাকাউন্ট আছে। লগইন করুন।';
  if (e.code === 'weak_password') return 'আরও শক্তিশালী পাসওয়ার্ড দিন (অন্তত ৮ অক্ষরের)।';
  if (e.status === 429) return 'অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।';
  if (!navigator.onLine || msg.includes('fetch')) return 'সংযোগ করা যায়নি। ইন্টারনেট কানেকশন দেখুন।';
  return 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।';
}

function enable(/** @type {boolean} */ on) {
  submit.disabled = !on;
  oauth.forEach((b) => (b.disabled = !on));
}

/* Coming back from Google / an email link: wait for the code exchange. */
if (params.get('error_description')) showAlert(params.get('error_description'));
const { data } = await supabase.auth.getSession();
if (data.session) {
  location.replace(next);
} else {
  applyMode();
  enable(true);
}

/** @param {'signin' | 'signup'} value */
function setMode(value) {
  if (value === mode) return;
  mode = value;
  showAlert(null);
  applyMode();
  const url = new URL(location.href);
  if (mode === 'signup') url.searchParams.set('mode', 'signup');
  else url.searchParams.delete('mode');
  history.replaceState(null, '', url);
}

$('[data-switch]').addEventListener('click', () => setMode(mode === 'signin' ? 'signup' : 'signin'));
document.querySelectorAll('[data-mode]').forEach((tab) =>
  tab.addEventListener('click', () => setMode(/** @type {HTMLElement} */ (tab).dataset.mode === 'signup' ? 'signup' : 'signin'))
);

/* Show / hide the password. */
const toggle = $('[data-password-toggle]');
const passwordInput = /** @type {HTMLInputElement} */ (form.elements.namedItem('password'));
toggle.addEventListener('click', () => {
  const show = passwordInput.type === 'password';
  passwordInput.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(show));
  toggle.setAttribute('aria-label', show ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন');
  toggle.querySelector('[data-eye-show]')?.classList.toggle('hidden', show);
  toggle.querySelector('[data-eye-hide]')?.classList.toggle('hidden', !show);
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAlert(null);
  const email = String(new FormData(form).get('email') ?? '').trim().toLowerCase();
  const password = String(new FormData(form).get('password') ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showAlert('সঠিক ইমেইল ঠিকানা লিখুন।');
  if (password.length < (mode === 'signup' ? 8 : 1)) return showAlert(mode === 'signup' ? 'পাসওয়ার্ডে অন্তত ৮টি অক্ষর দিন।' : 'আপনার পাসওয়ার্ড লিখুন।');

  enable(false);
  setBusy(submit, true);
  try {
    if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      location.replace(next);
      return;
    }
    const { data: result, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${LOGIN_URL}?next=${encodeURIComponent(next)}` } });
    if (error) throw error;
    if (result.session) {
      location.replace(next);
      return;
    }
    showNotice(`প্রায় হয়ে গেছে! ${email} ঠিকানায় একটি কনফার্মেশন লিংক পাঠানো হয়েছে। সাইন আপ শেষ করতে এই ডিভাইসেই লিংকটি খুলুন।`);
    form.reset();
  } catch (error) {
    console.error('[reachflow] auth', error);
    showAlert(translate(error));
  }
  setBusy(submit, false);
  enable(true);
});

oauth.forEach((button) =>
  button.addEventListener('click', async () => {
    showAlert(null);
    enable(false);
    setBusy(button, true);
    button.querySelector('svg:not(.icon)')?.classList.add('hidden');
    const provider = /** @type {'google'} */ (button.dataset.oauth);
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${LOGIN_URL}?next=${encodeURIComponent(next)}` } });
    if (error) {
      console.error('[reachflow] oauth', error);
      showAlert('লগইন শুরু করা যায়নি। আবার চেষ্টা করুন।');
      setBusy(button, false);
      button.querySelector('svg:not(.icon)')?.classList.remove('hidden');
      enable(true);
    }
  })
);

globalThis.addEventListener('pageshow', (event) => event.persisted && location.reload());
