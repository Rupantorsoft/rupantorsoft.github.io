import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { publicAppUrl } from "@/lib/config";
import { safeNext } from "@/lib/safe-next";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const OTP_TYPES: readonly EmailOtpType[] = ["signup", "invite", "magiclink", "recovery", "email_change", "email"];

/**
 * GET /saas/bazaros/auth/callback: the redirect target for Supabase emails and OAuth.
 * Handles PKCE (?code=) and email links (?token_hash=&type=), sets the session cookie
 * (Path=/saas/bazaros), then continues to a sanitised ?next= inside the app.
 *
 * NOTE: next/navigation redirect() does NOT add basePath inside a Route Handler, so the target URL
 * is built with publicAppUrl() (base path + the public rupantorsoft.com origin) here.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const next = safeNext(params.get("next"));
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  const supabase = await getSupabaseServerClient({ own: true });
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  const target = publicAppUrl(ok ? next : "/login?error=callback", request.nextUrl.origin);
  return NextResponse.redirect(target, { status: 303 });
}
