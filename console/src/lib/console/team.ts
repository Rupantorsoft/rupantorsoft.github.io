import type { ShopRole } from "./roles";

export interface ShopMember {
  id: string;
  email: string;
  role: ShopRole;
  pending: boolean;
  is_self: boolean;
}
export interface OrgPerson {
  email: string | null;
  name: string | null;
  org_role: "owner" | "admin" | "member";
  apps: Record<string, string>;
}
export interface TeamPerson {
  email: string;
  name: string | null;
  isSelf: boolean;
  shops: { shopId: string; shopName: string; canEdit: boolean; member: ShopMember }[];
  /** Their role in Post Pilot, which has no team screen of its own yet. */
  postpilot: string | null;
}
export interface ShopTeam {
  id: string;
  name: string;
  canEdit: boolean;
  members: ShopMember[];
}

/** One list of people from every shop's team and the organization. The shops' own lists decide shop roles. */
export function mergeTeam(shops: ShopTeam[], people: OrgPerson[], selfEmail: string | null): TeamPerson[] {
  const byEmail = new Map<string, TeamPerson>();
  const person = (email: string) => {
    const key = email.toLowerCase();
    let found = byEmail.get(key);
    if (!found) byEmail.set(key, (found = { email, name: null, isSelf: key === selfEmail?.toLowerCase(), shops: [], postpilot: null }));
    return found;
  };
  for (const { email, name, apps } of people) {
    if (!email) continue;
    const entry = person(email);
    entry.name = name;
    entry.postpilot = apps.postpilot ?? null;
  }
  for (const shop of shops) {
    for (const member of shop.members) {
      person(member.email).shops.push({ shopId: shop.id, shopName: shop.name, canEdit: shop.canEdit && member.role !== "owner", member });
    }
  }
  // The organization's list can be a minute old: someone just removed from their last shop has nothing left to show.
  return [...byEmail.values()].filter((p) => p.isSelf || p.shops.length > 0 || p.postpilot).sort((a, b) => Number(b.isSelf) - Number(a.isSelf));
}
