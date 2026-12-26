"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  CircleCheck, CloudOff, Loader2, Minus, PackageSearch, Pause, Plus, Printer, ReceiptText, ScanBarcode, Settings2,
  ShoppingCart, Trash2, UserRound, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import { formatTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import {
  formatBDT, formatQty, parseAmountInput, parseQtyInput, poishaToInput, toMilli, type Milli, type Poisha,
} from "@/lib/money";
import { withBasePath } from "@/lib/config";
import { cn } from "@/lib/utils";
import { ProductPhoto } from "@/features/shared/product-photo";
import {
  addItem, buildSaleArgs, defaultStep, findByCode, lineAmount, newCart, removeLine, searchItems, setBillDiscount,
  setQty, setUnitPrice, subtotal, total,
} from "./cart";
import { CustomerPicker } from "./customer-picker";
import { getPosDb, type OutboxEntry } from "./db";
import { enqueueSale, retryNow } from "./outbox";
import { PaymentDialog } from "./payment-dialog";
import { PrintArea, Receipt } from "./receipt";
import { buildReceipt, type ReceiptData } from "./receipt-data";
import { SyncBadge, SyncPanel, syncErrorMessage } from "./sync-panel";
import type { Cart, CartLine, CatalogItem, Customer, Payment, PosContext } from "./types";
import { unitLabel } from "./units";
import { useOnline, usePrinterSettings, useSyncEngine } from "./use-pos";


export function PosScreen({ ctx }: { ctx: PosContext }) {
  const { t, lang } = useI18n();
  const db = useMemo(() => getPosDb(), []);
  const online = useOnline();
  const engine = useSyncEngine(db, ctx, online);
  const [printer, setPrinter] = usePrinterSettings();
  const biz = ctx.businessId;

  // ---- Device data (live from IndexedDB) ----
  const items = useLiveQuery(() => db.items.where("businessId").equals(biz).sortBy("name"), [biz]);
  const customers = useLiveQuery(() => db.customers.where("businessId").equals(biz).sortBy("name"), [biz]) ?? [];
  const outboxRows = useLiveQuery(() => db.outbox.where("businessId").equals(biz).reverse().sortBy("createdAt"), [biz]);
  const outbox = useMemo(() => outboxRows ?? [], [outboxRows]);
  const holds = useLiveQuery(() => db.holds.where("businessId").equals(biz).reverse().sortBy("createdAt"), [biz]) ?? [];
  const catalogAt = useLiveQuery(async () => ((await db.meta.get(`catalogAt:${biz}`))?.value as number | undefined) ?? null, [biz]) ?? null;

  const pending = outbox.filter((e) => e.status === "pending" || e.status === "syncing").length;
  // Until the queue has been read from the device, never claim "all synced".
  const syncing = outboxRows === undefined || outbox.some((e) => e.status === "syncing");
  const failed = outbox.filter((e) => e.status === "failed").length;

  // Stock shown = last downloaded stock − sales on this device not yet on the server.
  const unsentQty = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of outbox) {
      if (e.kind !== "sale" || e.status === "synced") continue;
      for (const line of (e.args.p_items as { variant_id: string; quantity: string }[]) ?? []) {
        m.set(line.variant_id, (m.get(line.variant_id) ?? 0) + toMilli(line.quantity));
      }
    }
    return m;
  }, [outbox]);

  // ---- The bill (saved on the device, so a reload never loses it or its client_sale_id) ----
  const [cart, setCartState] = useState<Cart>(() => newCart());
  const [cartLoaded, setCartLoaded] = useState(false);
  useEffect(() => {
    void db.meta.get(`cart:${biz}`).then((row) => {
      if (row?.value) setCartState(row.value as Cart);
      setCartLoaded(true);
    });
  }, [db, biz]);
  const setCart = useCallback(
    (next: Cart | ((c: Cart) => Cart)) => {
      setCartState((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        void db.meta.put({ key: `cart:${biz}`, value });
        return value;
      });
    },
    [db, biz],
  );
  // A customer added here can turn out to exist already (same phone): the bill then shows the existing one.
  const customerId = outbox.find((e) => e.id === cart.customerId)?.mergedInto ?? cart.customerId;
  const customer = customers.find((c) => c.id === customerId) ?? null;

  // ---- Search / scan ----
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchItems(items ?? [], query), [items, query]);

  const add = useCallback(
    (item: CatalogItem) => {
      setCart((c) => addItem(c, item, 1000 as Milli));
      setNotice(null);
    },
    [setCart],
  );

  function onSearchEnter() {
    const code = query.trim();
    if (!code || !items) return;
    const hit = findByCode(items, code) ?? (results.length === 1 ? results[0] : null);
    if (hit) {
      add(hit);
      setQuery("");
    } else if (results[0] && !/^\d{6,}$/.test(code)) {
      add(results[0]);
      setQuery("");
    } else {
      setNotice(fill(t.pos.notFoundCode, { code }));
    }
  }

  // ---- Dialogs ----
  const [payOpen, setPayOpen] = useState(false);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [holdsOpen, setHoldsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [printerOpen, setPrinterOpen] = useState(false);
  const [lastSaleId, setLastSaleId] = useState<string | null>(null);
  const lastSale: OutboxEntry | undefined = outbox.find((e) => e.id === lastSaleId);
  const [printData, setPrintData] = useState<ReceiptData | null>(null);

  const print = useCallback((receipt: ReceiptData) => {
    setPrintData(receipt);
    // Let React render the print area, then open the browser's print dialog.
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }, []);

  const hold = useCallback(async () => {
    if (cart.lines.length === 0) return;
    const label = customer?.name ?? formatTime(Date.now(), lang);
    await db.holds.put({ id: cart.clientSaleId, businessId: biz, label, cart, createdAt: Date.now() });
    setCart(newCart());
    searchRef.current?.focus();
  }, [cart, customer, db, biz, lang, setCart]);

  async function resume(id: string) {
    const held = holds.find((h) => h.id === id);
    if (!held) return;
    await db.transaction("rw", db.holds, async () => {
      await db.holds.delete(id);
      // Swap: the bill on screen (if any) goes on hold.
      if (cart.lines.length > 0) {
        await db.holds.put({ id: cart.clientSaleId, businessId: biz, label: customer?.name ?? formatTime(Date.now(), lang), cart, createdAt: Date.now() });
      }
    });
    setCart(held.cart);
    setHoldsOpen(false);
  }

  async function completeSale(payments: Payment[], tendered: Poisha | null) {
    const soldAt = new Date();
    const saleCart = cart;
    const { entry } = await enqueueSale(db, {
      businessId: biz,
      branchCode: ctx.branch.code,
      build: (receiptNo) => ({
        args: buildSaleArgs({ cart: saleCart, payments, tendered, businessId: biz, branchId: ctx.branch.id, receiptNo, soldAt, accounts: ctx.accounts }),
        receipt: buildReceipt({ ctx, cart: saleCart, payments, tendered, customer, receiptNo, soldAt }),
        total: total(saleCart),
      }),
    });
    setCartState(newCart()); // enqueueSale already cleared the saved cart in the same transaction
    setPayOpen(false);
    setLastSaleId(entry.id);
    void engine.sync();
    if (printer.auto && entry.receipt) print(entry.receipt);
  }

  // ---- Keyboard: F2 search, F8 hold, F9 pay; typing anywhere goes to the search box (USB scanners) ----
  const anyDialog = payOpen || customerOpen || holdsOpen || syncOpen || printerOpen || Boolean(lastSaleId);
  // The plan ended while the POS was open: go to the locked page, but let the cashier finish the open dialog
  // (e.g. print the receipt) first. A full page load, so the app bar updates too. The bill and the unsent
  // sales are on the device and come back after the renewal.
  useEffect(() => {
    if (engine.planEnded && !anyDialog) window.location.assign(withBasePath("/app/locked"));
  }, [engine.planEnded, anyDialog]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (anyDialog) return;
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "F8") {
        e.preventDefault();
        void hold();
      } else if (e.key === "F9") {
        e.preventDefault();
        if (cart.lines.length) setPayOpen(true);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = document.activeElement;
        const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
        if (!typing) searchRef.current?.focus(); // the key then lands in the search box
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [anyDialog, cart.lines.length, hold]);

  const money = (p: Poisha) => formatBDT(p, { lang });
  const unit = (u: string) => unitLabel(u, lang);
  const itemName = (i: { name: string; nameBn: string | null }) => (lang === "bn" && i.nameBn ? i.nameBn : i.name);

  return (
    <div className="-m-4 flex min-h-[calc(100dvh-4rem)] flex-col md:-m-8">
      <h1 className="sr-only">{t.app.sections.pos}</h1>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/5 bg-ink-950/60 px-4 py-3 md:px-6">
        <div className="relative min-w-[14rem] flex-1">
          <ScanBarcode aria-hidden className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-brand-300" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setNotice(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); onSearchEnter(); }
              if (e.key === "Escape") setQuery("");
            }}
            placeholder={t.pos.searchPlaceholder}
            aria-label={t.pos.searchPlaceholder}
            className="pl-12 text-base"
            autoFocus
            autoComplete="off"
            data-testid="pos-search"
          />
        </div>
        <SyncBadge online={online} syncing={syncing} pending={pending} failed={failed} onClick={() => setSyncOpen(true)} />
        <Button type="button" variant="outline" onClick={() => setHoldsOpen(true)} aria-label={t.pos.holds}>
          <Pause aria-hidden />
          <span className="hidden md:inline">{t.pos.holds}</span>
          <Badge variant="secondary">{localDigits(holds.length, lang)}</Badge>
        </Button>
        <Link href="/app/pos/bills" className={buttonVariants({ variant: "outline" })} aria-label={t.bills.open} data-testid="bills-link">
          <ReceiptText aria-hidden />
          <span className="hidden md:inline">{t.bills.open}</span>
        </Link>
        <Button type="button" variant="ghost" size="icon" onClick={() => setPrinterOpen(true)} aria-label={t.pos.printer.title}>
          <Settings2 aria-hidden />
        </Button>
        <p className="hidden w-full text-xs text-slate-400 lg:block">{t.pos.shortcuts}</p>
      </div>

      {!online ? (
        <p className="flex items-center gap-2 bg-amber-400/10 px-6 py-2 text-sm text-amber-100" role="status">
          <CloudOff aria-hidden className="size-4" />
          {t.pos.sync.offlineNote}
        </p>
      ) : null}

      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_26rem]">
        {/* Products */}
        <section aria-label={t.landing.pos.products} className="p-4 md:p-6">
          {notice ? <p role="alert" className="mb-3 rounded-xl bg-rose-400/10 px-4 py-2 text-sm text-rose-200 ring-1 ring-inset ring-rose-400/25">{notice}</p> : null}
          {items === undefined || (engine.catalogLoading && items.length === 0) ? (
            <p className="flex items-center gap-2 text-slate-400"><Loader2 aria-hidden className="size-4 animate-spin" />{t.pos.loading}</p>
          ) : engine.catalogError && items.length === 0 ? (
            <p role="alert" className="text-rose-300">{fill(t.pos.catalogError, { error: engine.catalogError })}</p>
          ) : items.length === 0 ? (
            <div className="panel flex flex-col items-center gap-3 py-12 text-center">
              <PackageSearch aria-hidden className="size-10 text-brand-300" />
              <p className="max-w-sm text-slate-400">{t.pos.catalogEmpty}</p>
            </div>
          ) : results.length === 0 ? (
            <p className="text-slate-400">{t.pos.noResults}</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4" data-testid="product-grid">
              {results.map((item) => {
                const stock = item.onHand === null ? null : ((item.onHand - (unsentQty.get(item.id) ?? 0)) as Milli);
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => add(item)}
                      className={cn(
                        "group flex h-full w-full flex-col gap-2 rounded-2xl border border-white/10 bg-gradient-to-b from-white/5 to-white/[0.02] p-4 text-left transition",
                        "hover:-translate-y-0.5 hover:border-brand-400/50 hover:shadow-[0_16px_32px_-20px_rgba(34,205,240,0.5)]",
                        stock !== null && stock <= 0 && "opacity-60",
                      )}
                    >
                      <ProductPhoto path={item.photo} className="aspect-[4/3] w-full rounded-xl bg-white/5 object-cover" />
                      <span className="font-semibold leading-snug text-white">
                        {itemName(item)}
                        {item.variantName !== "Default" ? <span className="text-slate-400"> · {lang === "bn" && item.variantNameBn ? item.variantNameBn : item.variantName}</span> : null}
                      </span>
                      <span className="mt-auto flex items-end justify-between gap-2">
                        <span className="font-display text-lg font-bold text-brand-300 tabular-nums">{money(item.salePrice)}</span>
                        <span className="text-xs text-slate-400">/{unit(item.unit)}</span>
                      </span>
                      <span className={cn("text-xs", stock !== null && stock <= 0 ? "text-rose-300" : "text-slate-400")}>
                        {stock === null ? t.pos.noStockTracking : stock <= 0 ? t.pos.outOfStock : fill(t.pos.stock, { qty: `${formatQty(stock, lang)} ${unit(item.unit)}` })}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* The bill */}
        <aside aria-label={t.pos.cart} className="flex flex-col border-t border-white/5 bg-ink-900/60 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between gap-2 border-b border-white/5 px-4 py-3">
            <h2 className="flex items-center gap-2 font-semibold text-white">
              <ShoppingCart aria-hidden className="size-4 text-brand-300" />
              {t.pos.cart}
              {cart.lines.length ? <span className="text-sm font-normal text-slate-400">· {fill(t.pos.items, { count: localDigits(cart.lines.length, lang) })}</span> : null}
            </h2>
            <button
              type="button"
              onClick={() => setCustomerOpen(true)}
              className="inline-flex max-w-[55%] items-center gap-1.5 truncate rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-slate-200 hover:border-brand-400/50"
              data-testid="pos-customer"
            >
              <UserRound aria-hidden className="size-4 shrink-0 text-brand-300" />
              <span className="truncate">{customer ? itemName(customer) : t.pos.walkIn}</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-2 lg:max-h-[calc(100dvh-22rem)]">
            {cartLoaded && cart.lines.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-slate-400">{t.pos.emptyCart}</p>
            ) : (
              <ul className="divide-y divide-white/5" data-testid="cart-lines">
                {cart.lines.map((line) => (
                  <CartRow
                    key={line.variantId}
                    line={line}
                    name={itemName(line)}
                    unitLabel={unit(line.unit)}
                    onQty={(q) => setCart((c) => setQty(c, line.variantId, q))}
                    onPrice={(p) => setCart((c) => setUnitPrice(c, line.variantId, p))}
                    onRemove={() => setCart((c) => removeLine(c, line.variantId))}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2 border-t border-white/5 p-4">
            <div className="flex justify-between text-sm text-slate-400">
              <span>{t.pos.subtotal}</span>
              <span className="tabular-nums">{money(subtotal(cart))}</span>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm text-slate-400">
              <span>{t.pos.discount}</span>
              <AmountField
                value={cart.billDiscount}
                onCommit={(p) => setCart((c) => setBillDiscount(c, p))}
                className="h-9 w-28 text-right"
                label={t.pos.discount}
              />
            </label>
            {cart.cod ? (
              <div className="flex justify-between text-sm text-slate-400" data-testid="cart-delivery">
                <span>{t.cod.charge}</span>
                <span className="tabular-nums">{cart.cod.charge === null ? "—" : cart.cod.charge === 0 ? t.cod.free : money(cart.cod.charge)}</span>
              </div>
            ) : null}
            <div className="flex items-end justify-between pt-1">
              <span className="font-semibold text-white">{t.pos.total}</span>
              <span className="font-display text-3xl font-bold text-white tabular-nums" data-testid="cart-total">{money(total(cart))}</span>
            </div>
            <div className="grid grid-cols-[auto_auto_1fr] gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => void hold()} disabled={!cart.lines.length} aria-label={`${t.pos.hold} (F8)`}>
                <Pause aria-hidden />
                {t.pos.hold}
              </Button>
              <Button type="button" variant="ghost" size="icon" onClick={() => setCart(newCart())} disabled={!cart.lines.length} aria-label={t.pos.clear}>
                <Trash2 aria-hidden />
              </Button>
              <Button type="button" size="lg" className="min-w-0 max-sm:px-4" onClick={() => setPayOpen(true)} disabled={!cart.lines.length} data-testid="pos-pay">
                {t.pos.pay}
              </Button>
            </div>
          </div>
        </aside>
      </div>

      <PaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        cart={cart}
        accounts={ctx.accounts}
        customer={customer}
        onChooseCustomer={() => setCustomerOpen(true)}
        onComplete={completeSale}
        onCodChange={(cod) => setCart((c) => ({ ...c, cod }))}
      />
      <CustomerPicker
        open={customerOpen}
        onOpenChange={setCustomerOpen}
        customers={customers as Customer[]}
        businessId={biz}
        onPick={(c) => setCart((cur) => ({ ...cur, customerId: c.id }))}
      />

      {/* Holds */}
      <Dialog open={holdsOpen} onOpenChange={setHoldsOpen}>
        <DialogContent>
          <DialogTitle>{t.pos.holds}</DialogTitle>
          <DialogDescription className="sr-only">{t.pos.holds}</DialogDescription>
          {holds.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">{t.pos.noHolds}</p>
          ) : (
            <ul className="mt-4 divide-y divide-white/5 rounded-xl border border-white/[0.07]">
              {holds.map((h) => (
                <li key={h.id} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex-1">
                    <span className="block font-semibold text-white">{h.label}</span>
                    <span className="text-sm text-slate-400">
                      {fill(t.pos.items, { count: localDigits(h.cart.lines.length, lang) })} · {money(total(h.cart))}
                    </span>
                  </span>
                  <Button type="button" size="sm" onClick={() => void resume(h.id)}>{t.pos.resume}</Button>
                  <Button type="button" size="icon" variant="ghost" aria-label={t.pos.discardHold} onClick={() => void db.holds.delete(h.id)}>
                    <X aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Printer settings */}
      <Dialog open={printerOpen} onOpenChange={setPrinterOpen}>
        <DialogContent>
          <DialogTitle>{t.pos.printer.title}</DialogTitle>
          <DialogDescription>{t.pos.printer.hint}</DialogDescription>
          <div className="mt-5 flex flex-col gap-4">
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-200">{t.pos.printer.paper}</p>
              <div className="auth-seg w-fit grid-cols-[auto_auto]">
                {([58, 80] as const).map((w) => (
                  <button key={w} type="button" className="auth-seg-item" aria-current={printer.paper === w ? "page" : undefined} onClick={() => setPrinter({ ...printer, paper: w })}>
                    {localDigits(w, lang)} {lang === "bn" ? "মিমি" : "mm"}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-3 text-sm text-slate-200">
              <input type="checkbox" checked={printer.auto} onChange={(e) => setPrinter({ ...printer, auto: e.target.checked })} className="size-4 accent-brand-400" />
              {t.pos.printer.auto}
            </label>
          </div>
        </DialogContent>
      </Dialog>

      {/* After a sale: status + receipt */}
      <Dialog open={Boolean(lastSaleId)} onOpenChange={(o) => { if (!o) { setLastSaleId(null); searchRef.current?.focus(); } }}>
        <DialogContent className="max-w-md">
          <DialogTitle className="flex items-center gap-2">
            <CircleCheck aria-hidden className="size-6 text-emerald-400" />
            {t.pos.receipt.done}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="mt-2" data-testid="sale-status" data-status={lastSale?.status}>
              {lastSale?.status === "synced" ? (
                <span className="text-emerald-300">{t.pos.receipt.syncedOk}</span>
              ) : lastSale?.status === "failed" ? (
                <span className="text-rose-300">{fill(t.pos.receipt.syncFailed, { error: syncErrorMessage(t, lastSale.lastError ?? "") })}</span>
              ) : (
                <span className="text-amber-100">{engine.planEnded ? t.pos.receipt.savedPlanEnded : online ? t.pos.sync.syncing : t.pos.receipt.savedOffline}</span>
              )}
            </div>
          </DialogDescription>
          {lastSale?.receipt ? (
            <div className="mt-4 max-h-[50dvh] overflow-y-auto rounded-xl bg-white p-2" data-testid="receipt-preview">
              <Receipt data={lastSale.receipt} paper={printer.paper} className="mx-auto" />
            </div>
          ) : null}
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" onClick={() => lastSale?.receipt && print(lastSale.receipt)}>
              <Printer aria-hidden />
              {t.pos.receipt.print}
            </Button>
            <Button type="button" autoFocus onClick={() => { setLastSaleId(null); searchRef.current?.focus(); }}>
              {t.pos.receipt.newSale}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <SyncPanel
        open={syncOpen}
        onOpenChange={setSyncOpen}
        online={online}
        syncing={syncing}
        entries={outbox.slice(0, 30)}
        catalogAt={catalogAt}
        onRetry={() => void retryNow(db, biz).then(engine.sync)}
        onRefreshCatalog={() => void engine.refreshCatalog()}
        onReprint={print}
      />

      <PrintArea data={printData} paper={printer.paper} />
    </div>
  );
}

function CartRow({
  line,
  name,
  unitLabel,
  onQty,
  onPrice,
  onRemove,
}: {
  line: CartLine;
  name: string;
  unitLabel: string;
  onQty: (q: Milli) => void;
  onPrice: (p: Poisha) => void;
  onRemove: () => void;
}) {
  const { t, lang } = useI18n();
  const step = defaultStep(line.unit);
  const [qtyText, setQtyText] = useState(formatQty(line.qty));
  // Follow outside changes (the − / + buttons) without an effect: adjust state while rendering.
  const [shownQty, setShownQty] = useState(line.qty);
  if (shownQty !== line.qty) {
    setShownQty(line.qty);
    setQtyText(formatQty(line.qty));
  }
  const commitQty = () => {
    const q = parseQtyInput(qtyText);
    if (q === null) setQtyText(formatQty(line.qty));
    else onQty(q);
  };
  return (
    <li className="px-2 py-3">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold leading-snug text-white">{name}</p>
        <button type="button" onClick={onRemove} aria-label={`${t.pos.remove}: ${name}`} className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="flex items-center rounded-full border border-white/10 bg-white/[0.03]">
          <button type="button" className="p-2 text-slate-300 hover:text-white" aria-label={`− ${name}`} onClick={() => onQty((line.qty - step) as Milli)}>
            <Minus aria-hidden className="size-3.5" />
          </button>
          <input
            value={qtyText}
            onChange={(e) => setQtyText(e.target.value)}
            onBlur={commitQty}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            onFocus={(e) => e.target.select()}
            inputMode="decimal"
            aria-label={`${t.pos.qty}: ${name}`}
            className="w-12 bg-transparent text-center text-sm font-semibold text-white tabular-nums focus:outline-none"
          />
          <button type="button" className="p-2 text-slate-300 hover:text-white" aria-label={`+ ${name}`} onClick={() => onQty((line.qty + step) as Milli)}>
            <Plus aria-hidden className="size-3.5" />
          </button>
        </div>
        <span className="text-xs text-slate-400">{unitLabel} ×</span>
        <AmountField value={line.unitPrice} onCommit={onPrice} className="h-8 w-20 text-right text-sm" label={`${t.pos.price}: ${name}`} />
        <span className="ml-auto font-semibold text-white tabular-nums">{formatBDT(lineAmount(line), { lang })}</span>
      </div>
      {line.unitPrice !== line.listPrice ? <p className="mt-1 text-xs text-amber-200">{t.pos.priceChanged}</p> : null}
    </li>
  );
}

/** A taka input that keeps what the cashier is typing and commits a valid amount on blur / Enter. */
function AmountField({ value, onCommit, className, label }: { value: Poisha; onCommit: (p: Poisha) => void; className?: string; label: string }) {
  const [text, setText] = useState(poishaToInput(value));
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(poishaToInput(value));
  }
  return (
    <Input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const p = text.trim() === "" ? (0 as Poisha) : parseAmountInput(text);
        // Show the real value; a commit that changes it updates the text (a clamped discount must not keep the typed amount).
        setText(poishaToInput(value));
        if (p !== null) onCommit(p);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
      onFocus={(e) => e.target.select()}
      inputMode="decimal"
      aria-label={label}
      className={cn("rounded-lg px-2 tabular-nums", className)}
    />
  );
}
