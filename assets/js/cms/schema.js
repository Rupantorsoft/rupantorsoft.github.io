// @ts-check
/**
 * What the CMS knows about: content types with their own fields, statuses,
 * visibility levels, roles and permission names. Labels are functions because
 * the language can change while the page is open.
 *
 * The database keeps the same field list in cms.clean_data; change both together.
 */

import { t } from './text.js';

/**
 * @typedef {{ key: string, label: () => string, kind: 'text' | 'textarea' | 'number' | 'url' | 'media' | 'checkbox' | 'select',
 *   hint?: () => string, options?: [string, () => string][] }} Field
 */

/** @type {[string, () => string][]} */
export const BILLING = [
  ['one_time', () => t('One time', 'একবার')],
  ['monthly', () => t('Per month', 'প্রতি মাসে')],
  ['yearly', () => t('Per year', 'প্রতি বছরে')],
  ['custom', () => t('Custom quote', 'আলোচনা সাপেক্ষে')],
];

/** @type {Record<import('./api.js').ContentType, { label: () => string, plural: () => string, icon: string, fields: Field[] }>} */
export const TYPES = {
  page: { label: () => t('Page', 'পেজ'), plural: () => t('Pages', 'পেজ'), icon: 'file-text', fields: [] },
  post: { label: () => t('Blog post', 'ব্লগ পোস্ট'), plural: () => t('Blog posts', 'ব্লগ পোস্ট'), icon: 'messages-square', fields: [] },
  case_study: {
    label: () => t('Case study', 'কেস স্টাডি'),
    plural: () => t('Case studies', 'কেস স্টাডি'),
    icon: 'lightbulb',
    fields: [
      { key: 'client', kind: 'text', label: () => t('Client', 'ক্লায়েন্ট') },
      { key: 'industry', kind: 'text', label: () => t('Industry', 'ইন্ডাস্ট্রি') },
      { key: 'services', kind: 'text', label: () => t('Services', 'সেবা') },
      { key: 'result', kind: 'text', label: () => t('Main result', 'মূল ফলাফল') },
      { key: 'live_url', kind: 'url', label: () => t('Live link', 'লাইভ লিংক') },
    ],
  },
  pricing: {
    label: () => t('Pricing tier', 'প্রাইসিং প্ল্যান'),
    plural: () => t('Pricing tiers', 'প্রাইসিং প্ল্যান'),
    icon: 'wallet',
    fields: [
      { key: 'price_usd', kind: 'number', label: () => t('Price in USD', 'দাম (USD)') },
      {
        key: 'price_bdt', kind: 'number', label: () => t('Price in BDT', 'দাম (BDT)'),
        hint: () => t('Leave empty to use the exchange rate from Settings.', 'খালি রাখলে সেটিংসের ডলার রেট দিয়ে হিসাব হবে।'),
      },
      { key: 'billing', kind: 'select', label: () => t('Billing', 'বিলিং'), options: BILLING },
      { key: 'sort_order', kind: 'number', label: () => t('Position', 'ক্রম') },
      { key: 'features', kind: 'textarea', label: () => t('Features, one per line', 'ফিচার, প্রতি লাইনে একটি') },
      { key: 'cta_label', kind: 'text', label: () => t('Button text', 'বাটনের লেখা') },
      { key: 'cta_url', kind: 'url', label: () => t('Button link', 'বাটনের লিংক') },
      { key: 'highlighted', kind: 'checkbox', label: () => t('Highlight this tier', 'এই প্ল্যানটি হাইলাইট করুন') },
    ],
  },
};

/** @type {Record<import('./api.js').Status, { label: () => string, tone: string }>} */
export const STATUSES = {
  draft: { label: () => t('Draft', 'ড্রাফট'), tone: 'text-cms-muted' },
  review: { label: () => t('In review', 'রিভিউতে'), tone: 'text-cms-warn' },
  published: { label: () => t('Published', 'পাবলিশড'), tone: 'text-cms-ok' },
};

/** @type {Record<import('./api.js').Visibility, { label: () => string, hint: () => string, icon: string }>} */
export const VISIBILITY = {
  public: { label: () => t('Public', 'সবার জন্য'), hint: () => t('Anyone can read it.', 'যে কেউ পড়তে পারবেন।'), icon: 'eye' },
  authenticated: {
    label: () => t('Authenticated', 'লগইন করা'), icon: 'lock',
    hint: () => t('Anyone signed in to a Rupantorsoft account.', 'Rupantorsoft অ্যাকাউন্টে লগইন করা যে কেউ।'),
  },
  client: {
    label: () => t('Client-only', 'শুধু ক্লায়েন্ট'), icon: 'shield-check',
    hint: () => t('Only the clients you choose, and your team.', 'শুধু আপনার বেছে নেওয়া ক্লায়েন্ট আর আপনার টিম।'),
  },
};

