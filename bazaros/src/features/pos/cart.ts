import { asciiDigits, lineTotal, sumPoisha, toDecimalString, milliToDecimalString, type Milli, type Poisha } from "@/lib/money";
import type { Cart, CartLine, CatalogItem, Payment, PaymentMethod, PosAccount } from "./types";

/**
 * Cart maths, written to match create_pos_sale exactly:
 *   line_total = round(qty × unit_price, 2) − discount
 *   total      = Σ line_total − bill_discount + delivery_charge        (delivery is 0 at the counter)
 * Everything is integer poisha / milli-units, so the browser and Postgres can't disagree.
 */

export function newCart(clientSaleId: string = crypto.randomUUID()): Cart {
  return { clientSaleId, lines: [], customerId: null, billDiscount: 0 as Poisha };
}

/** The default step: 1 unit, or 0.5 for loose goods sold by weight/volume. */
export function defaultStep(unit: string): Milli {
  return (["kg", "litre"].includes(unit) ? 500 : 1000) as Milli;
}

export function addItem(cart: Cart, item: CatalogItem, qty: Milli = 1000 as Milli): Cart {
  const existing = cart.lines.find((l) => l.variantId === item.id);
  if (existing) return setQty(cart, item.id, (existing.qty + qty) as Milli);
  const hasVariant = item.variantName !== "" && item.variantName !== "Default";
  const line: CartLine = {
    variantId: item.id,
    name: hasVariant ? `${item.name} - ${item.variantName}` : item.name,
    nameBn: item.nameBn ? (hasVariant ? `${item.nameBn} - ${item.variantNameBn ?? item.variantName}` : item.nameBn) : null,
    unit: item.unit,
    qty,
    unitPrice: item.salePrice,
    listPrice: item.salePrice,
    discount: 0 as Poisha,
  };
  return { ...cart, lines: [...cart.lines, line] };
}

export function setQty(cart: Cart, variantId: string, qty: Milli): Cart {
  if (qty <= 0) return removeLine(cart, variantId);
  return clampBillDiscount({ ...cart, lines: cart.lines.map((l) => (l.variantId === variantId ? clampDiscount({ ...l, qty }) : l)) });
}

export function setUnitPrice(cart: Cart, variantId: string, unitPrice: Poisha): Cart {
  if (unitPrice < 0) return cart;
  return clampBillDiscount({ ...cart, lines: cart.lines.map((l) => (l.variantId === variantId ? clampDiscount({ ...l, unitPrice }) : l)) });
}

export function removeLine(cart: Cart, variantId: string): Cart {
  return clampBillDiscount({ ...cart, lines: cart.lines.filter((l) => l.variantId !== variantId) });
}

export function setBillDiscount(cart: Cart, discount: Poisha): Cart {
  const sub = subtotal(cart);
  return { ...cart, billDiscount: Math.max(0, Math.min(discount, sub)) as Poisha };
}

/** A smaller bill can't keep a discount larger than itself (the total would go below zero). */
const clampBillDiscount = (cart: Cart): Cart => setBillDiscount(cart, cart.billDiscount);

function clampDiscount(line: CartLine): CartLine {
  const gross = lineTotal(line.unitPrice, line.qty);
  return line.discount > gross ? { ...line, discount: gross } : line;
}

export const lineAmount = (l: CartLine): Poisha => (lineTotal(l.unitPrice, l.qty) - l.discount) as Poisha;
export const subtotal = (cart: Cart): Poisha => sumPoisha(cart.lines.map(lineAmount));
export const deliveryCharge = (cart: Cart): Poisha => (cart.cod?.charge ?? 0) as Poisha;
export const total = (cart: Cart): Poisha => (subtotal(cart) - cart.billDiscount + deliveryCharge(cart)) as Poisha;
export const itemCount = (cart: Cart): number => cart.lines.length;

