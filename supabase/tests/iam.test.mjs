/**
 * Shared identity (iam): applies the ReachFlow, CMS and BazarOS migrations and
 * a stand-in for Post Pilot's tables (its migrations live in another
 * repository), fills them with existing customers and admins, then runs the
 * iam migration. Checks that nobody loses access and nobody gains any.
 *
 * Run: npm run test:iam
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const ROOT = join(import.meta.dirname, '..', '..');
const read = (...path) => readFileSync(join(ROOT, ...path), 'utf8');
const files = (...dir) => readdirSync(join(ROOT, ...dir)).filter((f) => f.endsWith('.sql')).sort();
const IAM = '20261224000000_iam_schema.sql';
const HOOK = '20261224000100_iam_access_token_hook.sql';
const CONSOLE = '20261225000000_iam_console.sql';
const CONSOLE_FIX = '20261225000100_iam_console_update_where.sql';
const ADMIN = '20261226000000_iam_admin.sql';
const ADMIN_FIX = '20261226000100_iam_admin_grant_fix.sql';
const PP_ADMIN = '20261227000000_postpilot_admin_tools.sql';
const CLOSED = '20261228000000_app_closed.sql';
const BZ_OFF = '20261229000000_bazaros_app_off.sql';
const PP_OFF = '20261230000000_postpilot_app_off.sql';

const PEOPLE = ['boss', 'owner', 'coowner', 'cashier', 'gone', 'poster', 'approver', 'wallet', 'idle', 'bzadmin', 'rfadmin', 'ppadmin', 'editor', 'reader'];
const id = Object.fromEntries(PEOPLE.map((p, i) => [p, `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`]));
const SHOP1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const SHOP2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const WS = 'bbbbbbbb-0000-4000-8000-000000000001';
const EMPTY_WS = 'bbbbbbbb-0000-4000-8000-000000000002';

/** The products as they are before the migration. */
async function products() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(read('bazaros/supabase/tests/supabase_shim.sql'));
  await db.exec(`alter table auth.users add column if not exists phone text, add column if not exists last_sign_in_at timestamptz, add column if not exists deleted_at timestamptz;`);
  for (const f of files('supabase/migrations')) if (f < IAM && !f.includes('_cron')) await db.exec(read('supabase/migrations', f));
  for (const f of files('bazaros/supabase/migrations')) await db.exec(read('bazaros/supabase/migrations', f));
  await db.exec(`
    create type public.workspace_role as enum ('owner', 'editor', 'approver');
    create table public.workspaces (id uuid primary key default gen_random_uuid(), name text not null,
      owner_id uuid not null references auth.users (id) on delete cascade, created_at timestamptz not null default now());
    create table public.workspace_members (workspace_id uuid references public.workspaces (id) on delete cascade,
      user_id uuid references auth.users (id) on delete cascade, role public.workspace_role not null, primary key (workspace_id, user_id));
    create table public.social_accounts (workspace_id uuid references public.workspaces (id) on delete cascade);
    create table public.posts (workspace_id uuid references public.workspaces (id) on delete cascade);
    create table public.ai_usage_events (workspace_id uuid references public.workspaces (id) on delete cascade);
    create table public.platform_admins (user_id uuid primary key references auth.users (id) on delete cascade);
  `);
  for (const p of PEOPLE) {
    await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data, created_at) values ($1, $2, now(), $3, now())`,
      [id[p], `${p}@example.com`, { full_name: p }]);
  }
  // Two shops with one owner; the second also has a co-owner. A former cashier is inactive.
  await db.query(`insert into public.businesses (id, name, business_type, created_by, created_at) values
    ($1, 'Rahim Store', 'retail', $3, now() - interval '2 days'), ($2, 'দ্বিতীয় দোকান', 'retail', $3, now())`, [SHOP1, SHOP2, id.owner]);
  await db.query(`insert into public.business_members (business_id, user_id, role, is_active) values
    ($1, $3, 'owner', true), ($2, $3, 'owner', true), ($2, $4, 'owner', true),
    ($1, $5, 'cashier', true), ($2, $5, 'manager', true), ($1, $6, 'cashier', false)`,
  [SHOP1, SHOP2, id.owner, id.coowner, id.cashier, id.gone]);
  await db.query(`insert into public.subscriptions (business_id, plan, status, trial_ends_at, current_period_end) values
    ($1, 'growth', 'active', null, now() + interval '9 days'), ($2, 'pro', 'active', null, now() - interval '1 day')`, [SHOP1, SHOP2]);
  // One used Post Pilot workspace, one empty one.
  await db.query(`insert into public.workspaces (id, name, owner_id) values ($1, 'Poster', $3), ($2, 'Idle', $4)`, [WS, EMPTY_WS, id.poster, id.idle]);
  await db.query(`insert into public.workspace_members values ($1, $3, 'owner'), ($1, $4, 'approver'), ($2, $5, 'owner')`, [WS, EMPTY_WS, id.poster, id.approver, id.idle]);
  await db.query(`insert into public.posts values ($1)`, [WS]);
  // The shop owner uses ReachFlow too.
  for (const who of ['wallet', 'owner']) await db.query(`select public.reachflow_credit_wallet($1, 500, 'topup', gen_random_uuid())`, [id[who]]);
  await db.query(`insert into app_private.platform_admins (user_id) values ($1), ($2)`, [id.bzadmin, id.boss]);
  await db.query(`insert into public.reachflow_admins (user_id) values ($1)`, [id.rfadmin]);
  await db.query(`insert into public.platform_admins (user_id) values ($1)`, [id.ppadmin]);
  await db.query(`insert into cms.members (user_id, email, name, role, status) values
    ($1, 'boss@example.com', 'Boss', 'super_admin', 'active'), ($2, 'editor@example.com', 'Ed', 'editor', 'active'),
    ($3, 'reader@example.com', 'Reader', 'client', 'active'), (null, 'later@example.com', 'Later', 'super_admin', 'invited')`,
  [id.boss, id.editor, id.reader]);
  return db;
}
const migrate = (db) => db.exec(read('supabase/migrations', IAM));
const rows = async (db, sql, params) => (await db.query(sql, params)).rows;
const roles = async (db, who) => (await rows(db, `select o.name, r.app_slug, r.app_role, m.org_role from iam.member_app_roles r
  join iam.organizations o on o.id = r.org_id join iam.organization_members m using (org_id, user_id)
  where r.user_id = $1 order by 1, 2`, [id[who]])).map((r) => `${r.name}: ${r.app_slug} ${r.app_role} (${r.org_role})`);

test('customers keep every product they use, one organization each', async () => {
  const db = await products();
  await migrate(db);
  assert.deepEqual(await roles(db, 'owner'), ['Rahim Store: bazaros owner (owner)', 'Rahim Store: reachflow owner (owner)']);
  assert.deepEqual(await roles(db, 'cashier'), ['Rahim Store: bazaros manager (member)'], 'highest role over both shops');
  assert.deepEqual(await roles(db, 'coowner'), ['Rahim Store: bazaros owner (member)'], 'no say over the other shop');
  assert.deepEqual(await roles(db, 'poster'), ['Poster: postpilot owner (owner)']);
  assert.deepEqual(await roles(db, 'approver'), ['Poster: postpilot approver (member)']);
  assert.deepEqual(await roles(db, 'wallet'), ['wallet: reachflow owner (owner)']);
  assert.deepEqual(await roles(db, 'gone'), [], 'an inactive member gets nothing');
  assert.deepEqual(await roles(db, 'idle'), [], 'an empty workspace is not use');

  const orgs = await rows(db, `select name, slug, plan from iam.organizations order by name`);
  assert.deepEqual(orgs.map((o) => [o.name, o.plan]), [['Poster', 'free'], ['Rahim Store', 'growth'], ['wallet', 'free']], 'an expired plan does not count');
  assert.match(orgs[1].slug, /^rahim-store-[0-9a-f]{8}$/);
  const shops = await rows(db, `select count(distinct org_id)::int as orgs, count(org_id)::int as shops from public.businesses`);
  assert.deepEqual(shops, [{ orgs: 1, shops: 2 }]);
  assert.equal((await rows(db, `select 1 from iam.users`)).length, PEOPLE.length);
});

test('admins keep exactly the panels they have', async () => {
  const db = await products();
  await migrate(db);
  assert.deepEqual(await rows(db, `select email from iam.users where is_super_admin`), [{ email: 'boss@example.com' }]);
  const staff = await rows(db, `select u.email, s.module, s.role from iam.staff_roles s join iam.users u on u.id = s.user_id order by 1, 2`);
  assert.deepEqual(staff.map((s) => `${s.email.split('@')[0]} ${s.module} ${s.role}`),
    ['boss bazaros admin', 'boss cms super_admin', 'bzadmin bazaros admin', 'editor cms editor', 'ppadmin postpilot admin', 'rfadmin reachflow admin']);
});

test('running it again changes nothing, then follows what the products change', async () => {
  const db = await products();
  await migrate(db);
  const dump = () => rows(db, `select (select jsonb_agg(o order by o.id) from iam.organizations o) as o, (select jsonb_agg(m order by m.org_id, m.user_id) from iam.organization_members m) as m,
    (select jsonb_agg(r order by r.org_id, r.user_id, r.app_slug) from iam.member_app_roles r) as r, (select jsonb_agg(u order by u.id) from iam.users u) as u`);
  const before = await dump();
  await db.query(`select iam.sync()`);
  assert.deepEqual(await dump(), before);

  await db.query(`update public.business_members set is_active = false where user_id = $1`, [id.cashier]);
  await db.query(`delete from public.reachflow_admins`);
  await db.query(`update cms.members set status = 'inactive' where user_id = $1`, [id.boss]);
  await db.query(`insert into public.posts values ($1)`, [EMPTY_WS]);
  await db.query(`select iam.sync()`);
  assert.deepEqual(await roles(db, 'cashier'), []);
  assert.equal((await rows(db, `select 1 from iam.organization_members where user_id = $1`, [id.cashier])).length, 0);
  assert.equal((await rows(db, `select 1 from iam.staff_roles where module = 'reachflow'`)).length, 0);
  assert.equal((await rows(db, `select 1 from iam.users where is_super_admin`)).length, 0);
  assert.deepEqual(await roles(db, 'idle'), ['Idle: postpilot owner (owner)']);
});

test('stops and leaves nothing behind when someone would lose access', async () => {
  const db = await products();
  await db.exec(`alter table public.business_members disable trigger user;`);
  await db.query(`update public.business_members set is_active = false where business_id = $1 and role = 'owner'`, [SHOP1]);
  await assert.rejects(migrate(db), /nothing was changed: shop member without access/);
  await db.exec('rollback');
  assert.deepEqual(await rows(db, `select to_regnamespace('iam')::text as iam`), [{ iam: null }]);
  assert.equal((await rows(db, `select 1 from information_schema.columns where table_name = 'businesses' and column_name = 'org_id'`)).length, 0);
});

test('signed-in people cannot reach it, and the audit log is append-only', async () => {
  const db = await products();
  await migrate(db);
  for (const role of ['anon', 'authenticated']) {
    for (const sql of ['select * from iam.users', 'select iam.sync()', `insert into iam.staff_roles values ('${id.idle}', 'cms', 'editor')`]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query(sql), /permission denied/, `${role}: ${sql}`);
      await db.exec('reset role');
    }
  }
  // A shop owner can edit their shop's name, but not move the shop to another organization.
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id.owner}', false);`);
  await assert.rejects(db.query(`update public.businesses set org_id = null`), /permission denied/);
  await db.exec('reset role');

  await db.query(`insert into iam.audit_logs (actor_id, action) values ($1, 'test')`, [id.boss]);
  for (const sql of [`update iam.audit_logs set action = 'x'`, 'delete from iam.audit_logs', 'truncate iam.audit_logs']) {
    await assert.rejects(db.query(sql), /append-only/);
  }
});

