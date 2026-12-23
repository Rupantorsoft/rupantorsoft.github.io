/**
 * POST /functions/v1/account-open
 * Auth: the signed-in user's token. No body.
 *
 * Returns { token_hash }: a single-use login token for the caller's own
 * account, which /dashboard gives to the product they open.
 */

import { createLoginToken } from '../_shared/account.ts';
import { handler, json } from '../_shared/http.ts';
import { requireUser, serviceClient } from '../_shared/supabase.ts';

Deno.serve(handler('account-open', async (req) => {
  const user = await requireUser(req);
  return json(req, { token_hash: await createLoginToken(serviceClient(), user) });
}));
