"use client";

import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE_OPTIONS, supabasePublicEnv } from "@/lib/config";
import { usesOwnSession } from "./session-cookie";
import { sharedAccessToken } from "./shared-token";

let browserClient: ReturnType<typeof createBrowserClient<Database>> | undefined;

/**
 * Scripts can't see the shared cookie. src/proxy.ts removes BazarOS's own one as soon as the shared login is there,
 * so a visible one means it is still in use.
 */
const onOwnSession = () =>
  usesOwnSession(document.cookie.split("; ").map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1) })));

/** Supabase client for Client Components. One instance per tab. Uses the anon key only. */
export function getSupabaseBrowserClient() {
  if (!browserClient) {
    const { url, anonKey } = supabasePublicEnv();
    browserClient = onOwnSession()
      ? createBrowserClient<Database>(url, anonKey, { cookieOptions: AUTH_COOKIE_OPTIONS })
      : createClient<Database>(url, anonKey, { accessToken: sharedAccessToken });
  }
  return browserClient;
}

/** The signed-in person's access token, for Realtime. Null when signed out or offline. */
export async function getAccessToken(): Promise<string | null> {
  if (!onOwnSession()) return sharedAccessToken().catch(() => null);
  const { data } = await getSupabaseBrowserClient().auth.getSession();
  return data.session?.access_token ?? null;
}
