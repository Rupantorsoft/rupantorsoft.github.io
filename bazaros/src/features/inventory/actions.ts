"use server";

import { revalidatePath } from "next/cache";
import { fill } from "@/i18n/format";
import { getI18n } from "@/i18n/server";
import { formString, type ActionState } from "@/lib/action-state";
import { parseAmountInput, parseQtyInput, toDecimalString, milliToDecimalString, type Milli } from "@/lib/money";
import { rpcErrorMessage } from "@/lib/rpc-error";
import { PRODUCT_PHOTO_BUCKET, PRODUCT_PHOTO_TYPES } from "@/lib/product-photos";
import { requireSection } from "@/features/workspace/guard";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/lib/database.types";

type MovementType = Database["public"]["Enums"]["stock_movement_type"];
const ENTRY_TYPES: MovementType[] = ["purchase", "opening", "damage", "adjustment", "sale_return", "purchase_return"];
// Types whose quantity always reduces stock: the cashier types a positive number, we store it negative.
const OUTGOING: MovementType[] = ["damage", "purchase_return"];

interface VariantInput {
  name: string;
  name_bn: string;
  sku: string;
  barcode: string;
  cost_price: string;
  sale_price: string;
  opening_stock: string;
  low_stock_threshold: string;
}

type Supabase = Awaited<ReturnType<typeof getSupabaseServerClient>>;

