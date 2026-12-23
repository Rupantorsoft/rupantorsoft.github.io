/**
 * CMS permissions and workflow, checked against the real migrations on an
 * in-memory Postgres. Every call goes through the API exactly as the browser's
 * does, so these tests cover what someone could do without the dashboard.
 *
 * Run: npm run test:cms
 */

import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { callRpc, createCmsDb } from '../../scripts/cms-dev/db.mjs';
import { seed, USERS } from '../../scripts/cms-dev/seed.mjs';

/** @type {import('@electric-sql/pglite').PGlite} */
let db;
before(async () => {
  db = await createCmsDb();
  await seed(db);
});

const ROLES = ['super_admin', 'editor', 'author', 'client'];
const as = (who, fn, args) => callRpc(db, who && USERS[who].id, fn, args);
const fails = (promise, key) => assert.rejects(promise, (error) => {
  assert.equal(error.message, key);
  return true;
});
const act = (who, item, action, note) => as(who, 'cms_content_action', { p_id: item.id, p_action: action, p_revision: item.revision, p_note: note ?? '' });
const save = (who, item, patch) => as(who, 'cms_content_save', { p_id: item.id, p_revision: item.revision, p_item: { ...item, ...patch } });
let n = 0;
const create = (who, patch = {}) => as(who, 'cms_content_save', { p_id: null, p_item: { type: 'post', slug: `test-${++n}`, title: `Test ${n}`, body: 'one', ...patch } });
const memberId = async (who) => (await db.query('select id from cms.members where email = $1', [USERS[who].email])).rows[0].id;
async function publish(item, who = 'editor') {
  return act('editor', await act(who, item, 'submit'), 'publish');
}

test('tables cannot be reached directly, only through the API', async () => {
  for (const role of ['anon', 'authenticated']) {
    for (const table of ['content', 'members', 'audit_log', 'settings', 'role_permissions']) {
      await assert.rejects(db.transaction(async (tx) => {
        await tx.exec(`set local role ${role}`);
        await tx.query(`select * from cms.${table}`);
      }), /permission denied for schema cms/);
    }
  }
});

test('visitors and accounts without a role get nothing but the reader', async () => {
  const { rows } = await db.query(`select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'cms\\_%' and has_function_privilege('anon', oid, 'execute') order by 1`);
  assert.deepEqual(rows.map((r) => r.proname), ['cms_read', 'cms_read_list']);
  assert.equal((await as('outsider', 'cms_me')).member, null);
  await fails(as('outsider', 'cms_content_list'), 'not_member');
  await fails(create('outsider'), 'not_member');
});

test('each role can call exactly what the matrix says', async () => {
  const random = '99999999-9999-4999-8999-999999999999';
  const draft = await create('editor');
  // 'ok' = allowed, or allowed but the target does not exist (the permission check comes first).
  const calls = {
    cms_content_list: [{}, ['super_admin', 'editor', 'author']],
    cms_library: [{}, ['super_admin', 'editor', 'author']],
    cms_media_save: [{ p_id: null, p_url: 'javascript:alert(1)', p_name: 'x' }, ['super_admin', 'editor']],
    cms_media_delete: [{ p_id: random }, ['super_admin', 'editor']],
    cms_term_save: [{ p_id: random, p_kind: 'tag', p_name: 'x' }, ['super_admin', 'editor']],
    cms_term_delete: [{ p_id: random }, ['super_admin', 'editor']],
    cms_users: [{}, ['super_admin']],
    cms_user_sessions: [{ p_id: random }, ['super_admin']],
    cms_user_invite: [{ p_email: 'bad', p_name: 'x', p_role: 'editor' }, ['super_admin']],
    cms_user_update: [{ p_id: random, p_role: 'super_admin' }, ['super_admin']],
    cms_settings_save: [{ p_settings: {} }, ['super_admin']],
    cms_audit: [{}, ['super_admin']],
    cms_client_pages: [{ p_member: random }, ['super_admin']],
    cms_content_save: [{ p_id: null, p_item: {} }, ['super_admin', 'editor', 'author']],
  };
  for (const [fn, [args, allowed]] of Object.entries(calls)) {
    for (const role of ROLES) {
      const result = await as(role, fn, args).then(() => 'ok', (e) => e.message);
      assert.equal(result !== 'forbidden', allowed.includes(role), `${role} ${fn}: ${result}`);
    }
  }
  await fails(as('client', 'cms_content_get', { p_id: draft.id }), 'forbidden');
});

