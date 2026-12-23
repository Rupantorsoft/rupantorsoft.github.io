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
const comingSoon = (label) => () => Promise.reject(new Error(`${label} পেমেন্ট শীঘ্রই আসছে।`));

/** @type {TopupProvider[]} */
export const TOPUP_PROVIDERS = [
  {
    id: 'manual',
    label: 'সেন্ড মানি করে আমাদের মেসেজ দিন',
    hint: 'bKash / Nagad-এ সেন্ড মানি করুন। আমরা নিশ্চিত হলেই ব্যালেন্স যোগ হবে, সাধারণত এক ঘণ্টার মধ্যে।',
    available: true,
    start: (amountBdt, email) =>
      Promise.resolve({
        kind: 'instructions',
        html: `<p class="font-semibold text-white">${esc(formatBdt(amountBdt))} টপ-আপ</p>
          <ol class="mt-2 list-decimal space-y-1 pl-5">
            <li><a class="font-semibold text-brand-300 underline underline-offset-2" href="${FACEBOOK_MESSAGE_URL}" target="_blank" rel="noopener">Facebook-এ আমাদের মেসেজ দিয়ে</a> <span>bKash বা Nagad নম্বরটি জেনে নিন।</span></li>
            <li>সেই নম্বরে ${esc(formatBdt(amountBdt))} সেন্ড মানি করুন।</li>
            <li><span>একই চ্যাটে Transaction ID আর আপনার অ্যাকাউন্টের এই ইমেইলটি পাঠান:</span> <span class="font-semibold text-white">${esc(email)}</span></li>
            <li>পেমেন্ট নিশ্চিত হলেই এখানে আপনার ব্যালেন্স আপডেট হয়ে যাবে।</li>
          </ol>`,
      }),
  },
  { id: 'bkash', label: 'bKash', hint: 'ইনস্ট্যান্ট পেমেন্ট — শীঘ্রই আসছে', available: false, start: comingSoon('bKash') },
  { id: 'nagad', label: 'Nagad', hint: 'ইনস্ট্যান্ট পেমেন্ট — শীঘ্রই আসছে', available: false, start: comingSoon('Nagad') },
  { id: 'sslcommerz', label: 'কার্ড / মোবাইল ব্যাংকিং (SSLCommerz)', hint: 'শীঘ্রই আসছে', available: false, start: comingSoon('SSLCommerz') },
];
