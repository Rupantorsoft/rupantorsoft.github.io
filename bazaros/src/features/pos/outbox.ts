import type { Poisha } from "@/lib/money";
import { searchText, type CreatePosSaleArgs } from "./cart";
import type { OutboxEntry, PosDb } from "./db";
import type { ReceiptData } from "./receipt-data";
import type { Customer } from "./types";

/**
 * The offline queue. Every sale is written here FIRST (one IndexedDB transaction, together with its
 * receipt number), then pushed to the server. Pushing is at-least-once; create_pos_sale is idempotent
 * on client_sale_id and contacts are inserted with their own id + ON CONFLICT DO NOTHING, so a retry
 * never duplicates anything.
 */

export interface ApiError {
  code?: string;
  message: string;
}
export interface SyncApi {
  createSale: (args: CreatePosSaleArgs) => Promise<{ data: unknown; error: ApiError | null }>;
  insertContact: (row: Record<string, unknown>) => Promise<{ error: ApiError | null }>;
  findCustomerByPhone: (businessId: string, phone: string) => Promise<{ data: Pick<Customer, "id" | "name" | "nameBn" | "phone" | "removed"> | null; error: ApiError | null }>;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I

function randomTerminalCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** This browser's terminal code (generated once). Part of every offline receipt number. */
export async function terminalCode(db: PosDb): Promise<string> {
  const row = await db.meta.get("terminal");
  if (typeof row?.value === "string") return row.value;
  const code = randomTerminalCode();
  await db.meta.put({ key: "terminal", value: code });
  return code;
}

/** "MAIN-K7Q2-000042": unique per business without asking the server, so it works offline. */
export function formatReceiptNo(branchCode: string, terminal: string, seq: number): string {
  return `${branchCode}-${terminal}-${String(seq).padStart(6, "0")}`;
}

/**
 * Records a completed sale: assigns the next receipt number, stores the sale in the outbox and clears
 * the saved cart, in one transaction. Returns the receipt number.
 */
export async function enqueueSale(
  db: PosDb,
  input: {
    businessId: string;
    branchCode: string;
    build: (receiptNo: string) => { args: CreatePosSaleArgs; receipt: ReceiptData; total: Poisha };
  },
  now = Date.now(),
): Promise<{ receiptNo: string; entry: OutboxEntry }> {
  const terminal = await terminalCode(db);
  return db.transaction("rw", db.meta, db.outbox, async () => {
    const seqKey = `seq:${input.businessId}`;
    const seq = (((await db.meta.get(seqKey))?.value as number | undefined) ?? 0) + 1;
    const receiptNo = formatReceiptNo(input.branchCode, terminal, seq);
    const { args, receipt, total } = input.build(receiptNo);
    const mergedInto = args.p_contact_id ? (await db.outbox.get(args.p_contact_id))?.mergedInto : undefined;
    if (mergedInto) args.p_contact_id = mergedInto;
    const existing = await db.outbox.get(args.p_client_sale_id);
    if (existing && sameBill(existing.args, args)) return { receiptNo: existing.receiptNo ?? receiptNo, entry: existing }; // double submit
    // Two POS tabs start from the same saved bill, so they share its id. A different bill is a different sale.
    if (existing) args.p_client_sale_id = crypto.randomUUID();
    const entry: OutboxEntry = {
      id: args.p_client_sale_id,
      businessId: input.businessId,
      kind: "sale",
      args: args as unknown as Record<string, unknown>,
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
      createdAt: now,
      syncedAt: null,
      receiptNo,
      total,
      receipt,
      serverSaleId: null,
    };
    await db.meta.put({ key: seqKey, value: seq });
    await db.meta.delete(`cart:${input.businessId}`);
    await db.outbox.add(entry);
    return { receiptNo, entry };
  });
}

/** The same bill submitted twice, apart from what is new on every submit. */
function sameBill(a: Record<string, unknown>, b: CreatePosSaleArgs): boolean {
  const content = (args: object) => JSON.stringify({ ...args, p_receipt_no: null, p_sold_at: null });
  return content(a) === content(b);
}

/** Adds a new customer locally (usable at once, even offline) and queues it for the server. */
export async function enqueueCustomer(
  db: PosDb,
  input: { businessId: string; name: string; phone: string | null },
  now = Date.now(),
): Promise<Customer> {
  const id = crypto.randomUUID();
  const customer: Customer = {
    id,
    businessId: input.businessId,
    name: input.name,
    nameBn: null,
    phone: input.phone,
    search: searchText(input.name, input.phone),
  };
  await db.transaction("rw", db.customers, db.outbox, async () => {
    await db.customers.put(customer);
    await db.outbox.add({
      id,
      businessId: input.businessId,
      kind: "contact",
      args: { id, business_id: input.businessId, contact_type: "customer", name: input.name, phone: input.phone },
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
      createdAt: now,
      syncedAt: null,
    });
  });
  return customer;
}

/**
 * A removed customer is back at the counter with the same phone number: use them again (also offline), and queue the
 * restore ahead of the sale. A new row would be refused, because the phone number is still theirs.
 */
export async function enqueueCustomerRestore(db: PosDb, removed: Customer, now = Date.now()): Promise<Customer> {
  const customer: Customer = { ...removed, removed: false };
  await db.transaction("rw", db.customers, db.outbox, async () => {
    await db.customers.put(customer);
    // put: the customer may have been created on this device, which leaves an entry with the same id.
    await db.outbox.put({
      id: customer.id,
      businessId: customer.businessId,
      kind: "contact",
      args: { id: customer.id, business_id: customer.businessId, contact_type: "customer", name: customer.name, phone: customer.phone, is_active: true },
      status: "pending",
      attempts: 0,
      nextAttemptAt: now,
      lastError: null,
      createdAt: now,
      syncedAt: null,
    });
  });
  return customer;
}

/**
 * Business errors (bad input, permissions, constraint violations) will fail the same way on every retry:
 * park them for a manager. Everything else (network, timeouts, 5xx, rate limits) is retried.
 */
export function isPermanent(error: ApiError): boolean {
  if (isPlanEnded(error) || isSignedOut(error)) return false;
  const code = error.code ?? "";
  if (["P0001", "22023", "22P02", "42501", "23505", "23503", "23514", "23502", "PGRST202", "PGRST204"].includes(code)) return true;
  return /^(not_authorized|invalid_input|invalid_item|invalid_account|payment_mismatch|due_requires_customer|insufficient_stock|not_found):/.test(error.message);
}

/** The shop is locked until it renews (migration 009). The sale is fine: keep it and send it after the renewal. */
export function isPlanEnded(error: ApiError): boolean {
  return error.message.startsWith("plan_ended:");
}

/** The login expired or someone signed out on this device: the sale is fine and goes out after the next login. */
export function isSignedOut(error: ApiError): boolean {
  return /^(permission denied for|not_authenticated:)/.test(error.message);
}

export function backoffMs(attempts: number): number {
  return Math.min(5 * 60_000, 5_000 * 2 ** Math.max(0, attempts - 1));
}

/** Synced entries are kept this long for reprints, so the device's queue doesn't grow for ever. */
const KEEP_SYNCED_MS = 30 * 24 * 60 * 60_000;

/**
 * The server already has a customer with this phone number (added on another device, or removed there). Use that
 * one, restored if it was removed: point this device's unsent sales at it, or they would wait for a customer who can never be created.
 */
async function mergeIntoExistingCustomer(db: PosDb, entry: OutboxEntry, api: SyncApi, now: number): Promise<ApiError | null> {
  const { data: found, error } = await api.findCustomerByPhone(entry.businessId, String(entry.args.phone));
  if (error) return error;
  if (!found) return { code: "23505", message: "duplicate key value: phone" };
  if (found.removed) {
    const restored = await api.insertContact({ id: found.id, business_id: entry.businessId, is_active: true });
    if (restored.error) return restored.error;
  }
  await db.transaction("rw", db.outbox, db.customers, async () => {
    await db.outbox
      .where("businessId")
      .equals(entry.businessId)
      .filter((e) => e.kind === "sale" && e.status !== "synced" && e.args.p_contact_id === entry.id)
      .modify((e) => {
        e.args.p_contact_id = found.id;
        // Sales an older version parked because their customer couldn't be created.
        if (e.status === "failed") Object.assign(e, { status: "pending", nextAttemptAt: now });
      });
    await db.customers.delete(entry.id);
    await db.customers.put({ ...found, removed: false, businessId: entry.businessId, search: searchText(found.name, found.nameBn, found.phone) });
    await db.outbox.update(entry.id, { mergedInto: found.id });
  });
  return null;
}

let running: Promise<SyncResult> | null = null;

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
  /** The server refused because the shop is locked. Nothing was lost; the queue waits for the renewal. */
  planEnded: boolean;
}

