// @ts-check
/**
 * Rupantorsoft login, signup and password reset (/login/).
 *
 * Google sign-in and email links come back here with ?code=…, which the client
 * exchanges for a session; the visitor then continues to /dashboard/, or to the CMS
 * page that sent them here with ?next=.
 * ?mode=signup opens the signup form. ?mode=reset is where the password reset
 * email leads: once its code is exchanged, the form asks for a new password.
 */

import { $, afterLogin, rememberNext, ROUTES, setBusy, supabase } from './core.js';

const MIN_PASSWORD = 8;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Supabase only allows the address without www.
const LOGIN_URL = `${location.origin.replace('://www.', '://')}${ROUTES.login}`;

const form = /** @type {HTMLFormElement} */ ($('[data-form]'));
const submit = /** @type {HTMLButtonElement} */ ($('[data-submit]'));
const google = /** @type {HTMLButtonElement} */ ($('[data-google]'));
const forgot = /** @type {HTMLButtonElement} */ ($('[data-forgot]'));
const nameInput = /** @type {HTMLInputElement} */ (form.elements.namedItem('full_name'));
const emailInput = /** @type {HTMLInputElement} */ (form.elements.namedItem('email'));
const passwordInput = /** @type {HTMLInputElement} */ (form.elements.namedItem('password'));

/** @typedef {'signin' | 'signup' | 'reset'} Mode */
/** @type {Record<Mode, { title: string; subtitle: string; submit: string; page: string }>} */
const TEXT = {
  signin: { title: 'আবার স্বাগতম!', subtitle: 'লগইন করে আপনার সফটওয়্যার বেছে নিন।', submit: 'লগইন করুন', page: 'লগইন' },
  signup: { title: 'অ্যাকাউন্ট খুলুন', subtitle: 'একটি অ্যাকাউন্টেই আমাদের সব সফটওয়্যার।', submit: 'অ্যাকাউন্ট খুলুন', page: 'অ্যাকাউন্ট খুলুন' },
  reset: { title: 'নতুন পাসওয়ার্ড দিন', subtitle: 'এখন থেকে এই পাসওয়ার্ড দিয়ে লগইন করবেন।', submit: 'পাসওয়ার্ড সেভ করুন', page: 'নতুন পাসওয়ার্ড' },
};

const params = new URLSearchParams(location.search);
rememberNext(params);
/** @type {Mode} */
let mode = params.get('mode') === 'signup' ? 'signup' : 'signin';

/**
 * @param {'alert' | 'notice'} kind
 * @param {string} message empty hides the box
 */
function show(kind, message) {
  const box = $(`[data-${kind}]`);
  box.classList.toggle('hidden', !message);
  box.classList.toggle('flex', Boolean(message));
  $(`[data-${kind}-text]`).textContent = message;
}

function clearMessages() {
  show('alert', '');
  show('notice', '');
}

/** @param {Mode} value */
function setMode(value) {
  mode = value;
  const text = TEXT[mode];
  $('[data-title]').textContent = text.title;
  $('[data-subtitle]').textContent = text.subtitle;
  $('[data-label]').textContent = text.submit;
  document.title = `${text.page} — Rupantorsoft`;
  document.querySelectorAll('[data-for]').forEach((el) => {
    const modes = (/** @type {HTMLElement} */ (el).dataset.for ?? '').split(' ');
    el.classList.toggle('hidden', !modes.includes(mode));
  });
  document.querySelectorAll('[data-mode]').forEach((tab) => {
    if (/** @type {HTMLElement} */ (tab).dataset.mode === mode) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  passwordInput.autocomplete = mode === 'signin' ? 'current-password' : 'new-password';
}

/** @param {boolean} on */
function enable(on) {
  submit.disabled = google.disabled = forgot.disabled = !on;
}

/** @param {unknown} error */
function translate(error) {
  const e = /** @type {{ code?: string; message?: string; status?: number }} */ (error ?? {});
  const message = (e.message ?? '').toLowerCase();
  if (e.code === 'invalid_credentials') return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়।';
  if (e.code === 'email_not_confirmed') return 'আগে আপনার ইমেইল কনফার্ম করুন। ইনবক্স (আর স্প্যাম ফোল্ডার) দেখুন।';
  if (e.code === 'user_already_exists' || e.code === 'email_exists') return 'এই ইমেইলে আগেই অ্যাকাউন্ট আছে। লগইন করুন।';
  if (e.code === 'weak_password') return 'আরও শক্তিশালী পাসওয়ার্ড দিন (অন্তত ৮ অক্ষরের)।';
  if (e.code === 'same_password') return 'নতুন পাসওয়ার্ডটি আগেরটির থেকে আলাদা হতে হবে।';
  if (e.code === 'email_address_not_authorized') return 'এই মুহূর্তে ইমেইল পাঠানো যাচ্ছে না। Google দিয়ে চেষ্টা করুন।';
  if (e.status === 429) return 'অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পরে আবার চেষ্টা করুন।';
  if (!navigator.onLine || message.includes('fetch')) return 'সংযোগ করা যায়নি। ইন্টারনেট কানেকশন দেখুন।';
  return 'কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।';
}

const openDashboard = () => location.replace(afterLogin());

/** @param {{ email: string; password: string; full_name: string }} values */
async function signUp({ email, password, full_name }) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name }, emailRedirectTo: LOGIN_URL },
  });
  if (error) throw error;
  // With email confirmation on, Supabase answers for an existing account with a user that has no identities.
  if (data.user?.identities?.length === 0) throw { code: 'user_already_exists' };
  if (data.session) return openDashboard();
  form.reset();
  setMode('signin');
  show('notice', `প্রায় হয়ে গেছে! ${email} ঠিকানায় একটি কনফার্মেশন লিংক পাঠানো হয়েছে। সাইন আপ শেষ করতে এই ডিভাইসেই লিংকটি খুলুন।`);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessages();
  const email = emailInput.value.trim().toLowerCase();
  const password = passwordInput.value;
  const full_name = nameInput.value.trim();

  /** @type {[boolean, HTMLInputElement, string][]} */
  const problems = [
    [mode === 'signup' && !full_name, nameInput, 'আপনার নাম লিখুন।'],
    [mode !== 'reset' && !EMAIL.test(email), emailInput, 'সঠিক ইমেইল ঠিকানা লিখুন।'],
    [mode === 'signin' && !password, passwordInput, 'আপনার পাসওয়ার্ড লিখুন।'],
    [mode !== 'signin' && password.length < MIN_PASSWORD, passwordInput, 'পাসওয়ার্ডে অন্তত ৮টি অক্ষর দিন।'],
  ];
  const problem = problems.find(([wrong]) => wrong);
  if (problem) {
    show('alert', problem[2]);
    problem[1].focus();
    return;
  }

  enable(false);
  setBusy(submit, true);
  try {
    if (mode === 'signup') {
      await signUp({ email, password, full_name });
    } else {
      const { error } =
        mode === 'reset' ? await supabase.auth.updateUser({ password }) : await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      openDashboard();
      return;
    }
  } catch (error) {
    console.error('[account]', error);
    show('alert', translate(error));
  }
  setBusy(submit, false);
  enable(true);
});

