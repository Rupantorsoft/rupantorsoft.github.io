import type { Dictionary } from "@/i18n/dictionaries/en";
import { fill } from "@/i18n/format";
import type { BusinessType, MemberRole } from "@/lib/session";
import { sectionsFor } from "@/features/workspace/sections";

/** All roles, strongest first. "owner" is the shop's Admin. */
export const TEAM_ROLES = ["owner", "manager", "cashier", "accountant"] as const satisfies readonly MemberRole[];

/** What an Admin can give someone. Never "owner": Admin rows are protected, so it could not be undone. */
export const ASSIGNABLE_ROLES = ["manager", "cashier", "accountant"] as const satisfies readonly MemberRole[];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export function isAssignableRole(value: string): value is AssignableRole {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

export function teamRoleLabel(t: Dictionary, role: MemberRole): string {
  return role === "owner" ? t.team.admin : t.app.role[role];
}

/** The screens a role opens, read from the same table the page guard uses, so the help text can't drift. */
export function roleScreens(t: Dictionary, mode: BusinessType, role: MemberRole): string {
  const names = sectionsFor(mode, role).filter((key) => key !== "settings").map((key) => t.app.sections[key]);
  return fill(t.team.opens, { sections: names.join(", ") });
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trimmed and lower-cased, or null if it isn't an email address. The database checks the same. */
export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  return email.length <= 254 && EMAIL.test(email) ? email : null;
}