export interface PaymentSummary {
  total: Poisha;
  paid: Poisha;
  /** total − paid: must be 0 to complete the sale. Negative = overpaid. */
  remaining: Poisha;
  due: Poisha;
  cash: Poisha;
  /** Change (ফেরত) for the cash tendered, or null if no tendered amount was entered. */
  change: Poisha | null;
}

export function summarize(cart: Cart, payments: readonly Payment[], tendered: Poisha | null): PaymentSummary {
  const t = total(cart);
  const paid = sumPoisha(payments.map((p) => p.amount));
  const cash = sumPoisha(payments.filter((p) => p.method === "cash").map((p) => p.amount));
  const due = sumPoisha(payments.filter((p) => p.method === "due").map((p) => p.amount));
  return {
    total: t,
    paid,
    remaining: (t - paid) as Poisha,
    due,
    cash,
    change: tendered === null ? null : ((tendered - cash) as Poisha),
  };
}

/**
 * The bill total changed while payments were already entered (delivery charge, discount). Payments that added
 * up to the old total keep adding up: the due line takes the difference, else the last line. Amounts the
 * cashier has left unbalanced are not touched. Returns the new amounts, in the same order.
 */
export function followTotal(payments: readonly Pick<Payment, "method" | "amount">[], from: Poisha, to: Poisha): Poisha[] {
  const amounts = payments.map((p) => p.amount);
  if (from === to || amounts.length === 0 || sumPoisha(amounts) !== from) return amounts;
  const due = payments.findIndex((p) => p.method === "due");
  const index = due >= 0 ? due : amounts.length - 1;
  const next = amounts[index]! + to - from;
  if (next < 0) return amounts;
  amounts[index] = next as Poisha;
  return amounts;
}

export type CheckoutProblem = "empty" | "delivery_charge" | "unbalanced" | "zero_payment" | "due_needs_customer" | "short_tendered" | "no_account";

/** Why the sale can't be completed yet (null = ready). Mirrors the RPC's own checks. */
export function checkoutProblem(
  cart: Cart,
  payments: readonly Payment[],
  tendered: Poisha | null,
  accounts: readonly PosAccount[],
): CheckoutProblem | null {
  if (cart.lines.length === 0) return "empty";
  // The charge differs per order: it must be entered, or set to 0 (free delivery), never assumed.
  if (cart.cod && cart.cod.charge === null) return "delivery_charge";
  if (payments.some((p) => p.amount <= 0)) return "zero_payment";
  const s = summarize(cart, payments, tendered);
  if (s.remaining !== 0) return "unbalanced";
  // A COD order's unpaid part is owed by the courier, so it needs no customer.
  if (s.due > 0 && !cart.customerId && !cart.cod) return "due_needs_customer";
  if (s.change !== null && s.change < 0) return "short_tendered";
  if (payments.some((p) => p.method !== "due" && !accountFor(p.method, accounts))) return "no_account";
  return null;
}

const ACCOUNT_TYPE: Record<Exclude<PaymentMethod, "due">, PosAccount["type"]> = {
  cash: "cash_drawer",
  bkash: "bkash",
  nagad: "nagad",
  bank: "bank",
};

/** The default account for a payment method (the RPC requires a matching account type). */
export function accountFor(method: PaymentMethod, accounts: readonly PosAccount[]): PosAccount | null {
  if (method === "due") return null;
  const type = ACCOUNT_TYPE[method];
  return accounts.find((a) => a.type === type && a.isDefault) ?? accounts.find((a) => a.type === type) ?? null;
}

export function availableMethods(accounts: readonly PosAccount[]): PaymentMethod[] {
  const methods: PaymentMethod[] = (["cash", "bkash", "nagad", "bank"] as const).filter((m) => accountFor(m, accounts));
  return [...methods, "due"];
}

