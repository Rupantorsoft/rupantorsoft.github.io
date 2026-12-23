import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { InvoiceForm, type ProductOption } from "@/features/invoices/invoice-form";
import { PageHeader } from "@/features/shared/page-header";
import { getI18n } from "@/i18n/server";
import { poishaToInput, toPoisha } from "@/lib/money";
import { canAccount } from "@/lib/permissions";
import { businessToday, removedVariantIds } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.invoices.new, robots: { index: false } };
}

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const [{ t, lang }, { workspace }, params] = await Promise.all([getI18n(), requireSection("invoices"), searchParams]);
  if (!canAccount(workspace.role)) redirect("/app/invoices");
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;
  const [customers, variants, removedIds] = await Promise.all([
    supabase.from("contacts").select("id, name, name_bn").eq("business_id", biz).eq("contact_type", "customer").eq("is_active", true).order("name"),
    workspace.businessType === "retail"
      ? supabase.from("v_product_stock").select("variant_id, product_name, product_name_bn, variant_name, sale_price").eq("business_id", biz).order("product_name").limit(3000)
      : Promise.resolve({ data: [] as { variant_id: string; product_name: string; product_name_bn: string | null; variant_name: string; sale_price: number }[] }),
    workspace.businessType === "retail" ? removedVariantIds(supabase, biz) : new Set<string>(),
  ]);
  const seen = new Set<string>();
  const products: ProductOption[] = [];
  for (const v of variants.data ?? []) {
    if (seen.has(v.variant_id) || removedIds.has(v.variant_id)) continue;
    seen.add(v.variant_id);
    const name = lang === "bn" && v.product_name_bn ? v.product_name_bn : v.product_name;
    products.push({ variantId: v.variant_id, label: v.variant_name !== "Default" ? `${name} - ${v.variant_name}` : name, price: poishaToInput(toPoisha(v.sale_price)) });
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link href="/app/invoices" className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
        <ArrowLeft aria-hidden className="size-4" />
        {t.invoices.back}
      </Link>
      <PageHeader title={t.invoices.new} />
      <InvoiceForm
        customers={(customers.data ?? []).map((c) => ({ id: c.id, name: lang === "bn" && c.name_bn ? c.name_bn : c.name }))}
        products={products}
        today={businessToday()}
        defaultCustomer={params.customer}
      />
    </div>
  );
}
