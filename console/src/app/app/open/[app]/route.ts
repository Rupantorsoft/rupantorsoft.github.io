import { createClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/auth/session";
import { siteOrigin, supabaseEnv } from "@/lib/config";
import { isApp } from "@/lib/console/apps";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * The address that opens a product signed in. Until a product uses the shared session (stage 6 of the
 * migration), it needs one of its own: this asks the account-open Edge Function for a single-use login token and
 * starts that product's session with it, as /dashboard/ did. POST from our own pages only, because the answer
 * signs someone in.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  if (request.headers.get("origin") !== siteOrigin()) return answer({ error: "forbidden" }, 403);
  const { app } = await params;
  if (!isApp(app)) return answer({ error: "not_found" }, 404);

  const shared = await getSupabase();
  const { data: claims } = await shared.auth.getClaims();
  if (!claims) return answer({ error: "signed_out" }, 401);
  // The product decides itself whether the person may open its admin panel.
  const to = request.nextUrl.searchParams.get("to");
  // ReachFlow uses the shared session (SHARED_SESSION in assets/js/reachflow/core.js), so there is nothing to start.
  if (app === "reachflow") return answer({ url: `/saas/reachflow/${to === "admin" ? "admin" : "dashboard"}/` });

  const { data: opened, error } = await shared.functions.invoke("account-open", { method: "POST" });
  if (error || typeof opened?.token_hash !== "string") {
    console.error("account-open failed", app, error?.message);
    return answer({ error: "open_failed" }, 502);
  }

  if (app === "bazaros") {
    const next = to === "billing" ? "/app/settings/billing" : to === "admin" ? "/admin" : "/app";
    const query = new URLSearchParams({ token_hash: opened.token_hash, type: "email", next });
    return answer({ url: `/saas/bazaros/auth/callback?${query}` });
  }

  const { url, anonKey } = supabaseEnv();
  const product = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error: verifyError } = await product.auth.verifyOtp({ type: "email", token_hash: opened.token_hash });
  if (verifyError || !data.session) {
    console.error("verifyOtp failed", app, verifyError?.message);
    return answer({ error: "open_failed" }, 502);
  }

  // Post Pilot takes a ready session in the URL fragment, which is never sent to a server.
  const hash = new URLSearchParams({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
    expires_in: String(data.session.expires_in),
    token_type: "bearer",
  });
  return answer({ url: `/postpilot/auth/callback${to === "admin" ? "?next=/admin" : ""}#${hash}` });
}
