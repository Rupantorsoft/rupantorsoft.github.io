import { describe, expect, it } from "vitest";
import bn from "@/i18n/dictionaries/bn";
import en from "@/i18n/dictionaries/en";
import { canManageTeam, canViewTeam } from "@/lib/permissions";
import { isAssignableRole, normalizeEmail, roleScreens, TEAM_ROLES, teamRoleLabel } from "./roles";

describe("team roles", () => {
  it("shows the owner as Admin", () => {
    expect(teamRoleLabel(en, "owner")).toBe("Admin");
    expect(teamRoleLabel(bn, "owner")).toBe("অ্যাডমিন");
    expect(teamRoleLabel(en, "manager")).toBe("Manager");
  });
  it("never lets anyone be made an owner", () => {
    expect(isAssignableRole("owner")).toBe(false);
    expect(isAssignableRole("cashier")).toBe(true);
    expect(isAssignableRole("")).toBe(false);
  });
  it("only the owner manages; managers may look", () => {
    expect(TEAM_ROLES.filter(canManageTeam)).toEqual(["owner"]);
    expect(TEAM_ROLES.filter(canViewTeam)).toEqual(["owner", "manager"]);
  });
  it("lists the screens for the shop's mode", () => {
    expect(roleScreens(en, "retail", "cashier")).toBe("Opens: Counter POS, Customers & suppliers, Cash closing");
    expect(roleScreens(en, "service", "cashier")).not.toContain("POS");
  });
});

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => expect(normalizeEmail("  Karim@Shop.COM ")).toBe("karim@shop.com"));
  it("refuses anything else", () => {
    for (const bad of ["", "karim", "karim@shop", "a b@shop.com", `${"a".repeat(250)}@shop.com`]) expect(normalizeEmail(bad)).toBeNull();
  });
});
