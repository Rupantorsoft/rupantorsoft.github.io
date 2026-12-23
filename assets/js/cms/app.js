// @ts-check
/**
 * CMS dashboard shell (/admin/cms/): checks who is signed in, builds the menu from
 * their permissions and shows one screen at a time from the address (#/content).
 *
 * Hiding a menu item is only for clarity. The database functions refuse
 * anything the role does not allow, whatever this page shows.
 */

import { api } from './api.js';
import { goToLogin, isSignedIn, mountDevTools, signOut } from './backend.js';
import { t } from './text.js';
import { mountThemeToggle } from './theme.js';
import { confirmDialog, esc, icon, loading, roleBadge } from './ui.js';
import audit from './views/audit.js';
import content from './views/content.js';
import editor from './views/editor.js';
import media from './views/media.js';
import permissions from './views/permissions.js';
import portal from './views/portal.js';
import settings from './views/settings.js';
import users from './views/users.js';

/**
 * @typedef {{ me: import('./api.js').Me, settings: import('./api.js').Settings, has: (resource: string, action: string) => boolean,
 *   signal: AbortSignal, go: (hash: string) => void, reloadIdentity: () => Promise<void> }} Context
 * @typedef {{ render: () => void, isDirty?: () => boolean }} View
 * @typedef {(root: HTMLElement, ctx: Context, params: string[]) => Promise<View>} ViewFactory
 * @typedef {{ path: string, label: () => string, icon: string, needs: [string, string], view: ViewFactory }} Screen
 */

/** @type {Screen[]} The first one a role may open is its start page. */
const SCREENS = [
  { path: 'content', label: () => t('Content', 'কনটেন্ট'), icon: 'file-text', needs: ['content', 'staff'], view: (root, ctx, params) => (params.length ? editor : content)(root, ctx, params) },
  { path: 'media', label: () => t('Media and tags', 'মিডিয়া ও ট্যাগ'), icon: 'image', needs: ['media', 'read'], view: media },
  { path: 'portal', label: () => t('Client portal', 'ক্লায়েন্ট পোর্টাল'), icon: 'layers', needs: ['content', 'read'], view: portal },
  { path: 'users', label: () => t('Users', 'ইউজার'), icon: 'users', needs: ['users', 'read'], view: users },
  { path: 'permissions', label: () => t('Permissions', 'পারমিশন'), icon: 'table-properties', needs: ['users', 'read'], view: permissions },
  { path: 'audit', label: () => t('Audit log', 'অডিট লগ'), icon: 'scroll-text', needs: ['audit', 'read'], view: audit },
  { path: 'settings', label: () => t('Settings', 'সেটিংস'), icon: 'sliders-horizontal', needs: ['settings', 'update'], view: settings },
];

/** The rest of the admin, for super admins. The same list as in console/src/app/admin/nav.tsx, without the products: those depend on lists the CMS does not read. */
const ADMIN_LINKS = [
  { href: '/admin', label: () => t('Overview', 'ওভারভিউ'), icon: 'gauge' },
  { href: '/admin/organizations', label: () => t('Organizations', 'অর্গানাইজেশন'), icon: 'building-2' },
  { href: '/admin/users', label: () => t('Users and roles', 'ইউজার ও রোল'), icon: 'users' },
  { href: '/admin/entitlements', label: () => t('Software access', 'সফটওয়্যার অ্যাক্সেস'), icon: 'key-round' },
  { href: '/admin/audit', label: () => t('Audit log', 'অডিট লগ'), icon: 'scroll-text' },
];

const $ = (/** @type {string} */ selector) => /** @type {HTMLElement} */ (document.querySelector(selector));
const main = $('[data-main]');
const nav = $('[data-nav]');

/** @type {{ member: import('./api.js').Me, permissions: import('./api.js').Permission[], settings: import('./api.js').Settings }} */
let identity;
/** @type {View | null} */
let view = null;
/** The address on screen. Null until the first one, because an empty address must be routed too. @type {string | null} */
let currentHash = null;
let abort = new AbortController();

/** @param {string} resource @param {string} action */
function has(resource, action) {
  return identity.permissions.some((p) =>
    p.resource === resource && (action === 'staff' ? p.scope !== 'published' : p.action === action));
}

const screens = () => SCREENS.filter((s) => has(...s.needs));