/** @type {Record<import('./api.js').Role, { label: () => string, hint: () => string }>} */
export const ROLES = {
  super_admin: { label: () => 'Super Admin', hint: () => t('Full control, including users and settings.', 'ইউজার ও সেটিংসসহ সবকিছুর নিয়ন্ত্রণ।') },
  editor: { label: () => 'Editor', hint: () => t('Edits, approves and publishes all content.', 'সব কনটেন্ট এডিট, অনুমোদন ও পাবলিশ করেন।') },
  author: { label: () => 'Author', hint: () => t('Writes drafts and sends them for review.', 'ড্রাফট লিখে রিভিউতে পাঠান।') },
  client: { label: () => 'Client / Partner', hint: () => t('Reads only the pages and previews assigned to them.', 'শুধু তাঁকে দেওয়া পেজ আর প্রিভিউ পড়েন।') },
};

/** @type {[string, () => string][]} */
export const RESOURCES = [
  ['content', () => t('Content', 'কনটেন্ট')],
  ['media', () => t('Media library', 'মিডিয়া লাইব্রেরি')],
  ['taxonomy', () => t('Categories and tags', 'ক্যাটাগরি ও ট্যাগ')],
  ['users', () => t('Users and roles', 'ইউজার ও রোল')],
  ['settings', () => t('Global settings', 'গ্লোবাল সেটিংস')],
  ['audit', () => t('Audit log', 'অডিট লগ')],
];

/** @type {[string, () => string][]} */
export const ACTIONS = [
  ['create', () => t('Create', 'তৈরি')],
  ['read', () => t('Read', 'দেখা')],
  ['update', () => t('Update', 'আপডেট')],
  ['delete', () => t('Delete', 'ডিলিট')],
  ['publish', () => t('Publish', 'পাবলিশ')],
];

/** What each audit log entry says, after the person's name. @type {Record<string, () => string>} */
export const AUDIT = {
  'content.create': () => t('created', 'তৈরি করেছেন'),
  'content.update': () => t('edited', 'এডিট করেছেন'),
  'content.submit': () => t('sent for review', 'রিভিউতে পাঠিয়েছেন'),
  'content.withdraw': () => t('moved back to draft', 'ড্রাফটে ফিরিয়েছেন'),
  'content.request_changes': () => t('asked for changes', 'বদলাতে বলেছেন'),
  'content.publish': () => t('approved and published', 'অনুমোদন ও পাবলিশ করেছেন'),
  'content.unpublish': () => t('unpublished', 'আনপাবলিশ করেছেন'),
  'content.rollback': () => t('rolled back', 'আগের ভার্সনে ফিরিয়েছেন'),
  'content.share_preview': () => t('shared a preview with clients', 'ক্লায়েন্টদের প্রিভিউ দিয়েছেন'),
  'content.unshare_preview': () => t('stopped sharing the preview', 'প্রিভিউ বন্ধ করেছেন'),
  'content.access': () => t('changed which clients can open', 'কোন ক্লায়েন্ট দেখবেন তা বদলেছেন'),
  'content.delete': () => t('deleted', 'ডিলিট করেছেন'),
  'content.restore': () => t('restored', 'ফিরিয়ে এনেছেন'),
  'media.create': () => t('added a file', 'ফাইল যোগ করেছেন'),
  'media.update': () => t('edited a file', 'ফাইল এডিট করেছেন'),
  'media.delete': () => t('deleted a file', 'ফাইল ডিলিট করেছেন'),
  'term.create': () => t('added a category or tag', 'ক্যাটাগরি বা ট্যাগ যোগ করেছেন'),
  'term.update': () => t('renamed a category or tag', 'ক্যাটাগরি বা ট্যাগের নাম বদলেছেন'),
  'term.delete': () => t('deleted a category or tag', 'ক্যাটাগরি বা ট্যাগ ডিলিট করেছেন'),
  'user.invite': () => t('invited', 'আমন্ত্রণ দিয়েছেন'),
  'user.join': () => t('joined the CMS', 'CMS-এ যোগ দিয়েছেন'),
  'user.role': () => t('changed the role of', 'রোল বদলেছেন'),
  'user.activate': () => t('activated', 'সক্রিয় করেছেন'),
  'user.deactivate': () => t('deactivated', 'নিষ্ক্রিয় করেছেন'),
  'settings.update': () => t('changed global settings', 'গ্লোবাল সেটিংস বদলেছেন'),
};
