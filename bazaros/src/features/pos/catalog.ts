"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { fetchAll } from "@/lib/fetch-all";
import { toMilli, toPoisha } from "@/lib/money";
import { searchText } from "./cart";
import type { PosDb } from "./db";
import type { CatalogItem, Customer, PosContext } from "./types";

type Client = SupabaseClient<Database>;

/**
 * Downloads the active catalog, this branch's stock and the customers into IndexedDB (replacing this
 * business's old copy). RLS limits every query to the user's own business.
 */
export async function downloadCatalog(supabase: Client, db: PosDb, ctx: PosContext): Promise<{ items: number; customers: number }> {
  const startedAt = Date.now();
  const [variants, stock, contacts] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("product_variants")
        .select("id, product_id, name, name_bn, sku, barcode, sale_price, product:products!inner(name, name_bn, unit, track_stock, category_id, image_url, is_active)")
        .eq("business_id", ctx.businessId)
        .eq("is_active", true)
        .eq("product.is_active", true)
        .order("id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("v_product_stock")
        .select("variant_id, branch_id, on_hand")
        .eq("business_id", ctx.businessId)
        .eq("branch_id", ctx.branch.id)
        .order("variant_id")
        .range(from, to),
    ),
    fetchAll((from, to) =>
      supabase
        .from("contacts")
        .select("id, name, name_bn, phone, is_active")
        .eq("business_id", ctx.businessId)
        .eq("contact_type", "customer")
        .order("id")
        .range(from, to),
    ),
  ]);

  const onHand = new Map(stock.map((s) => [s.variant_id, s.on_hand]));
  const items: CatalogItem[] = variants.map((v) => ({
    id: v.id,
    businessId: ctx.businessId,
    productId: v.product_id,
    name: v.product.name,
    nameBn: v.product.name_bn,
    variantName: v.name,
    variantNameBn: v.name_bn,
    sku: v.sku,
    barcode: v.barcode,
    unit: v.product.unit,
    trackStock: v.product.track_stock,
    salePrice: toPoisha(v.sale_price),
    onHand: v.product.track_stock ? toMilli(onHand.get(v.id) ?? 0) : null,
    categoryId: v.product.category_id,
    photo: v.product.image_url,
    search: searchText(v.product.name, v.product.name_bn, v.name !== "Default" ? v.name : null, v.name_bn, v.sku, v.barcode),
  }));
  const customers: Customer[] = contacts.map((c) => ({
    id: c.id,
    businessId: ctx.businessId,
    name: c.name,
    nameBn: c.name_bn,
    phone: c.phone,
    removed: !c.is_active,
    search: searchText(c.name, c.name_bn, c.phone),
  }));

  await db.transaction("rw", db.items, db.customers, db.outbox, db.meta, async () => {
    await db.items.where("businessId").equals(ctx.businessId).delete();
    await db.items.bulkPut(items);
    // Keep customers created or restored on this device that the server doesn't know about yet (waiting or
    // parked), or that reached it after this download began.
    const entries = await db.outbox.where("businessId").equals(ctx.businessId).filter((e) => e.kind === "contact" && !e.mergedInto).toArray();
    const unsent = new Set(entries.filter((e) => e.status !== "synced" || (e.syncedAt ?? 0) >= startedAt).map((e) => e.id));
    await db.customers.where("businessId").equals(ctx.businessId).filter((c) => !unsent.has(c.id)).delete();
    await db.customers.bulkPut(customers.filter((c) => !unsent.has(c.id)));
    await db.meta.put({ key: `catalogAt:${ctx.businessId}`, value: Date.now() });
  });
  return { items: items.length, customers: customers.length };
}
