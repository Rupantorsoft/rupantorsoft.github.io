import type { MemberRole } from "@/lib/session";

// UI hints only: the database (RLS + RPC role checks) is what actually enforces these.
export const canManage = (role: MemberRole) => role === "owner" || role === "manager";
export const canAccount = (role: MemberRole) => role === "owner" || role === "manager" || role === "accountant";
