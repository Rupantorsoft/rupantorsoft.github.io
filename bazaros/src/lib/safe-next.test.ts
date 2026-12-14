import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it.each([
    [undefined, "/app"],
    ["", "/app"],
    ["/app/pos", "/app/pos"],
    ["/app/invoices?status=due", "/app/invoices?status=due"],
    ["/saas/bazaros/app/pos", "/app/pos"],
    ["/saas/bazaros", "/"],
    ["/onboarding", "/onboarding"],
  ])("keeps %j → %j", (input, want) => expect(safeNext(input)).toBe(want));

  it.each([
    "https://evil.example/phish",
    "//evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "javascript:alert(1)",
    "app/pos",
    "/login",
    "/signup?next=/app",
    "/auth/callback",
    "/app\u0000",
  ])("rejects %j", (input) => expect(safeNext(input)).toBe("/app"));
});