test('author: drafts and submits, edits only own drafts, never publishes', async () => {
  const mine = await create('author');
  const other = await create('editor');
  await fails(as('author', 'cms_content_get', { p_id: other.id }), 'not_found');
  await fails(save('author', other, { title: 'hacked' }), 'not_found');
  const list = await as('author', 'cms_content_list');
  assert.ok(list.length && list.every((c) => c.author === USERS.author.name));

  for (const action of ['publish', 'unpublish', 'request_changes', 'share_preview', 'delete']) await fails(act('author', mine, action, 'x'), 'forbidden');
  const sent = await act('author', mine, 'submit');
  assert.equal(sent.status, 'review');
  await fails(save('author', sent, { title: 'changed in review' }), 'wrong_status');
  await fails(as('author', 'cms_rollback', { p_id: sent.id, p_version: 1, p_revision: sent.revision }), 'wrong_status');
  const back = await act('author', sent, 'withdraw');
  const live = await publish(back, 'author');
  assert.equal(live.author, USERS.author.name, 'attribution survives approval');
  await fails(save('author', live, { title: 'changed when live' }), 'wrong_status');

  // The payload cannot smuggle in protected fields.
  const sneaky = await create('author', { status: 'published', live_version: 1, author_id: await memberId('editor'), preview_shared: true });
  assert.deepEqual([sneaky.status, sneaky.live_version, sneaky.author, sneaky.preview_shared], ['draft', null, USERS.author.name, false]);
});

test('workflow: publish needs a review, and visitors keep the live version during edits', async () => {
  let item = await create('editor');
  await fails(act('editor', item, 'publish'), 'wrong_status');
  item = await act('editor', item, 'submit');
  await fails(act('editor', item, 'request_changes'), 'note_required');
  item = await act('editor', item, 'request_changes', 'Add a source');
  assert.deepEqual([item.status, item.review_note], ['draft', 'Add a source']);
  item = await publish(item);
  const read = () => as(null, 'cms_read', { p_type: 'post', p_slug: item.slug });
  assert.equal((await read()).item.body, 'one');

  await fails(save('editor', item, { slug: 'moved' }), 'slug_locked');
  item = await save('editor', item, { body: 'two', visibility: 'client' });
  assert.equal(item.status, 'draft');
  assert.equal((await read()).item.body, 'one', 'an unapproved edit is not public');
  item = await publish(item);
  assert.deepEqual(await read(), { gate: 'login' }, 'approved visibility applies');
  item = await act('editor', item, 'unpublish');
  assert.deepEqual(await read(), { gate: 'not_found' });
});

test('two people saving at once: the second is told, not overwritten', async () => {
  const item = await create('editor');
  await save('super_admin', item, { body: 'first' });
  await fails(save('editor', item, { body: 'second' }), 'conflict');
  await fails(act('editor', item, 'submit'), 'conflict');
});

test('rollback: approved versions go straight back live, others become drafts', async () => {
  let item = await publish(await create('editor'));
  item = await publish(await save('editor', item, { body: 'two' }));
  const body = async () => (await as(null, 'cms_read', { p_type: 'post', p_slug: item.slug })).item.body;
  assert.equal(await body(), 'two');
  const versions = await as('editor', 'cms_versions', { p_id: item.id });
  assert.deepEqual(versions.map((v) => [v.version_no, v.kind, v.approved, v.live]),
    [[4, 'publish', true, true], [3, 'save', false, false], [2, 'publish', true, false], [1, 'save', false, false]]);

  item = await as('editor', 'cms_rollback', { p_id: item.id, p_version: 2, p_revision: item.revision });
  assert.equal(item.status, 'published');
  assert.equal(await body(), 'one');
  item = await as('editor', 'cms_rollback', { p_id: item.id, p_version: 3, p_revision: item.revision });
  assert.equal(item.status, 'draft');
  assert.equal(item.body, 'two');
  assert.equal(await body(), 'one', 'an unapproved version waits for review');
});

