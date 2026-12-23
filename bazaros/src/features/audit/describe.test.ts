import { describe, expect, it } from "vitest";
import bn from "@/i18n/dictionaries/bn";
import en from "@/i18n/dictionaries/en";
import { AUDIT_GROUPS, auditDetail, auditLabel, isAuditGroup, isPlatformAction } from "./describe";

describe("auditLabel", () => {
  it("names known actions in both languages", () => {
    expect(auditLabel("sale.voided", en)).toBe("Bill voided");
    expect(auditLabel("sale.voided", bn)).toBe("বিল বাতিল");
  });
  it("uses the ledger / stock type labels for cash.* and stock.*", () => {
    expect(auditLabel("cash.owner_drawing", en)).toBe("Manual cash entry: Owner drawing");
    expect(auditLabel("stock.damage", bn)).toBe(`স্টক বদল: ${bn.labels.movementTypes.damage}`);
  });
  it("shows unknown actions as they are", () => {
    expect(auditLabel("something.new", en)).toBe("something.new");
  });
});

describe("auditDetail", () => {
  it("summarises a voided bill", () => {
    expect(auditDetail("sale.voided", { receipt_no: "MAIN-K7-000042", total: 1250.5 }, { status: "voided" }, en, "en")).toBe(
      "Bill MAIN-K7-000042 · ৳1,250.50",
    );
  });
  it("summarises a closing variance in Bangla digits", () => {
    const d = auditDetail("register.variance", null, { expected_cash: 5642.5, counted_cash: 5622.5, variance: -20 }, bn, "bn");
    expect(d).toContain("৫,৬৪২.৫০");
    expect(d).toContain("পার্থক্য");
  });
  it("summarises stock changes", () => {
    expect(auditDetail("stock.damage", null, { sku: "SOAP-1", quantity: -2, on_hand_after: 18 }, en, "en")).toBe("SOAP-1 · qty -2 · now 18 in stock");
  });
  it("summarises a plan change by Rupantorsoft", () => {
    const from = { plan: "starter", status: "trialing", ends_at: "2026-12-25T17:59:59Z" };
    expect(auditDetail("subscription.admin_changed", from, { plan: "growth", status: "active", ends_at: "2027-01-31T17:59:59+00:00" }, en, "en")).toBe(
      "Starter Free trial → Growth Active · until 31 Jan 2027",
    );
    expect(auditDetail("subscription.admin_changed", null, { plan: "free", status: "canceled", ends_at: null }, en, "en")).toBe("Free Canceled");
  });
  it("summarises team changes", () => {
    const who = { email: "a@b.test", role: "cashier" };
    expect(auditDetail("team.invited", null, who, en, "en")).toBe("a@b.test · Cashier");
    expect(auditDetail("team.role_changed", who, { ...who, role: "manager" }, en, "en")).toBe("a@b.test · Cashier → Manager");
    expect(auditDetail("team.removed", who, null, bn, "bn")).toBe("a@b.test · ক্যাশিয়ার");
    expect(auditDetail("team.removed", null, null, en, "en")).toBe("");
  });
  it("marks entries made by Rupantorsoft", () => {
    expect(isPlatformAction("subscription.admin_changed", null)).toBe(true);
    expect(isPlatformAction("subscription.paid", { provider: "manual" })).toBe(true);
    expect(isPlatformAction("subscription.paid", { provider: "bkash" })).toBe(false);
  });
  it("never throws on odd or missing data", () => {
    expect(auditDetail("sale.voided", null, null, en, "en")).toBe("");
    expect(auditDetail("register.variance", null, { expected_cash: "not a number" }, en, "en")).toBe("");
    expect(auditDetail("business.mode_changed", { business_type: "retail" }, { business_type: "service" }, en, "en")).toBe("Retail shop → Service business");
  });

  it("shows the old and new business name", () => {
    expect(auditDetail("business.renamed", { name: "Old", name_bn: null }, { name: "New", name_bn: "নতুন" }, en, "en")).toBe("Old → New / নতুন");
    expect(auditLabel("business.renamed", en)).toBe("Business name changed");
  });
});

it("has a label for every filter group", () => {
  for (const g of AUDIT_GROUPS) {
    expect(isAuditGroup(g)).toBe(true);
    expect(en.audit.groups[g]).toBeTruthy();
    expect(bn.audit.groups[g]).toBeTruthy();
  }
  expect(isAuditGroup("drop table")).toBe(false);
});