test('deleting an account still works', async () => {
  const db = await products();
  await migrate(db);
  await db.query(`delete from auth.users where id = $1`, [id.wallet]);
  await db.query(`select iam.sync()`);
  assert.equal((await rows(db, `select 1 from iam.organizations where name = 'wallet'`)).length, 0);
});

test('the report runs before the migration and lists the same people', async () => {
  const db = await products();
  const report = await rows(db, read('supabase/reports/iam_access_report.sql'));
  const section = (n) => report.filter((r) => r.section.startsWith(n)).map((r) => r.email?.split('@')[0]);
  assert.deepEqual(section('1'), ['boss']);
  assert.deepEqual(section('2'), ['boss', 'bzadmin', 'editor', 'ppadmin', 'rfadmin']);
  assert.deepEqual(section('3'), ['later', 'coowner']);
  assert.deepEqual(section('4'), ['owner', 'poster', 'wallet']);
  await migrate(db);
  assert.equal((await rows(db, `select 1 from iam.organizations`)).length, 3);
});

test('login token: organization, role and apps, and still a token when the hook fails', async () => {
  const db = await products();
  await db.exec('create role supabase_auth_admin nologin noinherit; grant supabase_auth_admin to current_user;');
  await migrate(db);
  await db.exec(read('supabase/migrations', HOOK));
  const token = async (who) => {
    const event = { user_id: id[who] ?? who, authentication_method: 'password', claims: { sub: id[who] ?? who, role: 'authenticated', email: 'x@example.com' } };
    await db.exec('set role supabase_auth_admin');
    try {
      return (await rows(db, 'select iam.access_token_hook($1) as e', [event]))[0].e.claims;
    } finally {
      await db.exec('reset role');
    }
  };
  const org = (await rows(db, `select id from iam.organizations where name = 'Rahim Store'`))[0].id;
  assert.deepEqual(await token('owner'), { sub: id.owner, role: 'authenticated', email: 'x@example.com', org_id: org,
    global_role: 'user', app_entitlements: { bazaros: 'owner', reachflow: 'owner' } });
  assert.deepEqual((await token('cashier')).app_entitlements, { bazaros: 'manager' });
  assert.equal((await token('boss')).global_role, 'super_admin');
  assert.equal((await token('rfadmin')).global_role, 'staff');
  const nobody = await token('99999999-0000-4000-8000-000000000000');
  assert.deepEqual([nobody.org_id, nobody.global_role, nobody.app_entitlements], [null, 'user', {}], 'an account made after the last sync');

  await db.query(`update iam.app_entitlements set is_active = false where app_slug = 'bazaros'`);
  assert.deepEqual((await token('owner')).app_entitlements, { reachflow: 'owner' });

  const plain = { role: 'authenticated', email: 'x@example.com' };
  assert.deepEqual(await token('not-a-uuid'), { sub: 'not-a-uuid', ...plain });
  await db.exec('alter table iam.staff_roles rename to staff_roles_gone');
  assert.deepEqual(await token('owner'), { sub: id.owner, ...plain });

  await db.exec('set role authenticated');
  await assert.rejects(db.query(`select iam.access_token_hook('{}')`), /permission denied/);
});

