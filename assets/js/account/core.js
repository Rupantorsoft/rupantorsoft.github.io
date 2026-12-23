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

const NEXT_KEY = 'rupantorsoft-next';

/**
 * Remembers ?next= while the visitor signs in, including the trip to Google and back.
 * Only our own CMS pages count, so a crafted login link cannot lead to another site.
 * @param {URLSearchParams} params
 */
export function rememberNext(params) {
  const next = params.get('next');
  try {
    if (next && /^\/(admin|content)\/(\?[^#]*)?$/.test(next)) sessionStorage.setItem(NEXT_KEY, next);
    // A plain visit to the login page forgets an old one; ?code= and ?error= are the way back from Google.
    else if (!params.has('code') && !params.has('error')) sessionStorage.removeItem(NEXT_KEY);
  } catch {
    /* storage blocked: the visitor lands on the dashboard */
  }
}

/** Where to go after signing in. */
export function afterLogin() {
  try {
    const next = sessionStorage.getItem(NEXT_KEY);
    sessionStorage.removeItem(NEXT_KEY);
    return next ?? ROUTES.dashboard;
  } catch {
    return ROUTES.dashboard;
  }
}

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
