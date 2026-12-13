/**
 * Service-role Supabase client and auth helpers for the Edge Functions.
 * The service-role key is injected by Supabase at runtime; it never leaves
 * the server.
 */

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { HttpError } from './http.ts';

export type { SupabaseClient };

let admin: SupabaseClient | null = null;

export function serviceClient(): SupabaseClient {
  if (admin) return admin;
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set');
  admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}

export interface AuthedUser {
  id: string;
  email: string | null;
}

/** Verifies the caller's Supabase access token. Throws 401 when missing or invalid. */
export async function requireUser(req: Request): Promise<AuthedUser> {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!token) throw new HttpError('unauthorized', 'Please sign in.');
  const { data, error } = await serviceClient().auth.getUser(token);
  if (error || !data.user) throw new HttpError('unauthorized', 'Your session has expired. Please sign in again.');
  return { id: data.user.id, email: data.user.email ?? null };
}

/** Verifies the caller is listed in reachflow_admins. Throws 403 otherwise. */
export async function requireAdmin(req: Request): Promise<AuthedUser> {
  const user = await requireUser(req);
  const { data, error } = await serviceClient()
    .from('reachflow_admins')
    .select('user_id')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError('forbidden', 'Admins only.');
  return user;
}

/** Constant-time string comparison for shared secrets. */
export function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}
