import "server-only";

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { supabasePublicEnv } from "@/lib/config";

/**
 * Service-role client: bypasses RLS. ONLY for verified payment webhooks and cron jobs, and only to
 * call the service-role RPCs (complete/fail/attach_subscription_payment*). Never for anything a
 * signed-in user asked for directly, and never imported by client code ("server-only" enforces it).
 */
export function getSupabaseAdminClient() {
  const { url } = supabasePublicEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set (server-only; see .env.example)");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
