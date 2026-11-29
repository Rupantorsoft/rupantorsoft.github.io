/**
 * Post Pilot login (/saas/postpilot/login/).
 *
 * Signs in with Supabase Auth from the browser, then hands the session to
 * the app the same way an implicit-flow redirect would: it opens
 * https://postpilot.rupantorsoft.com/auth/callback#access_token=…&refresh_token=…
 * The fragment never reaches any server; the app's callback reads it,
 * stores the session in its own cookies and removes it from the address bar.
 *
 * Nothing is stored on rupantorsoft.com. The publishable key is safe in
 * client code; never put a secret or service_role key in this file.
 *
 * Query parameters (all optional):
 *   email=…        prefills the email field
 *   registered=1   "account created" notice (signup hand-off)
 *   reset=1        "password changed" notice
 *   deleted=1      "account deleted" notice
 *   next=/path     app page to open after login (same-origin path only)
 */

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';
const APP_ORIGIN = 'https://postpilot.rupantorsoft.com';
const APP_CALLBACK_URL = `${APP_ORIGIN}/auth/callback`;
const APP_RESET_URL = `${APP_ORIGIN}/auth/reset`;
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
  googleFailed: 'Google দিয়ে লগইন শুরু করা যায়নি। আবার চেষ্টা করুন।',
  signingIn: 'লগইন হচ্ছে…',
  submit: 'লগইন করুন',
  showPassword: 'পাসওয়ার্ড দেখুন',
  hidePassword: 'পাসওয়ার্ড লুকান',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const view = document.querySelector('[data-login-view]');
const form = document.querySelector('[data-login-form]');
const submit = document.querySelector('[data-login-submit]');
const googleButton = document.querySelector('[data-google]');
const forgotLink = document.querySelector('[data-forgot]');
const alertBox = document.querySelector('[data-login-alert]');
const alertText = document.querySelector('[data-login-alert-text]');
const success = document.querySelector('[data-login-success]');
const fields = { email: form.elements.email, password: form.elements.password };

/* ---------- Query parameters ---------- */

const params = new URLSearchParams(window.location.search);

/** Only same-origin app paths, so `next` can never send a session elsewhere. */
function safeNext(value) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\') || /[\r\n]/.test(value)) return '';
  return value;
}

const next = safeNext(params.get('next'));
const callbackUrl = next ? `${APP_CALLBACK_URL}?next=${encodeURIComponent(next)}` : APP_CALLBACK_URL;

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

function updateForgotLink() {
  const email = fields.email.value.trim();
  forgotLink.href = email ? `${APP_RESET_URL}?email=${encodeURIComponent(email)}` : APP_RESET_URL;
}
fields.email.addEventListener('input', updateForgotLink);
updateForgotLink();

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
      // The session belongs to postpilot.rupantorsoft.com, so nothing is kept
      // here and OAuth uses the implicit flow (a PKCE verifier stored on this
      // origin could never be used by the app).
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  submit.disabled = false;
  googleButton.disabled = false;
} catch (error) {
  console.error('[login] Could not load Supabase client', error);
  showAlert(TEXT.network);
}

/** Hand the session to the app; `replace` keeps the tokens out of this page's history. */
function handOff(session) {
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in ?? 3600),
    expires_at: String(session.expires_at ?? ''),
    token_type: 'bearer',
    type: 'login',
  });
  view.classList.add('hidden');
  success.classList.remove('hidden');
  success.focus?.();
  window.location.replace(`${callbackUrl}#${hash.toString()}`);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return showAlert(TEXT.network);

  clearErrors();
  const values = validate();
  if (!values) return;

  setLoading(submit, true, TEXT.signingIn);
  googleButton.disabled = true;
  try {
    const { data, error } = await supabase.auth.signInWithPassword(values);
    if (error) throw error;
    if (!data.session) throw new Error('No session returned');
    handOff(data.session);
  } catch (error) {
    console.error('[login]', error);
    const text = translateError(error);
    if (text === TEXT.invalidCredentials) {
      setFieldError('password', text);
      fields.password.select();
    }
    showAlert(text);
    setLoading(submit, false, TEXT.submit);
    googleButton.disabled = false;
  }
});

googleButton.addEventListener('click', async () => {
  if (!supabase) return showAlert(TEXT.network);
  clearErrors();
  setLoading(googleButton, true);
  googleButton.querySelector('svg:not(.icon)')?.classList.add('hidden');
  try {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl } });
    if (error) throw error;
    // The browser is now redirecting to Google.
  } catch (error) {
    console.error('[login] Google OAuth failed', error);
    showAlert(translateError(error) === TEXT.network ? TEXT.network : TEXT.googleFailed);
    setLoading(googleButton, false);
    googleButton.querySelector('svg:not(.icon)')?.classList.remove('hidden');
  }
});
