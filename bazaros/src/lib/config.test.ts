import { afterEach, describe, expect, it, vi } from "vitest";
import { authCallbackUrl, BASE_PATH, siteUrl, withBasePath } from "./config";

afterEach(() => vi.unstubAllEnvs());

describe("base path", () => {
  it("is /saas/bazaros", () => expect(BASE_PATH).toBe("/saas/bazaros"));
  it("prefixes once", () => {
    expect(withBasePath("/api/health")).toBe("/saas/bazaros/api/health");
    expect(withBasePath("/")).toBe("/saas/bazaros");
    expect(withBasePath("/saas/bazaros/api/x")).toBe("/saas/bazaros/api/x");
    expect(() => withBasePath("api/x")).toThrow();
  });
});

describe("site URL and auth callback", () => {
  it("uses NEXT_PUBLIC_SITE_URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rupantorsoft.com/saas/bazaros/");
    expect(siteUrl()).toBe("https://rupantorsoft.com/saas/bazaros");
    expect(authCallbackUrl()).toBe("https://rupantorsoft.com/saas/bazaros/auth/callback");
    expect(authCallbackUrl("/app/pos")).toBe("https://rupantorsoft.com/saas/bazaros/auth/callback?next=%2Fapp%2Fpos");
  });
  it("rejects a site URL without the base path", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://rupantorsoft.com");
    expect(() => siteUrl()).toThrow(/must end with \/saas\/bazaros/);
  });
});