/** Supabase's API refuses an UPDATE or DELETE without WHERE, also inside functions. PGlite doesn't, so read them. */
async function noBareWrites(db) {
  const functions = await rows(db, `select p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'iam' or (n.nspname = 'public' and p.proname ~ '^(console|admin|postpilot_admin)_')`);
  assert.ok(functions.length > 5);
  for (const { proname, prosrc } of functions) {
    const statements = prosrc.replace(/--.*$/gm, '').split(';').map((s) => s.trim());
    const unsafe = statements.filter((s) => /(^|\b(begin|then|else)\s+)(update|delete from)\b/i.test(s) && !/\bwhere\b/i.test(s));
    assert.deepEqual(unsafe, [], `${proname} has an UPDATE or DELETE without WHERE`);
  }
}

test('console: each person sees their own organization and apps, only owners see the people', async () => {
  const db = await products();
  await migrate(db);
  await db.exec(read('supabase/migrations', CONSOLE));
  await db.exec(read('supabase/migrations', CONSOLE_FIX));

  await noBareWrites(db);

  const overview = async (who) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id[who] ?? ''}', false);`);
    try {
      return (await rows(db, 'select public.console_overview() as o'))[0].o;
    } finally {
      await db.exec('reset role');
    }
  };
  const owner = await overview('owner');
  assert.deepEqual(owner.org, { name: 'Rahim Store', role: 'owner' });
  assert.deepEqual(owner.apps, ['bazaros', 'reachflow']);
  assert.deepEqual(owner.people.map((p) => [p.email.split('@')[0], p.org_role, p.apps]).sort(),
    [['cashier', 'member', { bazaros: 'manager' }], ['coowner', 'member', { bazaros: 'owner' }], ['owner', 'owner', { bazaros: 'owner', reachflow: 'owner' }]]);
  assert.deepEqual((await overview('cashier')).people, [], 'a member does not see the others');
  assert.deepEqual(await overview('idle'), { org: null, apps: [], apps_off: [], people: [] });

  // A new customer appears after the next sync, which runs at most once a minute.
  await db.query(`insert into public.posts values ($1)`, [EMPTY_WS]);
  assert.equal((await overview('idle')).org, null);
  await db.exec(`update iam.sync_runs set last_run = now() - interval '2 minutes'`);
  assert.deepEqual((await overview('idle')).apps, ['postpilot']);

  // Apps of every organization count, and one that was turned off is named as such.
  await db.query(`insert into public.business_members (business_id, user_id, role) values ($1, $2, 'cashier')`, [SHOP1, id.wallet]);
  await db.exec(`update iam.sync_runs set last_run = '-infinity'`);
  const wallet = await overview('wallet');
  assert.deepEqual([wallet.org.name, wallet.apps], ['wallet', ['bazaros', 'reachflow']]);
  await db.query(`update iam.app_entitlements set is_active = false where app_slug = 'reachflow'`);
  assert.deepEqual([(await overview('wallet')).apps, (await overview('wallet')).apps_off], [['bazaros'], ['reachflow']]);

  // A failing sync does not stop the page.
  await db.exec(`create or replace function iam.sync() returns jsonb language plpgsql as $f$ begin raise exception 'broken'; end $f$;
    update iam.sync_runs set last_run = '-infinity'`);
  assert.deepEqual((await overview('owner')).apps, ['bazaros']);

  await assert.rejects(overview('nobody'), /not_authorized/);
  await db.exec('set role anon');
  await assert.rejects(db.query('select public.console_overview()'), /permission denied/);
  await db.exec('reset role; set role authenticated');
  await assert.rejects(db.query('select * from iam.sync_runs'), /permission denied/);
});

