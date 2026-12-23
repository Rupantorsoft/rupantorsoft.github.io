import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/auth/session";
import { publicUrl, siteOrigin } from "@/lib/config";

/** Ends the shared session in this browser only. POST from our own pages, so a link elsewhere can't do it. */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== siteOrigin()) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const supabase = await getSupabase();
  await supabase.auth.signOut({ scope: "local" });
  const response = NextResponse.redirect(publicUrl("/auth/login"), 303);
  // BazarOS still accepts its own session from before the shared login (until OWN_SESSIONS_END in
  // bazaros/src/lib/supabase/session-cookie.ts). Its cookie isn't sent here, so clear every part it can have.
  for (const part of ["", ".0", ".1", ".2", ".3", ".4"]) {
    response.cookies.set(`sb-bazaros-auth${part}`, "", { path: "/saas/bazaros", expires: new Date(0) });
  }
  return response;
}
