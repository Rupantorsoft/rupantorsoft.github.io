// @ts-check
/** Global settings (Super Admin). */

import { api } from '../api.js';
import { t } from '../text.js';
import { esc, onAction, pageHeader, toast } from '../ui.js';

/** @type {import('../app.js').ViewFactory} */
export default function settingsView(root, ctx) {
  const form = { ...ctx.settings, usd_to_bdt: Number(ctx.settings.usd_to_bdt) };
  let saved = JSON.stringify(form);
  const isDirty = () => JSON.stringify(form) !== saved;

  const toggle = (/** @type {'publishing_enabled' | 'client_access_enabled'} */ key, /** @type {string} */ title, /** @type {string} */ text) => `
    <div class="flex items-start justify-between gap-6 border-b border-cms-line py-5 first:pt-0"><div><p class="font-semibold text-cms-strong" id="s-${key}">${title}</p><p class="mt-1 text-sm leading-6 text-cms-muted">${text}</p></div>
    <button type="button" role="switch" class="rf-switch mt-1 border border-cms-line" aria-checked="${form[key]}" aria-labelledby="s-${key}" data-do="toggle" data-key="${key}"></button></div>`;

  function render() {
    root.innerHTML = `${pageHeader(t('Settings', 'সেটিংস'), t('These apply to everyone.', 'এগুলো সবার জন্য কার্যকর।'))}
      <div class="cms-panel max-w-2xl p-6">
        ${toggle('publishing_enabled', t('Allow publishing', 'পাবলিশ করা চালু'), t('Turn off to freeze the live content. Writing and review go on, and unpublishing still works.', 'বন্ধ করলে লাইভ কনটেন্ট যেমন আছে তেমন থাকবে। লেখা, রিভিউ আর আনপাবলিশ চলবে।'))}
        ${toggle('client_access_enabled', t('Client access', 'ক্লায়েন্ট অ্যাক্সেস'), t('Turn off to close client-only pages and previews for every client / partner. Your team keeps access.', 'বন্ধ করলে সব ক্লায়েন্ট / পার্টনারের জন্য ক্লায়েন্ট পেজ ও প্রিভিউ বন্ধ থাকবে। আপনার টিম দেখতে পারবে।'))}
        <div class="py-5"><label class="font-semibold text-cms-strong" for="s-rate">${t('Exchange rate: 1 USD in BDT', 'ডলার রেট: ১ USD = কত টাকা')}</label><p class="mt-1 text-sm leading-6 text-cms-muted">${t('Used for pricing tiers that have no BDT price of their own.', 'যেসব প্রাইসিং প্ল্যানে আলাদা টাকার দাম নেই, সেগুলোতে ব্যবহার হয়।')}</p><input id="s-rate" class="cms-input mt-3 w-40" type="number" min="0.01" step="0.01" value="${esc(form.usd_to_bdt)}"></div>
        <button type="button" class="cms-btn-primary" data-do="save">${t('Save settings', 'সেটিংস সেভ করুন')}</button>
      </div>`;
  }

  root.addEventListener('input', (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    if (el.id === 's-rate') form.usd_to_bdt = Number(el.value);
  }, { signal: ctx.signal });
  onAction(root, {
    toggle: (el) => {
      const key = /** @type {'publishing_enabled' | 'client_access_enabled'} */ (el.dataset.key);
      form[key] = !form[key];
      el.setAttribute('aria-checked', String(form[key]));
    },
    save: async () => {
      await api.settingsSave(form);
      saved = JSON.stringify(form);
      await ctx.reloadIdentity();
      toast(t('Settings saved.', 'সেটিংস সেভ হয়েছে।'));
    },
  }, ctx.signal);

  render();
  return Promise.resolve({ render, isDirty });
}
