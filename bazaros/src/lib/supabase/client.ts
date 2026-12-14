"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE_OPTIONS, supabasePublicEnv } from "@/lib/config";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | undefined;

/** Supabase client for Client Components. One instance per tab. Uses the anon key only. */
export function getSupabaseBrowserClient() {
  if (!browserClient) {
    const { url, anonKey } = supabasePublicEnv();
    browserClient = createBrowserClient<Database>(url, anonKey, { cookieOptions: AUTH_COOKIE_OPTIONS });
  }
  return browserClient;
}