test('admin: only super admins get in, and every change is applied and logged', async () => {
  const db = await products();
  await db.exec(`create table public.audit_log (id bigint generated always as identity primary key, workspace_id uuid, actor_id uuid,
    action text not null, target_id text, details jsonb not null default '{}', created_at timestamptz not null default now());
    -- Post Pilot's own function of the same name, for its server only.
    create function public.admin_overview(since timestamptz) returns integer language sql as 'select 1';
    revoke all on function public.admin_overview(timestamptz) from public, anon, authenticated;`);
  await migrate(db);
  for (const file of [CONSOLE, CONSOLE_FIX, ADMIN, ADMIN_FIX]) await db.exec(read('supabase/migrations', file));
  await noBareWrites(db);
  /** Calls the function as this person, the way the API does. */
  const as = async (who, call, params = []) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id[who] ?? ''}', false);`);
    try {
      return (await rows(db, `select public.${call} as r`, params))[0].r;
    } finally {
      await db.exec('reset role');
    }
  };

  assert.deepEqual(await as('boss', 'admin_me()'), { cms: 'super_admin', bazaros: 'admin' });
  assert.deepEqual(await as('rfadmin', 'admin_me()'), { reachflow: 'admin' });
  assert.deepEqual(await as('reader', 'admin_me()'), {}, 'a CMS client is not staff');
  const CALLS = ['admin_overview()', 'admin_organizations()', `admin_organization('${SHOP1}')`, `admin_set_entitlement('${SHOP1}', 'bazaros', false)`,
    'admin_users()', `admin_set_staff('${id.editor}', 'bazaros', true)`, 'admin_audit()'];
  for (const who of ['nobody', 'owner', 'editor', 'bzadmin']) {
    for (const call of CALLS) await assert.rejects(as(who, call), /not_authorized/, `${who} ${call}`);
  }
  await db.exec('set role anon');
  for (const call of ['admin_me()', ...CALLS]) await assert.rejects(db.query(`select public.${call}`), /permission denied/);
  await db.exec('reset role; set role authenticated');
  await assert.rejects(db.query('select iam.require_super_admin()'), /permission denied/);
  await assert.rejects(db.query('select public.admin_overview(now())'), /permission denied/);
  await db.exec('reset role');

  const overview = await as('boss', 'admin_overview()');
  assert.equal(overview.users, PEOPLE.length);
  assert.equal(overview.sync_error, null);
  assert.equal(overview.apps.bazaros, 1);

  const list = await as('boss', `admin_organizations('RAHIM')`);
  assert.deepEqual([list.total, list.rows[0].name, list.rows[0].owner_email, list.rows[0].members], [1, 'Rahim Store', 'owner@example.com', 3]);
  assert.equal((await as('boss', `admin_organizations('%')`)).total, 0, 'the search is literal');
  const org = list.rows[0].id;
  const detail = await as('boss', 'admin_organization($1)', [org]);
  assert.deepEqual(detail.shops.map((s) => [s.name, s.plan]), [['Rahim Store', 'growth'], ['দ্বিতীয় দোকান', 'pro']]);
  assert.equal(detail.people[0].org_role, 'owner');
  assert.equal(await as('boss', `admin_organization('${id.boss}')`), null);

  // Turning an app off survives the next sync. The same click twice is logged once.
  for (let i = 0; i < 2; i++) await as('boss', 'admin_set_entitlement($1, $2, false)', [org, 'reachflow']);
  await db.query('select iam.sync()');
  assert.deepEqual((await as('boss', 'admin_organization($1)', [org])).apps, { bazaros: true, reachflow: false });
  await assert.rejects(as('boss', `admin_set_entitlement($1, 'cms', true)`, [org]), /invalid_input/);

  // A panel given here opens the product's own admin, and taking it away closes it.
  for (const [module, table] of [['bazaros', 'app_private.platform_admins'], ['reachflow', 'public.reachflow_admins'], ['postpilot', 'public.platform_admins']]) {
    const listed = async () => (await rows(db, `select 1 from ${table} where user_id = $1`, [id.editor])).length;
    await as('boss', 'admin_set_staff($1, $2, true)', [id.editor, module]);
    assert.equal(await listed(), 1);
    assert.equal((await as('editor', 'admin_me()'))[module], 'admin');
    await as('boss', 'admin_set_staff($1, $2, false)', [id.editor, module]);
    assert.equal(await listed(), 0);
  }
  await assert.rejects(as('boss', `admin_set_staff($1, 'cms', true)`, [id.editor]), /invalid_input/);
  assert.deepEqual((await as('boss', `admin_users('', 0, true)`)).rows.map((u) => u.email.split('@')[0]).sort(), ['boss', 'bzadmin', 'editor', 'ppadmin', 'rfadmin']);
  assert.equal((await as('boss', `admin_users('CASHIER@')`)).rows[0].orgs[0].name, 'Rahim Store');

  // All logs in one list, without a shop's figures, and paging loses nothing written at the same moment.
  await db.query(`insert into public.audit_logs (business_id, actor_id, action, entity_type, new_data) values ($1, $2, 'sale.voided', 'sale', '{"total": 987654}')`, [SHOP1, id.cashier]);
  await db.query(`insert into public.audit_log (workspace_id, actor_id, action) select $1, $2, 'post.publish' from generate_series(1, 60)`, [WS, id.poster]);
  const first = await as('boss', 'admin_audit()');
  assert.equal(first.filter((l) => l.source === 'postpilot').length, 60);
  const older = await as('boss', 'admin_audit($1)', [first.at(-1).at]);
  const all = [...first, ...older];
  assert.equal(new Set(all.map((l) => l.key)).size, all.length);
  assert.deepEqual([...new Set(all.map((l) => l.source))].sort(), ['admin', 'bazaros', 'postpilot']);
  assert.ok(!JSON.stringify(all).includes('987654'));
  const admin = await as('boss', `admin_audit(null, 'admin')`);
  assert.equal(admin.length, 7);
  assert.deepEqual([admin.at(-1).action, admin.at(-1).actor, admin.at(-1).target], ['app.disable', 'boss@example.com', 'Rahim Store · reachflow']);

  // Losing the CMS role closes the admin at once, before any sync or new token.
  await db.query(`update cms.members set role = 'editor' where user_id = $1`, [id.boss]);
  await assert.rejects(as('boss', 'admin_overview()'), /not_authorized/);
});

