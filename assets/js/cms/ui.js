// @ts-check
/** Small building blocks shared by every CMS screen. */

import { esc } from './markdown.js';
import { ROLES, STATUSES, VISIBILITY } from './schema.js';
import { t } from './text.js';

export { esc, safeUrl } from './markdown.js';

/** @param {string} name */
export const icon = (name, size = 'h-4 w-4') => `<svg class="icon ${size}" aria-hidden="true"><use href="/assets/img/icons.svg#i-${name}"/></svg>`;

/** @param {import('./api.js').Status} status */
export const statusBadge = (status) => `<span class="cms-badge ${STATUSES[status].tone}">${STATUSES[status].label()}</span>`;

/** @param {import('./api.js').Visibility} visibility */
export const visibilityLabel = (visibility) =>
  `<span class="inline-flex items-center gap-1.5 whitespace-nowrap">${icon(VISIBILITY[visibility].icon, 'h-3.5 w-3.5')}${VISIBILITY[visibility].label()}</span>`;

/** @param {import('./api.js').Role} role */
export const roleBadge = (role) =>
  `<span class="cms-badge ${{ super_admin: 'text-cms-info', editor: 'text-cms-accent', author: 'text-cms-ok', client: 'text-cms-warn' }[role]}">${ROLES[role].label()}</span>`;

/**
 * @param {[string, string][]} options value and label
 * @param {string} selected
 */
export const optionsHtml = (options, selected) =>
  options.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');

/**
 * @param {string} title
 * @param {string} text
 * @param {string} [actions]
 */
export const pageHeader = (title, text, actions = '') => `
  <div class="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div class="min-w-0"><h1 class="text-2xl font-bold sm:text-3xl">${esc(title)}</h1><p class="mt-1 max-w-2xl text-sm leading-6 text-cms-muted">${esc(text)}</p></div>
    ${actions}
  </div>`;

/** @param {string} text */
export const emptyState = (text) => `<p class="px-4 py-12 text-center text-sm text-cms-muted">${esc(text)}</p>`;

export const loading = () =>
  `<p class="flex items-center justify-center gap-2 py-20 text-sm text-cms-muted" role="status">${icon('loader', 'h-5 w-5 animate-spin')}${t('Loading…', 'লোড হচ্ছে…')}</p>`;

/**
 * @param {string} message
 * @param {'success' | 'error'} [tone]
 */
export function toast(message, tone = 'success') {
  let area = document.querySelector('[data-toasts]');
  if (!area) {
    area = document.createElement('div');
    area.setAttribute('data-toasts', '');
    area.setAttribute('role', 'status');
    area.className = 'pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-center gap-2';
    document.body.append(area);
  }
  const box = document.createElement('p');
  box.className = `rf-toast flex max-w-md items-start gap-2 rounded-xl border border-cms-line bg-cms-panel px-4 py-3 text-sm shadow-xl ${tone === 'error' ? 'text-cms-bad' : 'text-cms-ok'}`;
  box.innerHTML = `${icon(tone === 'error' ? 'circle-alert' : 'circle-check', 'mt-0.5 h-4 w-4')}<span>${esc(message)}</span>`;
  area.append(box);
  setTimeout(() => box.remove(), tone === 'error' ? 7000 : 3500);
}

/** @param {unknown} error */
export const toastError = (error) => toast(/** @type {Error} */ (error).message, 'error');

/**
 * Opens a dialog with a form. Resolves with the form's values, or null when it is closed.
 * When onSubmit throws, the message is shown and the dialog stays open.
 *
 * @param {{ title: string, body?: string, submit?: string, danger?: boolean, onSubmit?: (values: Record<string, string>) => Promise<unknown>, onOpen?: (dialog: HTMLDialogElement) => void }} options
 * @returns {Promise<Record<string, string> | null>}
 */
export function openDialog({ title, body = '', submit, danger, onSubmit, onOpen }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'cms-dialog';
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<form method="dialog">
    <h2 id="dialog-title" class="text-lg font-bold">${esc(title)}</h2>
    <div class="mt-3 space-y-4 text-sm leading-6">${body}</div>
    <p class="mt-4 hidden text-sm text-cms-bad" role="alert" data-error></p>
    <div class="mt-6 flex justify-end gap-2">
      <button type="button" class="cms-btn" data-close>${submit ? t('Cancel', 'বাতিল') : t('Close', 'বন্ধ করুন')}</button>
      ${submit ? `<button type="submit" class="${danger ? 'cms-btn-danger' : 'cms-btn-primary'}">${esc(submit)}</button>` : ''}
    </div>
  </form>`;
  document.body.append(dialog);
  const form = /** @type {HTMLFormElement} */ (dialog.querySelector('form'));
  return new Promise((resolve) => {
    /** @type {Record<string, string> | null} */
    let result = null;
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    dialog.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = /** @type {HTMLButtonElement | null} */ (form.querySelector('[type=submit]'));
      if (!button || button.disabled) return;
      const values = /** @type {Record<string, string>} */ (Object.fromEntries(new FormData(form)));
      button.disabled = true;
      try {
        await onSubmit?.(values);
        result = values;
        dialog.close();
      } catch (error) {
        const alert = /** @type {HTMLElement} */ (form.querySelector('[data-error]'));
        alert.textContent = /** @type {Error} */ (error).message;
        alert.classList.remove('hidden');
        button.disabled = false;
      }
    });
    dialog.showModal();
    onOpen?.(dialog);
  });
}

/**
 * Asks before a step. Resolves true when the person confirms.
 * @param {string} title
 * @param {string} text
 * @param {string} submit
 */
export const confirmDialog = async (title, text, submit, danger = true) =>
  Boolean(await openDialog({ title, body: `<p>${esc(text)}</p>`, submit, danger }));

/**
 * Runs a handler for clicks on [data-do="name"] inside root. While it runs the button is off, and errors become a message.
 * @param {HTMLElement} root
 * @param {Record<string, (el: HTMLElement) => unknown>} handlers
 * @param {AbortSignal} signal
 */
export function onAction(root, handlers, signal) {
  root.addEventListener('click', async (event) => {
    const el = /** @type {HTMLButtonElement | null} */ (/** @type {Element} */ (event.target).closest('[data-do]'));
    const handler = el && handlers[el.dataset.do ?? ''];
    if (!el || !handler || el.disabled) return;
    el.disabled = true;
    try {
      await handler(el);
    } catch (error) {
      toastError(error);
    } finally {
      el.disabled = false;
    }
  }, { signal });
}
