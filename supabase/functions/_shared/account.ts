/**
 * One-click open: lets someone signed in on /dashboard start a separate
 * session in one of our products (BazarOS, ReachFlow, Post Pilot).
 *
 * Each product keeps its own session. Handing them all the same refresh token
 * would make Supabase treat the second use as theft and end every session, so
 * each product gets a single-use login token and exchanges it for its own.
 */

import { HttpError } from './http.ts';
import type { AuthedUser, SupabaseClient } from './supabase.ts';

/** Returns a single-use token_hash for this user. No email is sent. */
export async function createLoginToken(db: SupabaseClient, user: AuthedUser): Promise<string> {
  if (!user.email) throw new HttpError('forbidden', 'This account has no email address.');
  const { data, error } = await db.auth.admin.generateLink({ type: 'magiclink', email: user.email });
  if (error) throw error;
  // The token must belong to the caller, and using it must not confirm an email they never confirmed.
  if (data.user.id !== user.id || !data.user.email_confirmed_at) {
    throw new HttpError('forbidden', 'Confirm your email address first.');
  }
  return data.properties.hashed_token;
}
