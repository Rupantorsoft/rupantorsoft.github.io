import type { Dictionary } from "@/i18n/dictionaries/en";

/**
 * The ledger RPCs write fixed English memos for system entries ("Sale MAIN-K7-000042", "Due collection",
 * "Cash short at shift close", …). The ledger is append-only and the API keeps those values, so the UI
 * translates the known patterns when showing them. Anything else (a note someone typed) is shown as is.
 */
const PATTERNS: [RegExp, (t: Dictionary, m: RegExpMatchArray) => string][] = [
  [/^Sale (\S+)$/, (t, m) => t.ledgerMemo.sale.replace("{no}", m[1]!)],
  [/^Void (\S+)$/, (t, m) => t.ledgerMemo.void.replace("{no}", m[1]!)],
  [/^Expense (\S+)$/, (t, m) => t.ledgerMemo.expense.replace("{no}", m[1]!)],
  [/^Due collection$/, (t) => t.ledgerMemo.dueCollection],
  [/^Supplier payment$/, (t) => t.ledgerMemo.supplierPayment],
  [/^Cash over at shift close$/, (t) => t.ledgerMemo.cashOver],
  [/^Cash short at shift close$/, (t) => t.ledgerMemo.cashShort],
  [/^COD (.+)$/, (t, m) => t.ledgerMemo.cod.replace("{courier}", m[1]!)],
];

export function localizeMemo(memo: string | null | undefined, t: Dictionary): string | null {
  if (!memo) return null;
  for (const [re, fmt] of PATTERNS) {
    const m = memo.match(re);
    if (m) return fmt(t, m);
  }
  return memo;
}
