import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

const isProtected = (path: string) => path === "/app" || path.startsWith("/app/") || path === "/onboarding";
const isAuthPage = (path: string) => path === "/login" || path === "/signup";

/** Redirect that keeps any refreshed session cookie. request.nextUrl paths exclude the base path. */
function redirectTo(request: NextRequest, sessionResponse: NextResponse, pathname: string, next?: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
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
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).+)",
  ],
};
