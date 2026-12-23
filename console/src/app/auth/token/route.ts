import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/auth/session";

const NO_STORE = { "Cache-Control": "private, no-store", Vary: "Cookie" };

/**
 * Gives our own page scripts the short-lived access token, for calls straight to Supabase. Scripts keep it
 * in memory only. The refresh token stays in the HttpOnly cookie and is never returned.
 */
export async function GET(request: NextRequest) {
  // Browsers always send this header, and a page can't forge it.
  if (request.headers.get("sec-fetch-site") !== "same-origin") {
    return NextResponse.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  }
  const supabase = await getSupabase();
  // getClaims() checks the signature, and renews the token first if it is about to expire.
  const { data: claims } = await supabase.auth.getClaims();
  const { data } = await supabase.auth.getSession();
  if (!claims || !data.session) return NextResponse.json({ error: "signed_out" }, { status: 401, headers: NO_STORE });
  return NextResponse.json({ access_token: data.session.access_token, expires_at: data.session.expires_at }, { headers: NO_STORE });
}
