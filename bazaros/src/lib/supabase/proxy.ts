import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE_OPTIONS, isSupabaseConfigured, supabasePublicEnv } from "@/lib/config";
import { ownSessionCookies, sessionCookieOptions } from "./session-cookie";

/**
 * Refreshes the Supabase session cookie on every matched request (see src/proxy.ts) and returns the
 * response plus the signed-in user (or null). Route guards for /app/* are added in Phase 2.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured()) return { response, user: null };

  const { url, anonKey } = supabasePublicEnv();
  const cookieOptions = sessionCookieOptions(request.cookies.getAll());
  const supabase = createServerClient<Database>(url, anonKey, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });

  // Do not put code between createServerClient and getClaims(): it is what refreshes the token.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;
  if (user && cookieOptions.name !== AUTH_COOKIE_OPTIONS.name) {
    // The shared login has taken over. Left behind, BazarOS's own session would outlive logging out of it.
    for (const name of ownSessionCookies(request.cookies.getAll())) {
      response.cookies.set(name, "", { path: AUTH_COOKIE_OPTIONS.path, expires: new Date(0) });
    }
  }
  return { response, user };
}
