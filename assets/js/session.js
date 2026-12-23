// @ts-check
/**
 * The shared login (/auth) for page scripts. The session itself is an HttpOnly cookie that no script can
 * read; /auth/token gives this page a short-lived access token, which is kept in memory only.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';

/** @type {Promise<{ access_token: string, expires_at: number } | null> | null} */
let current = null;

async function load() {
  const response = await fetch('/auth/token', { cache: 'no-store' });
  if (response.status === 401) return null;
  // Not the same as signed out: going to the login page would come straight back here.
  if (!response.ok) throw new Error(`Could not check the login (${response.status})`);
  return response.json();
}

/**
 * The access token, renewed when it has less than a minute left, or null when signed out.
 * @param {boolean} [fresh] Ask again even if the known token is still good.
 */
export async function accessToken(fresh = false) {
  const asked = current;
  const known = await asked?.catch(() => null);
  const good = known && known.expires_at * 1000 > Date.now() + 60_000;
  // Calls made at the same moment share one request.
  if ((fresh || !good) && current === asked) current = load();
  return (await current)?.access_token ?? null;
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { accessToken: () => accessToken() });

/**
 * Who a token belongs to. For showing only: the database checks the token itself.
 * @param {string} token
 */
export function userFrom(token) {
  const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))));
  return {
    id: /** @type {string} */ (claims.sub),
    email: /** @type {string | undefined} */ (claims.email),
    user_metadata: /** @type {Record<string, unknown>} */ (claims.user_metadata ?? {}),
  };
}

/**
 * Follows a logout, or a login as someone else, that happened in another tab: this page checks again
 * whenever it comes back into view.
 * @param {string} userId
 */
export function watchSession(userId) {
  const check = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const token = await accessToken(true);
      if (!token) goToLogin();
      else if (userFrom(token).id !== userId) location.reload();
    } catch { /* offline: the next request says so */ }
  };
  document.addEventListener('visibilitychange', check);
  globalThis.addEventListener('pageshow', (event) => event.persisted && check());
}

/** Goes to the login page, which returns to this address. */
export function goToLogin() {
  location.replace(`/auth/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`);
}

/** Logs this browser out of the shared login. A form, because the answer is a redirect to the login page. */
export function signOut() {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = '/auth/logout';
  document.body.append(form);
  form.submit();
}
