import "server-only";

import type { AccountOption } from "@/features/shared/money-dialog";
import { getSupabaseServerClient } from "@/lib/supabase/server";

/** Active money accounts of the business (cash, bKash, Nagad, bank). */
export async function getAccounts(businessId: string): Promise<AccountOption[]> {
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, name_bn, account_type, is_default")
    .eq("business_id", businessId)
    .eq("is_active", true)
    .order("account_type")
    .order("name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((a) => ({ id: a.id, name: a.name, nameBn: a.name_bn, type: a.account_type, isDefault: a.is_default }));
}

/** Today's date in the business's timezone (YYYY-MM-DD). */
export function businessToday(timezone = "Asia/Dhaka"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Items removed from stock (`is_active = false`). `v_product_stock` still returns them, so its readers filter them out. */
export async function removedVariantIds(
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>,
  businessId: string,
): Promise<Set<string>> {
  const PAGE = 1000; // PostgREST max_rows
  const ids = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("product_variants")
      .select("id")
      .eq("business_id", businessId)
      .eq("is_active", false)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const v of data) ids.add(v.id);
    if (data.length < PAGE) return ids;
  }
}

/** Photo path by variant id, for the products that have one (`v_product_stock` doesn't return it). */
export async function productPhotos(
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>,
  businessId: string,
): Promise<Map<string, string>> {
  const PAGE = 1000; // PostgREST max_rows
  const photos = new Map<string, string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("product_variants")
      .select("id, product:products!inner(image_url)")
      .eq("business_id", businessId)
      .not("product.image_url", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const v of data) if (v.product.image_url) photos.set(v.id, v.product.image_url);
    if (data.length < PAGE) return photos;
  }
}

export interface ContactDetails {
  id: string;
  name: string;
  name_bn: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  company: string | null;
  credit_limit: number | null;
  is_active: boolean;
}

/** Every customer or supplier, removed ones (`is_active = false`) included, by name. */
export async function contactDetails(
  supabase: Awaited<ReturnType<typeof getSupabaseServerClient>>,
  businessId: string,
  type: "customer" | "supplier",
): Promise<ContactDetails[]> {
  const PAGE = 1000; // PostgREST max_rows
  const contacts: ContactDetails[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("contacts")
      .select("id, name, name_bn, phone, email, address, company, credit_limit, is_active")
      .eq("business_id", businessId)
      .eq("contact_type", type)
      .order("name")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    contacts.push(...data);
    if (data.length < PAGE) return contacts;
  }
}
