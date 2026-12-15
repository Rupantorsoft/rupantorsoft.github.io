import type { BusinessType } from "@/lib/session";

export const SECTION_KEYS = ["pos", "inventory", "invoices", "contacts", "expenses", "cashflow", "closing", "settings"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

interface SectionInfo {
  /** Which workspace modes show this section. */
  modes: readonly BusinessType[];
}

// service mode hides the retail POS, barcode and stock screens (CLAUDE.md §2).
export const SECTIONS: Record<SectionKey, SectionInfo> = {
  pos: { modes: ["retail"] },
  inventory: { modes: ["retail"] },
  invoices: { modes: ["retail", "service"] },
  contacts: { modes: ["retail", "service"] },
  expenses: { modes: ["retail", "service"] },
  cashflow: { modes: ["retail", "service"] },
  closing: { modes: ["retail", "service"] },
  settings: { modes: ["retail", "service"] },
};

export function isSectionKey(value: string): value is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}

export function sectionsFor(mode: BusinessType): SectionKey[] {
  return SECTION_KEYS.filter((key) => SECTIONS[key].modes.includes(mode));
}

/** Where /app lands: the POS for shops, invoices for service businesses. */
export function homeSection(mode: BusinessType): SectionKey {
  return mode === "retail" ? "pos" : "invoices";
}
