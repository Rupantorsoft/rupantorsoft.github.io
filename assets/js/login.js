/**
 * Post Pilot login (/saas/postpilot/login/).
 *
 * Signs in with Supabase Auth from the browser, then hands the session to the
 * Post Pilot app (/postpilot, forwarded by vercel.json) in the URL fragment.
 * Fragments are never sent to a server; the app stores its own login, removes
 * the fragment and opens the dashboard. Nothing is stored by this page.
 * Google sign-in and email confirmation links come back here with
 * the session in the fragment and are handed over the same way.
 * The publishable key is safe in
 * client code; never put a secret or service_role key in this file.
 *
 * Query parameters (all optional):
 *   email=…        prefills the email field
 *   registered=1   "account created" notice (signup hand-off)
 *   reset=1        "password changed" notice
 *   deleted=1      "account deleted" notice
 *   next=/…        app page to open after login (sent by the app when a session has ended)
 */

import { leaveForSharedLogin } from './postpilot-login.js';

await leaveForSharedLogin('login'); // the rest of this page is for Post Pilot's own login

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';
// Supabase only allows the address without www.
const LOGIN_URL = `${window.location.origin.replace('://www.', '://')}/saas/postpilot/login/`;
const APP_CALLBACK_URL = '/postpilot/auth/callback';
const SUPABASE_JS_URL = 'https://esm.sh/@supabase/supabase-js@2';

const TEXT = {
  emailRequired: 'আপনার ইমেইল ঠিকানা লিখুন।',
  emailInvalid: 'ইমেইল ঠিকানাটি সঠিক নয়। আবার চেক করে লিখুন।',
  passwordRequired: 'পাসওয়ার্ড লিখুন।',
  invalidCredentials: 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আবার চেষ্টা করুন।',
  notConfirmed: 'আপনার ইমেইল এখনো ভেরিফাই করা হয়নি। ইনবক্সে (বা Spam ফোল্ডারে) পাঠানো লিংকে ক্লিক করুন।',
  rateLimited: 'অল্প সময়ে অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
  banned: 'এই অ্যাকাউন্টটি সাময়িকভাবে বন্ধ আছে। আমাদের সাথে যোগাযোগ করুন।',
  network: 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। সংযোগ চেক করে আবার চেষ্টা করুন।',
  unknown: 'দুঃখিত, লগইন করা যায়নি। একটু পরে আবার চেষ্টা করুন।',
  linkExpired: 'লিংকটির মেয়াদ শেষ হয়ে গেছে বা আগেই ব্যবহার করা হয়েছে। ইমেইল ভেরিফাই করা থাকলে সরাসরি লগইন করুন।',
  oauthFailed: 'লগইন শুরু করা যায়নি। আবার চেষ্টা করুন।',
  signingIn: 'লগইন হচ্ছে…',
  submit: 'লগইন করুন',
  showPassword: 'পাসওয়ার্ড দেখুন',
  hidePassword: 'পাসওয়ার্ড লুকান',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const view = document.querySelector('[data-login-view]');
const form = document.querySelector('[data-login-form]');
const submit = document.querySelector('[data-login-submit]');
const oauthButtons = document.querySelectorAll('[data-oauth]');
const alertBox = document.querySelector('[data-login-alert]');
const alertText = document.querySelector('[data-login-alert-text]');
const success = document.querySelector('[data-login-success]');
const fields = { email: form.elements.email, password: form.elements.password };

/* ---------- Query parameters ---------- */

const params = new URLSearchParams(window.location.search);

const prefill = (params.get('email') || '').trim().slice(0, 254);
if (prefill) {
  fields.email.value = prefill;
  fields.password.focus();
}
for (const key of ['registered', 'reset', 'deleted']) {
  if (params.get(key) === '1') {
    const notice = document.querySelector(`[data-notice="${key}"]`);
    notice?.classList.remove('hidden');
    notice?.classList.add('flex');
  }
}

/* The page to open after login. Kept in sessionStorage while the visitor is away at Google. */
const NEXT_KEY = 'pp-login-next';

/** Only paths inside the app; never another site. */
const safeNext = (value) => (value && /^\/(?![/\\])[^\r\n]*$/.test(value) ? value : '');

function rememberNext() {
  try {
    sessionStorage.setItem(NEXT_KEY, safeNext(params.get('next')));
  } catch {
    /* storage blocked: the dashboard opens instead */
  }
}

function takeNext() {
  let saved = '';
  try {
    saved = sessionStorage.getItem(NEXT_KEY) || '';
    sessionStorage.removeItem(NEXT_KEY);
  } catch {
    /* storage blocked */
  }
  return safeNext(params.get('next')) || safeNext(saved);
}

/* ---------- UI helpers ---------- */

function setFieldError(name, message) {
  const input = fields[name];
  const error = document.querySelector(`[data-error-for="${name}"]`);
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
  error.textContent = message || '';
  error.hidden = !message;
}

function clearErrors() {
  Object.keys(fields).forEach((name) => setFieldError(name, ''));
  alertBox.classList.add('hidden');
  alertBox.classList.remove('flex');
}

function showAlert(message) {
  alertText.textContent = message;
  alertBox.classList.remove('hidden');
  alertBox.classList.add('flex');
  alertBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function setOAuthDisabled(disabled) {
  oauthButtons.forEach((button) => (button.disabled = disabled));
}

function setLoading(button, loading, label) {
  button.disabled = loading;
  button.setAttribute('aria-busy', String(loading));
  button.querySelector('[data-spinner]')?.classList.toggle('hidden', !loading);
  if (label !== undefined) {
    const labelEl = button.querySelector('[data-label]');
    if (labelEl) labelEl.textContent = label;
  }
}

/* ---------- Validation & error translation ---------- */

function validate() {
  const values = { email: fields.email.value.trim().toLowerCase(), password: fields.password.value };
  let firstInvalid = null;
  const fail = (name, message) => {
    setFieldError(name, message);
    firstInvalid ??= fields[name];
  };
  if (!values.email) fail('email', TEXT.emailRequired);
  else if (!EMAIL_PATTERN.test(values.email)) fail('email', TEXT.emailInvalid);
  if (!values.password) fail('password', TEXT.passwordRequired);
  firstInvalid?.focus();
  return firstInvalid ? null : values;
}

/** Map a Supabase Auth error to Bangla copy. */
function translateError(error) {
  const code = error?.code || '';
  const message = (error?.message || '').toLowerCase();
  const status = error?.status;

  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) return TEXT.invalidCredentials;
  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) return TEXT.notConfirmed;
  if (code === 'user_banned') return TEXT.banned;
  if (['over_request_rate_limit', 'over_email_send_rate_limit'].includes(code) || status === 429) return TEXT.rateLimited;
  if (!navigator.onLine || error?.name === 'AuthRetryableFetchError' || status === 0 || message.includes('failed to fetch') || message.includes('network')) {
    return TEXT.network;
  }
  return TEXT.unknown;
}

