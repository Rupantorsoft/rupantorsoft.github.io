import "server-only";

import { redirect } from "next/navigation";
import { requireWorkspace } from "@/lib/session";
import { canOpenSection, type SectionKey } from "./sections";

/**
 * For every page (and Server Action) under /app/<section>: signed in, has a workspace, and the
 * workspace mode + member role allow this section. Otherwise back to /app (the role's home).
 */
export async function requireSection(key: SectionKey) {
  const ctx = await requireWorkspace();
  if (!canOpenSection(key, ctx.workspace.businessType, ctx.workspace.role)) redirect("/app");
  return ctx;
}
