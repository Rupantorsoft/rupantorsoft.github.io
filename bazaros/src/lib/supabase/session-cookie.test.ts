import { describe, expect, it } from "vitest";
import { OWN_SESSIONS_END, ownSessionCookies, sessionCookieOptions, usesOwnSession } from "./session-cookie";

const own = { name: "sb-bazaros-auth.0", value: "x" };
const shared = { name: "rs-session.0", value: "x" };

describe("which session a request uses", () => {
  it("prefers the shared one", () => {
    expect(sessionCookieOptions([own, shared]).name).toBe("rs-session");
    expect(sessionCookieOptions([]).name).toBe("rs-session");
  });
  it("keeps BazarOS's own one until the end date", () => {
    expect(usesOwnSession([own], OWN_SESSIONS_END - 1)).toBe(true);
    expect(usesOwnSession([own], OWN_SESSIONS_END)).toBe(false);
  });
  it("ignores removed cookies, sign-in helpers and lookalikes", () => {
    expect(usesOwnSession([own, { ...shared, value: "" }], 0)).toBe(true);
    expect(ownSessionCookies([{ name: "sb-bazaros-auth-code-verifier", value: "x" }, { name: "sb-bazaros-auth2", value: "x" }, { name: "sb-bazaros-auth" }])).toEqual(["sb-bazaros-auth"]);
  });
});