/* ---------- Password visibility ---------- */

const toggle = document.querySelector('[data-password-toggle]');
toggle.addEventListener('click', () => {
  const show = fields.password.type === 'password';
  fields.password.type = show ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(show));
  toggle.setAttribute('aria-label', show ? TEXT.hidePassword : TEXT.showPassword);
  toggle.querySelector('[data-eye-show]').classList.toggle('hidden', show);
  toggle.querySelector('[data-eye-hide]').classList.toggle('hidden', !show);
});

Object.entries(fields).forEach(([name, input]) =>
  input.addEventListener('input', () => input.getAttribute('aria-invalid') === 'true' && setFieldError(name, ''))
);

/* ---------- Supabase ---------- */

let supabase;
try {
  const { createClient } = await import(SUPABASE_JS_URL);
  supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: {
      // Implicit flow: sign-in providers and email links return the session
      // in this page's URL fragment, which is passed on to the app.
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  submit.disabled = false;
  setOAuthDisabled(false);
} catch (error) {
  console.error('[login] Could not load Supabase client', error);
  showAlert(TEXT.network);
}

/** Shows the signed-in message and opens the app with this session. */
function openApp(session) {
  view.classList.add('hidden');
  success.classList.remove('hidden');
  success.focus?.();
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in ?? ''),
    token_type: 'bearer',
  });
  // A password reset link must end at the "new password" form, not the dashboard.
  if (session.type === 'recovery') hash.set('type', 'recovery');
  const next = takeNext();
  window.location.replace(`${APP_CALLBACK_URL}${next ? `?next=${encodeURIComponent(next)}` : ''}#${hash}`);
}

/* Back from Google or an email link: the result is in the fragment. */
const returned = Object.fromEntries(new URLSearchParams(window.location.hash.slice(1)));
if (returned.access_token || returned.error || returned.error_description) {
  // Take the tokens out of the address bar and history straight away.
  history.replaceState(null, '', window.location.pathname + window.location.search);
  if (returned.access_token && returned.refresh_token) openApp(returned);
  else showAlert(returned.error_code === 'otp_expired' ? TEXT.linkExpired : TEXT.unknown);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return showAlert(TEXT.network);

  clearErrors();
  const values = validate();
  if (!values) return;

  setLoading(submit, true, TEXT.signingIn);
  setOAuthDisabled(true);
  try {
    const { data, error } = await supabase.auth.signInWithPassword(values);
    if (error) throw error;
    if (!data.session) throw new Error('No session returned');
    openApp(data.session);
  } catch (error) {
    console.error('[login]', error);
    const text = translateError(error);
    if (text === TEXT.invalidCredentials) {
      setFieldError('password', text);
      fields.password.select();
    }
    showAlert(text);
    setLoading(submit, false, TEXT.submit);
    setOAuthDisabled(false);
  }
});

/** One handler for every sign-in provider button (data-oauth="google"). */
oauthButtons.forEach((button) =>
  button.addEventListener('click', async () => {
    if (!supabase) return showAlert(TEXT.network);
    clearErrors();
    rememberNext();
    setOAuthDisabled(true);
    setLoading(button, true);
    const icon = button.querySelector('svg:not(.icon)');
    icon?.classList.add('hidden');
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: button.dataset.oauth, options: { redirectTo: LOGIN_URL } });
      if (error) throw error;
      // The browser is now redirecting to the provider.
    } catch (error) {
      console.error('[login] OAuth failed', button.dataset.oauth, error);
      showAlert(translateError(error) === TEXT.network ? TEXT.network : TEXT.oauthFailed);
      setLoading(button, false);
      setOAuthDisabled(false);
      icon?.classList.remove('hidden');
    }
  })
);

/* Coming back with the browser's Back button can restore this page with its buttons still disabled. */
window.addEventListener('pageshow', (event) => event.persisted && window.location.reload());
