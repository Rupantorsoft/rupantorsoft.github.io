import { describe, expect, it } from "vitest";
import {
  formatBDT, formatQty, groupLakh, lineTotal, milliToDecimalString, sumPoisha,
  toBanglaDigits, toDecimalString, toMilli, toPoisha, type Poisha,
} from "./money";

describe("toPoisha", () => {
  it("parses decimal strings and JSON numbers exactly", () => {
    expect(toPoisha("5622.50")).toBe(562250);
    expect(toPoisha(5622.5)).toBe(562250);
    expect(toPoisha("0.1")).toBe(10);
    expect(toPoisha(0.29)).toBe(29); // 0.29 * 100 === 28.999999999999996 in float maths
  });
  it("handles the NUMERIC(14,2) maximum", () => {
    expect(toPoisha("999999999999.99")).toBe(99999999999999);
    expect(toPoisha(999999999999.99)).toBe(99999999999999);
  });
  it("handles negatives and zero", () => {
    expect(toPoisha("-20.00")).toBe(-2000);
    expect(toPoisha("-0.00")).toBe(0);
  });
  it("rejects garbage and extra precision", () => {
    expect(() => toPoisha("12.345")).toThrow(/decimal places/);
    expect(() => toPoisha("1e3")).toThrow();
    expect(() => toPoisha("৳12")).toThrow();
    expect(() => toPoisha(Number.NaN)).toThrow();
  });
  it("accepts trailing zeros beyond the scale", () => {
    expect(toPoisha("12.3400")).toBe(1234);
  });
});

describe("decimal strings for RPC payloads", () => {
  it("round-trips", () => {
    expect(toDecimalString(toPoisha("392.5"))).toBe("392.50");
    expect(toDecimalString(-5 as Poisha)).toBe("-0.05");
    expect(milliToDecimalString(toMilli("2.5"))).toBe("2.500");
  });
});

describe("lineTotal matches Postgres round(qty * price, 2)", () => {
  it.each([
    ["75.00", "2.5", "187.50"],
    ["175.00", "2", "350.00"],
    ["33.33", "0.333", "11.10"], // 11.09889 → 11.10
    ["0.05", "0.1", "0.01"], // 0.005 → 0.01 (half away from zero)
    ["0.05", "0.09", "0.00"], // 0.0045 → 0.00
    ["999999999.99", "999.999", "999998999990.00"], // BigInt path
  ])("%s × %s = %s", (price, qty, want) => {
    expect(toDecimalString(lineTotal(toPoisha(price), toMilli(qty)))).toBe(want);
  });
});

describe("formatting", () => {
  it("groups in lakh/crore", () => {
    expect(groupLakh("1")).toBe("1");
    expect(groupLakh("1234")).toBe("1,234");
    expect(groupLakh("123456")).toBe("1,23,456");
    expect(groupLakh("12345678")).toBe("1,23,45,678");
  });
  it("formats BDT in English and Bangla", () => {
    expect(formatBDT(toPoisha("123456.5"))).toBe("৳1,23,456.50");
    expect(formatBDT(toPoisha("123456.5"), { lang: "bn" })).toBe("৳১,২৩,৪৫৬.৫০");
    expect(formatBDT(toPoisha("-20"), { decimals: "auto" })).toBe("-৳20");
    expect(formatBDT(toPoisha("0"), { symbol: false })).toBe("0.00");
  });
  it("formats quantities", () => {
    expect(formatQty(toMilli("2.500"))).toBe("2.5");
    expect(formatQty(toMilli("97.5"), "bn")).toBe("৯৭.৫");
    expect(formatQty(toMilli("10"))).toBe("10");
  });
  it("converts digits", () => {
    expect(toBanglaDigits("2026-12-15")).toBe("২০২৬-১২-১৫");
  });
  it("sums", () => {
    expect(sumPoisha([toPoisha("0.1"), toPoisha("0.2")])).toBe(30);
  });
});

describe("amount input", () => {
  it("parses what cashiers type", async () => {
    const { parseAmountInput, parseQtyInput, poishaToInput } = await import("./money");
    expect(parseAmountInput("1200")).toBe(120000);
    expect(parseAmountInput("১,২০০.৫০")).toBe(120050);
    expect(parseAmountInput("৳ 99.5")).toBe(9950);
    expect(parseAmountInput("12.")).toBe(1200);
    expect(parseAmountInput("")).toBeNull();
    expect(parseAmountInput("-5")).toBeNull();
    expect(parseAmountInput("1.234")).toBeNull();
    expect(parseQtyInput("২.৫")).toBe(2500);
    expect(poishaToInput(toPoisha("123.45"))).toBe("123.45");
    expect(poishaToInput(toPoisha("123"))).toBe("123");
  });
});
