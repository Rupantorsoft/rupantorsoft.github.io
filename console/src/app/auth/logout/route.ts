import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/auth/session";
import { publicUrl, siteOrigin } from "@/lib/config";

/** Ends the shared session in this browser only. POST from our own pages, so a link elsewhere can't do it. */
export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== siteOrigin()) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const supabase = await getSupabase();
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(publicUrl("/auth/login"), 303);
}