google.addEventListener('click', async () => {
  clearMessages();
  enable(false);
  setBusy(google, true);
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: LOGIN_URL } });
  if (!error) return; // The browser is now on its way to Google.
  console.error('[account] google', error);
  show('alert', 'লগইন শুরু করা যায়নি। আবার চেষ্টা করুন।');
  setBusy(google, false);
  enable(true);
});

forgot.addEventListener('click', async () => {
  clearMessages();
  const email = emailInput.value.trim().toLowerCase();
  if (!EMAIL.test(email)) {
    show('alert', 'আগে উপরের ঘরে আপনার ইমেইল লিখুন, তারপর আবার চাপুন।');
    emailInput.focus();
    return;
  }
  enable(false);
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${LOGIN_URL}?mode=reset` });
  if (error) {
    console.error('[account] reset', error);
    show('alert', translate(error));
  } else {
    show('notice', `${email} ঠিকানায় অ্যাকাউন্ট থাকলে পাসওয়ার্ড বদলানোর লিংক পাঠানো হয়েছে। এই ব্রাউজারেই লিংকটি খুলুন।`);
  }
  enable(true);
});

document.querySelectorAll('[data-mode]').forEach((tab) =>
  tab.addEventListener('click', () => {
    clearMessages();
    setMode(/** @type {HTMLElement} */ (tab).dataset.mode === 'signup' ? 'signup' : 'signin');
  })
);

const toggle = $('[data-password-toggle]');
toggle.addEventListener('click', () => {
  const visible = passwordInput.type === 'password';
  passwordInput.type = visible ? 'text' : 'password';
  toggle.setAttribute('aria-pressed', String(visible));
  toggle.setAttribute('aria-label', visible ? 'পাসওয়ার্ড লুকান' : 'পাসওয়ার্ড দেখুন');
  toggle.querySelector('[data-eye-show]')?.classList.toggle('hidden', visible);
  toggle.querySelector('[data-eye-hide]')?.classList.toggle('hidden', !visible);
});

/* The Back button can restore this page with its buttons still disabled. */
globalThis.addEventListener('pageshow', (event) => event.persisted && location.reload());

/* Already signed in, or back from Google or an email link: getSession() waits for the code exchange. */
const reset = params.get('mode') === 'reset';
const linkFailed = params.has('error') || params.has('error_description');
const { data } = await supabase.auth.getSession();
if (data.session && !reset) {
  openDashboard();
} else {
  const canReset = reset && Boolean(data.session) && !linkFailed;
  setMode(canReset ? 'reset' : mode);
  if (reset && !canReset) show('alert', 'পাসওয়ার্ড বদলানোর লিংকটি আর কাজ করছে না। “পাসওয়ার্ড ভুলে গেছেন?” চেপে নতুন লিংক নিন।');
  else if (linkFailed) show('alert', 'লগইন সম্পূর্ণ হয়নি। আবার চেষ্টা করুন।');
  else if (params.has('code') && !data.session) show('notice', 'ইমেইল কনফার্ম হয়ে থাকলে এখন লগইন করুন।');
  enable(true);
}