function renderShell() {
  const active = currentHash?.split('/')[1];
  const isAdmin = identity.member.role === 'super_admin';
  nav.innerHTML = (isAdmin ? `<p class="cms-hint hidden px-3 pb-1 lg:block">${t('Website CMS', 'ওয়েবসাইট CMS')}</p>` : '') + screens().map((s) =>
    `<a class="cms-nav" href="#/${s.path}"${s.path === active ? ' aria-current="page"' : ''}>${icon(s.icon)}${s.label()}</a>`).join('');
  const admin = $('[data-admin-nav]');
  admin.hidden = !isAdmin;
  admin.innerHTML = `<p class="cms-hint hidden px-3 pb-1 lg:block">${t('Admin', 'অ্যাডমিন')}</p>${ADMIN_LINKS.map((l) =>
    `<a class="cms-nav" href="${l.href}">${icon(l.icon)}${l.label()}</a>`).join('')}`;
  $('[data-user]').innerHTML = `<span class="max-w-40 truncate text-sm font-medium text-cms-strong">${esc(identity.member.name)}</span>${roleBadge(identity.member.role)}`;
  renderLogout();
  document.title = `${SCREENS.find((s) => s.path === active)?.label() ?? 'CMS'} — Rupantorsoft CMS`;
}

function renderLogout() {
  const logout = $('[data-logout]');
  logout.innerHTML = icon('log-out');
  logout.title = t('Log out', 'লগআউট');
  logout.setAttribute('aria-label', logout.title);
}

/** @param {string} text @param {string} [action] */
function message(text, action = '') {
  main.innerHTML = `<div class="cms-panel mx-auto mt-10 max-w-lg p-8 text-center"><span class="icon-tile mb-4 h-12 w-12">${icon('lock', 'h-6 w-6')}</span><p class="leading-7">${esc(text)}</p>${action}</div>`;
}

const leaveDialog = () =>
  confirmDialog(t('Leave without saving?', 'সেভ না করেই যাবেন?'), t('Your changes to this item will be lost.', 'এই কনটেন্টে করা বদলগুলো মুছে যাবে।'), t('Leave', 'চলে যান'));

let routing = 0;
async function route() {
  if (location.hash === currentHash) return;
  if (view?.isDirty?.()) {
    const next = location.hash;
    history.replaceState(null, '', currentHash);
    if (!(await leaveDialog())) return;
    view = null;
    location.hash = next;
    return;
  }
  const [path, ...params] = location.hash.replace(/^#\//, '').split('/').filter(Boolean);
  const screen = screens().find((s) => s.path === path);
  if (!screen) {
    location.replace(`#/${screens()[0].path}`);
    return;
  }
  currentHash = location.hash;
  const turn = ++routing;
  abort.abort();
  abort = new AbortController();
  view = null;
  renderShell();
  // Each screen gets its own element, so a slow one cannot draw over the next.
  const root = document.createElement('div');
  root.innerHTML = loading();
  main.replaceChildren(root);
  scrollTo(0, 0);
  try {
    const made = await screen.view(root, {
      me: identity.member, settings: identity.settings, has, signal: abort.signal,
      go: (hash) => (location.hash = hash),
      reloadIdentity: async () => {
        const me = await api.me();
        if (me.member) identity = me;
      },
    }, params);
    if (turn === routing) view = made;
  } catch (error) {
    if (turn === routing) message(/** @type {Error} */ (error).message, `<p class="mt-5"><a class="cms-btn" href="#/${screens()[0].path}">${t('Back', 'ফিরে যান')}</a></p>`);
  }
}

async function start() {
  mountDevTools($('[data-dev]'));
  mountThemeToggle($('[data-theme-toggle]'));
  renderLogout();
  main.innerHTML = loading();
  try {
    if (!(await isSignedIn())) return goToLogin();
    const me = await api.me();
    if (!me.member) {
      const text = me.inactive
        ? t('Your CMS access has been turned off. Ask a Super Admin to turn it on again.', 'আপনার CMS অ্যাক্সেস বন্ধ করা হয়েছে। আবার চালু করতে Super Admin-কে বলুন।')
        : t('This account has no CMS role. Ask a Super Admin to invite the email you signed in with, and confirm that email.', 'এই অ্যাকাউন্টের কোনো CMS রোল নেই। যে ইমেইলে লগইন করেছেন সেটিতে আমন্ত্রণ দিতে Super Admin-কে বলুন, আর ইমেইলটি কনফার্ম করুন।');
      return message(text, `<p class="mt-5"><button type="button" class="cms-btn" data-switch>${t('Use another account', 'অন্য অ্যাকাউন্ট ব্যবহার করুন')}</button></p>`);
    }
    identity = me;
  } catch (error) {
    return message(/** @type {Error} */ (error).message);
  }
  addEventListener('hashchange', route);
  addEventListener('rs:langchange', () => {
    renderShell();
    view?.render();
  });
  addEventListener('beforeunload', (event) => {
    if (view?.isDirty?.()) event.preventDefault();
  });
  $('[data-signed-in]').classList.remove('hidden');
  await route();
}

$('[data-logout]').addEventListener('click', async () => {
  if (view?.isDirty?.() && !(await leaveDialog())) return;
  view = null;
  await signOut();
});
main.addEventListener('click', (event) => {
  if (/** @type {Element} */ (event.target).closest('[data-switch]')) void signOut();
});

await start();
