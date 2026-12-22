import type { Lang } from "@/i18n/config";
import type { Milli, Poisha } from "@/lib/money";
import { deliveryCharge, lineAmount, subtotal, summarize, total } from "./cart";
import type { Cart, Customer, Payment, PaymentMethod, PosContext } from "./types";

/** Everything printed on a receipt, frozen at checkout (so reprints match the original). */
export interface ReceiptData {
  receiptNo: string;
  soldAt: string; // ISO
  lang: Lang;
  timezone: string;
  business: { name: string; address: string | null; phone: string | null; footer: string | null };
  cashier: string;
  customer: { name: string; phone: string | null } | null;
  lines: { name: string; qty: Milli; unit: string; unitPrice: Poisha; listPrice: Poisha; amount: Poisha }[];
  subtotal: Poisha;
  billDiscount: Poisha;
  /** COD orders: delivery charge and the courier. */
  delivery: { charge: Poisha; courier: string; zone: "inside_dhaka" | "outside_dhaka" } | null;
  total: Poisha;
  payments: { method: PaymentMethod; amount: Poisha }[];
  tendered: Poisha | null;
  change: Poisha | null;
  due: Poisha;
}

export function buildReceipt(input: {
  ctx: PosContext;
  cart: Cart;
  payments: readonly Payment[];
  tendered: Poisha | null;
  customer: Customer | null;
  receiptNo: string;
  soldAt: Date;
}): ReceiptData {
  const { ctx, cart, payments, tendered, customer } = input;
  const lang = ctx.business.receiptLang;
  const bn = lang === "bn";
  const s = summarize(cart, payments, tendered);
  return {
    receiptNo: input.receiptNo,
    soldAt: input.soldAt.toISOString(),
    lang,
    timezone: ctx.business.timezone,
    business: {
      name: bn && ctx.business.nameBn ? ctx.business.nameBn : ctx.business.name,
      address: ctx.business.address,
      phone: ctx.business.phone,
      footer: ctx.business.receiptFooter,
    },
    cashier: ctx.cashierName,
    customer: customer ? { name: bn && customer.nameBn ? customer.nameBn : customer.name, phone: customer.phone } : null,
    lines: cart.lines.map((l) => ({
      name: bn && l.nameBn ? l.nameBn : l.name,
      qty: l.qty,
      unit: l.unit,
      unitPrice: l.unitPrice,
      listPrice: l.listPrice,
      amount: lineAmount(l),
    })),
    subtotal: subtotal(cart),
    billDiscount: cart.billDiscount,
    delivery: cart.cod ? { charge: deliveryCharge(cart), courier: cart.cod.courier, zone: cart.cod.zone } : null,
    total: total(cart),
    payments: payments.filter((p) => p.amount > 0).map((p) => ({ method: p.method, amount: p.amount })),
    tendered,
    change: s.change,
    due: s.due,
  };
}
