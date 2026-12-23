/**
 * In-memory Postgres (PGlite) running the real CMS migrations, with a minimal
 * stand-in for Supabase's auth schema and roles. Used by the local CMS server
 * and by supabase/tests/cms.test.mjs.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = join(import.meta.dirname, '..', '..', 'supabase', 'migrations');

export async function createCmsDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key, email varchar(255), email_confirmed_at timestamptz);
    create table auth.sessions (
      id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id),
      created_at timestamptz default now(), updated_at timestamptz, refreshed_at timestamp, not_after timestamptz,
      user_agent text, ip inet);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    -- Supabase opens new public functions to the API roles by default; the migrations must close them.
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
  `);
  for (const file of readdirSync(MIGRATIONS).filter((name) => /_cms_.*\.sql$/.test(name)).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  return db;
}

/**
 * Calls public.<name> the way the Supabase API does: as the signed-in user, or as anon.
 * @param {PGlite} db
 * @param {string | null} userId
 * @param {string} name
 * @param {Record<string, unknown>} [args]
 */
export async function callRpc(db, userId, name, args = {}) {
  if (!/^cms_[a-z_]+$/.test(name)) throw new Error('Unknown function');
  const keys = Object.keys(args);
  if (!keys.every((key) => /^p_[a-z_]+$/.test(key))) throw new Error('Unknown argument');
  return await db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
    await tx.exec(`set local role ${userId ? 'authenticated' : 'anon'}`);
    const list = keys.map((key, i) => `${key} => $${i + 1}`).join(', ');
    const { rows } = await tx.query(`select public.${name}(${list}) as result`, keys.map((key) => args[key]));
    return rows[0].result === '' ? null : rows[0].result;
  });
}
