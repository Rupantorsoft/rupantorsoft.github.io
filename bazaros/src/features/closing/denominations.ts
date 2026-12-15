import type { Poisha } from "@/lib/money";

/** Bangladeshi notes and coins in circulation, in taka (largest first). */
export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1] as const;

/** Total counted cash in poisha from note counts (+ any loose amount already in poisha). */
export function countTotal(counts: Readonly<Record<number, number>>, loose: Poisha = 0 as Poisha): Poisha {
  let total = loose as number;
  for (const d of DENOMINATIONS) {
    const n = counts[d] ?? 0;
    if (!Number.isInteger(n) || n < 0) continue;
    total += d * 100 * n;
  }
  return total as Poisha;
}
