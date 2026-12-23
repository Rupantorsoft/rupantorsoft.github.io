import type { Dictionary as Dict } from "@/i18n/dictionaries/en";
import type { Lang } from "@/i18n/config";
import { formatDate } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { teamRoleLabel } from "@/features/team/roles";
import { formatBDT, toPoisha } from "@/lib/money";

/** Filter groups shown on /app/audit. Each is a prefix of audit_logs.action. */
export const AUDIT_GROUPS = ["sale", "expense", "invoice", "cash", "stock", "register", "subscription", "business", "team"] as const;
export type AuditGroup = (typeof AUDIT_GROUPS)[number];

export function isAuditGroup(v: string | undefined): v is AuditGroup {
  return !!v && (AUDIT_GROUPS as readonly string[]).includes(v);
}

type Json = Record<string, unknown> | null;

function str(v: unknown): string | null {
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

function money(v: unknown, lang: Lang): string | null {
  const s = str(v);
  if (s === null) return null;
  try {
    return formatBDT(toPoisha(s), { lang });
  } catch {
    return null;
  }
}

/** A human label for an audit action ("sale.voided" → "Bill voided"). Unknown actions show as-is. */
export function auditLabel(action: string, t: Dict): string {
  const [group, rest = ""] = action.split(".", 2) as [string, string?];
  if (group === "cash" && rest in t.labels.entryTypes) {
    return fill(t.audit.cashEntry, { type: t.labels.entryTypes[rest as keyof Dict["labels"]["entryTypes"]] });
  }
  if (group === "stock" && rest in t.labels.movementTypes) {
    return fill(t.audit.stockEntry, { type: t.labels.movementTypes[rest as keyof Dict["labels"]["movementTypes"]] });
  }
  const known = (t.audit.actions as Record<string, Record<string, string> | undefined>)[group];
  return known?.[rest] ?? action;
}

/** Entries made by Rupantorsoft's own staff (the platform admin panel), not by someone in the shop. */
export function isPlatformAction(action: string, newData: Json): boolean {
  return action === "subscription.admin_changed" || (action === "subscription.paid" && newData?.provider === "manual");
}

/** One-line summary of what changed, built from the row's JSON. Never throws on odd data. */
export function auditDetail(action: string, oldData: Json, newData: Json, t: Dict, lang: Lang): string {
  const o = oldData ?? {};
  const n = newData ?? {};
  const parts: string[] = [];
  const push = (template: string, vars: Record<string, string | null>) => {
    if (Object.values(vars).some((v) => v === null)) return;
    parts.push(fill(template, vars as Record<string, string>));
  };
  const d = t.audit.detail;
  const digits = (v: unknown) => {
    const s = str(v);
    return s === null ? null : localDigits(s, lang);
  };

  switch (action) {
    case "sale.voided":
      push(d.bill, { no: str(o.receipt_no) });
      push(d.total, { amount: money(o.total, lang) });
      break;
    case "sale.price_override": {
      push(d.bill, { no: str(n.receipt_no) });
      const lines = Array.isArray(n.lines) ? n.lines.length : 0;
      if (lines > 0) push(d.lines, { count: localDigits(lines, lang) });
      const disc = money(n.bill_discount, lang);
      if (disc && toPoisha(String(n.bill_discount)) > 0) push(d.discount, { amount: disc });
      break;
    }
    case "expense.backdated":
      push(d.expense, { no: str(n.expense_no) });
      push(d.total, { amount: money(n.amount, lang) });
      push(d.backdated, { date: digits(n.expense_date), today: digits(n.recorded_on) });
      break;
    case "expense.voided":
      push(d.expense, { no: str(o.expense_no) });
      push(d.total, { amount: money(o.amount, lang) });
      break;
    case "invoice.voided":
      push(d.invoice, { no: str(o.invoice_no) });
      push(d.total, { amount: money(o.total, lang) });
      break;
    case "register.variance":
      push(d.expected, { amount: money(n.expected_cash, lang) });
      push(d.counted, { amount: money(n.counted_cash, lang) });
      push(d.variance, { amount: money(n.variance, lang) });
      break;
    case "register.opening_mismatch":
      push(d.ledger, { amount: money(n.ledger_balance, lang) });
      push(d.openingFloat, { amount: money(n.opening_float, lang) });
      break;
    case "business.mode_changed": {
      const from = str(o.business_type);
      const to = str(n.business_type);
      if (from && to && from in t.app.mode && to in t.app.mode) {
        parts.push(`${t.app.mode[from as keyof Dict["app"]["mode"]]} → ${t.app.mode[to as keyof Dict["app"]["mode"]]}`);
      }
      break;
    }
    case "business.renamed": {
      const side = (j: Record<string, unknown>) => [str(j.name), str(j.name_bn)].filter(Boolean).join(" / ");
      parts.push([side(o), side(n)].filter(Boolean).join(" → "));
      break;
    }
    case "subscription.paid":
      if (typeof n.plan === "string" && n.plan in t.plans) parts.push(t.plans[n.plan as keyof Dict["plans"]].name);
      push(d.total, { amount: money(n.amount, lang) });
      push(d.trx, { id: str(n.trx_id) });
      break;
    case "subscription.admin_changed": {
      const plan = (v: unknown) => (typeof v === "string" && v in t.plans ? t.plans[v as keyof Dict["plans"]].name : null);
      const status = (v: unknown) => (typeof v === "string" && v in t.billing.status ? t.billing.status[v as keyof Dict["billing"]["status"]] : null);
      const side = (j: Record<string, unknown>) => [plan(j.plan), status(j.status)].filter(Boolean).join(" ");
      parts.push([side(o), side(n)].filter(Boolean).join(" → "));
      if (n.status !== "canceled" && typeof n.ends_at === "string" && !Number.isNaN(Date.parse(n.ends_at))) {
        push(d.until, { date: formatDate(n.ends_at, lang) });
      }
      break;
    }
    case "subscription.amount_mismatch":
      push(d.expected, { amount: money(o.expected, lang) });
      push(d.received, { amount: money(n.received, lang) });
      break;
    case "team.invited":
    case "team.joined":
    case "team.removed":
    case "team.role_changed": {
      const role = (v: unknown) => (typeof v === "string" && v in t.app.role ? teamRoleLabel(t, v as keyof Dict["app"]["role"]) : null);
      push("{email}", { email: str(n.email) ?? str(o.email) });
      parts.push([role(o.role), role(n.role)].filter(Boolean).join(" → "));
      break;
    }
    default:
      if (action.startsWith("cash.")) push(d.total, { amount: money(n.amount, lang) });
      if (action.startsWith("stock.")) {
        push(d.sku, { sku: str(n.sku) });
        push(d.qty, { qty: digits(n.quantity) });
        push(d.onHand, { qty: digits(n.on_hand_after) });
      }
  }
  return parts.filter(Boolean).join(" · ");
}
