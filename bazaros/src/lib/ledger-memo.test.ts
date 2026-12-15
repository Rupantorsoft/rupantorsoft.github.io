import { describe, expect, it } from "vitest";
import bn from "@/i18n/dictionaries/bn";
import en from "@/i18n/dictionaries/en";
import { localizeMemo } from "./ledger-memo";

describe("localizeMemo", () => {
  it.each([
    ["Sale MAIN-K7Q2-000042", "বিক্রি MAIN-K7Q2-000042"],
    ["Void E-000003", "বাতিল E-000003"],
    ["Expense E-000007", "খরচ E-000007"],
    ["Due collection", "বাকি আদায়"],
    ["Supplier payment", "সাপ্লায়ারকে পেমেন্ট"],
    ["Cash short at shift close", "ক্যাশ মিলানোয় কম"],
    ["Cash over at shift close", "ক্যাশ মিলানোয় বেশি"],
    ["COD Pathao PT-123", "COD সেটেলমেন্ট: Pathao PT-123"],
  ])("%s → %s", (memo, want) => expect(localizeMemo(memo, bn)).toBe(want));

  it("leaves typed notes and English mode alone", () => {
    expect(localizeMemo("Tea for staff", bn)).toBe("Tea for staff");
    expect(localizeMemo("Sale MAIN-K7Q2-000042", en)).toBe("Sale MAIN-K7Q2-000042");
    expect(localizeMemo("Sales of the day", bn)).toBe("Sales of the day");
    expect(localizeMemo(null, bn)).toBeNull();
  });
});
