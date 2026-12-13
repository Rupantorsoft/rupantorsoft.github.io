// @ts-check
/**
 * Wallet top-up providers.
 *
 * Each payment method implements TopupProvider. To add a gateway (bKash,
 * Nagad, SSLCommerz), implement `start()` so it calls a server endpoint that
 * creates the payment and returns a redirect URL; the gateway's callback
 * (an Edge Function) verifies the payment and calls reachflow_credit_wallet
 * with type 'topup' and the gateway's transaction ID as the reference, which
 * makes double callbacks harmless.
 *
 * @typedef {{ kind: 'redirect'; url: string } | { kind: 'instructions'; html: string }} TopupResult
 * @typedef {{
 *   id: string;
 *   label: string;
 *   hint: string;
 *   available: boolean;
 *   start: (amountBdt: number, email: string) => Promise<TopupResult>;
 * }} TopupProvider
 */

import { esc, formatBdt } from './core.js';

const FACEBOOK_MESSAGE_URL = 'https://m.me/RupantorSoft';

/** @param {string} label */
const comingSoon = (label) => () => Promise.reject(new Error(`${label} payments are coming soon.`));

/** @type {TopupProvider[]} */
export const TOPUP_PROVIDERS = [
  {
    id: 'manual',
    label: 'Send money & message us',
    hint: 'bKash / Nagad send money. Credited after we confirm, usually within an hour.',
    available: true,
    start: (amountBdt, email) =>
      Promise.resolve({
        kind: 'instructions',
        html: `<p class="font-semibold text-white">Top up ${esc(formatBdt(amountBdt))}</p>
          <ol class="mt-2 list-decimal space-y-1 pl-5">
            <li>Send ${esc(formatBdt(amountBdt))} with bKash or Nagad (Send Money).</li>
            <li><a class="font-semibold text-brand-300 underline underline-offset-2" href="${FACEBOOK_MESSAGE_URL}" target="_blank" rel="noopener">Message us on Facebook</a> with the Transaction ID and your account email <span class="font-semibold text-white">${esc(email)}</span>.</li>
            <li>Your balance updates here as soon as we confirm the payment.</li>
          </ol>`,
      }),
  },
  { id: 'bkash', label: 'bKash', hint: 'Instant checkout — coming soon', available: false, start: comingSoon('bKash') },
  { id: 'nagad', label: 'Nagad', hint: 'Instant checkout — coming soon', available: false, start: comingSoon('Nagad') },
  { id: 'sslcommerz', label: 'Card / mobile banking (SSLCommerz)', hint: 'Coming soon', available: false, start: comingSoon('SSLCommerz') },
];
