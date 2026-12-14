import { describe, expect, it } from "vitest";
import { resolveLang } from "./config";
import en from "./dictionaries/en";
import bn from "./dictionaries/bn";
import { fill } from "./format";

function keys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("dictionaries", () => {
  it("have the same keys and array lengths", () => expect(keys(bn)).toEqual(keys(en)));
  it("keep every {placeholder}", () => {
    const enMap = new Map(keys(en).map((k) => [k, k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], en)]));
    for (const k of keys(bn)) {
      const bnVal = k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], bn);
      const ph = (s: unknown) => String(s).match(/\{\w+\}/g)?.sort() ?? [];
      expect(ph(bnVal), k).toEqual(ph(enMap.get(k)));
    }
  });
  it("Bangla strings are actually Bangla", () => {
    expect(bn.landing.heroTitle).toMatch(/[ঀ-৿]/);
  });
});

describe("resolveLang", () => {
  it("prefers the cookie", () => expect(resolveLang("en", "bn-BD")).toBe("en"));
  it("falls back to Accept-Language", () => {
    expect(resolveLang(undefined, "bn-BD,bn;q=0.9,en;q=0.8")).toBe("bn");
    expect(resolveLang(undefined, "en-US,en;q=0.9")).toBe("en");
  });
  it("defaults to Bangla", () => expect(resolveLang("xx", null)).toBe("bn"));
});

describe("fill", () => {
  it("substitutes", () => expect(fill("Phase {phase}", { phase: 3 })).toBe("Phase 3"));
});
