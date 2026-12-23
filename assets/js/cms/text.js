// @ts-check
/**
 * The CMS writes both languages side by side, t('English', 'বাংলা'), and follows
 * the site's language toggle (assets/js/i18n.js). Its pages carry data-i18n-skip,
 * so the site dictionary never touches what people write in the CMS.
 */

const i18n = () => /** @type {{ rsI18n?: { lang: string } }} */ (/** @type {unknown} */ (globalThis)).rsI18n;
export const isBangla = () => i18n()?.lang === 'bn';

/**
 * @param {string} en
 * @param {string} bn
 */
export const t = (en, bn) => (isBangla() ? bn : en);

const locale = () => (isBangla() ? 'bn-BD' : 'en-GB');

/** @param {string | null | undefined} iso */
export const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

/** @param {string | null | undefined} iso */
export const formatDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

/** @param {number} n */
export const formatNumber = (n) => n.toLocaleString(isBangla() ? 'bn-BD' : 'en-US');

/**
 * @param {number} amount
 * @param {'usd' | 'bdt'} currency
 */
export const formatPrice = (amount, currency) =>
  currency === 'usd' ? `$${amount.toLocaleString('en-US')}` : `৳${amount.toLocaleString(isBangla() ? 'bn-BD' : 'en-IN')}`;
