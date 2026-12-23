import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE_OPTIONS, supabasePublicEnv } from "@/lib/config";
import { sessionCookieOptions } from "./session-cookie";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers, acting as the signed-in
 * user (RLS applies). Never use the service-role key here. `own` is for BazarOS's own login only (its forms,
 * the auth callback and logging out); everything else follows the session this browser has.
 */
export async function getSupabaseServerClient({ own = false } = {}) {
  const { url, anonKey } = supabasePublicEnv();
  const cookieStore = await cookies();
  return createServerClient<Database>(url, anonKey, {
    cookieOptions: own ? AUTH_COOKIE_OPTIONS : sessionCookieOptions(cookieStore.getAll()),
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: cookies are read-only there. src/proxy.ts refreshes the session.
        }
      },
    },
  });
}
