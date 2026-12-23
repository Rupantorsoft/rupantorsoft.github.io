// @ts-check
/**
 * How the CMS reaches its data: the website's own Supabase session (/login/)
 * and the public.cms_* database functions, which check every permission.
 *
 * `npm run cms:dev` serves scripts/cms-dev/backend.js in place of this file,
 * so both must export the same names.
 */

import { supabase } from '../account/core.js';

export async function isSignedIn() {
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

/**
 * @param {string} name
 * @param {Record<string, unknown>} args
 */
export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data;
}

/** Sends the visitor to the login page, which returns them to this address. */
export function goToLogin() {
  location.replace(`/login/?next=${encodeURIComponent(location.pathname + location.search)}`);
}

export async function signOut() {
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  location.replace('/login/');
}

/** The Role Switcher exists only on the local server. */
export function mountDevTools(/** @type {HTMLElement} */ _slot) {}
