// @ts-check
/**
 * How the CMS reaches its data: the shared login (assets/js/session.js) and
 * the public.cms_* database functions, which check every permission.
 *
 * `npm run cms:dev` serves scripts/cms-dev/backend.js in place of this file,
 * so both must export the same names.
 */

import { accessToken, supabase } from '../session.js';

export { goToLogin, signOut } from '../session.js';

export async function isSignedIn() {
  return Boolean(await accessToken());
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

/** The Role Switcher exists only on the local server. */
export function mountDevTools(/** @type {HTMLElement} */ _slot) {}
