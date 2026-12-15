import { NextResponse } from "next/server";
import { BASE_PATH } from "@/lib/base-path";
import { isSupabaseConfigured } from "@/lib/config";

/** GET /saas/bazaros/api/health: liveness probe for the rupantorsoft.com rewrite and uptime checks. */
export function GET() {
  return NextResponse.json(
    { ok: true, app: "bazaros", basePath: BASE_PATH, supabaseConfigured: isSupabaseConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
