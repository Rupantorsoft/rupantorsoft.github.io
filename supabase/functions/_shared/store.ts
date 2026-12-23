/**
 * Data access for ReachFlow, behind a small interface so the order, sync and
 * refill logic can be unit tested with an in-memory fake.
 */

import type { SupabaseClient } from './supabase.ts';
import { ACTIVE_ORDER_STATUSES, type OrderRow, type ServiceRow, type SettingsRow } from './types.ts';

export interface NewOrder {
  userId: string;
  serviceId: string;
  targetUrl: string;
  quantity: number;
  totalQuantity: number;
  comments: string | null;
  runs: number | null;
  interval: number | null;
  totalBdt: number;
}

export class InsufficientFundsError extends Error {
  constructor() {
    super('insufficient_funds');
    this.name = 'InsufficientFundsError';
  }
}

export type OrderPatch = Partial<
  Pick<
    OrderRow,
    | 'provider_order_id'
    | 'provider_error'
    | 'provider_charge_usd'
    | 'start_count'
    | 'remains'
    | 'status'
    | 'refill_id'
    | 'refill_status'
    | 'refill_requested_at'
    | 'last_synced_at'
  >
>;

export interface ReachflowStore {
  getService(id: string): Promise<ServiceRow | null>;
  /** Inserts a Pending order and debits the wallet atomically. */
  createOrder(order: NewOrder): Promise<string>;
  getOrder(id: string): Promise<OrderRow | null>;
  updateOrder(id: string, patch: OrderPatch): Promise<void>;
  /** Idempotent refund; returns the amount credited. */
  refundOrder(id: string, amount: number, type: 'order_refund' | 'partial_refund', note: string): Promise<number>;
  getBalance(userId: string): Promise<number>;
  /** Active orders with a provider ID, least recently synced first. */
  listActiveOrders(limit: number): Promise<OrderRow[]>;
  /** Pending orders that never reached the provider (no provider ID, no recorded error) and are older than `olderThan`. */
  listOrphanedOrders(olderThan: Date, limit: number): Promise<OrderRow[]>;
  /** Orders with a refill in flight. */
  listOpenRefills(limit: number): Promise<OrderRow[]>;
  getSettings(): Promise<SettingsRow>;
}

const TERMINAL_REFILL = ['completed', 'rejected', 'canceled', 'cancelled', 'error', 'failed'];

export function isRefillOpen(status: string | null): boolean {
  return status !== null && !TERMINAL_REFILL.includes(status.trim().toLowerCase());
}

/** Supabase-backed store (service role). */
export class SupabaseStore implements ReachflowStore {
  constructor(private readonly db: SupabaseClient) {}

  async getService(id: string): Promise<ServiceRow | null> {
    const { data, error } = await this.db.from('reachflow_services').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as ServiceRow | null;
  }

  async createOrder(o: NewOrder): Promise<string> {
    const { data, error } = await this.db.rpc('reachflow_create_order', {
      p_user_id: o.userId,
      p_service_id: o.serviceId,
      p_target_url: o.targetUrl,
      p_quantity: o.quantity,
      p_total_quantity: o.totalQuantity,
      p_comments: o.comments,
      p_drip_runs: o.runs,
      p_drip_interval_mins: o.interval,
      p_sell_total_bdt: o.totalBdt,
    });
    if (error) {
      if (error.message?.includes('insufficient_funds')) throw new InsufficientFundsError();
      throw error;
    }
    return data as string;
  }

  async getOrder(id: string): Promise<OrderRow | null> {
    const { data, error } = await this.db.from('reachflow_orders').select('*').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as OrderRow | null;
  }

  async updateOrder(id: string, patch: OrderPatch): Promise<void> {
    const { error } = await this.db.from('reachflow_orders').update(patch).eq('id', id);
    if (error) throw error;
  }

  async refundOrder(id: string, amount: number, type: 'order_refund' | 'partial_refund', note: string): Promise<number> {
    const { data, error } = await this.db.rpc('reachflow_refund_order', {
      p_order_id: id,
      p_amount: amount,
      p_type: type,
      p_note: note,
    });
    if (error) throw error;
    return Number(data ?? 0);
  }

  async getBalance(userId: string): Promise<number> {
    const { data, error } = await this.db.from('reachflow_wallets').select('balance_bdt').eq('user_id', userId).maybeSingle();
    if (error) throw error;
    return Number(data?.balance_bdt ?? 0);
  }

  async listActiveOrders(limit: number): Promise<OrderRow[]> {
    const { data, error } = await this.db
      .from('reachflow_orders')
      .select('*')
      .in('status', ACTIVE_ORDER_STATUSES as string[])
      .not('provider_order_id', 'is', null)
      .order('last_synced_at', { ascending: true, nullsFirst: true })
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as OrderRow[];
  }

  async listOrphanedOrders(olderThan: Date, limit: number): Promise<OrderRow[]> {
    const { data, error } = await this.db
      .from('reachflow_orders')
      .select('*')
      .eq('status', 'Pending')
      .is('provider_order_id', null)
      .is('provider_error', null)
      .lt('created_at', olderThan.toISOString())
      .limit(limit);
    if (error) throw error;
    return (data ?? []) as OrderRow[];
  }

  async listOpenRefills(limit: number): Promise<OrderRow[]> {
    const { data, error } = await this.db
      .from('reachflow_orders')
      .select('*')
      .not('refill_id', 'is', null)
      .not('refill_status', 'in', `(${TERMINAL_REFILL.flatMap((s) => [s, s[0].toUpperCase() + s.slice(1)]).map((s) => `"${s}"`).join(',')})`)
      .order('updated_at', { ascending: true })
      .limit(limit);
    if (error) throw error;
    return ((data ?? []) as OrderRow[]).filter((o) => isRefillOpen(o.refill_status));
  }

  async getSettings(): Promise<SettingsRow> {
    const { data, error } = await this.db.from('reachflow_settings').select('*').eq('id', true).single();
    if (error) throw error;
    return data as SettingsRow;
  }
}
