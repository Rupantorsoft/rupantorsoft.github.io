import type { Metadata } from "next";
import { InventoryView, type StockRow } from "@/features/inventory/inventory-view";
import { PageHeader, StatCard } from "@/features/shared/page-header";
import { localDigits } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { fetchAll, rowsOf } from "@/lib/fetch-all";
import { formatBDT, lineTotal, sumPoisha, toMilli, toPoisha } from "@/lib/money";
import { canManage } from "@/lib/permissions";
import { productPhotos, removedVariantIds } from "@/lib/queries";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.sections.inventory, robots: { index: false } };
}

export default async function InventoryPage() {
  const [{ t, lang }, { workspace }] = await Promise.all([getI18n(), requireSection("inventory")]);
  const supabase = await getSupabaseServerClient();
  const biz = workspace.businessId;

  const { data: branch, error: branchError } = await supabase.from("branches").select("id").eq("business_id", biz).eq("is_default", true).single();
  if (branchError) throw new Error(branchError.message);
  const [stock, categories, suppliers, removedIds, photos] = await Promise.all([
    fetchAll((from, to) => supabase
      .from("v_product_stock")
      .select("variant_id, branch_id, product_name, product_name_bn, variant_name, sku, barcode, unit, track_stock, cost_price, sale_price, low_stock_threshold, on_hand, is_low_stock")
      .eq("business_id", biz)
      .or(`branch_id.is.null,branch_id.eq.${branch.id}`)
      .order("product_name")
      .order("variant_id")
      .range(from, to)),
    supabase.from("categories").select("id, name, name_bn").eq("business_id", biz).order("sort_order").order("name"),
    supabase.from("contacts").select("id, name").eq("business_id", biz).eq("contact_type", "supplier").eq("is_active", true).order("name"),
    removedVariantIds(supabase, biz),
    productPhotos(supabase, biz),
  ]);

  const rows: StockRow[] = stock.map((r) => ({
    variantId: r.variant_id,
    productName: r.product_name,
    productNameBn: r.product_name_bn,
    variantName: r.variant_name,
    sku: r.sku,
    barcode: r.barcode,
    unit: r.unit,
    trackStock: r.track_stock,
    costPrice: r.cost_price,
    salePrice: r.sale_price,
    lowThreshold: r.low_stock_threshold,
    onHand: r.on_hand ?? 0,
    isLow: Boolean(r.is_low_stock),
    photo: photos.get(r.variant_id) ?? null,
    removed: removedIds.has(r.variant_id),
  }));
  const active = rows.filter((r) => !r.removed);
  // Integer poisha maths (cost × qty), never floats.
  const value = sumPoisha(active.filter((r) => r.trackStock && r.onHand > 0).map((r) => lineTotal(toPoisha(r.costPrice), toMilli(r.onHand))));
  const low = active.filter((r) => r.isLow).length;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title={t.app.sections.inventory} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label={t.inventory.products} value={localDigits(active.length, lang)} />
        <StatCard label={t.inventory.stockValue} value={formatBDT(value, { lang, decimals: "auto" })} tone="brand" />
        <StatCard label={t.inventory.lowStock} value={localDigits(low, lang)} tone={low > 0 ? "warn" : "good"} testId="low-stock-count" />
      </div>
      <InventoryView
        rows={rows}
        categories={rowsOf(categories).map((c) => ({ id: c.id, name: c.name, nameBn: c.name_bn }))}
        suppliers={rowsOf(suppliers)}
        canEdit={canManage(workspace.role)}
      />
    </div>
  );
}
