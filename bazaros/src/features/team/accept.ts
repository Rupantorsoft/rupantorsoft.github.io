import "server-only";

import { getSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Joins the shops that added the signed-in user's email (confirmed emails only; the database checks).
 * Returns how many. 0 on any error, also before migration 010 is applied: it must never block signing in.
 */
export async function acceptInvites(): Promise<number> {
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("bazaros_accept_invites");
  if (error && error.code !== "PGRST202") console.error("bazaros_accept_invites failed", error.code, error.message);
  return data ?? 0;
}