test('gated content and staging previews', async () => {
  const read = (who, slug, type = 'page', preview = false) => as(who, 'cms_read', { p_type: type, p_slug: slug, p_preview: preview });
  assert.deepEqual(await read(null, 'client-handbook'), { gate: 'login' });
  assert.deepEqual(await read('outsider', 'client-handbook'), { gate: 'client' });
  assert.ok((await read('client', 'client-handbook')).item);
  assert.deepEqual(await read(null, 'tong-er-adda', 'case_study'), { gate: 'login' });
  assert.ok((await read('outsider', 'tong-er-adda', 'case_study')).item);

  assert.ok((await read('client', 'post-pilot', 'case_study', true)).item, 'shared preview');
  assert.deepEqual(await read('outsider', 'post-pilot', 'case_study', true), { gate: 'not_found' });
  assert.deepEqual(await read('client', 'care-plan', 'pricing', true), { gate: 'not_found' }, 'draft that was not shared');
  assert.deepEqual(await read('author', 'care-plan', 'pricing', true), { gate: 'not_found' }, 'someone else’s draft');

  const seen = async (who) => (await as(who, 'cms_read_list')).map((i) => i.visibility + (i.preview ? ' preview' : ''));
  assert.deepEqual([...new Set(await seen(null))], ['public']);
  assert.deepEqual([...new Set(await seen('outsider'))].sort(), ['authenticated', 'public']);
  assert.deepEqual([...new Set(await seen('client'))].sort(), ['authenticated', 'client', 'client preview', 'public']);

  const settings = { publishing_enabled: true, client_access_enabled: false, usd_to_bdt: 125 };
  await as('super_admin', 'cms_settings_save', { p_settings: settings });
  assert.deepEqual(await read('client', 'client-handbook'), { gate: 'client' });
  assert.ok((await read('author', 'client-handbook')).item, 'staff keep access');
  await as('super_admin', 'cms_settings_save', { p_settings: { ...settings, client_access_enabled: true } });
});

test('per-client access: a client opens only what is assigned to them', async () => {
  const read = (who, slug, type = 'page', preview = false) => as(who, 'cms_read', { p_type: type, p_slug: slug, p_preview: preview });
  const slugs = async (who) => (await as(who, 'cms_read_list')).filter((i) => i.visibility === 'client').map((i) => i.slug).sort();
  assert.deepEqual(await slugs('client'), ['client-handbook', 'post-pilot', 'project-dashboard']);
  assert.deepEqual(await slugs('client_two'), ['client-handbook', 'project-dashboard-booking']);
  assert.deepEqual(await read('client', 'project-dashboard-booking'), { gate: 'client' });
  assert.deepEqual(await read('client_two', 'post-pilot', 'case_study', true), { gate: 'not_found' }, 'a shared preview needs the assignment too');
  assert.ok((await read('author', 'project-dashboard-booking')).item, 'staff are not limited');

  const item = await publish(await create('editor', { type: 'page', visibility: 'client' }));
  const [one, two] = [await memberId('client'), await memberId('client_two')];
  const assign = (who, members) => as(who, 'cms_client_access_save', { p_id: item.id, p_members: members });
  assert.deepEqual(await read('client', item.slug), { gate: 'client' }, 'nobody until assigned');
  await fails(assign('author', [one]), 'not_found');
  await fails(assign('client', [one]), 'forbidden');
  await fails(as('client', 'cms_client_access', { p_id: item.id }), 'forbidden');
  const own = await create('author');
  await fails(as('author', 'cms_client_access_save', { p_id: own.id, p_members: [one] }), 'forbidden');
  await fails(as('author', 'cms_client_access', { p_id: own.id }), 'forbidden');
  await fails(assign('editor', [await memberId('author')]), 'invalid_field');
  await fails(assign('editor', null), 'invalid_field');

  await assign('editor', [one]);
  assert.ok((await read('client', item.slug)).item);
  assert.deepEqual(await read('client_two', item.slug), { gate: 'client' });
  await assign('editor', [two]);
  assert.deepEqual(await read('client', item.slug), { gate: 'client' }, 'removal applies at once');
  const [entry] = await as('super_admin', 'cms_audit', { p_group: 'content' });
  assert.deepEqual([entry.action, entry.details], ['content.access', { added: USERS.client_two.name, removed: USERS.client.name }]);
  assert.deepEqual((await as('editor', 'cms_client_access', { p_id: item.id })).map((c) => [c.name, c.assigned]), [[USERS.client.name, false], [USERS.client_two.name, true]]);
  assert.ok((await as('super_admin', 'cms_client_pages', { p_member: two })).some((p) => p.id === item.id));
});

test('pricing: BDT falls back to the exchange rate, and values are checked', async () => {
  const price = async (slug) => (await as(null, 'cms_read', { p_type: 'pricing', p_slug: slug })).item.data.price_bdt;
  assert.equal(await price('starter'), 35000);
  assert.equal(await price('mvp-launch'), 250000);
  await fails(create('editor', { type: 'pricing', data: { price_usd: -1 } }), 'invalid_price');
  await fails(create('editor', { type: 'pricing', data: { price_usd: '10' } }), 'invalid_price');
  for (const url of ['javascript:alert(1)', '//evil.example', '/\\evil.example', 'http://plain.example']) {
    await fails(create('editor', { data: { cover_url: url } }), 'invalid_url');
  }
  assert.deepEqual((await create('editor', { data: { unknown: 'x', cover_url: '/a.png' } })).data, { cover_url: '/a.png' });
  await fails(create('editor', { slug: 'what-is-an-mvp' }), 'slug_taken');
});

