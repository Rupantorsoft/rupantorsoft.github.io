import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { toMilli, toPoisha } from "@/lib/money";
import { addItem, buildSaleArgs, newCart, total, type CreatePosSaleArgs } from "./cart";
import { PosDb } from "./db";
import { backoffMs, enqueueCustomer, enqueueCustomerRestore, enqueueSale, formatReceiptNo, isPermanent, retryNow, syncOutbox, type SyncApi } from "./outbox";
import { buildReceipt } from "./receipt-data";
import type { CatalogItem, PosContext } from "./types";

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
function fakeServer(script: ("ok" | "offline" | "500" | "business" | "locked")[] = []) {
  const seen = new Map<string, string>();
  const calls: string[] = [];
  const contacts = new Set<string>();
  const api: SyncApi = {
    createSale: async (args: CreatePosSaleArgs) => {
      calls.push(args.p_client_sale_id);
      const step = script.shift() ?? "ok";
      if (step === "offline") throw new TypeError("Failed to fetch");
      if (step === "500") return { data: null, error: { code: "", message: "upstream error" } };
      if (step === "locked") return { data: null, error: { code: "P0001", message: "plan_ended: renew the plan to continue" } };
      if (step === "business") return { data: null, error: { code: "22023", message: "invalid_item: 1 cart line(s) are not active products of this business" } };
      if (args.p_contact_id && !contacts.has(args.p_contact_id)) return { data: null, error: { code: "23503", message: "fk" } };
      if (!seen.has(args.p_client_sale_id)) seen.set(args.p_client_sale_id, `srv-${seen.size + 1}`);
      return { data: { sale_id: seen.get(args.p_client_sale_id), replayed: false }, error: null };
    },
    insertContact: async (row) => {
      contacts.add(String(row.id));
      return { error: null };
    },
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

describe("error classification", () => {
  it.each([
    [{ code: "P0001", message: "payment_mismatch: …" }, true],
    [{ code: "42501", message: "not_authorized: …" }, true],
    [{ code: "23505", message: "duplicate key" }, true],
    [{ message: "Failed to fetch" }, false],
    [{ code: "", message: "upstream connect error" }, false],
    [{ code: "PGRST301", message: "JWT expired" }, false],
  ])("%j → permanent %s", (err, want) => expect(isPermanent(err)).toBe(want));
});
