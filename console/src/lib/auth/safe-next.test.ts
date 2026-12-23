import { expect, it } from "vitest";
import { HOME, isOurs, safeNext } from "./safe-next";

it("keeps paths on this site", () => {
  expect(safeNext("/saas/bazaros/app/pos?x=1#y")).toBe("/saas/bazaros/app/pos?x=1#y");
  expect(safeNext("/auth/reset")).toBe("/auth/reset");
});

it.each([undefined, "", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "/.//evil.com", "javascript:alert(1)", "evil", "/auth/login?next=/x", "/auth/logout", "/auth/token"])(
  "refuses %j",
  (raw) => expect(safeNext(raw)).toBe(HOME),
);

it("knows which pages this app serves", () => {
  for (const path of ["/app", "/app/settings/team", "/admin", "/admin?x=1", "/admin/audit", "/auth/reset"]) expect(isOurs(path)).toBe(true);
  for (const path of ["/admin/cms/", "/admin/cms", "/admin/cms/#/users", "/content/?type=post", "/application", "/saas/bazaros"]) expect(isOurs(path)).toBe(false);
});
