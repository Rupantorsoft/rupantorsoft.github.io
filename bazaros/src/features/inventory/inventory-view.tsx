"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { History, Package, PackagePlus, Pencil, Plus, RotateCcw, Search, Trash2, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { unitLabel } from "@/features/pos/units";
import { searchText } from "@/features/pos/cart";
import { ExportMenu } from "@/features/shared/export-menu";
import { Field, FormDialog } from "@/features/shared/form-dialog";
import { ProductPhoto } from "@/features/shared/product-photo";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatDateTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { initialActionState } from "@/lib/action-state";
import { formatBDT, formatQty, lineTotal, poishaToInput, toDecimalString, toMilli, toPoisha } from "@/lib/money";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { PhotoField } from "./photo-field";
import { createProductAction, removeVariantAction, restoreVariantAction, stockEntryAction, updateVariantAction } from "./actions";

export interface StockRow {
  variantId: string;
  productName: string;
  productNameBn: string | null;
  variantName: string;
  sku: string;
  barcode: string | null;
  unit: string;
  trackStock: boolean;
  costPrice: number;
  salePrice: number;
  lowThreshold: number;
  onHand: number;
  isLow: boolean;
  /** The product's photo (path in the photo bucket), shared by its variants. */
  photo: string | null;
  /** Taken off the stock list and the POS; its bills and history stay. */
  removed: boolean;
}

const UNITS = ["pcs", "kg", "g", "litre", "ml", "dozen", "box", "pack", "metre", "hour", "service"] as const;
const ENTRY_TYPES = ["purchase", "damage", "adjustment", "sale_return", "purchase_return", "opening"] as const;

export function InventoryView({
  rows,
  categories,
  suppliers,
  canEdit,
}: {
  rows: StockRow[];
  categories: { id: string; name: string; nameBn: string | null }[];
  suppliers: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [showRemoved, setShowRemoved] = useState(false);
  const [history, setHistory] = useState<StockRow | null>(null);
  const money = (n: number) => formatBDT(toPoisha(n), { lang });
  const name = (r: StockRow) =>
    `${lang === "bn" && r.productNameBn ? r.productNameBn : r.productName}${r.variantName !== "Default" ? ` · ${r.variantName}` : ""}`;

  const removedCount = rows.filter((r) => r.removed).length;
  // Restoring the last removed item brings the normal list back.
  const removedView = showRemoved && removedCount > 0;
  const shown = useMemo(() => {
    const words = searchText(query).trim().split(/\s+/).filter(Boolean);
    return rows.filter((r) => {
      if (r.removed !== removedView) return false;
      if (lowOnly && !r.isLow) return false;
      const hay = searchText(r.productName, r.productNameBn, r.variantName, r.sku, r.barcode);
      return words.every((w) => hay.includes(w));
    });
  }, [rows, query, lowOnly, removedView]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[14rem] flex-1">
          <Search aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.ui.search} aria-label={t.ui.search} className="h-11 pl-11" />
        </div>
        <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-slate-200">
          <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} className="size-4 accent-brand-400" />
          {t.inventory.lowOnly}
        </label>
        {canEdit && removedCount > 0 ? (
          <label className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-slate-200">
            <input type="checkbox" checked={removedView} onChange={(e) => setShowRemoved(e.target.checked)} className="size-4 accent-brand-400" />
            {fill(t.inventory.removedItems, { count: localDigits(removedCount, lang) })}
          </label>
        ) : null}
        <ExportMenu
          filename="stock"
          headers={[t.inventory.product, t.inventory.sku, t.inventory.barcode, t.inventory.unit, t.inventory.onHand, t.inventory.costPrice, t.inventory.salePrice, t.inventory.stockValue]}
          rows={shown.map((r) => [name(r), r.sku, r.barcode, r.unit, r.trackStock ? r.onHand : null, r.costPrice, r.salePrice, r.trackStock ? Number(toDecimalString(lineTotal(toPoisha(r.costPrice), toMilli(r.onHand)))) : null])}
        />
        {canEdit ? <AddProductDialog categories={categories} /> : null}
      </div>

      <Table>
        <thead>
          <tr>
            <Th>{t.inventory.product}</Th>
            <Th>{t.inventory.sku}</Th>
            <Th align="right">{t.inventory.onHand}</Th>
            <Th align="right">{t.inventory.costPrice}</Th>
            <Th align="right">{t.inventory.salePrice}</Th>
            <Th align="right">{t.ui.actions}</Th>
          </tr>
        </thead>
        <tbody data-testid="stock-rows">
          {shown.length === 0 ? (
            <EmptyRow colSpan={6}>{rows.length === removedCount ? t.inventory.noProducts : t.pos.noResults}</EmptyRow>
          ) : (
            shown.map((r) => (
              <tr key={r.variantId} className="hover:bg-white/[0.02]">
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
                      <ProductPhoto path={r.photo} className="size-full object-cover" fallback={<Package aria-hidden className="size-5 text-slate-600" />} />
                    </span>
                    <span>
                      <span className="font-semibold text-white">{name(r)}</span>
                      {r.barcode ? <span className="block text-xs text-slate-400">{r.barcode}</span> : null}
                    </span>
                  </div>
                </Td>
                <Td className="text-slate-400">{r.sku}</Td>
                <Td align="right">
                  {r.trackStock ? (
                    <span className={cn("inline-flex items-center gap-1.5 font-semibold", r.isLow ? "text-amber-200" : "text-white")} data-testid={`stock-${r.sku}`}>
                      {r.isLow ? <TriangleAlert aria-label={t.inventory.lowStock} className="size-4" /> : null}
                      {formatQty(toMilli(r.onHand), lang)} {unitLabel(r.unit, lang)}
                    </span>
                  ) : (
                    <span className="text-slate-400">{t.pos.noStockTracking}</span>
                  )}
                </Td>
                <Td align="right" className="text-slate-400">{money(r.costPrice)}</Td>
                <Td align="right" className="font-semibold text-brand-300">{money(r.salePrice)}</Td>
                <Td align="right">
                  <div className="flex justify-end gap-1">
                    {canEdit && r.removed ? <RestoreButton row={r} label={name(r)} /> : null}
                    {canEdit && !r.removed && r.trackStock ? <StockEntryDialog row={r} label={name(r)} suppliers={suppliers} /> : null}
                    {canEdit && !r.removed ? <EditVariantDialog row={r} label={name(r)} /> : null}
                    <Button type="button" size="icon" variant="ghost" aria-label={`${t.inventory.history}: ${name(r)}`} onClick={() => setHistory(r)}>
                      <History aria-hidden />
                    </Button>
                    {canEdit && !r.removed ? <RemoveDialog row={r} label={name(r)} /> : null}
                  </div>
                </Td>
              </tr>
            ))
          )}
        </tbody>
      </Table>
      <HistoryDialog row={history} label={history ? name(history) : ""} onClose={() => setHistory(null)} />
    </div>
  );
}

