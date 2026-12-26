import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toMilli, toPoisha } from "@/lib/money";
import { addItem, buildSaleArgs, findByCode, newCart, searchItems, searchText, setQty, total, type CreatePosSaleArgs } from "./cart";
import { PosDb } from "./db";
import { backoffMs, enqueueCustomer, enqueueCustomerRestore, enqueueSale, formatReceiptNo, isPermanent, retryNow, syncOutbox, type SyncApi } from "./outbox";
import { buildReceipt } from "./receipt-data";
import type { CatalogItem, Customer, PosContext } from "./types";

const BIZ = "biz-1";
const ctx: PosContext = {
  businessId: BIZ, userId: "u", cashierName: "Karim", branch: { id: "br", code: "MAIN" },
  business: { name: "Shop", nameBn: "দোকান", address: null, phone: null, receiptFooter: null, receiptLang: "bn", timezone: "Asia/Dhaka" },
  accounts: [{ id: "a-cash", type: "cash_drawer", name: "Cash", nameBn: null, isDefault: true }],
};
const oil: CatalogItem = {
  id: "v-oil", businessId: BIZ, productId: "p", name: "Oil", nameBn: "তেল", variantName: "Default", variantNameBn: null,
  sku: "OIL", barcode: null, unit: "pcs", trackStock: true, salePrice: toPoisha("175"), onHand: toMilli("10"), categoryId: null, search: "oil",
};

let db: PosDb;
let n = 0;
beforeEach(() => {
  db = new PosDb(`test-${++n}`);
});
afterEach(async () => {
  db.close();
  await db.delete();
});

async function sale(clientSaleId = crypto.randomUUID(), now = Date.now()) {
  const cart = addItem(newCart(clientSaleId), oil);
  const payments = [{ method: "cash" as const, amount: total(cart) }];
  return enqueueSale(db, {
    businessId: BIZ,
    branchCode: "MAIN",
    build: (receiptNo) => ({
      args: buildSaleArgs({ cart, payments, tendered: null, businessId: BIZ, branchId: "br", receiptNo, soldAt: new Date(now), accounts: ctx.accounts }),
      receipt: buildReceipt({ ctx, cart, payments, tendered: null, customer: null, receiptNo, soldAt: new Date(now) }),
      total: total(cart),
    }),
  }, now);
}

/** A fake server that remembers client_sale_ids like the real RPC does. */
function fakeServer(script: ("ok" | "offline" | "500" | "business" | "locked" | "signedOut")[] = [], existing: Pick<Customer, "id" | "name" | "nameBn" | "phone" | "removed">[] = []) {
  const seen = new Map<string, string>();
  const calls: string[] = [];
  const contacts = new Set<string>(existing.map((c) => c.id));
  const api: SyncApi = {
    createSale: async (args: CreatePosSaleArgs) => {
      calls.push(args.p_client_sale_id);
      const step = script.shift() ?? "ok";
      if (step === "offline") throw new TypeError("Failed to fetch");
      if (step === "500") return { data: null, error: { code: "", message: "upstream error" } };
      if (step === "locked") return { data: null, error: { code: "P0001", message: "plan_ended: renew the plan to continue" } };
      if (step === "signedOut") return { data: null, error: { code: "42501", message: "permission denied for function create_pos_sale" } };
      if (step === "business") return { data: null, error: { code: "22023", message: "invalid_item: 1 cart line(s) are not active products of this business" } };
      if (args.p_contact_id && !contacts.has(args.p_contact_id)) return { data: null, error: { code: "23503", message: "fk" } };
      if (!seen.has(args.p_client_sale_id)) seen.set(args.p_client_sale_id, `srv-${seen.size + 1}`);
      return { data: { sale_id: seen.get(args.p_client_sale_id), replayed: false }, error: null };
    },
    insertContact: async (row) => {
      const known = existing.find((c) => c.id === row.id);
      if (known && row.is_active === true) {
        known.removed = false;
        return { error: null };
      }
      if (existing.some((c) => c.phone === row.phone)) return { error: { code: "23505", message: 'duplicate key value violates unique constraint "contacts_phone_unique"' } };
      contacts.add(String(row.id));
      return { error: null };
    },
    findCustomerByPhone: async (_biz, phone) => ({ data: existing.find((c) => c.phone === phone) ?? null, error: null }),
  };
  return { api, seen, calls, contacts };
}

