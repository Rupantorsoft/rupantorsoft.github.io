import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  const { response } = await updateSession(request);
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
