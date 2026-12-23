// @ts-check
/**
 * Typed calls to the CMS database functions
 * (supabase/migrations/20261223000300_cms_api.sql).
 *
 * @typedef {'super_admin' | 'editor' | 'author' | 'client'} Role
 * @typedef {'page' | 'post' | 'case_study' | 'pricing'} ContentType
 * @typedef {'draft' | 'review' | 'published'} Status
 * @typedef {'public' | 'authenticated' | 'client'} Visibility
 * @typedef {'submit' | 'withdraw' | 'request_changes' | 'publish' | 'unpublish' | 'share_preview' | 'unshare_preview' | 'delete' | 'restore'} WorkflowAction
 * @typedef {Record<WorkflowAction | 'edit' | 'rollback', boolean>} Can
 * @typedef {Record<string, string | number | boolean>} ContentData
 *
 * @typedef {{ id: string, type: ContentType, slug: string, title: string, status: Status, visibility: Visibility, review_note: string,
 *   preview_shared: boolean, live_version: number | null, published_at: string | null, updated_at: string, deleted_at: string | null,
 *   author: string, author_id: string, updated_by: string, revision: number, can: Can }} ContentRow
 * @typedef {ContentRow & { excerpt: string, body: string, data: ContentData, term_ids: string[] }} Content
 * @typedef {{ type: ContentType, slug: string, title: string, excerpt: string, body: string, visibility: Visibility, data: ContentData, term_ids: string[] }} ContentInput
 * @typedef {{ version_no: number, kind: 'save' | 'publish' | 'rollback', approved: boolean, live: boolean, title: string, excerpt: string, body: string,
 *   visibility: Visibility, created_by: string, created_at: string }} Version
 * @typedef {{ id: string, url: string, name: string, alt: string }} Media
 * @typedef {{ id: string, kind: 'category' | 'tag', name: string, uses: number }} Term
 * @typedef {{ media: Media[], terms: Term[] }} Library
 * @typedef {{ resource: string, action: string, scope: 'any' | 'own' | 'published' }} Permission
 * @typedef {{ publishing_enabled: boolean, client_access_enabled: boolean, usd_to_bdt: number }} Settings
 * @typedef {{ id: string, name: string, email: string, role: Role }} Me
 * @typedef {{ member: Me, permissions: Permission[], settings: Settings } | { member: null, inactive: boolean }} Identity
 * @typedef {{ id: string, email: string, name: string, role: Role, status: 'invited' | 'active' | 'inactive', last_seen_at: string | null,
 *   created_at: string, invited_by: string | null, sessions: number }} Member
 * @typedef {{ members: Member[], matrix: (Permission & { role: Role })[] }} Directory
 * @typedef {{ user_agent: string | null, ip: string | null, created_at: string, last_active_at: string }} MemberSession
 * @typedef {{ id: string, name: string, email: string, status: Member['status'], assigned: boolean }} ClientAccess
 * @typedef {{ id: string, type: ContentType, title: string, status: Status, live: boolean, preview_shared: boolean }} ClientPage
 * @typedef {{ id: number, at: string, actor_name: string, actor_role: Role, action: string, entity: string, label: string, details: Record<string, unknown> }} AuditEntry
 * @typedef {{ type: ContentType, slug: string, title: string, excerpt: string, visibility: Visibility, data: ContentData, preview: boolean, date: string }} ReaderRow
 * @typedef {ReaderRow & { body: string, author: string, terms: string[] }} ReaderItem
 */

import * as backend from './backend.js';
import { t } from './text.js';