describe("receipt numbers", () => {
  it("are sequential per business and carry branch + terminal", async () => {
    const a = await sale();
    const b = await sale();
    expect(a.receiptNo).toMatch(/^MAIN-[A-Z2-9]{4}-000001$/);
    expect(b.receiptNo.slice(-6)).toBe("000002");
    expect(a.receiptNo.slice(5, 9)).toBe(b.receiptNo.slice(5, 9)); // same terminal
    expect(formatReceiptNo("DHK", "AB12", 42)).toBe("DHK-AB12-000042");
  });

  it("a double submit of the same bill is stored once", async () => {
    const id = crypto.randomUUID();
    const a = await sale(id);
    const b = await sale(id);
    expect(b.receiptNo).toBe(a.receiptNo);
    expect(await db.outbox.count()).toBe(1);
  });
});

describe("sync", () => {
  it("sends queued sales once and marks them synced", async () => {
    await sale();
    await sale();
    const server = fakeServer();
    const r = await syncOutbox(db, BIZ, server.api);
    expect(r).toEqual({ synced: 2, failed: 0, remaining: 0, planEnded: false });
    expect(server.seen.size).toBe(2);
    expect((await db.outbox.toArray()).every((e) => e.status === "synced" && e.serverSaleId)).toBe(true);
    // nothing left to send
    expect((await syncOutbox(db, BIZ, server.api)).synced).toBe(0);
  });

  it("offline: keeps the sale, backs off, and keeps order", async () => {
    const t0 = 1_000_000;
    await sale(undefined, t0);
    await sale(undefined, t0 + 1);
    const server = fakeServer(["offline"]);
    const r = await syncOutbox(db, BIZ, server.api, () => t0 + 10);
    expect(r).toEqual({ synced: 0, failed: 0, remaining: 2, planEnded: false });
    expect(server.calls).toHaveLength(1); // stopped after the first failure
    const first = (await db.outbox.orderBy("createdAt").first())!;
    expect(first).toMatchObject({ status: "pending", attempts: 1, lastError: "Failed to fetch", nextAttemptAt: t0 + 10 + backoffMs(1) });
    // before the backoff: nothing is sent
    expect((await syncOutbox(db, BIZ, server.api, () => t0 + 20)).synced).toBe(0);
    // after it: both go, in order
    const after = await syncOutbox(db, BIZ, server.api, () => t0 + 10 + backoffMs(1));
    expect(after.synced).toBe(2);
  });

  it("a lost response is retried without creating a second sale", async () => {
    const id = crypto.randomUUID();
    await sale(id);
    const server = fakeServer();
    // The server commits, but the browser never hears back (timeout) …
    await server.api.createSale((await db.outbox.get(id))!.args as unknown as CreatePosSaleArgs);
    await db.outbox.update(id, { status: "syncing" }); // … and the tab closed mid-request.
    const r = await syncOutbox(db, BIZ, server.api);
    expect(r.synced).toBe(1);
    expect(server.calls).toEqual([id, id]); // sent twice …
    expect(server.seen.size).toBe(1); // … one sale on the server
  });

  it("a locked shop keeps its sales, in order, and sends them right after the renewal", async () => {
    await sale(undefined, 1);
    await sale(undefined, 2);
    const server = fakeServer(["locked"]);
    expect(await syncOutbox(db, BIZ, server.api, () => 10)).toEqual({ synced: 0, failed: 0, remaining: 2, planEnded: true });
    expect(server.calls).toHaveLength(1);
    // renewed: no backoff to wait for
    expect(await syncOutbox(db, BIZ, server.api, () => 11)).toEqual({ synced: 2, failed: 0, remaining: 0, planEnded: false });
  });

  it("parks business errors and carries on with the next sale", async () => {
    await sale(undefined, 1);
    await sale(undefined, 2);
    const server = fakeServer(["business", "ok"]);
    const r = await syncOutbox(db, BIZ, server.api, () => 10);
    expect(r).toEqual({ synced: 1, failed: 1, remaining: 0, planEnded: false });
    const failed = (await db.outbox.where({ status: "failed" }).toArray())[0]!;
    expect(failed.lastError).toMatch(/^invalid_item/);
    await retryNow(db, BIZ, 20);
    expect((await db.outbox.get(failed.id))!.status).toBe("pending");
  });

  it("a customer created offline reaches the server before the sale that uses it", async () => {
    const customer = await enqueueCustomer(db, { businessId: BIZ, name: "Jamal", phone: "01711000009" }, 1);
    const cart = { ...addItem(newCart(), oil), customerId: customer.id };
    const payments = [{ method: "due" as const, amount: total(cart) }];
    await enqueueSale(db, {
      businessId: BIZ, branchCode: "MAIN",
      build: (receiptNo) => ({
        args: buildSaleArgs({ cart, payments, tendered: null, businessId: BIZ, branchId: "br", receiptNo, soldAt: new Date(2), accounts: ctx.accounts }),
        receipt: buildReceipt({ ctx, cart, payments, tendered: null, customer, receiptNo, soldAt: new Date(2) }),
        total: total(cart),
      }),
    }, 2);
    const server = fakeServer();
    expect(await syncOutbox(db, BIZ, server.api, () => 10)).toEqual({ synced: 2, failed: 0, remaining: 0, planEnded: false });
    expect(server.contacts.has(customer.id)).toBe(true);
  });

  it("a removed customer added again with the same phone is restored, not created twice", async () => {
    const created = await enqueueCustomer(db, { businessId: BIZ, name: "Jamal", phone: "01711000009" }, 1);
    const server = fakeServer();
    await syncOutbox(db, BIZ, server.api, () => 5);
    const removed = { ...created, removed: true };
    await db.customers.put(removed);

    const back = await enqueueCustomerRestore(db, removed, 10);
    expect(back).toMatchObject({ id: created.id, name: "Jamal", removed: false });
    expect(await db.customers.get(created.id)).toMatchObject({ removed: false });
    expect(await db.outbox.get(created.id)).toMatchObject({ kind: "contact", status: "pending", args: { id: created.id, is_active: true } });
    expect(await syncOutbox(db, BIZ, server.api, () => 20)).toMatchObject({ synced: 1, failed: 0, remaining: 0 });
  });
});

