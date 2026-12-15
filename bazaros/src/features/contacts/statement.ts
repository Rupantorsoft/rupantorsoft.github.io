import { toPoisha, type Poisha } from "@/lib/money";

/** Adds a running balance (integer poisha) to statement lines that are sorted oldest first. */
export function withRunningBalance<T extends { debit: number | null; credit: number | null }>(lines: readonly T[]): { rows: (T & { balance: Poisha })[]; balance: Poisha } {
  let running = 0;
  const rows = lines.map((l) => {
    running += toPoisha(l.debit ?? 0) - toPoisha(l.credit ?? 0);
    return { ...l, balance: running as Poisha };
  });
  return { rows, balance: running as Poisha };
}
