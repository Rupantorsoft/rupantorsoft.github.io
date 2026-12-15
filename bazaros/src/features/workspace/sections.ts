import type { BusinessType, MemberRole } from "@/lib/session";

export const SECTION_KEYS = [
  "pos", "inventory", "invoices", "contacts", "expenses", "cashflow", "closing", "audit", "settings",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

interface SectionInfo {
  /** Which workspace modes show this section. */
  modes: readonly BusinessType[];
  /** Which member roles may open it. The database (RLS + RPC role checks) enforces the data side too. */
  roles: readonly MemberRole[];
}

const ALL: readonly MemberRole[] = ["owner", "manager", "cashier", "accountant"];
const BACK_OFFICE: readonly MemberRole[] = ["owner", "manager", "accountant"];

// service mode hides the retail POS, barcode and stock screens (CLAUDE.md §2).
// Cashiers work the counter: POS, dues (contacts) and their own shift closing. They never see
// expenses, non-cash money, stock value or the audit log (CLAUDE.md §4c).
export const SECTIONS: Record<SectionKey, SectionInfo> = {
  pos: { modes: ["retail"], roles: ["owner", "manager", "cashier"] },
  inventory: { modes: ["retail"], roles: BACK_OFFICE },
  invoices: { modes: ["retail", "service"], roles: BACK_OFFICE },
  contacts: { modes: ["retail", "service"], roles: ALL },
  expenses: { modes: ["retail", "service"], roles: BACK_OFFICE },
  cashflow: { modes: ["retail", "service"], roles: BACK_OFFICE },
  closing: { modes: ["retail", "service"], roles: ["owner", "manager", "cashier"] },
  audit: { modes: ["retail", "service"], roles: BACK_OFFICE },
  settings: { modes: ["retail", "service"], roles: ALL },
};

export function isSectionKey(value: string): value is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}

export function canOpenSection(key: SectionKey, mode: BusinessType, role: MemberRole): boolean {
  const s = SECTIONS[key];
  return s.modes.includes(mode) && s.roles.includes(role);
}

export function sectionsFor(mode: BusinessType, role: MemberRole): SectionKey[] {
  return SECTION_KEYS.filter((key) => canOpenSection(key, mode, role));
}

/** Where /app lands: the POS for shop counters, invoices for service businesses, else the first allowed section. */
export function homeSection(mode: BusinessType, role: MemberRole): SectionKey {
  const preferred: SectionKey = mode === "retail" ? (role === "accountant" ? "cashflow" : "pos") : "invoices";
  if (canOpenSection(preferred, mode, role)) return preferred;
  return sectionsFor(mode, role)[0] ?? "settings";
}

/** Sections in the top bar's pill menu; audit and settings live in the account menu (like ReachFlow's wallet). */
export const MENU_ONLY: readonly SectionKey[] = ["audit", "settings"];

export function navSectionsFor(mode: BusinessType, role: MemberRole): SectionKey[] {
  return sectionsFor(mode, role).filter((key) => !MENU_ONLY.includes(key));
}

/** The top bar's main action: a new sale at the counter, otherwise a new invoice (null if neither is allowed). */
export function primaryAction(mode: BusinessType, role: MemberRole): { href: string; key: "newSale" | "newInvoice" } | null {
  if (canOpenSection("pos", mode, role)) return { href: "/app/pos", key: "newSale" };
  if (canOpenSection("invoices", mode, role)) return { href: "/app/invoices/new", key: "newInvoice" };
  return null;
}
