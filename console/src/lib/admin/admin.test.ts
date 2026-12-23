import { describe, expect, it } from "vitest";
import { isSuperAdmin, productPanels } from "./access";
import { readAudit, readList } from "./params";

describe("access", () => {
  it("makes only a CMS super admin a super admin", () => {
    expect(isSuperAdmin({ cms: "super_admin" })).toBe(true);
    expect(isSuperAdmin({ cms: "editor", bazaros: "admin" })).toBe(false);
    expect(isSuperAdmin({})).toBe(false);
    expect(productPanels({ cms: "editor", bazaros: "admin" })).toEqual(["bazaros"]);
  });
});

describe("page parameters", () => {
  it("ignores an offset that is not a row number", () => {
    expect(readList({ q: " rahim ", offset: "50" })).toEqual({ q: "rahim", offset: 50 });
    for (const offset of ["-1", "1.5", "x", "1e99", undefined]) expect(readList({ offset }).offset).toBe(0);
  });
  it("ignores an unknown log or a broken time", () => {
    const at = "2026-12-23T10:00:00.123456+00:00";
    expect(readAudit({ source: "cms", before: at })).toEqual({ source: "cms", before: at });
    expect(readAudit({ source: "toString", before: "yesterday" })).toEqual({ source: null, before: null });
  });
});
