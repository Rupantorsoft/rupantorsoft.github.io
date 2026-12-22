import { NextResponse, type NextRequest } from "next/server";
import { publicAppUrl } from "@/lib/config";
import { updateSession } from "@/lib/supabase/proxy";

const isProtected = (path: string) => path === "/app" || path.startsWith("/app/") || path === "/onboarding" || path === "/admin" || path.startsWith("/admin/");
const isAuthPage = (path: string) => path === "/login" || path === "/signup";

/** Redirect that keeps any refreshed session cookie. request.nextUrl paths exclude the base path. */
function redirectTo(request: NextRequest, sessionResponse: NextResponse, pathname: string, next?: string) {
  // Public origin (rupantorsoft.com behind the rewrite), base path included.
  const url = publicAppUrl(pathname, request.nextUrl.origin);
  if (next) url.searchParams.set("next", next);
  const response = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => response.cookies.set(cookie));
  return response;
}

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);
  const path = request.nextUrl.pathname;

  if (isProtected(path) && !user) {
    return redirectTo(request, response, "/login", `${path}${request.nextUrl.search}`);
  }
  if (isAuthPage(path) && user) {
    return redirectTo(request, response, "/app");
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
