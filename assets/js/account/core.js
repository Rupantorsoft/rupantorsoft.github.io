// @ts-check
/**
 * Rupantorsoft account: the Supabase client shared by /login and /dashboard.
 *
 * All our products use the same Supabase accounts, but each keeps its own
 * session. This is the website's own one; /dashboard starts the others.
 * Only the publishable key lives here; never put a secret or service_role key
 * in this file.
 *
 * @typedef {import('@supabase/supabase-js').SupabaseClient} SupabaseClient
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';

export const ROUTES = { login: '/login/', dashboard: '/dashboard/' };

/** @type {SupabaseClient} */
export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // main.js looks for this key to show "ড্যাশবোর্ড" instead of "লগইন" in the navbar.
    storageKey: 'rupantorsoft-auth',
  },
});

/**
 * @param {string} selector
 * @returns {HTMLElement}
 */
export const $ = (selector) => /** @type {HTMLElement} */ (document.querySelector(selector));

/**
 * @param {HTMLButtonElement} button
 * @param {boolean} busy
 */
export function setBusy(button, busy) {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  button.querySelector('[data-spinner]')?.classList.toggle('hidden', !busy);
}
