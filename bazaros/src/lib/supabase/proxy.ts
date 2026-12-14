import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";
import { AUTH_COOKIE_OPTIONS, isSupabaseConfigured, supabasePublicEnv } from "@/lib/config";

/**
 * Refreshes the Supabase session cookie on every matched request (see src/proxy.ts) and returns the
 * response plus the signed-in user (or null). Route guards for /app/* are added in Phase 2.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured()) return { response, user: null };

  const { url, anonKey } = supabasePublicEnv();
  const supabase = createServerClient<Database>(url, anonKey, {
    cookieOptions: AUTH_COOKIE_OPTIONS,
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
  return { response, user: data?.claims ?? null };
}
