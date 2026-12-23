// @ts-check
/**
 * Local stand-in for assets/js/cms/backend.js, served only by `npm run cms:dev`.
 * Same exports, plus the Role Switcher. The local server still runs the real
 * permission checks for whichever sample user is picked.
 */

const KEY = 'cms-dev-user';
const ACCOUNTS = [
  ['super_admin', 'Super Admin · Nusrat'],
  ['editor', 'Editor · Tanvir'],
  ['author', 'Author · Mim'],
  ['client', 'Client / Partner · Arif'],
  ['client_two', 'Client / Partner · Farzana'],
  ['outsider', 'No CMS role · Sadia'],
  ['', 'Signed out'],
];

const current = () => sessionStorage.getItem(KEY) ?? 'super_admin';

/** @param {string} account */
function switchTo(account) {
  sessionStorage.setItem(KEY, account);
  location.reload();
}

export const isSignedIn = () => Promise.resolve(current() !== '');

/**
 * @param {string} name
 * @param {Record<string, unknown>} args
 */
export async function rpc(name, args) {
  const response = await fetch(`/__cms/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Cms-User': current() },
    body: JSON.stringify(args),
  });
  const payload = await response.json();
  if (!response.ok) throw payload;
  return payload;
}

/** There is no login page to go to here, so ask for a sample user instead. */
export function goToLogin() {
  switchTo('super_admin');
}

export function signOut() {
  switchTo('');
  return Promise.resolve();
}

/** @param {HTMLElement} slot */
export function mountDevTools(slot) {
  const label = document.createElement('label');
  label.className = 'cms-switcher';
  label.dataset.i18nSkip = '';
  label.innerHTML = '<span>Role Switcher <small>local only</small></span>';
  const select = document.createElement('select');
  select.className = 'cms-input';
  select.dataset.roleSwitcher = '';
  for (const [value, text] of ACCOUNTS) select.add(new Option(text, value, false, value === current()));
  select.addEventListener('change', () => switchTo(select.value));
  label.append(select);
  slot.append(label);
}
