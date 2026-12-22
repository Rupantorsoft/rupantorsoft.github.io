import { describe, expect, it } from "vitest";
import { toMilli, toPoisha, type Poisha } from "@/lib/money";
import {
  addItem, availableMethods, buildSaleArgs, checkoutProblem, findByCode, followTotal, newCart, removeLine, searchItems, searchText,
  setBillDiscount, setQty, setUnitPrice, subtotal, summarize, total,
} from "./cart";
import type { CatalogItem, PosAccount } from "./types";

const item = (over: Partial<CatalogItem>): CatalogItem => ({
  id: "v1", businessId: "b", productId: "p1", name: "Miniket Rice", nameBn: "মিনিকেট চাল", variantName: "Default",
  variantNameBn: null, sku: "RICE-MINI", barcode: "8901000000011", unit: "kg", trackStock: true,
  salePrice: toPoisha("75"), onHand: toMilli("100"), categoryId: null, search: "", ...over,
});
const rice = { ...item({}), search: searchText("Miniket Rice", "মিনিকেট চাল", "RICE-MINI", "8901000000011") };
const oil = { ...item({ id: "v2", name: "Soybean Oil 1L", nameBn: "সয়াবিন তেল", sku: "OIL-1L", barcode: "8901000000028", unit: "pcs", salePrice: toPoisha("175") }), search: searchText("Soybean Oil 1L", "সয়াবিন তেল", "OIL-1L", "8901000000028") };
const tee = item({ id: "v3", name: "Cotton T-Shirt", nameBn: "সুতি টি-শার্ট", variantName: "L", variantNameBn: "লার্জ", unit: "pcs", salePrice: toPoisha("450") });

const ACCOUNTS: PosAccount[] = [
  { id: "a-cash", type: "cash_drawer", name: "Cash Drawer", nameBn: null, isDefault: true },
  { id: "a-bkash", type: "bkash", name: "bKash", nameBn: null, isDefault: true },
];

describe("cart", () => {
  it("adds, merges and totals like create_pos_sale", () => {
    let c = newCart("c1");
    c = addItem(c, rice, toMilli("2.5"));
    c = addItem(c, oil);
    c = addItem(c, oil); // merges into 2
    expect(c.lines).toHaveLength(2);
    expect(c.lines[1]!.qty).toBe(2000);
    expect(subtotal(c)).toBe(toPoisha("537.50")); // 187.50 + 350
    c = setBillDiscount(c, toPoisha("7.5"));
    expect(total(c)).toBe(toPoisha("530"));
  });

  it("names variants in both languages", () => {
    const c = addItem(newCart(), tee);
    expect(c.lines[0]!.name).toBe("Cotton T-Shirt - L");
    expect(c.lines[0]!.nameBn).toBe("সুতি টি-শার্ট - লার্জ");
  });

  it("removes a line at zero quantity and keeps a price override", () => {
    let c = addItem(newCart(), oil);
    c = setUnitPrice(c, "v2", toPoisha("160"));
    expect(c.lines[0]!.unitPrice).toBe(16000);
    expect(c.lines[0]!.listPrice).toBe(17500);
    c = setQty(c, "v2", 0 as never);
    expect(c.lines).toHaveLength(0);
  });

  it("never lets the bill discount exceed the subtotal", () => {
    const c = setBillDiscount(addItem(newCart(), oil), toPoisha("500"));
    expect(c.billDiscount).toBe(toPoisha("175"));
  });
});

describe("payments", () => {
  const cart = { ...addItem(addItem(newCart("c2"), rice, toMilli("2")), oil), customerId: null };
  const t = total(cart); // 150 + 175 = 325

  it("summarises split payments and change", () => {
    const s = summarize(cart, [{ method: "cash", amount: toPoisha("200") }, { method: "bkash", amount: toPoisha("125") }], toPoisha("500"));
    expect(s).toMatchObject({ total: t, paid: t, remaining: 0, cash: toPoisha("200"), change: toPoisha("300") });
  });

  it("blocks unbalanced, short-tendered and anonymous-due sales", () => {
    expect(checkoutProblem(newCart(), [], null, ACCOUNTS)).toBe("empty");
    expect(checkoutProblem(cart, [{ method: "cash", amount: toPoisha("100") }], null, ACCOUNTS)).toBe("unbalanced");
    expect(checkoutProblem(cart, [{ method: "cash", amount: t }], toPoisha("300"), ACCOUNTS)).toBe("short_tendered");
    expect(checkoutProblem(cart, [{ method: "cash", amount: toPoisha("25") }, { method: "due", amount: toPoisha("300") }], null, ACCOUNTS)).toBe("due_needs_customer");
    expect(checkoutProblem({ ...cart, customerId: "cust" }, [{ method: "cash", amount: toPoisha("25") }, { method: "due", amount: toPoisha("300") }], null, ACCOUNTS)).toBeNull();
    expect(checkoutProblem(cart, [{ method: "nagad", amount: t }], null, ACCOUNTS)).toBe("no_account");
    expect(checkoutProblem(cart, [{ method: "cash", amount: t }, { method: "bkash", amount: 0 as Poisha }], null, ACCOUNTS)).toBe("zero_payment");
  });

  it("offers only methods with an account, plus due", () => {
    expect(availableMethods(ACCOUNTS)).toEqual(["cash", "bkash", "due"]);
  });

  it("builds exact RPC arguments", () => {
    const args = buildSaleArgs({
      cart: { ...cart, customerId: "cust" },
      payments: [
        { method: "cash", amount: toPoisha("100") },
        { method: "cash", amount: toPoisha("50") },
        { method: "bkash", amount: toPoisha("75"), reference: "TRX1" },
        { method: "due", amount: toPoisha("100") },
      ],
      tendered: toPoisha("200"),
      businessId: "biz", branchId: "br", receiptNo: "MAIN-AB12-000001", soldAt: new Date("2026-12-15T10:00:00Z"),
      accounts: ACCOUNTS,
    });
    expect(args.p_items).toEqual([
      { variant_id: "v1", quantity: "2.000", unit_price: "75.00", discount: "0.00" },
      { variant_id: "v2", quantity: "1.000", unit_price: "175.00", discount: "0.00" },
    ]);
    expect(args.p_payments).toEqual([
      { method: "cash", amount: "150.00", account_id: "a-cash" },
      { method: "bkash", amount: "75.00", account_id: "a-bkash", reference: "TRX1" },
      { method: "due", amount: "100.00" },
    ]);
    expect(args).toMatchObject({ p_client_sale_id: "c2", p_contact_id: "cust", p_amount_tendered: "200.00", p_receipt_no: "MAIN-AB12-000001", p_sold_at: "2026-12-15T10:00:00.000Z" });
  });
});

