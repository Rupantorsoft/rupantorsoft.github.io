/** Online wallet top-ups: start a checkout, and settle it once the gateway confirms the payment. */

import { HttpError } from './http.ts';
import type { Gateway } from './rupantorpay.ts';
import type { SupabaseClient } from './supabase.ts';

export const MIN_TOPUP_BDT = 100;
export const MAX_TOPUP_BDT = 50_000;
/** Unpaid checkouts one person may open in an hour. */
const MAX_OPEN_PER_HOUR = 10;
const RECHECK_DAYS = 7;

export type TopupStatus = 'pending' | 'paid' | 'review';

export interface TopupRow {
  id: string;
  status: TopupStatus;
  transaction_id: string | null;
}

export interface TopupStore {
  countRecentPending(userId: string, since: Date): Promise<number>;
  create(userId: string, amount: number): Promise<string>;
  get(id: string): Promise<TopupRow | null>;
  /** Remembers the gateway's id of an unpaid top-up, so it can be checked again. */
  setTransactionId(id: string, transactionId: string | null): Promise<void>;
  complete(id: string, transactionId: string, amount: string, currency: string, payload: Record<string, unknown>): Promise<TopupStatus>;
  listPending(userId: string, since: Date): Promise<TopupRow[]>;
}

export interface TopupDeps {
  store: TopupStore;
  gateway: Gateway;
}

export async function startTopup(
  { store, gateway }: TopupDeps,
  user: { id: string; email: string | null },
  amountInput: unknown,
  functionUrl: string,
): Promise<string> {
  if (typeof amountInput !== 'number' || !Number.isInteger(amountInput) || amountInput < MIN_TOPUP_BDT || amountInput > MAX_TOPUP_BDT) {
    throw new HttpError('bad_request', 'Top up between 100 and 50,000 taka.');
  }
  if (!user.email) throw new HttpError('bad_request', 'Your account needs an email address to pay online.');
  if (await store.countRecentPending(user.id, new Date(Date.now() - 3_600_000)) >= MAX_OPEN_PER_HOUR) {
    throw new HttpError('bad_request', 'Too many unfinished payments. Please try again in an hour.');
  }
  const id = await store.create(user.id, amountInput);
  try {
    return await gateway.createCheckout({
      paymentId: id,
      amount: amountInput.toFixed(2),
      name: user.email.split('@')[0],
      email: user.email,
      // The id is in the path because the gateway appends its own query string.
      successUrl: `${functionUrl}/return/${id}/success`,
      cancelUrl: `${functionUrl}/return/${id}/cancel`,
      webhookUrl: `${functionUrl}/notify/${id}`,
    });
  } catch (error) {
    console.error('[reachflow-topup] checkout failed', id, error);
    throw new HttpError('fulfilment_failed', 'Could not open the payment page. Please try again in a few minutes.');
  }
}

/**
 * Asks the gateway about a transaction someone says belongs to this top-up.
 * Only a COMPLETED payment carrying this top-up's own reference is credited.
 */
export async function settleTopup({ store, gateway }: TopupDeps, id: string, transactionId: string | null): Promise<TopupStatus | null> {
  const row = await store.get(id);
  if (!row) return null;
  if (row.status !== 'pending' || !transactionId) return row.status;

  let payment;
  try {
    payment = await gateway.verify(transactionId);
  } catch (error) {
    // The gateway could not answer. Keep the id, or a payment that was really made could never be checked again.
    if (!row.transaction_id) {
      await store.setTransactionId(id, transactionId).catch((e) => console.error('[reachflow-topup] could not keep the transaction id', id, e));
    }
    throw error;
  }
  if (
    payment.product !== 'reachflow' || payment.paymentId !== id ||
    (payment.transactionId !== null && payment.transactionId !== transactionId)
  ) {
    console.error('[reachflow-topup] payment does not belong to this top-up', id, payment.status);
    // An id kept while the gateway was down turned out to be another payment's: let go of it.
    if (row.transaction_id === transactionId && payment.paymentId && payment.paymentId !== id) await store.setTransactionId(id, null);
    return 'pending';
  }
  if (payment.status === 'COMPLETED' && payment.amount && /^\d+(\.\d+)?$/.test(payment.amount) && payment.currency) {
    return await store.complete(id, transactionId, payment.amount, payment.currency, {
      trx_id: payment.trxId,
      amount: payment.amount,
      currency: payment.currency,
      payment_method: payment.method,
    });
  }
  if (row.transaction_id !== transactionId) await store.setTransactionId(id, transactionId);
  return 'pending';
}

/** Checks this person's unfinished top-ups again. Covers a webhook that never came. */
export async function recheckTopups(deps: TopupDeps, userId: string): Promise<{ paid: number; waiting: number }> {
  const result = { paid: 0, waiting: 0 };
  for (const row of await deps.store.listPending(userId, new Date(Date.now() - RECHECK_DAYS * 86_400_000))) {
    let status: TopupStatus | null = 'pending';
    try {
      status = await settleTopup(deps, row.id, row.transaction_id);
    } catch (error) {
      console.error('[reachflow-topup] recheck failed', row.id, error);
    }
    if (status === 'paid') result.paid++;
    else if (status === 'pending') result.waiting++;
  }
  return result;
}

export class SupabaseTopupStore implements TopupStore {
  constructor(private readonly db: SupabaseClient) {}

  async countRecentPending(userId: string, since: Date): Promise<number> {
    const { count, error } = await this.db.from('reachflow_topups').select('id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'pending').gte('created_at', since.toISOString());
    if (error) throw error;
    return count ?? 0;
  }

  async create(userId: string, amount: number): Promise<string> {
    const { data, error } = await this.db.from('reachflow_topups').insert({ user_id: userId, amount_bdt: amount }).select('id').single();
    if (error) throw error;
    return data.id as string;
  }

  async get(id: string): Promise<TopupRow | null> {
    const { data, error } = await this.db.from('reachflow_topups').select('id,status,transaction_id').eq('id', id).maybeSingle();
    if (error) throw error;
    return data as TopupRow | null;
  }

  async setTransactionId(id: string, transactionId: string | null): Promise<void> {
    const { error } = await this.db.from('reachflow_topups').update({ transaction_id: transactionId }).eq('id', id).eq('status', 'pending');
    if (error) throw error;
  }

  async complete(id: string, transactionId: string, amount: string, currency: string, payload: Record<string, unknown>): Promise<TopupStatus> {
    // The amount stays a string all the way to numeric, so the comparison is exact.
    const { data, error } = await this.db.rpc('reachflow_complete_topup', {
      p_topup_id: id,
      p_transaction_id: transactionId,
      p_amount: amount,
      p_currency: currency,
      p_payload: payload,
    });
    if (error) throw error;
    return data as TopupStatus;
  }

  async listPending(userId: string, since: Date): Promise<TopupRow[]> {
    const { data, error } = await this.db.from('reachflow_topups').select('id,status,transaction_id')
      .eq('user_id', userId).eq('status', 'pending').not('transaction_id', 'is', null).gte('created_at', since.toISOString())
      .order('created_at', { ascending: false }).limit(5);
    if (error) throw error;
    return (data ?? []) as TopupRow[];
  }
}