/** Stores the form's photo, if it has one, under a new name (never over an old one). Storage policies check the role. */
async function uploadPhoto(supabase: Supabase, businessId: string, form: FormData): Promise<{ path: string | null; error?: string }> {
  const photo = form.get("photo");
  if (!(photo instanceof File) || photo.size === 0) return { path: null };
  const ext = PRODUCT_PHOTO_TYPES[photo.type];
  if (!ext) return { path: null, error: `type ${photo.type}` };
  const path = `${businessId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from(PRODUCT_PHOTO_BUCKET)
    .upload(path, photo, { contentType: photo.type, cacheControl: "31536000" });
  return error ? { path: null, error: error.message } : { path };
}

/** Best effort: a file left behind is only wasted space. */
async function deletePhoto(supabase: Supabase, path: string | null) {
  if (path) await supabase.storage.from(PRODUCT_PHOTO_BUCKET).remove([path]);
}

export async function createProductAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("inventory")]);
  const supabase = await getSupabaseServerClient();

  let variants: VariantInput[];
  try {
    variants = JSON.parse(formString(form, "variants")) as VariantInput[];
  } catch {
    return { error: rpcErrorMessage(t, { message: "invalid_input: variants" }) };
  }
  const payload = [];
  for (const v of variants) {
    const sale = parseAmountInput(v.sale_price);
    const cost = v.cost_price ? parseAmountInput(v.cost_price) : 0;
    const opening = v.opening_stock ? parseQtyInput(v.opening_stock) : 0;
    const low = v.low_stock_threshold ? parseQtyInput(v.low_stock_threshold) : 0;
    if (sale === null || cost === null || opening === null || low === null || !v.sku.trim()) {
      return { error: rpcErrorMessage(t, { message: `invalid_input: ${v.sku || v.name || "?"}` }) };
    }
    payload.push({
      name: v.name.trim() || "Default",
      name_bn: v.name_bn.trim() || null,
      sku: v.sku.trim(),
      barcode: v.barcode.trim() || null,
      cost_price: toDecimalString(cost as never),
      sale_price: toDecimalString(sale),
      opening_stock: milliToDecimalString(opening as Milli),
      low_stock_threshold: milliToDecimalString(low as Milli),
    });
  }

  // A new category typed in the form is created first (harmless if the product then fails).
  let categoryId: string | null = formString(form, "category_id") || null;
  const newCategory = formString(form, "new_category");
  if (categoryId === "__new" ) {
    categoryId = null;
    if (newCategory) {
      const { data, error } = await supabase
        .from("categories")
        .upsert({ business_id: workspace.businessId, name: newCategory }, { onConflict: "business_id,name" })
        .select("id")
        .single();
      if (error) return { error: rpcErrorMessage(t, error) };
      categoryId = data.id;
    }
  }

  const photo = await uploadPhoto(supabase, workspace.businessId, form);
  if (photo.error) return { error: fill(t.inventory.photoFailed, { detail: photo.error }) };

  const { data, error } = await supabase.rpc("create_product", {
    p_business_id: workspace.businessId,
    p_name: formString(form, "name"),
    p_name_bn: formString(form, "name_bn") || undefined,
    p_category_id: categoryId ?? undefined,
    p_unit: formString(form, "unit") || "pcs",
    p_track_stock: form.get("track_stock") === "on",
    p_variants: payload as unknown as Json,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) {
    await deletePhoto(supabase, photo.path);
    return { error: rpcErrorMessage(t, error) };
  }
  const productId = (data as { product_id?: string } | null)?.product_id;
  if (photo.path && productId) {
    const saved = await supabase.from("products").update({ image_url: photo.path }).eq("id", productId).eq("business_id", workspace.businessId);
    if (saved.error) {
      // The product exists. Saving again is safe: client_ref returns the same product, and the photo is tried again.
      await deletePhoto(supabase, photo.path);
      return { error: fill(t.inventory.photoFailed, { detail: saved.error.message }) };
    }
  }
  revalidatePath("/app/inventory");
  return { ok: true, at: Date.now(), id: productId };
}

export async function stockEntryAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("inventory")]);
  const type = formString(form, "movement_type") as MovementType;
  if (!ENTRY_TYPES.includes(type)) return { error: rpcErrorMessage(t, { message: "invalid_input: type" }) };

  const raw = formString(form, "quantity");
  const negative = raw.startsWith("-");
  const qty = parseQtyInput(negative ? raw.slice(1) : raw);
  if (qty === null || qty === 0) return { error: rpcErrorMessage(t, { message: "invalid_input: quantity" }) };
  const signed = OUTGOING.includes(type) || (type === "adjustment" && negative) ? -qty : qty;
  const cost = formString(form, "unit_cost");
  const unitCost = cost ? parseAmountInput(cost) : null;
  if (cost && unitCost === null) return { error: rpcErrorMessage(t, { message: "invalid_input: unit cost" }) };

  const supabase = await getSupabaseServerClient();
  const { error } = await supabase.rpc("record_stock_adjustment", {
    p_business_id: workspace.businessId,
    p_variant_id: formString(form, "variant_id"),
    p_quantity: milliToDecimalString(signed as Milli) as unknown as number, // exact decimal string
    p_movement_type: type,
    p_reason: formString(form, "reason") || undefined,
    p_unit_cost: unitCost === null ? undefined : (toDecimalString(unitCost) as unknown as number),
    p_contact_id: formString(form, "contact_id") || undefined,
    p_client_ref: formString(form, "client_ref") || undefined,
  });
  if (error) return { error: rpcErrorMessage(t, error) };
  revalidatePath("/app/inventory");
  return { ok: true, at: Date.now() };
}

/** Price / barcode / alert level / photo edits: plain updates (owners and managers, enforced by RLS). */
export async function updateVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("inventory")]);
  const sale = parseAmountInput(formString(form, "sale_price"));
  const cost = parseAmountInput(formString(form, "cost_price") || "0");
  const low = parseQtyInput(formString(form, "low_stock_threshold") || "0");
  if (sale === null || cost === null || low === null) return { error: rpcErrorMessage(t, { message: "invalid_input: price" }) };

  const supabase = await getSupabaseServerClient();
  const photo = await uploadPhoto(supabase, workspace.businessId, form);
  if (photo.error) return { error: fill(t.inventory.photoFailed, { detail: photo.error }) };

  const { data, error } = await supabase
    .from("product_variants")
    .update({
      sale_price: toDecimalString(sale) as unknown as number,
      cost_price: toDecimalString(cost) as unknown as number,
      low_stock_threshold: milliToDecimalString(low) as unknown as number,
      barcode: formString(form, "barcode") || null,
    })
    .eq("id", formString(form, "variant_id"))
    .eq("business_id", workspace.businessId)
    .select("product_id");
  const productId = data?.[0]?.product_id;
  if (error || !productId) {
    await deletePhoto(supabase, photo.path);
    if (!error) return { error: t.errors.not_authorized }; // RLS: not owner/manager
    return { error: rpcErrorMessage(t, error.code === "23505" ? { message: "invalid_input: barcode already used" } : error) };
  }

  // The photo belongs to the product, so it changes for all its variants.
  if (photo.path || form.get("photo_remove") === "1") {
    const product = () => supabase.from("products");
    const before = await product().select("image_url").eq("id", productId).eq("business_id", workspace.businessId).single();
    const saved = before.error ? before : await product().update({ image_url: photo.path }).eq("id", productId).eq("business_id", workspace.businessId);
    if (saved.error) {
      await deletePhoto(supabase, photo.path);
      return { error: fill(t.inventory.photoFailed, { detail: saved.error.message }) };
    }
    await deletePhoto(supabase, before.data?.image_url ?? null);
  }
  revalidatePath("/app/inventory");
  return { ok: true, at: Date.now() };
}

/**
 * Removing an item only switches it off (`is_active`): bills, invoices and stock movements refer to it, so the row
 * must stay. It leaves the stock list, the POS catalog and the invoice picker, and can be restored with its stock.
 */
async function setVariantActive(form: FormData, active: boolean): Promise<ActionState> {
  const [{ t }, { workspace }] = await Promise.all([getI18n(), requireSection("inventory")]);
  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase
    .from("product_variants")
    .update({ is_active: active })
    .eq("id", formString(form, "variant_id"))
    .eq("business_id", workspace.businessId)
    .select("id");
  if (error) return { error: rpcErrorMessage(t, error) };
  if (!data?.length) return { error: t.errors.not_authorized }; // RLS: not owner/manager
  revalidatePath("/app/inventory");
  return { ok: true, at: Date.now() };
}

export async function removeVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setVariantActive(form, false);
}

export async function restoreVariantAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setVariantActive(form, true);
}
