import { describe, expect, it } from "vitest";
import { countTotal } from "./denominations";

describe("countTotal", () => {
  it("adds notes and loose cash in poisha", () => {
    expect(countTotal({ 1000: 5, 500: 1, 100: 3, 2: 2 }, 50 as never)).toBe(5_80_450);
    expect(countTotal({})).toBe(0);
    expect(countTotal({ 100: -2, 50: 1.5, 20: 1 })).toBe(2000); // bad counts are ignored
  });
});
