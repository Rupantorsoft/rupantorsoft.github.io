import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PosLoader } from "@/features/pos/pos-loader";
import type { PosAccount, PosContext } from "@/features/pos/types";
import { getI18n } from "@/i18n/server";
import { toPoisha } from "@/lib/money";
import { requireWorkspace } from "@/lib/session";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.pos, robots: { index: false } };
}

/** Counter POS (retail only). Loads the shop's settings once; the catalog itself syncs on the device. */
export default async function PosPage() {
  const { user, workspace } = await requireWorkspace();
  if (workspace.businessType !== "retail") redirect("/app");

  const supabase = await getSupabaseServerClient();
  const [business, branch, accounts, member] = await Promise.all([
    supabase
      .from("businesses")
      .select("name, name_bn, address, phone, receipt_footer, default_locale, timezone, cod_inside_dhaka_charge, cod_outside_dhaka_charge")
      .eq("id", workspace.businessId)
      .single(),
    supabase.from("branches").select("id, code").eq("business_id", workspace.businessId).eq("is_default", true).single(),
    supabase
      .from("accounts")
      .select("id, account_type, name, name_bn, is_default")
      .eq("business_id", workspace.businessId)
      .eq("is_active", true)
      .order("name"),
    supabase.from("business_members").select("display_name").eq("business_id", workspace.businessId).eq("user_id", user.id).single(),
  ]);
  if (business.error || branch.error || accounts.error) {
    throw new Error(`Could not load the POS settings: ${business.error?.message ?? branch.error?.message ?? accounts.error?.message}`);
  }

  const ctx: PosContext = {
    businessId: workspace.businessId,
    userId: user.id,
    cashierName: member.data?.display_name ?? user.email?.split("@")[0] ?? "",
    branch: { id: branch.data.id, code: branch.data.code },
    business: {
      name: business.data.name,
      nameBn: business.data.name_bn,
      address: business.data.address,
      phone: business.data.phone,
      receiptFooter: business.data.receipt_footer,
      receiptLang: business.data.default_locale === "en" ? "en" : "bn",
      timezone: business.data.timezone,
      codCharges: {
        inside_dhaka: toPoisha(business.data.cod_inside_dhaka_charge),
        outside_dhaka: toPoisha(business.data.cod_outside_dhaka_charge),
      },
    },
    accounts: accounts.data.map(
      (a): PosAccount => ({ id: a.id, type: a.account_type, name: a.name, nameBn: a.name_bn, isDefault: a.is_default }),
    ),
  };

  return <PosLoader ctx={ctx} />;
}
