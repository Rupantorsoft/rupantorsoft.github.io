import { describe, expect, it } from "vitest";
import { canOpenSection, homeSection, sectionsFor } from "./sections";

describe("sections by mode and role", () => {
  it("retail owner sees everything", () => {
    expect(sectionsFor("retail", "owner")).toEqual([
      "pos", "inventory", "invoices", "contacts", "expenses", "cashflow", "closing", "audit", "settings",
    ]);
  });
  it("service mode never shows POS or stock", () => {
    for (const role of ["owner", "manager", "cashier", "accountant"] as const) {
      expect(sectionsFor("service", role)).not.toContain("pos");
      expect(sectionsFor("service", role)).not.toContain("inventory");
    }
  });
  it("a cashier gets the counter only", () => {
    expect(sectionsFor("retail", "cashier")).toEqual(["pos", "contacts", "closing", "settings"]);
    for (const key of ["expenses", "cashflow", "audit", "inventory", "invoices"] as const) {
      expect(canOpenSection(key, "retail", "cashier")).toBe(false);
    }
  });
  it("an accountant has the books but not the till", () => {
    expect(canOpenSection("pos", "retail", "accountant")).toBe(false);
    expect(canOpenSection("closing", "retail", "accountant")).toBe(false);
    expect(canOpenSection("audit", "retail", "accountant")).toBe(true);
  });
  it("home is always a section the role can open", () => {
    for (const mode of ["retail", "service"] as const) {
      for (const role of ["owner", "manager", "cashier", "accountant"] as const) {
        expect(canOpenSection(homeSection(mode, role), mode, role)).toBe(true);
      }
    }
    expect(homeSection("retail", "cashier")).toBe("pos");
    expect(homeSection("service", "cashier")).toBe("contacts");
    expect(homeSection("retail", "accountant")).toBe("cashflow");
  });
});
