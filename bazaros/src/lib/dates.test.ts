import { describe, expect, it } from "vitest";
import { isIsoDate, isIsoMonth, sheetDateTime } from "./dates";

describe("dates from the address bar", () => {
  it.each(["2026-12-23", "2028-02-29"])("accepts %s", (d) => expect(isIsoDate(d)).toBe(true));
  it.each([undefined, "", "2026-13-01", "2026-13-45", "2026-02-30", "0000-01-01", "23/12/2026"])("rejects %s", (d) => expect(isIsoDate(d)).toBe(false));
  it("checks months", () => {
    expect(isIsoMonth("2026-12")).toBe(true);
    for (const m of ["2026-13", "2026-00", "0000-01", undefined]) expect(isIsoMonth(m)).toBe(false);
  });
});

it("exports times in the shop's timezone", () => {
  expect(sheetDateTime("2026-12-22T19:30:00Z")).toBe("2026-12-23 01:30");
});
