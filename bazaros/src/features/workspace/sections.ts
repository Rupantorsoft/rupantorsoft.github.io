import type { BusinessType } from "@/lib/session";

export const SECTION_KEYS = ["pos", "inventory", "invoices", "contacts", "expenses", "cashflow", "closing", "settings"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

interface SectionInfo {
  /** Which workspace modes show this section. */
  modes: readonly BusinessType[];
  /** The phase that builds the screen (settings already exists). */
  phase: 3 | 4 | 2;
}

// service mode hides the retail POS, barcode and stock screens (CLAUDE.md §2).
export const SECTIONS: Record<SectionKey, SectionInfo> = {
  pos: { modes: ["retail"], phase: 3 },
  inventory: { modes: ["retail"], phase: 4 },
  invoices: { modes: ["retail", "service"], phase: 4 },
  contacts: { modes: ["retail", "service"], phase: 4 },
  expenses: { modes: ["retail", "service"], phase: 4 },
  cashflow: { modes: ["retail", "service"], phase: 4 },
  closing: { modes: ["retail", "service"], phase: 4 },
  settings: { modes: ["retail", "service"], phase: 2 },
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
