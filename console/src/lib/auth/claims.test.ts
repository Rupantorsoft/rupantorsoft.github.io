import { describe, expect, it } from "vitest";
import { readClaims } from "./claims";

describe("readClaims", () => {
  it("reads the claims the token hook adds", () => {
    expect(
      readClaims({ sub: "u1", email: "a@b.co", org_id: "o1", global_role: "staff", app_entitlements: { bazaros: "owner", reachflow: "owner" } }),
    ).toEqual({ userId: "u1", email: "a@b.co", orgId: "o1", globalRole: "staff", apps: { bazaros: "owner", reachflow: "owner" } });
  });

  it("gives the least access when the hook failed or is off", () => {
    expect(readClaims({ sub: "u1", email: "a@b.co", role: "authenticated" })).toEqual({
      userId: "u1", email: "a@b.co", orgId: null, globalRole: "user", apps: {},
    });
  });

  it("ignores values it doesn't know", () => {
    const session = readClaims({ sub: "u1", global_role: "root", org_id: 7, app_entitlements: { bazaros: true, other: "owner", postpilot: "editor" } });
    expect(session).toMatchObject({ globalRole: "user", orgId: null, apps: { postpilot: "editor" } });
    expect(readClaims({ sub: "u1", app_entitlements: ["bazaros"] })?.apps).toEqual({});
  });

  it("has no session without a user id", () => {
    expect(readClaims(null)).toBeNull();
    expect(readClaims({ email: "a@b.co" })).toBeNull();
  });
});