test('Post Pilot admin: only its admins get in, limits and suspensions are applied and logged', async () => {
  const db = await products();
  // The parts of Post Pilot's schema these functions use.
  await db.exec(`
    create table public.profiles (id uuid primary key references auth.users (id) on delete cascade, full_name text,
      ai_monthly_token_limit integer check (ai_monthly_token_limit is null or ai_monthly_token_limit >= 0));
    insert into public.profiles (id) select id from auth.users;
    alter table public.social_accounts add column token_status text not null default 'active';
    alter table public.ai_usage_events add column user_id uuid, add column total_tokens integer not null default 0,
      add column created_at timestamptz not null default now();
    create table public.postpilot_suspensions (user_id uuid primary key, created_by uuid, created_at timestamptz not null default now());
    create table public.audit_log (id bigint generated always as identity primary key, workspace_id uuid, actor_id uuid,
      action text not null, target_id text, details jsonb not null default '{}', created_at timestamptz not null default now());`);
  await db.query(`insert into public.social_accounts values ($1, 'active'), ($1, 'expired')`, [WS]);
  await db.query(`insert into public.ai_usage_events values ($1, $2, 300, now()), ($1, $2, 40, now()), ($1, $2, 5000, now() - interval '40 days')`, [WS, id.poster]);
  await migrate(db);
  for (const file of [CONSOLE, CONSOLE_FIX, ADMIN, ADMIN_FIX, PP_ADMIN]) await db.exec(read('supabase/migrations', file));
  await noBareWrites(db);
  const as = async (who, call, params = []) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id[who] ?? ''}', false);`);
    try {
      return (await rows(db, `select public.${call} as r`, params))[0].r;
    } finally {
      await db.exec('reset role');
    }
  };
  const CALLS = ['postpilot_admin_accounts()', `postpilot_admin_set_token_limit('${id.poster}', 5)`, `postpilot_admin_set_suspended('${id.poster}', true)`];
  // Not even the super admin, until they are on Post Pilot's own list.
  for (const who of ['nobody', 'poster', 'boss', 'rfadmin']) {
    for (const call of CALLS) await assert.rejects(as(who, call), /not_authorized/, `${who} ${call}`);
  }
  await db.exec('set role anon');
  for (const call of CALLS) await assert.rejects(db.query(`select public.${call}`), /permission denied/);
  await db.exec('reset role');

  const all = await as('ppadmin', 'postpilot_admin_accounts()');
  assert.deepEqual([all.accounts, all.total, all.suspended, all.pages, all.broken_pages, all.tokens], [PEOPLE.length, PEOPLE.length, 0, 2, 1, 340]);
  const find = async (q, filter = null) => (await as('ppadmin', 'postpilot_admin_accounts($1, $2)', [q, filter])).rows;
  const [poster] = await find('POSTER@');
  assert.deepEqual([poster.name, poster.pages, poster.broken, poster.tokens, poster.token_limit, poster.suspended], ['poster', 2, 1, 340, null, false]);
  assert.deepEqual((await find('', 'broken')).map((a) => a.id), [id.poster]);

  await as('ppadmin', 'postpilot_admin_set_token_limit($1, 0)', [id.poster]);
  assert.equal((await find('poster'))[0].token_limit, 0);
  await as('ppadmin', 'postpilot_admin_set_token_limit($1, null)', [id.poster]);
  assert.equal((await find('poster'))[0].token_limit, null);
  await assert.rejects(as('ppadmin', 'postpilot_admin_set_token_limit($1, -1)', [id.poster]), /invalid_input/);
  await assert.rejects(as('ppadmin', 'postpilot_admin_set_token_limit($1, 1)', [WS]), /not_found/);

  for (let i = 0; i < 2; i++) await as('ppadmin', 'postpilot_admin_set_suspended($1, true)', [id.poster]);
  assert.deepEqual((await find('', 'suspended')).map((a) => a.id), [id.poster]);
  await as('ppadmin', 'postpilot_admin_set_suspended($1, false)', [id.poster]);
  assert.deepEqual(await find('', 'suspended'), []);
  await assert.rejects(as('ppadmin', 'postpilot_admin_set_suspended($1, true)', [id.ppadmin]), /admin_protected/);
  assert.deepEqual((await rows(db, `select action, actor_id = $1 as mine, target_id = $2 as theirs from public.audit_log order by id`, [id.ppadmin, id.poster])),
    ['admin.token_limit', 'admin.token_limit', 'admin.suspend', 'admin.restore'].map((action) => ({ action, mine: true, theirs: true })));
});

