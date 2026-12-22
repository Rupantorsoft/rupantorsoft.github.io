import "server-only";

import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";
import { canOpenSection, type SectionKey } from "./sections";

/**
 * For every page (and Server Action) under /app/<section>: signed in, has a workspace, and the
 * workspace mode + member role allow this section. Otherwise back to /app (the role's home).
 * A shop locked by its plan goes to /app/locked; only billing passes allowLocked.
 */
export async function requireSection(key: SectionKey, { allowLocked = false } = {}) {
  const ctx = await requireWorkspace();
  if (ctx.planNotice?.locked && !allowLocked) redirect("/app/locked");
  if (!canOpenSection(key, ctx.workspace.businessType, ctx.workspace.role)) redirect("/app");
  return ctx;
}
