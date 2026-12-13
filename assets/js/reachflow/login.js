// @ts-check
/**
 * ReachFlow sign in / sign up (/saas/reachflow/login/).
 * Uses Supabase Auth (PKCE). Google / Facebook and email confirmation links
 * come back to this page with ?code=…, which the client exchanges for a
 * session before we send the user on to `next` (or the dashboard).
 */

import { ROUTES, setBusy, supabase } from './core.js';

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
  $('[data-title]').textContent = signup ? 'Create your ReachFlow account' : 'Sign in to ReachFlow';
  $('[data-subtitle]').textContent = signup ? 'Free to join. Top up only when you’re ready to order.' : 'Welcome back. Your orders and wallet are waiting.';
  $('[data-label]').textContent = signup ? 'Create account' : 'Sign in';
  $('[data-switch-text]').textContent = signup ? 'Already have an account?' : 'New to ReachFlow?';
  $('[data-switch]').textContent = signup ? 'Sign in' : 'Create an account';
  $('[data-password-hint]').classList.toggle('hidden', !signup);
  /** @type {HTMLInputElement} */ (form.elements.namedItem('password')).autocomplete = signup ? 'new-password' : 'current-password';
}

/** @param {unknown} error */
function translate(error) {
  const e = /** @type {{ code?: string; message?: string; status?: number }} */ (error ?? {});
  const msg = (e.message ?? '').toLowerCase();
  if (e.code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'Email or password is incorrect.';
  if (e.code === 'email_not_confirmed') return 'Please confirm your email first. Check your inbox (and spam folder).';
  if (e.code === 'user_already_exists' || msg.includes('already registered')) return 'An account with this email already exists. Sign in instead.';
  if (e.code === 'weak_password') return 'Choose a stronger password (at least 8 characters).';
  if (e.status === 429) return 'Too many attempts. Please wait a few minutes and try again.';
  if (!navigator.onLine || msg.includes('fetch')) return 'Could not connect. Check your internet connection.';
  return 'Something went wrong. Please try again.';
}

function enable(/** @type {boolean} */ on) {
  submit.disabled = !on;
  oauth.forEach((b) => (b.disabled = !on));
}

/* Coming back from Google / Facebook / an email link: wait for the code exchange. */
if (params.get('error_description')) showAlert(params.get('error_description'));
const { data } = await supabase.auth.getSession();
if (data.session) {
  location.replace(next);
} else {
  applyMode();
  enable(true);
}

$('[data-switch]').addEventListener('click', () => {
  mode = mode === 'signin' ? 'signup' : 'signin';
  showAlert(null);
  applyMode();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showAlert(null);
  const email = String(new FormData(form).get('email') ?? '').trim().toLowerCase();
  const password = String(new FormData(form).get('password') ?? '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return showAlert('Enter a valid email address.');
  if (password.length < (mode === 'signup' ? 8 : 1)) return showAlert(mode === 'signup' ? 'Use at least 8 characters for your password.' : 'Enter your password.');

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
    showNotice(`Almost there! We sent a confirmation link to ${email}. Open it on this device to finish signing up.`);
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
    const provider = /** @type {'google' | 'facebook'} */ (button.dataset.oauth);
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: `${LOGIN_URL}?next=${encodeURIComponent(next)}` } });
    if (error) {
      console.error('[reachflow] oauth', error);
      showAlert('Could not start sign-in. Please try again.');
      setBusy(button, false);
      button.querySelector('svg:not(.icon)')?.classList.remove('hidden');
      enable(true);
    }
  })
);

globalThis.addEventListener('pageshow', (event) => event.persisted && location.reload());