test('an app that is off closes for that customer only, and refuses new orders', async () => {
  const db = await products();
  await migrate(db);
  await db.exec(read('supabase/migrations', CLOSED));
  const closed = async (who, app = 'reachflow') => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id[who]}', false);`);
    try {
      return (await rows(db, 'select public.app_closed($1) as r', [app]))[0].r;
    } finally {
      await db.exec('reset role');
    }
  };
  const [{ id: service }] = await rows(db, `insert into public.reachflow_services
    (provider_service_id, provider_name, display_name, platform, category_label, service_type, provider_rate_usd, sell_rate_bdt, min_qty, max_qty)
    values (1, 'x', 'x', 'facebook', 'Likes', 'Default', 1, 100, 10, 1000) returning id`);
  const order = (who) => db.query(`select public.reachflow_create_order($1, $2, 'https://facebook.com/x', 100, 100, null, null, null, 10)`, [id[who], service]);
  const balance = async (who) => Number((await rows(db, 'select balance_bdt as b from public.reachflow_wallets where user_id = $1', [id[who]]))[0].b);

  for (const who of ['wallet', 'owner', 'idle']) assert.equal(await closed(who), false, who);
  await order('wallet');
  assert.equal(await balance('wallet'), 490);

  const off = (who) => db.query(`update iam.app_entitlements set is_active = false where app_slug = 'reachflow'
    and org_id in (select org_id from iam.organization_members where user_id = $1)`, [id[who]]);
  await off('wallet');
  assert.equal(await closed('wallet'), true);
  assert.equal(await closed('wallet', 'bazaros'), false, 'only that app');
  assert.equal(await closed('owner'), false, 'only that customer');
  await assert.rejects(order('wallet'), /app_closed/);
  assert.equal(await balance('wallet'), 490, 'nothing is charged');
  await order('owner');

  // Off in their own organization, but still theirs through another one.
  await db.query(`insert into iam.organization_members (org_id, user_id, org_role) select org_id, $1, 'member' from iam.organization_members where user_id = $2`, [id.wallet, id.owner]);
  await db.query(`insert into iam.member_app_roles (org_id, user_id, app_slug, app_role) select org_id, $1, 'reachflow', 'owner' from iam.organization_members where user_id = $2`, [id.wallet, id.owner]);
  assert.equal(await closed('wallet'), false);

  await db.exec('set role anon');
  await assert.rejects(db.query(`select public.app_closed('reachflow')`), /permission denied/);
  await db.exec('reset role; set role authenticated');
  await assert.rejects(db.query(`select iam.app_closed('${id.owner}', 'reachflow')`), /permission denied/);
});

