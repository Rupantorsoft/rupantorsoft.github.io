/**
 * Post Pilot signup (/saas/postpilot/signup).
 * Creates the account in Supabase Auth directly from the browser.
 *
 * The publishable key is safe to ship in client code: it only allows what
 * Row Level Security and the Auth settings permit. Never put a secret or
 * service_role key in this file.
 *
 * `full_name` is sent as user metadata so the database trigger can name the
 * user's first workspace.
 */

import { leaveForSharedLogin } from './postpilot-login.js';

await leaveForSharedLogin('signup'); // the rest of this page is for Post Pilot's own login

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';
const APP_LOGIN_URL = '/saas/postpilot/login/';
// Email confirmation and Google sign-in return to the login page on this site.
// Supabase only allows the address without www.
const LOGIN_RETURN_URL = `${window.location.origin.replace('://www.', '://')}${APP_LOGIN_URL}`;
const SUPABASE_JS_URL = 'https://esm.sh/@supabase/supabase-js@2';

const MIN_PASSWORD = 6;
const REDIRECT_DELAY_MS = 1600;

const TEXT = {
  nameRequired: 'আপনার নাম বা পেজের নাম লিখুন।',
  emailRequired: 'আপনার ইমেইল ঠিকানা লিখুন।',
  emailInvalid: 'ইমেইল ঠিকানাটি সঠিক নয়। আবার চেক করে লিখুন।',
  passwordShort: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।',
  emailExists: 'এই ইমেইল দিয়ে আগেই একটি অ্যাকাউন্ট খোলা আছে। লগইন করুন অথবা অন্য ইমেইল ব্যবহার করুন।',
  weakPassword: 'পাসওয়ার্ডটি দুর্বল। অক্ষর ও সংখ্যা মিলিয়ে আরও শক্তিশালী একটি পাসওয়ার্ড দিন।',
  rateLimited: 'অল্প সময়ে অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
  emailNotAllowed: 'এই মুহূর্তে এই ইমেইলে ভেরিফিকেশন লিংক পাঠানো যাচ্ছে না। কিছুক্ষণ পর আবার চেষ্টা করুন বা Google দিয়ে চালিয়ে যান।',
  signupDisabled: 'এই মুহূর্তে নতুন অ্যাকাউন্ট খোলা বন্ধ আছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
  network: 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। সংযোগ চেক করে আবার চেষ্টা করুন।',
  unknown: 'দুঃখিত, অ্যাকাউন্ট তৈরি করা যায়নি। একটু পরে আবার চেষ্টা করুন।',
  oauthFailed: 'সাইনআপ শুরু করা যায়নি। আবার চেষ্টা করুন।',
  creating: 'অ্যাকাউন্ট তৈরি হচ্ছে…',
  submit: 'ফ্রি অ্যাকাউন্ট খুলুন',
  loginLink: 'লগইন করুন →',
  instantTitle: 'স্বাগতম! অ্যাকাউন্ট তৈরি হয়েছে 🎉',
  instantText: 'অ্যাকাউন্ট তৈরি হয়েছে! আপনাকে Post Pilot লগইন পেজে নিয়ে যাওয়া হচ্ছে…',
  showPassword: 'পাসওয়ার্ড দেখুন',
  hidePassword: 'পাসওয়ার্ড লুকান',
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const view = document.querySelector('[data-signup-view]');
const form = document.querySelector('[data-signup-form]');
const submit = document.querySelector('[data-signup-submit]');
const oauthButtons = document.querySelectorAll('[data-oauth]');
const alertBox = document.querySelector('[data-signup-alert]');
const alertText = document.querySelector('[data-signup-alert-text]');
const success = document.querySelector('[data-signup-success]');
const fields = {
  full_name: form.elements.full_name,
  email: form.elements.email,
  password: form.elements.password,
};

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

function showAlert(message, { withLogin = false } = {}) {
  alertText.textContent = message;
  if (withLogin) {
    const link = document.createElement('a');
    link.href = APP_LOGIN_URL;
    link.className = 'ml-1 font-semibold underline underline-offset-2';
    link.textContent = TEXT.loginLink;
    alertText.append(' ', link);
  }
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

function showSuccess({ email, instant }) {
  view.classList.add('hidden');
  success.classList.remove('hidden');
  success.querySelector('[data-success-email]').textContent = email;
  if (instant) {
    success.querySelector('[data-success-title]').textContent = TEXT.instantTitle;
    success.querySelector('[data-success-text]').textContent = TEXT.instantText;
    success.querySelector('[data-success-tip]').hidden = true;
  }
  success.focus?.();
}

/* ---------- Validation & error translation ---------- */

function validate() {
  const values = {
    full_name: fields.full_name.value.trim(),
    email: fields.email.value.trim().toLowerCase(),
    password: fields.password.value,
  };
  let firstInvalid = null;
  const fail = (name, message) => {
    setFieldError(name, message);
    firstInvalid ??= fields[name];
  };

  if (!values.full_name) fail('full_name', TEXT.nameRequired);
  if (!values.email) fail('email', TEXT.emailRequired);
  else if (!EMAIL_PATTERN.test(values.email)) fail('email', TEXT.emailInvalid);
  if (values.password.length < MIN_PASSWORD) fail('password', TEXT.passwordShort);

  firstInvalid?.focus();
  return firstInvalid ? null : values;
}

/** Map a Supabase Auth error to a Bangla message and, if relevant, the field it belongs to. */
function translateError(error) {
  const code = error?.code || '';
  const message = (error?.message || '').toLowerCase();
  const status = error?.status;

  if (['user_already_exists', 'email_exists'].includes(code) || message.includes('already registered') || message.includes('already been registered')) {
    return { field: 'email', text: TEXT.emailExists, withLogin: true };
  }
  if (code === 'weak_password' || message.includes('password should') || message.includes('weak password')) {
    return { field: 'password', text: TEXT.weakPassword };
  }
  if (code === 'email_address_invalid' || message.includes('invalid format') || (message.includes('email') && message.includes('invalid'))) {
    return { field: 'email', text: TEXT.emailInvalid };
  }
  if (code === 'email_address_not_authorized') {
    return { text: TEXT.emailNotAllowed };
  }
  if (['over_email_send_rate_limit', 'over_request_rate_limit'].includes(code) || status === 429) {
    return { text: TEXT.rateLimited };
  }
  if (['signup_disabled', 'email_provider_disabled'].includes(code)) {
    return { text: TEXT.signupDisabled };
  }
  if (!navigator.onLine || error?.name === 'AuthRetryableFetchError' || status === 0 || message.includes('failed to fetch') || message.includes('network')) {
    return { text: TEXT.network };
  }
  return { text: TEXT.unknown };
}

function reportError(error) {
  console.error('[signup]', error);
  const { field, text, withLogin } = translateError(error);
  if (field) {
    setFieldError(field, text);
    fields[field].focus();
  }
  showAlert(text, { withLogin });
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
      // Nothing is stored here; OAuth uses the implicit flow so the result
      // comes back in the login page's URL fragment.
      flowType: 'implicit',
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  submit.disabled = false;
  setOAuthDisabled(false);
} catch (error) {
  console.error('[signup] Could not load Supabase client', error);
  showAlert(TEXT.network);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!supabase) return showAlert(TEXT.network);

  clearErrors();
  const values = validate();
  if (!values) return;

  setLoading(submit, true, TEXT.creating);
  setOAuthDisabled(true);

  try {
    const { data, error } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: { full_name: values.full_name },
        emailRedirectTo: LOGIN_RETURN_URL,
      },
    });
    if (error) throw error;

    // With email confirmation on, Supabase hides existing accounts by returning
    // a user with no identities instead of an error.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw { code: 'user_already_exists' };
    }

    if (data.session) {
      showSuccess({ email: values.email, instant: true });
      const target = `${APP_LOGIN_URL}?email=${encodeURIComponent(values.email)}&registered=1`;
      setTimeout(() => window.location.assign(target), REDIRECT_DELAY_MS);
    } else {
      showSuccess({ email: values.email, instant: false });
    }
    form.reset();
  } catch (error) {
    reportError(error);
  } finally {
    setLoading(submit, false, TEXT.submit);
    setOAuthDisabled(false);
  }
});

/** One handler for every sign-in provider button (data-oauth="google"). */
oauthButtons.forEach((button) =>
  button.addEventListener('click', async () => {
    if (!supabase) return showAlert(TEXT.network);
    clearErrors();
    setOAuthDisabled(true);
    setLoading(button, true);
    const icon = button.querySelector('svg:not(.icon)');
    icon?.classList.add('hidden');
    try {
      const { error } = await supabase.auth.signInWithOAuth({ provider: button.dataset.oauth, options: { redirectTo: LOGIN_RETURN_URL } });
      if (error) throw error;
      // The browser is now redirecting to the provider.
    } catch (error) {
      console.error('[signup] OAuth failed', button.dataset.oauth, error);
      showAlert(translateError(error).text === TEXT.network ? TEXT.network : TEXT.oauthFailed);
      setLoading(button, false);
      setOAuthDisabled(false);
      icon?.classList.remove('hidden');
    }
  })
);

/* Coming back with the browser's Back button can restore this page with its buttons still disabled. */
window.addEventListener('pageshow', (event) => event.persisted && window.location.reload());
