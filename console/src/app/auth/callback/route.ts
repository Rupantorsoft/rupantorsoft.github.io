import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/safe-next";
import { getSupabase } from "@/lib/auth/session";
import { publicUrl } from "@/lib/config";

/**
 * Return address for Google and for the links in Supabase emails. Only ?code= is accepted: it works
 * solely in the browser that asked for it, so nobody can be signed in to someone else's account by a link.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const code = params.get("code");
  if (code) {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(publicUrl(next), 303);
    console.error("[auth] callback", error.code ?? error.message);
  }
  const page = next === "/auth/reset" ? "/auth/forgot" : "/auth/login";
  const cancelled = params.get("error") === "access_denied" && !params.get("error_code");
  return NextResponse.redirect(publicUrl(cancelled ? page : `${page}?error=link`), 303);
}