test('BazarOS off for an organization locks its shops, and on unlocks them', async () => {
  const db = await products();
  await migrate(db);
  await db.exec(read('supabase/migrations', BZ_OFF));
  const as = async (who, sql) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${id[who]}', false);`);
    try {
      return await rows(db, sql);
    } finally {
      await db.exec('reset role');
    }
  };
  const access = (who) => as(who, 'select business_id, locked, reason from public.bazaros_plan_access() order by 1');
  const addContact = (who) => as(who, `insert into public.contacts (business_id, contact_type, name) values ('${SHOP1}', 'customer', 'x') returning id`);
  const set = (on) => db.query(`update iam.app_entitlements set is_active = $1 where app_slug = 'bazaros'`, [on]);

  assert.deepEqual(await access('owner'), [], 'nothing is locked by the migration');
  await addContact('cashier');
  await set(false);
  assert.deepEqual(await access('cashier'), [SHOP1, SHOP2].map((business_id) => ({ business_id, locked: true, reason: 'app_off' })));
  assert.deepEqual(await access('gone'), [], 'only active members see it');
  await assert.rejects(addContact('cashier'), /plan_ended/);
  assert.equal((await as('owner', `select id from public.contacts where business_id = '${SHOP1}'`)).length, 1, 'still readable');

  await set(true);
  assert.deepEqual(await access('owner'), []);
  await addContact('cashier');
  // The plan lock works as before: the second shop's plan has ended.
  await db.exec(`update app_private.plan_lock set enabled_at = now() - interval '60 days';
    update public.subscriptions set current_period_end = now() - interval '50 days' where business_id = '${SHOP2}'`);
  assert.deepEqual((await access('owner')).filter((r) => r.locked), [{ business_id: SHOP2, locked: true, reason: 'plan_ended' }]);
});

