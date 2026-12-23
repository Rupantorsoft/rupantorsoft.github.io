import { describe, expect, it } from "vitest";
import { isSuperAdmin, productPanels } from "./access";
import { readAudit, readList } from "./params";
import { filterServices } from "./services";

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

describe("the ReachFlow catalog", () => {
  const service = (provider_service_id: number, display_name: string, more = {}) => ({ provider_service_id, display_name, provider_name: "FB page likes", platform: "facebook", is_active: true, paused_for_margin: false, ...more });
  const all = [service(12, "পেজ লাইক"), service(123, "Views", { provider_name: null, platform: "tiktok", is_active: false, paused_for_margin: true })];
  const ids = (wanted: object) => filterServices(all, { q: "", platform: null, status: null, ...wanted }).map((s) => s.provider_service_id);
  it("finds a service by either name or its exact ID", () => {
    expect(ids({ q: "LIKES" })).toEqual([12]);
    expect(ids({ q: "12" })).toEqual([12]);
  });
  it("combines the filters", () => {
    expect(ids({})).toEqual([12, 123]);
    expect(ids({ platform: "tiktok", status: "paused" })).toEqual([123]);
    expect(ids({ platform: "tiktok", status: "active" })).toEqual([]);
  });
});
