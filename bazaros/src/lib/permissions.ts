import type { MemberRole } from "@/lib/session";

// UI hints only: the database (RLS + RPC role checks) is what actually enforces these.
export const canManage = (role: MemberRole) => role === "owner" || role === "manager";
/** The shop's owner ("Admin" in the Team table) manages the team; managers may look. */
export const canManageTeam = (role: MemberRole) => role === "owner";
export const canViewTeam = canManage;
export const canAccount = (role: MemberRole) => role === "owner" || role === "manager" || role === "accountant";
