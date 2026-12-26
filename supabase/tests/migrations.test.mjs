/**
 * Applies the ReachFlow migrations to an in-memory Postgres (PGlite) with a
 * minimal stand-in for Supabase's auth schema and roles, then checks the
 * wallet RPCs and the Row Level Security / column grants.
 *
 * Run: npm run test:db
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = join(import.meta.dirname, '..', 'migrations');
const U1 = '11111111-1111-4111-8111-111111111111';
const U2 = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (
      id uuid primary key, email varchar(255), phone text, raw_user_meta_data jsonb,
      created_at timestamptz default now(), last_sign_in_at timestamptz, deleted_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant usage on schema public to anon, authenticated, service_role;
  `);
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    // pg_cron / pg_net / vault only exist on Supabase.
    if (file.includes('_cron')) continue;
    // These replace functions that live in BazarOS's and Post Pilot's own migrations; iam.test.mjs covers them.
    if (file.endsWith('_app_off.sql')) continue;
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  await db.exec(`grant all on all tables in schema public to service_role;`);
  await db.exec(`insert into auth.users (id, email) values ('${U1}', 'one@example.com'), ('${U2}', 'two@example.com');`);
  await db.query(`insert into reachflow_services
      (provider_service_id, provider_name, display_name, platform, category_label, provider_rate_usd, sell_rate_bdt, min_qty, max_qty, is_active)
    values (101, 'Upstream IG likes', 'Instagram Likes', 'instagram', 'Likes', 0.5, 100, 10, 10000, true),
           (102, 'Upstream TT views', 'Hidden', 'tiktok', 'Views', 0.1, 20, 100, 1000, false)`);
  const serviceId = (await db.query(`select id from reachflow_services where provider_service_id = 101`)).rows[0].id;
  return { db, serviceId };
}

const one = async (db, sql, params) => Object.values((await db.query(sql, params)).rows[0])[0];

async function asUser(db, userId) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false);`);
}

test('wallet: idempotent credit, atomic debit, capped idempotent refunds', async () => {
  const { db, serviceId } = await setup();
  const ref = '33333333-3333-4333-8333-333333333333';
  assert.equal(await one(db, `select reachflow_credit_wallet($1, 500, 'topup', $2, 'test')`, [U1, ref]), true);
  assert.equal(await one(db, `select reachflow_credit_wallet($1, 500, 'topup', $2, 'test')`, [U1, ref]), false);

  const orderId = await one(db, `select reachflow_create_order($1, $2, 'https://instagram.com/p/x', 1000, 1000, null, null, null, 100)`, [U1, serviceId]);
  await assert.rejects(
    db.query(`select reachflow_create_order($1, $2, 'https://instagram.com/p/x', 1000, 1000, null, null, null, 1000)`, [U1, serviceId]),
    /insufficient_funds/,
  );
  assert.equal(Number(await one(db, `select count(*) from reachflow_orders`)), 1, 'failed debit must not leave an order');

  assert.equal(Number(await one(db, `select reachflow_refund_order($1, 30, 'partial_refund')`, [orderId])), 30);
  assert.equal(Number(await one(db, `select reachflow_refund_order($1, 30, 'partial_refund')`, [orderId])), 0);
  assert.equal(Number(await one(db, `select reachflow_refund_order($1, 100, 'order_refund')`, [orderId])), 70, 'capped at what is left');
  assert.equal(Number(await one(db, `select reachflow_refund_order($1, 100, 'order_refund')`, [orderId])), 0);
  assert.equal(Number(await one(db, `select balance_bdt from reachflow_wallets where user_id = $1`, [U1])), 500);

  const ledger = (await db.query(`select type, amount_bdt::float8 as amount, balance_after::float8 as after from reachflow_wallet_transactions order by created_at, amount_bdt`)).rows;
  assert.deepEqual(ledger.map((r) => r.type).sort(), ['order_debit', 'order_refund', 'partial_refund', 'topup']);
  assert.ok(ledger.every((r) => r.after >= 0));
  await assert.rejects(db.query(`update reachflow_wallets set balance_bdt = -1 where user_id = $1`, [U1]), /check/);
});

test('online top-up: credited once, only for the exact amount, one payment per top-up', async () => {
  const { db } = await setup();
  const start = (user) => one(db, `insert into reachflow_topups (user_id, amount_bdt) values ($1, 500) returning id`, [user]);
  const finish = (id, tx, amount, currency = 'BDT') => one(db, `select reachflow_complete_topup($1, $2, $3, $4)`, [id, tx, amount, currency]);
  const balance = async (user) => Number(await one(db, `select coalesce(sum(balance_bdt), 0) from reachflow_wallets where user_id = $1`, [user]));

  const a = await start(U1);
  assert.equal(await finish(a, 'TX1', '500.00'), 'paid');
  assert.equal(await finish(a, 'TX1', '500.00'), 'paid');
  assert.equal(await balance(U1), 500);

  const b = await start(U2);
  await assert.rejects(finish(b, 'TX1', '500'), /duplicate key/, 'a used payment cannot pay again');
  assert.equal(await finish(b, 'TX2', '499.99'), 'review');
  assert.equal(await finish(b, 'TX3', '500'), 'review', 'review is final');
  assert.equal(await finish(await start(U2), 'TX4', '500', 'USD'), 'review');
  assert.equal(await balance(U2), 0);

  await asUser(db, U1);
  assert.deepEqual((await db.query(`select id, status from reachflow_topups`)).rows, [{ id: a, status: 'paid' }], 'only their own');
  for (const sql of [
    `select payload from reachflow_topups`,
    `insert into reachflow_topups (user_id, amount_bdt) values ('${U1}', 5)`,
    `update reachflow_topups set status = 'paid'`,
    `select reachflow_complete_topup('${a}', 'TX9', 500, 'BDT')`,
  ]) await assert.rejects(db.query(sql), /permission denied/, sql);
});

test('admin helper finds users by email (case-insensitive)', async () => {
  const { db } = await setup();
  assert.equal(await one(db, `select reachflow_find_user_id(' ONE@example.com ')`), U1);
  assert.equal(await one(db, `select reachflow_find_user_id('nobody@example.com')`), null);
});

test('admin user list: every account, searchable, admins only', async () => {
  const { db, serviceId } = await setup();
  await db.query(`update auth.users set raw_user_meta_data = '{"full_name":"Rafi Ahmed"}', created_at = now() - interval '1 day' where id = $1`, [U1]);
  await db.query(`select reachflow_credit_wallet($1, 500, 'topup', gen_random_uuid())`, [U1]);
  const orderId = await one(db, `select reachflow_create_order($1, $2, 'https://instagram.com/p/x', 1000, 1000, null, null, null, 100)`, [U1, serviceId]);
  await db.query(`select reachflow_refund_order($1, 30, 'partial_refund')`, [orderId]);
  await db.query(`insert into reachflow_admins (user_id) values ($1)`, [U2]);

  await asUser(db, U2);
  const list = async (...args) =>
    (await db.query(`select email, full_name, is_admin, balance_bdt::float8 as balance, order_count::int as orders, spent_bdt::float8 as spent, total_count::int as total
       from reachflow_admin_users($1, $2, $3)`, args)).rows;
  const u1 = { email: 'one@example.com', full_name: 'Rafi Ahmed', is_admin: false, balance: 430, orders: 1, spent: 70 };
  const u2 = { email: 'two@example.com', full_name: null, is_admin: true, balance: 0, orders: 0, spent: 0 };
  assert.deepEqual(await list(null, 50, 0), [{ ...u2, total: 2 }, { ...u1, total: 2 }], 'newest first, with or without a wallet');
  assert.deepEqual(await list(null, 1, 1), [{ ...u1, total: 2 }]);
  assert.deepEqual(await list(' RAFI ', 50, 0), [{ ...u1, total: 1 }]);
  assert.deepEqual(await list('TWO@', 50, 0), [{ ...u2, total: 1 }]);
  assert.deepEqual(await list('%', 50, 0), [], 'wildcards are plain text');

  await asUser(db, U1);
  await assert.rejects(list(null, 50, 0), /Admins only/);
  await db.exec(`reset role; set role anon;`);
  await assert.rejects(list(null, 50, 0), /permission denied/);
});

test('RLS: users see only their own rows and only the public columns', async () => {
  const { db, serviceId } = await setup();
  await db.query(`select reachflow_credit_wallet($1, 500, 'topup', gen_random_uuid())`, [U1]);
  await db.query(`select reachflow_create_order($1, $2, 'https://instagram.com/p/x', 100, 100, null, null, null, 10)`, [U1, serviceId]);

  await asUser(db, U2);
  assert.equal((await db.query(`select id from reachflow_orders`)).rows.length, 0);
  assert.equal((await db.query(`select balance_bdt from reachflow_wallets`)).rows.length, 0);
  assert.deepEqual((await db.query(`select display_name from reachflow_services`)).rows, [{ display_name: 'Instagram Likes' }]);

  for (const sql of [
    `select provider_rate_usd from reachflow_services`,
    `select provider_service_id from reachflow_services`,
    `select provider_name from reachflow_services`,
    `select provider_order_id from reachflow_orders`,
    `select provider_charge_usd from reachflow_orders`,
    `select provider_error from reachflow_orders`,
    `select * from reachflow_orders`,
    `select markup_pct from reachflow_settings`,
    `select idempotency_key from reachflow_wallet_transactions`,
    `insert into reachflow_wallets (user_id) values ('${U2}')`,
    `update reachflow_services set sell_rate_bdt = 0`,
    `select reachflow_credit_wallet('${U2}', 5, 'topup', gen_random_uuid())`,
    `select reachflow_debit_wallet('${U2}', 5, gen_random_uuid())`,
    `select reachflow_refund_order(gen_random_uuid(), 5, 'order_refund')`,
    `select reachflow_find_user_id('one@example.com')`,
  ]) {
    await assert.rejects(db.query(sql), /permission denied/, sql);
  }

  await asUser(db, U1);
  const orders = (await db.query(`select status, sell_total_bdt::float8 as total from reachflow_orders`)).rows;
  assert.deepEqual(orders, [{ status: 'Pending', total: 10 }]);
  assert.equal(Number(await one(db, `select balance_bdt from reachflow_wallets`)), 490);
  assert.equal(await one(db, `select reachflow_is_admin()`), false);
  assert.equal(Number(await one(db, `select usd_to_bdt from reachflow_settings`)), 125);
});

test('RLS: a turned-off service stays readable for customers who ordered it', async () => {
  const { db, serviceId } = await setup();
  await db.query(`select reachflow_credit_wallet($1, 500, 'topup', gen_random_uuid())`, [U1]);
  await db.query(`select reachflow_create_order($1, $2, 'https://instagram.com/p/x', 100, 100, null, null, null, 10)`, [U1, serviceId]);
  await db.query(`update reachflow_services set is_active = false`);

  await asUser(db, U1);
  assert.deepEqual((await db.query(`select display_name from reachflow_services`)).rows, [{ display_name: 'Instagram Likes' }]);
  await assert.rejects(db.query(`select provider_rate_usd from reachflow_services`), /permission denied/);
  await asUser(db, U2);
  assert.equal((await db.query(`select display_name from reachflow_services`)).rows.length, 0);
});

test('anon can read the public catalog and exchange rate only', async () => {
  const { db } = await setup();
  await db.exec(`set role anon;`);
  assert.equal((await db.query(`select id, sell_rate_bdt from reachflow_services`)).rows.length, 1);
  await assert.rejects(db.query(`select balance_bdt from reachflow_wallets`), /permission denied/);
  await assert.rejects(db.query(`select id from reachflow_orders`), /permission denied/);
});
