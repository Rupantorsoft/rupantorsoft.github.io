import "server-only";

import { notFound, redirect } from "next/navigation";
import { getUser, isPlatformAdmin, type SessionUser } from "@/lib/session";

/**
 * For every page and Server Action of the platform admin panel (/admin). Anyone else gets a plain 404,
 * so the panel doesn't announce itself. The database checks again in every bazaros_admin_* function.
 */
export async function requirePlatformAdmin(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login?next=/admin");
  if (!(await isPlatformAdmin())) notFound();
  return user;
}