test('publishing can be paused, and only a Super Admin deletes and restores', async () => {
  const settings = { publishing_enabled: false, client_access_enabled: true, usd_to_bdt: 125 };
  let item = await act('editor', await create('editor'), 'submit');
  await as('super_admin', 'cms_settings_save', { p_settings: settings });
  await fails(act('editor', item, 'publish'), 'publishing_paused');
  await as('super_admin', 'cms_settings_save', { p_settings: { ...settings, publishing_enabled: true } });
  item = await act('editor', item, 'publish');
  await fails(act('editor', item, 'delete'), 'forbidden');
  item = await act('super_admin', item, 'delete');
  assert.deepEqual(await as(null, 'cms_read', { p_type: 'post', p_slug: item.slug }), { gate: 'not_found' });
  await fails(as('editor', 'cms_content_get', { p_id: item.id }), 'not_found');
  item = await act('super_admin', item, 'restore');
  assert.deepEqual([item.status, item.live_version], ['draft', null]);
});

test('users: invitations need a confirmed email, changes apply at once, nobody edits themselves', async () => {
  const id = '00000000-0000-4000-8000-0000000000aa';
  await db.query(`insert into auth.users (id, email) values ($1, 'New.Writer@example.com')`, [id]);
  assert.equal((await callRpc(db, id, 'cms_me')).member, null, 'unconfirmed email');
  await db.query('update auth.users set email_confirmed_at = now() where id = $1', [id]);
  assert.equal((await callRpc(db, id, 'cms_me')).member.role, 'author');

  const self = await memberId('super_admin');
  await fails(as('super_admin', 'cms_user_update', { p_id: self, p_role: 'client' }), 'own_account');
  await fails(as('super_admin', 'cms_user_update', { p_id: self, p_active: false }), 'own_account');
  await fails(as('super_admin', 'cms_user_invite', { p_email: 'EDITOR@example.com', p_name: 'x', p_role: 'editor' }), 'member_exists');

  const editor = await memberId('editor');
  await as('super_admin', 'cms_user_update', { p_id: editor, p_active: false });
  await fails(as('editor', 'cms_content_list'), 'not_member');
  assert.equal((await as('editor', 'cms_me')).inactive, true);
  await as('super_admin', 'cms_user_update', { p_id: editor, p_active: true, p_role: 'author' });
  await fails(as('editor', 'cms_media_delete', { p_id: id }), 'forbidden');
  await as('super_admin', 'cms_user_update', { p_id: editor, p_role: 'editor' });

  const { members } = await as('super_admin', 'cms_users');
  assert.equal(members.find((m) => m.id === self).sessions, 2);
  assert.equal((await as('super_admin', 'cms_user_sessions', { p_id: self }))[0].ip, '203.0.113.10');
});

test('media in use cannot be deleted; deleting a term clears it from content', async () => {
  const { media, terms } = await as('editor', 'cms_library');
  const find = (name) => media.find((m) => m.name === name).id;
  await fails(as('editor', 'cms_media_delete', { p_id: find('Tong-er Adda: monsoon') }), 'media_in_use');
  await as('editor', 'cms_media_delete', { p_id: find('Tong-er Adda: Sylhet') });
  const term = terms.find((t) => t.name === 'MVP').id;
  const item = await create('editor', { term_ids: [term, 'not-a-term'] });
  assert.deepEqual(item.term_ids, [term]);
  await as('editor', 'cms_term_delete', { p_id: term });
  assert.deepEqual((await as('editor', 'cms_content_get', { p_id: item.id })).term_ids, []);
});

test('audit log: who, what, which and when; filterable; cannot be rewritten', async () => {
  const item = await publish(await create('author'), 'author');
  const [last] = await as('super_admin', 'cms_audit', { p_group: 'content' });
  assert.deepEqual([last.actor_name, last.actor_role, last.action, last.label], [USERS.editor.name, 'editor', 'content.publish', item.title]);
  assert.ok(Date.now() - Date.parse(last.at) < 60_000);
  const users = await as('super_admin', 'cms_audit', { p_group: 'user', p_search: 'farhan' });
  assert.ok(users.length && users.every((e) => e.action.startsWith('user.')));
  const page1 = await as('super_admin', 'cms_audit');
  const page2 = await as('super_admin', 'cms_audit', { p_before: page1.at(-1).id });
  assert.equal(page1.length, 50);
  assert.ok(page2[0].id < page1.at(-1).id);
  for (const sql of [`update cms.audit_log set label = 'x'`, 'delete from cms.audit_log', 'truncate cms.audit_log']) {
    await assert.rejects(db.exec(sql), /audit_append_only/);
  }
});
