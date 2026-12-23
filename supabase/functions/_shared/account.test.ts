import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { createLoginToken } from './account.ts';
import { HttpError } from './http.ts';
import type { SupabaseClient } from './supabase.ts';

const USER = { id: '11111111-1111-4111-8111-111111111111', email: 'a@example.com' };

function db(linkUser: { id: string; email_confirmed_at?: string }, calls: unknown[] = []): SupabaseClient {
  const generateLink = (params: unknown) => {
    calls.push(params);
    return Promise.resolve({ data: { user: linkUser, properties: { hashed_token: 'hash' } }, error: null });
  };
  return { auth: { admin: { generateLink } } } as unknown as SupabaseClient;
}

Deno.test('login token is created for the caller\'s own email', async () => {
  const calls: unknown[] = [];
  assertEquals(await createLoginToken(db({ id: USER.id, email_confirmed_at: '2026-01-01' }, calls), USER), 'hash');
  assertEquals(calls, [{ type: 'magiclink', email: USER.email }]);
});

Deno.test('login token is refused for another user, an unconfirmed email or no email', async () => {
  await assertRejects(() => createLoginToken(db({ id: 'other', email_confirmed_at: '2026-01-01' }), USER), HttpError);
  await assertRejects(() => createLoginToken(db({ id: USER.id }), USER), HttpError);
  await assertRejects(() => createLoginToken(db({ id: USER.id, email_confirmed_at: '2026-01-01' }), { ...USER, email: null }), HttpError);
});