/** Sells one oil on credit to a customer. */
async function dueSale(customer: Customer, cart = { ...addItem(newCart(), oil), customerId: customer.id }, now = 2) {
  const payments = [{ method: "due" as const, amount: total(cart) }];
  return enqueueSale(db, {
    businessId: BIZ, branchCode: "MAIN",
    build: (receiptNo) => ({
      args: buildSaleArgs({ cart, payments, tendered: null, businessId: BIZ, branchId: "br", receiptNo, soldAt: new Date(now), accounts: ctx.accounts }),
      receipt: buildReceipt({ ctx, cart, payments, tendered: null, customer, receiptNo, soldAt: new Date(now) }),
      total: total(cart),
    }),
  }, now);
}

describe("a new customer whose phone the shop already has", () => {
  const known = { id: "srv-customer", name: "Jamal Uddin", nameBn: null, phone: "01711000009" };

  it("becomes the existing customer, and the due sale reaches the server", async () => {
    const customer = await enqueueCustomer(db, { businessId: BIZ, name: "Jamal", phone: known.phone }, 1);
    const { entry } = await dueSale(customer);
    const server = fakeServer([], [known]);
    expect(await syncOutbox(db, BIZ, server.api, () => 10)).toEqual({ synced: 2, failed: 0, remaining: 0, planEnded: false });
    expect((await db.outbox.get(entry.id))!.args.p_contact_id).toBe(known.id);
    expect((await db.customers.toArray()).map((c) => [c.id, c.name])).toEqual([[known.id, known.name]]);
    // A bill that was already open for the customer goes to the existing one too.
    const later = await dueSale(customer, undefined, 20);
    expect(later.entry.args.p_contact_id).toBe(known.id);
  });

  it("restores that customer if the shop had removed them", async () => {
    const customer = await enqueueCustomer(db, { businessId: BIZ, name: "Jamal", phone: known.phone }, 1);
    await dueSale(customer);
    const removed = { ...known, removed: true };
    const server = fakeServer([], [removed]);
    expect((await syncOutbox(db, BIZ, server.api, () => 10)).synced).toBe(2);
    expect(removed.removed).toBe(false);
    expect((await db.customers.get(known.id))!.removed).toBe(false);
  });

  it("frees sales that were parked before the customer could be matched", async () => {
    const customer = await enqueueCustomer(db, { businessId: BIZ, name: "Jamal", phone: known.phone }, 1);
    const { entry } = await dueSale(customer);
    await db.outbox.update(entry.id, { status: "failed", lastError: "not_found: customer" });
    const server = fakeServer([], [known]);
    await syncOutbox(db, BIZ, server.api, () => 10);
    expect((await syncOutbox(db, BIZ, server.api, () => 11)).synced).toBe(1);
  });
});

