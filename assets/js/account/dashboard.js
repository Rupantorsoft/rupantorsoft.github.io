// @ts-check
/**
 * Rupantorsoft dashboard (/dashboard/): pick a product and open it signed in.
 *
 * Each product keeps its own session, so opening one asks the account-open
 * Edge Function for a single-use login token and hands that to the product:
 * - BazarOS exchanges it on its server (/saas/bazaros/auth/callback).
 * - ReachFlow lives on this origin, so its session is started right here.
 * - Post Pilot takes a ready session in the URL fragment, as its login page does.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { $, ROUTES, setBusy, supabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './core.js';

const alertBox = $('[data-alert]');
const openButtons = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-open]'));
const logout = /** @type {HTMLButtonElement} */ ($('[data-logout]'));

/** Signed out in this browser only; products that are already open stay signed in. */
async function toLogin() {
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  location.replace(ROUTES.login);
}

/** @returns {Promise<string>} */
async function loginToken() {
  const { data, error } = await supabase.functions.invoke('account-open', { method: 'POST' });
  if (error) throw error;
  return data.token_hash;
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @returns {Promise<import('@supabase/supabase-js').Session>}
 */
async function startSession(client) {
  const { data, error } = await client.auth.verifyOtp({ type: 'email', token_hash: await loginToken() });
  if (error) throw error;
  if (!data.session) throw new Error('No session returned');
  return data.session;
}

/** Each opener signs the user in to one product and returns the address to go to. */
const OPENERS = {
  bazaros: async () => {
    const query = new URLSearchParams({ token_hash: await loginToken(), type: 'email', next: '/app' });
    return `/saas/bazaros/auth/callback?${query}`;
  },

  reachflow: async (/** @type {string} */ userId) => {
    const reachflow = await import('../reachflow/core.js');
    const current = await reachflow.getSession();
    if (current?.user.id !== userId) await startSession(reachflow.supabase);
    return reachflow.ROUTES.dashboard;
  },

  postpilot: async () => {
    // Kept in memory only: the Post Pilot app stores this session itself.
    const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const session = await startSession(client);
    const hash = new URLSearchParams({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_in: String(session.expires_in),
      token_type: 'bearer',
    });
    return `/postpilot/auth/callback#${hash}`;
  },
};

/** The product's own login page, offered when one-click open fails. */
const LOGIN_PAGES = {
  bazaros: '/saas/bazaros/login',
  reachflow: '/saas/reachflow/login/',
  postpilot: '/saas/postpilot/login/',
};

/** @param {boolean} on */
const enable = (on) => openButtons.forEach((button) => (button.disabled = !on));

const { data } = await supabase.auth.getSession();
const user = data.session?.user;
if (!user) {
  location.replace(ROUTES.login);
} else {
  const email = user.email ?? '';
  const name = user.user_metadata?.full_name || email.split('@')[0];
  $('[data-name]').textContent = name ? `, ${name}` : '';
  $('[data-email]').textContent = email;
  $('[data-loading]').classList.add('hidden');
  $('[data-view]').classList.remove('hidden');
  enable(true);
  logout.disabled = false;

  // Signed out in another tab, or the session could not be renewed.
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') location.replace(ROUTES.login);
  });

  logout.addEventListener('click', () => {
    logout.disabled = true;
    toLogin();
  });

  openButtons.forEach((button) =>
    button.addEventListener('click', async () => {
      const product = /** @type {keyof typeof OPENERS} */ (button.dataset.open);
      alertBox.classList.add('hidden');
      alertBox.classList.remove('flex');
      enable(false);
      setBusy(button, true);
      try {
        location.assign(await OPENERS[product](user.id));
      } catch (error) {
        console.error('[dashboard] open', product, error);
        if (/** @type {{ context?: Response }} */ (error).context?.status === 401) {
          toLogin();
          return;
        }
        /** @type {HTMLAnchorElement} */ ($('[data-alert-link]')).href = LOGIN_PAGES[product];
        alertBox.classList.remove('hidden');
        alertBox.classList.add('flex');
        setBusy(button, false);
        enable(true);
      }
    })
  );
}

/* The Back button can restore this page with its buttons still disabled. */
globalThis.addEventListener('pageshow', (event) => event.persisted && location.reload());
