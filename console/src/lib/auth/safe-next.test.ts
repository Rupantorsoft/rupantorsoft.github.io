import { expect, it } from "vitest";
import { HOME, safeNext } from "./safe-next";

it("keeps paths on this site", () => {
  expect(safeNext("/saas/bazaros/app/pos?x=1#y")).toBe("/saas/bazaros/app/pos?x=1#y");
  expect(safeNext("/auth/reset")).toBe("/auth/reset");
});

it.each([undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com", "javascript:alert(1)", "evil", "/auth/login?next=/x", "/auth/logout", "/auth/token"])(
  "refuses %j",
  (raw) => expect(safeNext(raw)).toBe(HOME),
);