describe("two POS tabs that share one saved bill", () => {
  it("keep both sales when the bills differ", async () => {
    const id = crypto.randomUUID();
    const a = await sale(id);
    const customer: Customer = { id: "c1", businessId: BIZ, name: "K", nameBn: null, phone: null, search: "k" };
    const other = setQty({ ...addItem(newCart(id), oil), customerId: "c1" }, oil.id, toMilli("3"));
    const b = await dueSale(customer, { ...other, customerId: "c1" });
    expect(b.entry.id).not.toBe(a.entry.id);
    expect(b.entry.args.p_client_sale_id).toBe(b.entry.id);
    expect(await db.outbox.count()).toBe(2);
  });
});

describe("the device's queue", () => {
  it("signed out: keeps the sale and sends it right after the next login", async () => {
    await sale(undefined, 1);
    const server = fakeServer(["signedOut"]);
    expect(await syncOutbox(db, BIZ, server.api, () => 10)).toEqual({ synced: 0, failed: 0, remaining: 1, planEnded: false });
    expect((await syncOutbox(db, BIZ, server.api, () => 11)).synced).toBe(1);
  });

  it("drops bills a month after they were synced, never unsent ones", async () => {
    const day = 24 * 60 * 60_000;
    const old = await sale(undefined, 1);
    await syncOutbox(db, BIZ, fakeServer().api, () => 1);
    const parked = await sale(undefined, 2);
    await db.outbox.update(parked.entry.id, { status: "failed" });
    await syncOutbox(db, BIZ, fakeServer().api, () => 29 * day);
    expect(await db.outbox.get(old.entry.id)).toBeDefined();
    await syncOutbox(db, BIZ, fakeServer().api, () => 31 * day);
    expect((await db.outbox.toArray()).map((e) => e.id)).toEqual([parked.entry.id]);
  });
});

it("search and codes accept Bangla digits", () => {
  const soap = { ...oil, id: "v-soap", sku: "SP-500", barcode: "8941100", search: searchText("Soap", "সাবান ৫০০ গ্রাম", "SP-500") };
  expect(findByCode([oil, soap], "৮৯৪১১০০")?.id).toBe("v-soap");
  expect(searchItems([oil, soap], "৫০০").map((i) => i.id)).toEqual(["v-soap"]);
  expect(searchItems([oil, soap], "সাবান 500").map((i) => i.id)).toEqual(["v-soap"]);
});

describe("error classification", () => {
  it.each([
    [{ code: "P0001", message: "payment_mismatch: …" }, true],
    [{ code: "42501", message: "not_authorized: …" }, true],
    [{ code: "42501", message: "permission denied for table contacts" }, false],
    [{ code: "42501", message: "not_authenticated: sign in first" }, false],
    [{ code: "23505", message: "duplicate key" }, true],
    [{ message: "Failed to fetch" }, false],
    [{ code: "", message: "upstream connect error" }, false],
    [{ code: "PGRST301", message: "JWT expired" }, false],
  ])("%j → permanent %s", (err, want) => expect(isPermanent(err)).toBe(want));
});
