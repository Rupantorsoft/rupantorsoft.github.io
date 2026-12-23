import Dexie, { type EntityTable } from "dexie";
import type { Poisha } from "@/lib/money";
import type { Cart, CatalogItem, Customer } from "./types";
import type { ReceiptData } from "./receipt-data";

export type OutboxStatus = "pending" | "syncing" | "synced" | "failed";

/** A write waiting for (or done with) the server. Processed oldest first. */
export interface OutboxEntry {
  /** client_sale_id for sales, the new contact's id for contacts: the idempotency key either way. */
  id: string;
  businessId: string;
  kind: "sale" | "contact";
  /** RPC arguments (sale) or the row to insert (contact). Stored exactly as sent. */
  args: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
  syncedAt: number | null;
  /** Sales only: for the sync panel and reprints. */
  receiptNo?: string;
  total?: Poisha;
  receipt?: ReceiptData;
  serverSaleId?: string | null;
  /** Contacts only: the shop already had a customer with this phone number, so this one became that one. */
  mergedInto?: string;
}

export interface HeldCart {
  id: string; // = cart.clientSaleId
  businessId: string;
  label: string;
  cart: Cart;
  createdAt: number;
}

export interface MetaRow {
  key: string;
  value: unknown;
}

export class PosDb extends Dexie {
  items!: EntityTable<CatalogItem, "id">;
  customers!: EntityTable<Customer, "id">;
  outbox!: EntityTable<OutboxEntry, "id">;
  holds!: EntityTable<HeldCart, "id">;
  meta!: EntityTable<MetaRow, "key">;

  constructor(name = "bazaros-pos") {
    super(name);
    this.version(1).stores({
      items: "id, businessId, [businessId+barcode], [businessId+sku]",
      customers: "id, businessId",
      outbox: "id, businessId, status, createdAt, [businessId+status]",
      holds: "id, businessId, createdAt",
      meta: "key",
    });
  }
}

let instance: PosDb | null = null;

/** The browser's POS database (one per browser profile, shared by all tabs). Client-only. */
export function getPosDb(): PosDb {
  if (typeof indexedDB === "undefined") throw new Error("IndexedDB is not available here");
  instance ??= new PosDb();
  return instance;
}