describe("lookup", () => {
  const items = [rice, oil];
  it("finds scanner input by barcode, then SKU", () => {
    expect(findByCode(items, "8901000000028\n")?.id).toBe("v2");
    expect(findByCode(items, "rice-mini")?.id).toBe("v1");
    expect(findByCode(items, "nothing")).toBeNull();
  });
  it("searches English and Bangla names", () => {
    expect(searchItems(items, "soy").map((i) => i.id)).toEqual(["v2"]);
    expect(searchItems(items, "চাল").map((i) => i.id)).toEqual(["v1"]);
    expect(searchItems(items, "")).toHaveLength(2);
  });
});

describe("COD", () => {
  const base = addItem(newCart("cod-1"), oil);
  const cod = { zone: "outside_dhaka" as const, charge: toPoisha("120"), courier: "Steadfast", recipientName: "Shirin", recipientPhone: "01811000002", recipientAddress: "Agrabad" };
  const cart = { ...base, cod };

  it("adds the delivery charge to the bill", () => {
    expect(total(cart)).toBe(toPoisha("295")); // 175 + 120
  });
  it("lets the courier owe the due without a customer", () => {
    expect(checkoutProblem(cart, [{ method: "bkash", amount: toPoisha("100") }, { method: "due", amount: toPoisha("195") }], null, ACCOUNTS)).toBeNull();
  });
  it("asks for a delivery charge until one is entered", () => {
    const open = { ...base, cod: { ...cod, charge: null } };
    expect(total(open)).toBe(toPoisha("175"));
    expect(checkoutProblem(open, [{ method: "due", amount: total(open) }], null, ACCOUNTS)).toBe("delivery_charge");
  });
  it("allows free delivery and sends an explicit 0", () => {
    const free = { ...base, cod: { ...cod, charge: toPoisha("0") } };
    const payments = [{ method: "due" as const, amount: total(free) }];
    expect(total(free)).toBe(toPoisha("175"));
    expect(checkoutProblem(free, payments, null, ACCOUNTS)).toBeNull();
    const args = buildSaleArgs({ cart: free, payments, tendered: null, businessId: "b", branchId: "br", receiptNo: "R", soldAt: new Date(0), accounts: ACCOUNTS });
    expect(args.p_delivery_charge).toBe("0.00"); // omitted, the RPC would fall back to the shop's default charge
  });
  it("sends the delivery charge and courier details", () => {
    const args = buildSaleArgs({ cart, payments: [{ method: "due", amount: total(cart) }], tendered: null, businessId: "b", branchId: "br", receiptNo: "R", soldAt: new Date(0), accounts: ACCOUNTS });
    expect(args.p_delivery_charge).toBe("120.00");
    expect(args.p_cod).toEqual({ delivery_zone: "outside_dhaka", courier_name: "Steadfast", recipient_name: "Shirin", recipient_phone: "01811000002", recipient_address: "Agrabad" });
  });
});

describe("bill changes after a discount or payments were entered", () => {
  const two = addItem(newCart("c"), oil);
  it("never leaves a discount larger than the bill", () => {
    const discounted = setBillDiscount(setQty(two, oil.id, toMilli("2")), toPoisha("300")); // 350 − 300
    expect(total(setQty(discounted, oil.id, toMilli("1")))).toBe(toPoisha("0"));
    expect(total(removeLine(discounted, oil.id))).toBe(toPoisha("0"));
    expect(total(setUnitPrice(discounted, oil.id, toPoisha("200")))).toBe(toPoisha("100"));
  });
  const p = (method: "cash" | "bkash" | "due", amount: string) => ({ method, amount: toPoisha(amount) });
  it("moves a delivery charge onto the due, or the last line", () => {
    expect(followTotal([p("bkash", "450")], toPoisha("450"), toPoisha("535"))).toEqual([toPoisha("535")]);
    expect(followTotal([p("due", "350"), p("bkash", "100")], toPoisha("450"), toPoisha("535"))).toEqual([toPoisha("435"), toPoisha("100")]);
    expect(followTotal([p("cash", "350"), p("bkash", "185")], toPoisha("535"), toPoisha("450"))).toEqual([toPoisha("350"), toPoisha("100")]);
  });
  it("leaves amounts alone that didn't add up, or would go below zero", () => {
    expect(followTotal([p("cash", "200")], toPoisha("450"), toPoisha("535"))).toEqual([toPoisha("200")]);
    expect(followTotal([p("cash", "400"), p("bkash", "50")], toPoisha("450"), toPoisha("300"))).toEqual([toPoisha("400"), toPoisha("50")]);
  });
});