/** @type {Record<string, () => string>} */
const MESSAGES = {
  forbidden: () => t('Your role does not allow this.', 'আপনার রোলে এই কাজের অনুমতি নেই।'),
  not_member: () => t('Your CMS access has ended. Reload the page.', 'আপনার CMS অ্যাক্সেস আর নেই। পেজটি রিলোড করুন।'),
  not_found: () => t('This item no longer exists, or you cannot open it.', 'এটি আর নেই, অথবা আপনার দেখার অনুমতি নেই।'),
  conflict: () => t('Someone changed this after you opened it. Copy your edits, then reload.', 'আপনি খোলার পর অন্য কেউ এটি বদলেছেন। আপনার লেখা কপি করে পেজটি রিলোড করুন।'),
  wrong_status: () => t('This step is not possible in the current status.', 'বর্তমান অবস্থায় এই ধাপটি সম্ভব নয়।'),
  note_required: () => t('Write what needs to change.', 'কী বদলাতে হবে লিখুন।'),
  publishing_paused: () => t('Publishing is paused in Settings.', 'সেটিংসে পাবলিশ করা বন্ধ রাখা আছে।'),
  invalid_title: () => t('Enter a title of up to 200 characters.', '২০০ অক্ষরের মধ্যে একটি শিরোনাম লিখুন।'),
  invalid_slug: () => t('The address may only use a–z, 0–9 and single hyphens.', 'ঠিকানায় শুধু a–z, 0–9 আর হাইফেন দেওয়া যাবে।'),
  slug_taken: () => t('Another item of this type already uses this address.', 'এই ধরনের আরেকটি কনটেন্টে এই ঠিকানা আছে।'),
  slug_locked: () => t('The address cannot change after the first publish, so links keep working.', 'প্রথমবার পাবলিশের পর ঠিকানা বদলানো যায় না, যাতে লিংক ঠিক থাকে।'),
  too_long: () => t('The text is too long.', 'লেখাটি অনেক বড়।'),
  invalid_price: () => t('Enter a price of 0 or more.', '০ বা তার বেশি দাম লিখুন।'),
  invalid_url: () => t('Use a site path such as /assets/… or an https:// link.', '/assets/… এর মতো পাথ অথবা https:// লিংক দিন।'),
  invalid_field: () => t('One of the fields has a wrong value.', 'একটি ঘরের তথ্য ঠিক নেই।'),
  invalid_name: () => t('Enter a shorter, non-empty name.', 'ছোট একটি নাম লিখুন, খালি রাখা যাবে না।'),
  invalid_email: () => t('Enter a valid email address.', 'সঠিক ইমেইল ঠিকানা লিখুন।'),
  member_exists: () => t('Someone with this email is already in the list.', 'এই ইমেইলের কেউ আগে থেকেই তালিকায় আছেন।'),
  own_account: () => t('You cannot change your own role or access.', 'নিজের রোল বা অ্যাক্সেস নিজে বদলানো যায় না।'),
  media_exists: () => t('This file is already in the library.', 'এই ফাইলটি আগে থেকেই লাইব্রেরিতে আছে।'),
  media_in_use: () => t('This file is used in content. Remove it there first.', 'ফাইলটি কনটেন্টে ব্যবহার হচ্ছে। আগে সেখান থেকে সরান।'),
  term_exists: () => t('This name already exists.', 'এই নামটি আগে থেকেই আছে।'),
  not_installed: () => t('The CMS database is not fully set up yet. Run all the CMS migrations in Supabase.', 'CMS ডাটাবেস এখনো পুরোপুরি চালু হয়নি। Supabase-এ CMS-এর সব মাইগ্রেশন চালান।'),
};

export class ApiError extends Error {
  /** @param {string} key */
  constructor(key) {
    super(MESSAGES[key]?.() ?? t('Something went wrong. Check your connection and try again.', 'কিছু একটা সমস্যা হয়েছে। ইন্টারনেট দেখে আবার চেষ্টা করুন।'));
    this.key = key;
  }
}

/**
 * @template T
 * @param {string} name
 * @param {Record<string, unknown>} [args]
 * @returns {Promise<T>}
 */
async function call(name, args = {}) {
  try {
    return await backend.rpc(name, args);
  } catch (error) {
    const { code, message } = /** @type {{ code?: string, message?: string }} */ (error ?? {});
    const key = code === 'PGRST202' ? 'not_installed' : message ?? '';
    if (!MESSAGES[key]) console.error('[cms]', name, error);
    throw new ApiError(key);
  }
}