/** Arguments for the create_pos_sale RPC. Amounts are decimal strings (exact in Postgres). */
export interface CreatePosSaleArgs {
  p_business_id: string;
  p_client_sale_id: string;
  p_items: { variant_id: string; quantity: string; unit_price: string; discount: string }[];
  p_payments: { method: PaymentMethod; amount: string; account_id?: string; reference?: string }[];
  p_branch_id: string;
  p_contact_id?: string;
  p_discount_total: string;
  p_sold_at: string;
  p_receipt_no: string;
  p_amount_tendered?: string;
  p_notes?: string;
  p_delivery_charge?: string;
  p_cod?: {
    delivery_zone: CodInfoZone;
    courier_name: string;
    recipient_name?: string;
    recipient_phone?: string;
    recipient_address?: string;
  };
}

type CodInfoZone = "inside_dhaka" | "outside_dhaka";

export function buildSaleArgs(input: {
  cart: Cart;
  payments: readonly Payment[];
  tendered: Poisha | null;
  businessId: string;
  branchId: string;
  receiptNo: string;
  soldAt: Date;
  accounts: readonly PosAccount[];
}): CreatePosSaleArgs {
  const { cart, payments, tendered, accounts } = input;
  // Merge payments of the same method into one row (the RPC accepts several, but one is cleaner).
  const merged = new Map<PaymentMethod, Payment>();
  for (const p of payments) {
    const prev = merged.get(p.method);
    merged.set(p.method, prev ? { ...prev, amount: (prev.amount + p.amount) as Poisha, reference: prev.reference ?? p.reference } : { ...p });
  }
  return {
    p_business_id: input.businessId,
    p_client_sale_id: cart.clientSaleId,
    p_items: cart.lines.map((l) => ({
      variant_id: l.variantId,
      quantity: milliToDecimalString(l.qty),
      unit_price: toDecimalString(l.unitPrice),
      discount: toDecimalString(l.discount),
    })),
    p_payments: [...merged.values()].map((p) => {
      const account = accountFor(p.method, accounts);
      return {
        method: p.method,
        amount: toDecimalString(p.amount),
        ...(account ? { account_id: account.id } : {}),
        ...(p.reference ? { reference: p.reference } : {}),
      };
    }),
    p_branch_id: input.branchId,
    ...(cart.customerId ? { p_contact_id: cart.customerId } : {}),
    p_discount_total: toDecimalString(cart.billDiscount),
    p_sold_at: input.soldAt.toISOString(),
    p_receipt_no: input.receiptNo,
    ...(tendered !== null ? { p_amount_tendered: toDecimalString(tendered) } : {}),
    ...(cart.cod
      ? {
          p_delivery_charge: toDecimalString(deliveryCharge(cart)),
          p_cod: {
            delivery_zone: cart.cod.zone,
            courier_name: cart.cod.courier.trim() || "Self delivery",
            ...(cart.cod.recipientName.trim() ? { recipient_name: cart.cod.recipientName.trim() } : {}),
            ...(cart.cod.recipientPhone.trim() ? { recipient_phone: cart.cod.recipientPhone.trim() } : {}),
            ...(cart.cod.recipientAddress.trim() ? { recipient_address: cart.cod.recipientAddress.trim() } : {}),
          },
        }
      : {}),
  };
}

/** Exact match on barcode or SKU (what a USB scanner types), else null. */
export function findByCode(items: readonly CatalogItem[], code: string): CatalogItem | null {
  const c = searchText(code.trim());
  if (!c) return null;
  return items.find((i) => searchText(i.barcode) === c) ?? items.find((i) => searchText(i.sku) === c) ?? null;
}

/** Search by any words in name (en/bn), SKU or barcode. */
export function searchItems(items: readonly CatalogItem[], query: string, limit = 60): CatalogItem[] {
  const words = searchText(query).trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return items.slice(0, limit);
  const out: CatalogItem[] = [];
  for (const item of items) {
    if (words.every((w) => item.search.includes(w))) {
      out.push(item);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Lower case, with Bangla digits as ASCII: "৫০০" finds "500" and the other way round. */
export function searchText(...parts: (string | null | undefined)[]): string {
  return asciiDigits(parts.filter(Boolean).join(" ")).toLowerCase();
}
