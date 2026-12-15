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
