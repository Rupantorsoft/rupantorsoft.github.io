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

/** The access token, renewed when it has less than a minute left, or null when signed out. */
export async function accessToken() {
  const known = await current?.catch(() => null);
  if (!known || known.expires_at * 1000 < Date.now() + 60_000) current = load();
  return (await current)?.access_token ?? null;
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { accessToken });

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
