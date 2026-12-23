/**
 * What the shared session says about a person. The claims are added to the Supabase access token by
 * iam.access_token_hook (supabase/migrations). They can be up to an hour old, so use them to decide what
 * a screen shows. Admin actions, money and suspensions are always checked in the database.
 */
export const APPS = ["bazaros", "postpilot", "reachflow"] as const;
export type AppSlug = (typeof APPS)[number];
export type GlobalRole = "super_admin" | "staff" | "user";

export interface Session {
  userId: string;
  email: string | null;
  orgId: string | null;
  globalRole: GlobalRole;
  /** The person's role in each app their organization uses. */
  apps: Partial<Record<AppSlug, string>>;
}

/**
 * Reads a VERIFIED token payload. Anything missing or malformed means the least access: the hook leaves
 * its claims out when it fails, so that people can still log in.
 */
export function readClaims(payload: Record<string, unknown> | null | undefined): Session | null {
  if (typeof payload?.sub !== "string" || !payload.sub) return null;
  const role = payload.global_role;
  const entitlements = payload.app_entitlements;
  const apps: Session["apps"] = {};
  if (entitlements && typeof entitlements === "object" && !Array.isArray(entitlements)) {
    for (const app of APPS) {
      const appRole = (entitlements as Record<string, unknown>)[app];
      if (typeof appRole === "string" && appRole) apps[app] = appRole;
    }
  }
  return {
    userId: payload.sub,
    email: typeof payload.email === "string" && payload.email ? payload.email : null,
    orgId: typeof payload.org_id === "string" ? payload.org_id : null,
    globalRole: role === "super_admin" || role === "staff" ? role : "user",
    apps,
  };
}
