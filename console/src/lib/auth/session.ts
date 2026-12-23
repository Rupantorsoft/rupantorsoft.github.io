import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cache } from "react";
import { SESSION_COOKIE, supabaseEnv } from "@/lib/config";
import { readClaims, type Session } from "./claims";

/** Supabase client for Server Components, Server Actions and Route Handlers, acting as the signed-in person. */
export async function getSupabase() {
  // First, so that Next.js never tries to render a signed-in page at build time.
  const store = await cookies();
  const { url, anonKey } = supabaseEnv();
  return createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components can't set cookies. src/proxy.ts has already renewed the session.
        }
      },
    },
  });
}

/** The signed-in person, or null. The token's signature is checked. */
export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await getSupabase();
  const { data } = await supabase.auth.getClaims();
  return readClaims(data?.claims);
});
