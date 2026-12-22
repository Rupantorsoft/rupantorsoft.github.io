import { describe, expect, it } from "vitest";
import { adminHref, dhakaDay, pageNumber } from "./paging";

describe("admin paging", () => {
  it("reads page numbers safely", () => {
    expect(pageNumber(undefined)).toBe(1);
    expect(pageNumber("3")).toBe(3);
    expect(pageNumber("-2")).toBe(1);
    expect(pageNumber("abc")).toBe(1);
  });
  it("keeps the search and filter in links, and leaves out empty values", () => {
    expect(adminHref("/admin/businesses", { q: "রহিম & co", state: null, page: 2 })).toBe(
      "/admin/businesses?q=%E0%A6%B0%E0%A6%B9%E0%A6%BF%E0%A6%AE+%26+co&page=2",
    );
    expect(adminHref("/admin/businesses", { q: "", page: 1 })).toBe("/admin/businesses");
  });
  it("gives the day in Dhaka, not UTC", () => {
    expect(dhakaDay("2026-12-22T17:59:59Z")).toBe("2026-12-22");
    expect(dhakaDay("2026-12-22T18:00:00Z")).toBe("2026-12-23");
  });
});
