import type { Dictionary } from "@/i18n/dictionaries/en";
import { fill } from "@/i18n/format";

const CODES = ["not_authorized", "invalid_input", "invalid_state", "overpayment", "insufficient_stock", "not_found", "plan_ended",
  "already_member", "protected_member"] as const;

/**
 * Our RPCs raise '<code>: <detail>' (see 003_ledger_rpcs_and_views.sql). Turn that into the user's language;
 * the detail (English, technical) is kept so support can tell cases apart.
 */
export function rpcErrorMessage(t: Dictionary, error: { message: string; code?: string } | null | undefined): string {
  const message = error?.message ?? "";
  const match = /^([a-z_]+):\s*(.*)$/s.exec(message);
  const code = match?.[1];
  const detail = match?.[2] ?? message;
  if (code && (CODES as readonly string[]).includes(code)) {
    return fill(t.errors[code as (typeof CODES)[number]], { detail });
  }
  if (error?.code === "42501") return t.errors.not_authorized;
  return fill(t.errors.unknown, { detail: message || "—" });
}