test('Post Pilot off for an organization closes its workspaces, and on opens them', async () => {
  const db = await products();
  // From Post Pilot's own migrations.
  await db.exec(`create table if not exists public.postpilot_suspensions (user_id uuid primary key references auth.users (id) on delete cascade);`);
  await migrate(db);
  await db.exec(read('supabase/migrations', PP_OFF));
  const may = async (who, ws = WS) => {
    await db.exec(`select set_config('request.jwt.claim.sub', '${id[who]}', false);`);
    const [row] = await rows(db, `select public.is_workspace_member('${ws}') as member, public.has_workspace_role('${ws}', '{owner,editor}') as edits`);
    return row;
  };
  const set = (on) => db.query(`update iam.app_entitlements set is_active = $1 where app_slug = 'postpilot'`, [on]);
  const [owner] = await rows(db, `select u.email from public.workspaces w join auth.users u on u.id = w.owner_id where w.id = '${WS}'`);
  const who = owner.email.split('@')[0];

  assert.deepEqual(await may(who), { member: true, edits: true }, 'nothing is closed by the migration');
  assert.deepEqual(await may('wallet'), { member: false, edits: false }, 'and nothing is opened');
  await set(false);
  assert.deepEqual(await may(who), { member: false, edits: false });
  await set(true);
  assert.deepEqual(await may(who), { member: true, edits: true });
  await db.query('insert into public.postpilot_suspensions (user_id) values ($1)', [id[who]]);
  assert.deepEqual(await may(who), { member: false, edits: false }, 'suspending works as before');
});
