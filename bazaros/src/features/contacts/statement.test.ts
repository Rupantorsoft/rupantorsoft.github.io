import { describe, expect, it } from "vitest";
import { withRunningBalance } from "./statement";

describe("withRunningBalance", () => {
  it("keeps an exact running balance in poisha", () => {
    const { rows, balance } = withRunningBalance([
      { debit: 1250.5, credit: 0 },
      { debit: 0.1, credit: 0 },
      { debit: 0.2, credit: 0 },
      { debit: 0, credit: 300 },
    ]);
    expect(rows.map((r) => r.balance)).toEqual([125050, 125060, 125080, 95080]);
    expect(balance).toBe(95080); // 0.1 + 0.2 never becomes 0.30000000000000004
  });
});
