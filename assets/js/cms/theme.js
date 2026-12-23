// @ts-check
/**
 * Dark / light toggle for the CMS pages. Dark is the default, like the rest of
 * the site. Each page sets the saved theme in <head>, before anything is drawn.
 */

import { t } from './text.js';
import { icon } from './ui.js';

const KEY = 'rs-theme';
const isLight = () => document.documentElement.dataset.theme === 'light';

/** @param {HTMLElement} button */
export function mountThemeToggle(button) {
  const render = () => {
    const label = isLight() ? t('Switch to dark mode', 'ডার্ক মোড চালু করুন') : t('Switch to light mode', 'লাইট মোড চালু করুন');
    button.innerHTML = icon(isLight() ? 'moon' : 'sun');
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  button.addEventListener('click', () => {
    const next = isLight() ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* storage blocked: the choice lasts for this page only */
    }
    render();
  });
  render();
}
