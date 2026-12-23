import { NextResponse, type NextRequest } from "next/server";
import { getSupabase } from "@/lib/auth/session";
import { siteOrigin } from "@/lib/config";
import { isApp } from "@/lib/console/apps";

const answer = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * The address that opens a product. They all use the shared session, so there is nothing to start. Their switches
 * back to a login of their own: SHARED_SESSION in assets/js/reachflow/core.js, and NEXT_PUBLIC_SHARED_SESSION in
 * BazarOS and Post Pilot. The product decides itself whether the person may open its admin panel.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ app: string }> }) {
  if (request.headers.get("origin") !== siteOrigin()) return answer({ error: "forbidden" }, 403);
  const { app } = await params;
  if (!isApp(app)) return answer({ error: "not_found" }, 404);

  const { data: claims } = await (await getSupabase()).auth.getClaims();
  if (!claims) return answer({ error: "signed_out" }, 401);

  const to = request.nextUrl.searchParams.get("to");
  if (app === "reachflow") return answer({ url: `/saas/reachflow/${to === "admin" ? "admin" : "dashboard"}/` });
  if (app === "bazaros") return answer({ url: `/saas/bazaros${to === "billing" ? "/app/settings/billing" : to === "admin" ? "/admin" : "/app"}` });
  // Post Pilot's /auth/continue picks the first screen: onboarding on the first visit, the dashboard after that.
  return answer({ url: `/postpilot${to === "admin" ? "/admin" : "/auth/continue"}` });
}