export const api = {
  /** @returns {Promise<Identity>} */
  me: () => call('cms_me'),
  /** @returns {Promise<ContentRow[]>} */
  contentList: () => call('cms_content_list'),
  /** @returns {Promise<Content>} */
  contentGet: (/** @type {string} */ id) => call('cms_content_get', { p_id: id }),
  /** @returns {Promise<Content>} */
  contentSave: (/** @type {string | null} */ id, /** @type {ContentInput} */ item, /** @type {number | null} */ revision) =>
    call('cms_content_save', { p_id: id, p_item: item, p_revision: revision }),
  /** @returns {Promise<Content>} */
  contentAction: (/** @type {ContentRow} */ item, /** @type {WorkflowAction} */ action, note = '') =>
    call('cms_content_action', { p_id: item.id, p_action: action, p_revision: item.revision, p_note: note }),
  /** @returns {Promise<Version[]>} */
  versions: (/** @type {string} */ id) => call('cms_versions', { p_id: id }),
  /** @returns {Promise<Content>} */
  rollback: (/** @type {ContentRow} */ item, /** @type {number} */ version) =>
    call('cms_rollback', { p_id: item.id, p_version: version, p_revision: item.revision }),
  /** @returns {Promise<ClientAccess[]>} */
  clientAccess: (/** @type {string} */ id) => call('cms_client_access', { p_id: id }),
  /** @returns {Promise<void>} */
  clientAccessSave: (/** @type {string} */ id, /** @type {string[]} */ members) => call('cms_client_access_save', { p_id: id, p_members: members }),
  /** @returns {Promise<ClientPage[]>} */
  clientPages: (/** @type {string} */ member) => call('cms_client_pages', { p_member: member }),
  /** @returns {Promise<Library>} */
  library: () => call('cms_library'),
  /** @returns {Promise<void>} */
  mediaSave: (/** @type {string | null} */ id, /** @type {string} */ url, /** @type {string} */ name, /** @type {string} */ alt) =>
    call('cms_media_save', { p_id: id, p_url: url, p_name: name, p_alt: alt }),
  /** @returns {Promise<void>} */
  mediaDelete: (/** @type {string} */ id) => call('cms_media_delete', { p_id: id }),
  /** @returns {Promise<void>} */
  termSave: (/** @type {string | null} */ id, /** @type {string} */ kind, /** @type {string} */ name) =>
    call('cms_term_save', { p_id: id, p_kind: kind, p_name: name }),
  /** @returns {Promise<void>} */
  termDelete: (/** @type {string} */ id) => call('cms_term_delete', { p_id: id }),
  /** @returns {Promise<Directory>} */
  users: () => call('cms_users'),
  /** @returns {Promise<MemberSession[]>} */
  userSessions: (/** @type {string} */ id) => call('cms_user_sessions', { p_id: id }),
  /** @returns {Promise<void>} */
  userInvite: (/** @type {string} */ email, /** @type {string} */ name, /** @type {string} */ role) =>
    call('cms_user_invite', { p_email: email, p_name: name, p_role: role }),
  /** @returns {Promise<void>} */
  userUpdate: (/** @type {string} */ id, /** @type {{ role?: string, active?: boolean }} */ change) =>
    call('cms_user_update', { p_id: id, p_role: change.role ?? null, p_active: change.active ?? null }),
  /** @returns {Promise<void>} */
  settingsSave: (/** @type {Settings} */ settings) => call('cms_settings_save', { p_settings: settings }),
  /** @returns {Promise<AuditEntry[]>} */
  audit: (/** @type {{ before?: number, group?: string, search?: string }} */ q) =>
    call('cms_audit', { p_before: q.before ?? null, p_group: q.group || null, p_search: q.search || null }),
  /** @returns {Promise<ReaderRow[]>} */
  readList: () => call('cms_read_list'),
  /** @returns {Promise<{ item: ReaderItem } | { gate: 'login' | 'client' | 'not_found' }>} */
  read: (/** @type {string} */ type, /** @type {string} */ slug, /** @type {boolean} */ preview) =>
    call('cms_read', { p_type: type, p_slug: slug, p_preview: preview }),
};
