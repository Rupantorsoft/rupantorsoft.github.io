import { NextResponse, type NextRequest } from "next/server";
import { publicAppUrl, publicOrigin, withBasePath } from "@/lib/config";
import { safeNext } from "@/lib/safe-next";
import { updateSession } from "@/lib/supabase/proxy";
import { SHARED_SESSION } from "@/lib/supabase/session-cookie";

const isProtected = (path: string) => path === "/app" || path.startsWith("/app/") || path === "/onboarding" || path === "/admin" || path.startsWith("/admin/");
/** With the shared login, passwords are changed there. */
const isPasswordPage = (path: string) => path === "/forgot-password" || path === "/reset-password";
const isAuthPage = (path: string) => path === "/login" || path === "/signup";

/** Redirect that keeps any refreshed session cookie. */
function redirectTo(url: URL, sessionResponse: NextResponse) {
  const response = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

/**
 * The page to log in on, coming back to `next` afterwards. Built on the public origin (rupantorsoft.com behind the
 * rewrite). request.nextUrl paths exclude the base path; the console's /auth pages are outside it.
 */
function loginUrl(request: NextRequest, next: string, page: "login" | "signup" = "login") {
  const { origin, searchParams } = request.nextUrl;
  if (!SHARED_SESSION) {
    const url = publicAppUrl(`/${page}`, origin);
    url.searchParams.set("next", next);
    return url;
  }
  const url = new URL(`/auth/${page}`, publicOrigin(origin));
  url.searchParams.set("next", withBasePath(safeNext(next)));
  // The auth callback reports a failed email link this way.
  if (searchParams.has("error")) url.searchParams.set("error", "link");
  return url;
}

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;

  if (isProtected(path) && !user) {
    return redirectTo(loginUrl(request, `${path}${request.nextUrl.search}`), response);
  }
  if (isAuthPage(path) && user) {
    return redirectTo(publicAppUrl("/app", request.nextUrl.origin), response);
  }
  if (isAuthPage(path) && SHARED_SESSION) {
    return redirectTo(loginUrl(request, request.nextUrl.searchParams.get("next") ?? "/app", path === "/signup" ? "signup" : "login"), response);
  }
  if (isPasswordPage(path) && SHARED_SESSION) {
    return redirectTo(new URL("/auth/forgot", publicOrigin(request.nextUrl.origin)), response);
  }
  return response;
}

export const config = {
  // Paths are relative to basePath (/saas/bazaros). The base-path root needs its own "/" entry:
  // the catch-all pattern below does not match it. Static assets and the manifest are skipped.
  matcher: [
    "/",
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|offline|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).+)",
  ],
};
