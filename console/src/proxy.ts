import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readClaims } from "@/lib/auth/claims";
import { HOME, safeNext } from "@/lib/auth/safe-next";
import { publicUrl, SESSION_COOKIE, supabaseEnv } from "@/lib/config";

/** Renews the session cookie when needed, and sends people to or past the login page. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, anonKey } = supabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
      },
    },
  });
  // Nothing may run between createServerClient and getClaims(): it is what renews the token.
  const { data } = await supabase.auth.getClaims();
  const session = readClaims(data?.claims);

  const { pathname, searchParams, search } = request.nextUrl;
  let target: URL | null = null;
  // /app/open answers scripts, so it says "signed out" itself.
  if (!session && /^\/(app|admin)(\/|$)/.test(pathname) && !pathname.startsWith("/app/open/")) {
    target = publicUrl("/auth/login");
    if (pathname + search !== HOME) target.searchParams.set("next", pathname + search);
  } else if (session && (pathname === "/auth/login" || pathname === "/auth/signup")) {
    target = publicUrl(safeNext(searchParams.get("next")));
  }
  if (!target) return response;
  const redirect = NextResponse.redirect(target);
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

// callback, logout and token handle the cookie themselves.
export const config = { matcher: ["/app/:path*", "/admin/:path*", "/auth/login", "/auth/signup", "/auth/forgot", "/auth/reset"] };