/**
 * Pushes due outbox entries for one business, oldest first. Stops at the first retryable failure so a
 * sale is never sent before the customer it depends on. One run at a time per page.
 */
export function syncOutbox(db: PosDb, businessId: string, api: SyncApi, now: () => number = Date.now): Promise<SyncResult> {
  running ??= runSync(db, businessId, api, now).finally(() => {
    running = null;
  });
  return running;
}

async function runSync(db: PosDb, businessId: string, api: SyncApi, now: () => number): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let planEnded = false;
  // A tab that closed mid-request leaves "syncing" rows: they are safe to resend.
  await db.outbox.where({ businessId, status: "syncing" }).modify({ status: "pending" });

  const queue = (await db.outbox.where({ businessId, status: "pending" }).toArray()).sort((a, b) => a.createdAt - b.createdAt);
  for (const { id } of queue) {
    const entry = await db.outbox.get(id); // fresh: a customer sent just before may have changed this sale
    if (!entry) continue;
    if (entry.nextAttemptAt > now()) break; // keep order: wait for this one's backoff
    await db.outbox.update(entry.id, { status: "syncing" });
    let error: ApiError | null = null;
    let serverSaleId: string | null = null;
    try {
      if (entry.kind === "sale") {
        const res = await api.createSale(entry.args as unknown as CreatePosSaleArgs);
        error = res.error;
        serverSaleId = ((res.data as { sale_id?: string } | null)?.sale_id ?? null) || null;
      } else {
        error = (await api.insertContact(entry.args)).error;
        if (error?.code === "23505" && entry.args.phone) error = await mergeIntoExistingCustomer(db, entry, api, now());
      }
    } catch (e) {
      error = { message: e instanceof Error ? e.message : String(e) };
    }

    if (!error) {
      await db.outbox.update(entry.id, { status: "synced", syncedAt: now(), lastError: null, serverSaleId });
      synced++;
      continue;
    }
    if (isPlanEnded(error)) {
      // No backoff: the next run (every 30s, or when the POS opens) goes through as soon as the plan is renewed.
      await db.outbox.update(entry.id, { status: "pending", lastError: error.message });
      planEnded = true;
      break;
    }
    if (isSignedOut(error)) {
      await db.outbox.update(entry.id, { status: "pending", lastError: error.message }); // no backoff, same as above
      break;
    }
    const attempts = entry.attempts + 1;
    if (isPermanent(error)) {
      await db.outbox.update(entry.id, { status: "failed", attempts, lastError: error.message });
      failed++;
      continue; // later entries don't depend on a sale that can never succeed
    }
    await db.outbox.update(entry.id, { status: "pending", attempts, lastError: error.message, nextAttemptAt: now() + backoffMs(attempts) });
    break; // offline or server trouble: try again later, in order
  }
  await db.outbox
    .where({ businessId, status: "synced" })
    .filter((e) => !e.mergedInto && (e.syncedAt ?? e.createdAt) < now() - KEEP_SYNCED_MS)
    .delete();
  const remaining = await db.outbox.where({ businessId, status: "pending" }).count();
  return { synced, failed, remaining, planEnded };
}

/** Puts failed / backed-off entries back at the front of the queue (the "retry now" button). */
export async function retryNow(db: PosDb, businessId: string, now = Date.now()): Promise<void> {
  await db.outbox
    .where("businessId")
    .equals(businessId)
    .filter((e) => e.status === "failed" || (e.status === "pending" && e.nextAttemptAt > now))
    .modify({ status: "pending", nextAttemptAt: now });
}