interface VariantDraft {
  key: number;
  name: string;
  name_bn: string;
  sku: string;
  barcode: string;
  cost_price: string;
  sale_price: string;
  opening_stock: string;
  low_stock_threshold: string;
}

/** A default SKU when the owner leaves it empty: stable for the open form (seeded by its client_ref). */
function suggestSku(name: string, n: number, seed: string): string {
  const base = name.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 6) || "ITEM";
  return `${base}-${seed.slice(0, 4).toUpperCase()}${n > 1 ? `-${n}` : ""}`;
}

function AddProductDialog({ categories }: { categories: { id: string; name: string; nameBn: string | null }[] }) {
  const { t, lang } = useI18n();
  const blank = (key: number): VariantDraft => ({ key, name: "", name_bn: "", sku: "", barcode: "", cost_price: "", sale_price: "", opening_stock: "", low_stock_threshold: "" });
  const [variants, setVariants] = useState<VariantDraft[]>([blank(1)]);
  const [productName, setProductName] = useState("");
  const [category, setCategory] = useState("");
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  const update = (key: number, patch: Partial<VariantDraft>) => setVariants((vs) => vs.map((v) => (v.key === key ? { ...v, ...patch } : v)));

  return (
    <FormDialog
      wide
      testId="add-product-dialog"
      title={t.inventory.addProduct}
      submitLabel={t.ui.save}
      action={createProductAction}
      onSuccess={() => {
        setVariants([blank(1)]);
        setProductName("");
        setClientRef(crypto.randomUUID());
      }}
      trigger={(open) => (
        <Button type="button" onClick={open}>
          <PackagePlus aria-hidden />
          {t.inventory.addProduct}
        </Button>
      )}
    >
      <input type="hidden" name="client_ref" value={clientRef} />
      <input
        type="hidden"
        name="variants"
        value={JSON.stringify(variants.map((v, i) => ({ name: v.name, name_bn: v.name_bn, barcode: v.barcode, cost_price: v.cost_price, sale_price: v.sale_price, opening_stock: v.opening_stock, low_stock_threshold: v.low_stock_threshold, sku: v.sku || suggestSku(productName, i + 1, clientRef) })))}
      />
      <PhotoField id="p-photo" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.inventory.productName} htmlFor="p-name">
          <Input id="p-name" name="name" required maxLength={160} value={productName} onChange={(e) => setProductName(e.target.value)} />
        </Field>
        <Field label={t.inventory.productNameBn} htmlFor="p-name-bn" optional>
          <Input id="p-name-bn" name="name_bn" lang="bn" maxLength={160} />
        </Field>
        <Field label={t.inventory.category} htmlFor="p-cat">
          <Select id="p-cat" name="category_id" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">{t.inventory.noCategory}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{lang === "bn" && c.nameBn ? c.nameBn : c.name}</option>
            ))}
            <option value="__new">{t.inventory.newCategory}</option>
          </Select>
        </Field>
        {category === "__new" ? (
          <Field label={t.inventory.newCategoryName} htmlFor="p-newcat">
            <Input id="p-newcat" name="new_category" required maxLength={80} />
          </Field>
        ) : (
          <Field label={t.inventory.unit} htmlFor="p-unit">
            <Select id="p-unit" name="unit" defaultValue="pcs">
              {UNITS.map((u) => (
                <option key={u} value={u}>{unitLabel(u, lang)} ({u})</option>
              ))}
            </Select>
          </Field>
        )}
        {category === "__new" ? (
          <Field label={t.inventory.unit} htmlFor="p-unit2">
            <Select id="p-unit2" name="unit" defaultValue="pcs">
              {UNITS.map((u) => (
                <option key={u} value={u}>{unitLabel(u, lang)} ({u})</option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <label className="inline-flex items-center gap-2 text-sm text-slate-200">
        <input type="checkbox" name="track_stock" defaultChecked className="size-4 accent-brand-400" />
        {t.inventory.trackStock}
      </label>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold text-slate-200">{t.inventory.variants}</legend>
        {variants.map((v, i) => (
          <div key={v.key} className="grid gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3 sm:grid-cols-4">
            <Input aria-label={t.inventory.variantName} placeholder={`${t.inventory.variantName} · ${t.inventory.variantHint}`} value={v.name} onChange={(e) => update(v.key, { name: e.target.value })} className="h-10 sm:col-span-2" />
            <Input aria-label={t.inventory.sku} placeholder={`${t.inventory.sku} (${suggestSku(productName || "item", i + 1, clientRef)})`} value={v.sku} onChange={(e) => update(v.key, { sku: e.target.value })} className="h-10" />
            <Input aria-label={t.inventory.barcode} placeholder={t.inventory.barcode} value={v.barcode} onChange={(e) => update(v.key, { barcode: e.target.value })} className="h-10" inputMode="numeric" />
            <Input aria-label={t.inventory.salePrice} placeholder={`${t.inventory.salePrice} ৳`} value={v.sale_price} onChange={(e) => update(v.key, { sale_price: e.target.value })} className="h-10" inputMode="decimal" required />
            <Input aria-label={t.inventory.costPrice} placeholder={`${t.inventory.costPrice} ৳`} value={v.cost_price} onChange={(e) => update(v.key, { cost_price: e.target.value })} className="h-10" inputMode="decimal" />
            <Input aria-label={t.inventory.openingStock} placeholder={t.inventory.openingStock} value={v.opening_stock} onChange={(e) => update(v.key, { opening_stock: e.target.value })} className="h-10" inputMode="decimal" />
            <div className="flex gap-2">
              <Input aria-label={t.inventory.lowThreshold} placeholder={t.inventory.lowThreshold} value={v.low_stock_threshold} onChange={(e) => update(v.key, { low_stock_threshold: e.target.value })} className="h-10" inputMode="decimal" />
              {variants.length > 1 ? (
                <Button type="button" size="icon" variant="ghost" aria-label={t.pos.remove} onClick={() => setVariants((vs) => vs.filter((x) => x.key !== v.key))}>
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </div>
          </div>
        ))}
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => setVariants((vs) => [...vs, blank(Math.max(...vs.map((x) => x.key)) + 1)])}>
          <Plus aria-hidden />
          {t.inventory.addVariant}
        </Button>
      </fieldset>
    </FormDialog>
  );
}

function StockEntryDialog({ row, label, suppliers }: { row: StockRow; label: string; suppliers: { id: string; name: string }[] }) {
  const { t, lang } = useI18n();
  const [type, setType] = useState<(typeof ENTRY_TYPES)[number]>("purchase");
  const [clientRef, setClientRef] = useState(() => crypto.randomUUID());
  return (
    <FormDialog
      title={t.inventory.stockEntry}
      description={`${label} · ${t.inventory.onHand}: ${formatQty(toMilli(row.onHand), lang)} ${unitLabel(row.unit, lang)}`}
      submitLabel={t.ui.save}
      action={stockEntryAction}
      onSuccess={() => setClientRef(crypto.randomUUID())}
      trigger={(open) => (
        <Button type="button" size="sm" variant="outline" onClick={open} aria-label={`${t.inventory.stockEntry}: ${label}`}>
          <Plus aria-hidden />
          <span className="hidden lg:inline">{t.inventory.stockEntry}</span>
        </Button>
      )}
    >
      <input type="hidden" name="variant_id" value={row.variantId} />
      <input type="hidden" name="client_ref" value={clientRef} />
      <Field label={t.inventory.movementType} htmlFor="se-type">
        <Select id="se-type" name="movement_type" value={type} onChange={(e) => setType(e.target.value as typeof type)}>
          {ENTRY_TYPES.map((m) => (
            <option key={m} value={m}>{t.labels.movementTypes[m]}</option>
          ))}
        </Select>
      </Field>
      <Field label={`${t.inventory.quantity} (${unitLabel(row.unit, lang)})`} htmlFor="se-qty" hint={type === "adjustment" ? t.inventory.quantityHint : undefined}>
        <Input id="se-qty" name="quantity" required inputMode="decimal" autoFocus />
      </Field>
      {type === "purchase" || type === "opening" ? (
        <Field label={`${t.inventory.unitCost} ৳`} htmlFor="se-cost" optional>
          <Input id="se-cost" name="unit_cost" inputMode="decimal" placeholder={poishaToInput(toPoisha(row.costPrice))} />
        </Field>
      ) : null}
      {type === "purchase" || type === "purchase_return" ? (
        <Field label={t.inventory.supplier} htmlFor="se-sup" optional>
          <Select id="se-sup" name="contact_id" defaultValue="">
            <option value="">—</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </Select>
        </Field>
      ) : null}
      {["damage", "adjustment", "sale_return", "purchase_return"].includes(type) ? (
        <Field label={t.ui.reason} htmlFor="se-reason">
          <Input id="se-reason" name="reason" required maxLength={200} />
        </Field>
      ) : null}
    </FormDialog>
  );
}

function EditVariantDialog({ row, label }: { row: StockRow; label: string }) {
  const { t } = useI18n();
  return (
    <FormDialog
      testId="edit-item-dialog"
      title={t.inventory.editPrices}
      description={label}
      submitLabel={t.ui.save}
      action={updateVariantAction}
      trigger={(open) => (
        <Button type="button" size="icon" variant="ghost" onClick={open} aria-label={`${t.inventory.editPrices}: ${label}`}>
          <Pencil aria-hidden />
        </Button>
      )}
    >
      <input type="hidden" name="variant_id" value={row.variantId} />
      <PhotoField id="ev-photo" current={row.photo} hint={row.variantName !== "Default" ? t.inventory.photoShared : undefined} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={`${t.inventory.salePrice} ৳`} htmlFor="ev-sale">
          <Input id="ev-sale" name="sale_price" required inputMode="decimal" defaultValue={poishaToInput(toPoisha(row.salePrice))} />
        </Field>
        <Field label={`${t.inventory.costPrice} ৳`} htmlFor="ev-cost">
          <Input id="ev-cost" name="cost_price" inputMode="decimal" defaultValue={poishaToInput(toPoisha(row.costPrice))} />
        </Field>
        <Field label={t.inventory.lowThreshold} htmlFor="ev-low">
          <Input id="ev-low" name="low_stock_threshold" inputMode="decimal" defaultValue={formatQty(toMilli(row.lowThreshold))} />
        </Field>
        <Field label={t.inventory.barcode} htmlFor="ev-bc" optional>
          <Input id="ev-bc" name="barcode" defaultValue={row.barcode ?? ""} inputMode="numeric" />
        </Field>
      </div>
    </FormDialog>
  );
}

function RemoveDialog({ row, label }: { row: StockRow; label: string }) {
  const { t, lang } = useI18n();
  const hasStock = row.trackStock && row.onHand > 0;
  return (
    <FormDialog
      destructive
      testId="remove-item-dialog"
      title={t.inventory.removeTitle}
      description={label}
      submitLabel={t.inventory.remove}
      action={removeVariantAction}
      trigger={(open) => (
        <Button type="button" size="icon" variant="ghost" onClick={open} aria-label={`${t.inventory.remove}: ${label}`} title={t.inventory.remove} className="hover:text-rose-300">
          <Trash2 aria-hidden />
        </Button>
      )}
    >
      <input type="hidden" name="variant_id" value={row.variantId} />
      {hasStock ? (
        <p className="rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-inset ring-amber-400/25">
          {fill(t.inventory.removeHasStock, { qty: `${formatQty(toMilli(row.onHand), lang)} ${unitLabel(row.unit, lang)}` })}
        </p>
      ) : null}
      <p className="text-sm text-slate-300">{t.inventory.removeHelp}</p>
    </FormDialog>
  );
}

function RestoreButton({ row, label }: { row: StockRow; label: string }) {
  const { t } = useI18n();
  const [state, action, pending] = useActionState(restoreVariantAction, initialActionState);
  return (
    <form action={action} className="flex items-center gap-2">
      <input type="hidden" name="variant_id" value={row.variantId} />
      {state.error ? <span role="alert" className="text-xs text-rose-200">{state.error}</span> : null}
      <Button type="submit" size="sm" variant="outline" disabled={pending} aria-label={`${t.inventory.restore}: ${label}`}>
        <RotateCcw aria-hidden />
        {t.inventory.restore}
      </Button>
    </form>
  );
}

type MovementType = "opening" | "purchase" | "sale" | "sale_return" | "sale_void" | "purchase_return" | "damage" | "adjustment" | "invoice_sale";

interface Movement {
  id: number;
  movement_type: MovementType;
  quantity: number;
  occurred_at: string;
  reason: string | null;
}

function HistoryDialog({ row, label, onClose }: { row: StockRow | null; label: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<{ variantId: string | null; items: Movement[] }>({ variantId: null, items: [] });
  const variantId = row?.variantId ?? null;
  useEffect(() => {
    if (!variantId) return;
    let cancelled = false;
    void getSupabaseBrowserClient()
      .from("stock_movements")
      .select("id, movement_type, quantity, occurred_at, reason")
      .eq("variant_id", variantId)
      .order("occurred_at", { ascending: false })
      .limit(40)
      .then(({ data }) => {
        if (!cancelled) setState({ variantId, items: (data ?? []) as Movement[] });
      });
    return () => {
      cancelled = true;
    };
  }, [variantId]);
  // Until the fetch for this row lands, show nothing (never another row's history).
  const items = state.variantId === variantId ? state.items : null;
  return (
    <Dialog open={Boolean(row)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>{t.inventory.history}</DialogTitle>
        <DialogDescription>{label}</DialogDescription>
        <div className="mt-4 max-h-[60dvh] overflow-y-auto">
          {items === null ? (
            <p className="text-slate-400">…</p>
          ) : items.length === 0 ? (
            <p className="text-slate-400">{t.inventory.noHistory}</p>
          ) : (
            <ul className="divide-y divide-white/5 rounded-xl border border-white/[0.07]">
              {items.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                  <Badge variant={m.quantity > 0 ? "success" : "warning"}>{t.labels.movementTypes[m.movement_type]}</Badge>
                  <span className={cn("font-semibold tabular-nums", m.quantity > 0 ? "text-emerald-300" : "text-amber-200")}>
                    {m.quantity > 0 ? "+" : "−"}
                    {formatQty(toMilli(Math.abs(m.quantity)), lang)} {row ? unitLabel(row.unit, lang) : ""}
                  </span>
                  <span className="text-slate-400">{formatDateTime(m.occurred_at, lang)}</span>
                  {m.reason ? <span className="w-full text-slate-400">{m.reason}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

