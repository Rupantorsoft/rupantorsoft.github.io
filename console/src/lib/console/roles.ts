/** BazarOS shop roles (public.member_role), with the names BazarOS uses. */
export const SHOP_ROLES = { owner: "মালিক", manager: "ম্যানেজার", cashier: "ক্যাশিয়ার", accountant: "হিসাবরক্ষক" } as const;
export type ShopRole = keyof typeof SHOP_ROLES;

/** What an owner can give someone. Never "owner": the database refuses it. */
export const ASSIGNABLE_ROLES = ["manager", "cashier", "accountant"] as const satisfies readonly ShopRole[];

export function isAssignable(value: string): value is (typeof ASSIGNABLE_ROLES)[number] {
  return (ASSIGNABLE_ROLES as readonly string[]).includes(value);
}

export const POSTPILOT_ROLES: Record<string, string> = { owner: "মালিক", editor: "এডিটর", approver: "অনুমোদনকারী" };

export const ORG_ROLES: Record<string, string> = { owner: "মালিক", admin: "অ্যাডমিন", member: "সদস্য" };
