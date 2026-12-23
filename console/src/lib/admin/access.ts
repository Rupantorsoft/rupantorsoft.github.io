import { APPS, type AppSlug } from "@/lib/auth/claims";

/** The admin panels a person has, with their role: { cms: "editor", bazaros: "admin" }. */
export type Access = Partial<Record<"cms" | AppSlug, string>>;

export const isSuperAdmin = (access: Access) => access.cms === "super_admin";
export const productPanels = (access: Access) => APPS.filter((app) => access[app]);

/** The CMS is a page of the website, not of this app, so link to it with <a>, never <Link>. */
export const CMS_URL = "/admin/cms/";
