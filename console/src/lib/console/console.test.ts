import { describe, expect, it } from "vitest";
import { splitApps } from "./apps";
import { planLine } from "./plan";
import { mergeTeam, type ShopTeam } from "./team";

describe("splitApps", () => {
  it("offers an app the organization lacks, but not one that was turned off for it", () => {
    expect(splitApps(["reachflow"], ["postpilot"])).toEqual({ mine: ["reachflow"], more: ["bazaros"] });
  });
  it("ignores apps it does not know", () => {
    expect(splitApps(["other", "bazaros"], null)).toEqual({ mine: ["bazaros"], more: ["postpilot", "reachflow"] });
  });
});

describe("mergeTeam", () => {
  const shop = (id: string, canEdit: boolean, ...members: [string, "owner" | "cashier"][]): ShopTeam => ({
    id, name: id, canEdit, members: members.map(([email, role]) => ({ id: `${id}-${email}`, email, role, pending: false, is_self: false })),
  });

  it("shows one person once, with every shop, and never lets an owner be edited", () => {
    const team = mergeTeam([shop("a", true, ["me@x.com", "owner"], ["Rahim@x.com", "cashier"]), shop("b", false, ["rahim@x.com", "cashier"])], [], "me@x.com");
    expect(team.map((p) => [p.isSelf, p.shops.map((s) => [s.shopId, s.canEdit])])).toEqual([
      [true, [["a", false]]],
      [false, [["a", true], ["b", false]]],
    ]);
  });
  it("leaves out someone whose last shop role was just removed", () => {
    const old = { email: "gone@x.com", name: null, org_role: "member" as const, apps: { bazaros: "cashier" } };
    expect(mergeTeam([], [old], "me@x.com")).toEqual([]);
    expect(mergeTeam([], [{ ...old, apps: { postpilot: "editor" } }], "me@x.com")).toHaveLength(1);
  });
});

describe("planLine", () => {
  const now = new Date("2026-12-24T00:00:00Z");
  const sub = { plan: "growth", status: "active", trial_ends_at: null, current_period_end: "2027-03-10T00:00:00Z" };
  it("warns once the paid time is over, even while the status still says active", () => {
    expect(planLine(sub, now)).toEqual({ text: "১০ মার্চ, ২০২৭ পর্যন্ত পরিশোধিত", warn: false });
    expect(planLine({ ...sub, current_period_end: "2026-12-01T00:00:00Z" }, now).warn).toBe(true);
    expect(planLine({ ...sub, status: "past_due" }, now).warn).toBe(true);
    expect(planLine(undefined, now).warn).toBe(true);
  });
});
