/**
 * Post Pilot login (/saas/postpilot/login/).
 *
 * Signs in with Supabase Auth from the browser, then hands the session to the
 * Post Pilot app's /auth/callback (APP_URL) in the URL fragment, which the app
 * turns into its own login and opens the dashboard.
 * Facebook sign-in and email confirmation links come back here with the result
 * in the URL fragment, which is read and then removed.
 *
 * Nothing is stored on rupantorsoft.com. The publishable key is safe in
 * client code; never put a secret or service_role key in this file.
 *
 * Query parameters (all optional):
 *   email=…        prefills the email field
 *   registered=1   "account created" notice (signup hand-off)
 *   reset=1        "password changed" notice
 *   deleted=1      "account deleted" notice
 */

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';
const LOGIN_URL = `${window.location.origin}/saas/postpilot/login/`;

/**
 * Where the Post Pilot app runs: /postpilot on this same site (vercel.json
 * rewrites it to the app), or the local dev app when this page is served
 * from localhost. null = no hand-off (shows a success message instead).
 */
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];
const APP_URL = LOCAL_HOSTS.includes(window.location.hostname)
  ? 'http://localhost:3000/postpilot'
  : `${window.location.origin}/postpilot`;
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
  facebookFailed: 'Facebook দিয়ে লগইন শুরু করা যায়নি। আবার চেষ্টা করুন।',
  signingIn: 'লগইন হচ্ছে…',
  submit: 'লগইন করুন',
  showPassword: 'পাসওয়ার্ড দেখুন',
  hidePassword: 'পাসওয়ার্ড লুকান',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const view = document.querySelector('[data-login-view]');
const form = document.querySelector('[data-login-form]');
const submit = document.querySelector('[data-login-submit]');
const facebookButton = document.querySelector('[data-facebook]');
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
      // Nothing is kept on this origin; OAuth uses the implicit flow so the
      // result comes back in the URL fragment of this page.
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  submit.disabled = false;
  facebookButton.disabled = false;
} catch (error) {
  console.error('[login] Could not load Supabase client', error);
  showAlert(TEXT.network);
}

/**
 * Opens the dashboard with this session. The tokens travel in the fragment,
 * which browsers never send to a server; the app's callback reads it,
 * stores its own login and strips it from the address bar.
 */
function handOff(session) {
  const hash = new URLSearchParams({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: String(session.expires_in ?? ''),
    token_type: 'bearer',
  });
  window.location.replace(`${APP_URL}/auth/callback#${hash.toString()}`);
}

/** Opens the dashboard when the app is reachable, else shows the signed-in message. */
function showSignedIn(session) {
  if (APP_URL && session?.access_token && session?.refresh_token) return handOff(session);
  view.classList.add('hidden');
  success.classList.remove('hidden');
  success.focus?.();
}

/* Facebook sign-in and email confirmation links return here with the result in the fragment. */
const hashParams = new URLSearchParams(window.location.hash.slice(1));
if (hashParams.has('access_token') || hashParams.has('error_description')) {
  history.replaceState(null, '', window.location.pathname + window.location.search);
  if (hashParams.has('access_token')) {
    showSignedIn({
      access_token: hashParams.get('access_token'),
      refresh_token: hashParams.get('refresh_token'),
      expires_in: hashParams.get('expires_in'),
    });
  }
  else showAlert(TEXT.unknown);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return showAlert(TEXT.network);

  clearErrors();
  const values = validate();
  if (!values) return;

  setLoading(submit, true, TEXT.signingIn);
  facebookButton.disabled = true;
  try {
    const { data, error } = await supabase.auth.signInWithPassword(values);
    if (error) throw error;
    if (!data.session) throw new Error('No session returned');
    showSignedIn(data.session);
  } catch (error) {
    console.error('[login]', error);
    const text = translateError(error);
    if (text === TEXT.invalidCredentials) {
      setFieldError('password', text);
      fields.password.select();
    }
    showAlert(text);
    setLoading(submit, false, TEXT.submit);
    facebookButton.disabled = false;
  }
});

facebookButton.addEventListener('click', async () => {
  if (!supabase) return showAlert(TEXT.network);
  clearErrors();
  setLoading(facebookButton, true);
  facebookButton.querySelector('svg:not(.icon)')?.classList.add('hidden');
  try {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'facebook', options: { redirectTo: LOGIN_URL } });
    if (error) throw error;
    // The browser is now redirecting to Facebook.
  } catch (error) {
    console.error('[login] Facebook OAuth failed', error);
    showAlert(translateError(error) === TEXT.network ? TEXT.network : TEXT.facebookFailed);
    setLoading(facebookButton, false);
    facebookButton.querySelector('svg:not(.icon)')?.classList.remove('hidden');
  }
});
