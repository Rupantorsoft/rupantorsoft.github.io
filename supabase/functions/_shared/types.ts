/**
 * ReachFlow shared types.
 *
 * Used by the Edge Functions (Deno) and, through JSDoc `import()` types only,
 * by the browser code in assets/js/reachflow. Types prefixed `Provider` describe
 * the upstream fulfilment API and must never be sent to the browser.
 */

/* ------------------------------------------------------------------ */
/* Domain enums                                                        */
/* ------------------------------------------------------------------ */

export const PLATFORMS = ['facebook', 'instagram', 'tiktok', 'youtube', 'x', 'telegram'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const SERVICE_TYPES = ['Default', 'Custom Comments'] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];

export const ORDER_STATUSES = ['Pending', 'Processing', 'In progress', 'Partial', 'Completed', 'Canceled', 'Failed'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Statuses the sync job keeps polling. */
export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = ['Pending', 'Processing', 'In progress'];

export const TRANSACTION_TYPES = ['topup', 'order_debit', 'order_refund', 'partial_refund', 'admin_adjustment'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

/* ------------------------------------------------------------------ */
/* Database rows                                                       */
/* ------------------------------------------------------------------ */

/** reachflow_services, full row (server / admin only). */
export interface ServiceRow {
  id: string;
  provider_service_id: number;
  provider_name: string | null;
  provider_category: string | null;
  provider_type: string | null;
  display_name: string;
  description: string | null;
  platform: Platform;
  category_label: string;
  service_type: ServiceType;
  provider_rate_usd: number;
  sell_rate_bdt: number;
  min_qty: number;
  max_qty: number;
  supports_dripfeed: boolean;
  supports_refill: boolean;
  is_active: boolean;
  sort_order: number;
  paused_for_margin: boolean;
  created_at: string;
  updated_at: string;
}

/** The service columns the browser may read (see the column grants in the migration). */
export type PublicService = Pick<
  ServiceRow,
  | 'id'
  | 'display_name'
  | 'description'
  | 'platform'
  | 'category_label'
  | 'service_type'
  | 'sell_rate_bdt'
  | 'min_qty'
  | 'max_qty'
  | 'supports_dripfeed'
  | 'supports_refill'
  | 'is_active'
  | 'sort_order'
>;

export const PUBLIC_SERVICE_COLUMNS =
  'id,display_name,description,platform,category_label,service_type,sell_rate_bdt,min_qty,max_qty,supports_dripfeed,supports_refill,is_active,sort_order';

export interface SettingsRow {
  id: true;
  usd_to_bdt: number;
  markup_pct: number;
  min_margin_pct: number;
  margin_policy: 'reprice' | 'pause';
  low_balance_usd: number;
  updated_at: string;
}

export interface WalletRow {
  user_id: string;
  balance_bdt: number;
  updated_at: string;
}

export interface WalletTransactionRow {
  id: string;
  user_id: string;
  type: TransactionType;
  /** Signed: debits are negative. */
  amount_bdt: number;
  balance_after: number;
  reference_id: string | null;
  idempotency_key: string;
  note: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type PublicWalletTransaction = Pick<
  WalletTransactionRow,
  'id' | 'type' | 'amount_bdt' | 'balance_after' | 'reference_id' | 'note' | 'created_at'
>;

export const PUBLIC_TRANSACTION_COLUMNS = 'id,type,amount_bdt,balance_after,reference_id,note,created_at';

/** reachflow_orders, full row (server only). */
export interface OrderRow {
  id: string;
  user_id: string;
  service_id: string;
  provider_order_id: number | null;
  target_url: string;
  quantity: number;
  total_quantity: number;
  comments_payload: string | null;
  drip_runs: number | null;
  drip_interval_mins: number | null;
  sell_total_bdt: number;
  refunded_bdt: number;
  provider_charge_usd: number | null;
  provider_error: string | null;
  start_count: number | null;
  remains: number | null;
  status: OrderStatus;
  refill_id: number | null;
  refill_status: string | null;
  refill_requested_at: string | null;
  last_synced_at: string | null;
  created_at: string;
  updated_at: string;
}

export type PublicOrder = Pick<
  OrderRow,
  | 'id'
  | 'service_id'
  | 'target_url'
  | 'quantity'
  | 'total_quantity'
  | 'comments_payload'
  | 'drip_runs'
  | 'drip_interval_mins'
  | 'sell_total_bdt'
  | 'refunded_bdt'
  | 'start_count'
  | 'remains'
  | 'status'
  | 'refill_status'
  | 'refill_requested_at'
  | 'created_at'
  | 'updated_at'
>;

export const PUBLIC_ORDER_COLUMNS =
  'id,service_id,target_url,quantity,total_quantity,comments_payload,drip_runs,drip_interval_mins,sell_total_bdt,refunded_bdt,start_count,remains,status,refill_status,refill_requested_at,created_at,updated_at';

/* ------------------------------------------------------------------ */
/* Edge Function request / response bodies                             */
/* ------------------------------------------------------------------ */

export interface PlaceOrderRequest {
  service_id: string;
  target_url: string;
  /** Per-run quantity. */
  quantity: number;
  /** Custom comments, one per line (Custom Comments services only). */
  comments?: string;
  /** Natural Flow (drip-feed). Omit or 1 for a single delivery. */
  runs?: number;
  /** Minutes between runs; required (>= 5) when runs > 1. */
  interval?: number;
  /** Total shown to the customer. The order is refused when the real total is higher. */
  expected_total_bdt?: number;
}

export interface PlaceOrderResponse {
  order: PublicOrder;
  balance_bdt: number;
}

export interface RefillRequest {
  order_id: string;
  /** 'request' sends a refill, 'status' polls the current refill. Default 'request'. */
  action?: 'request' | 'status';
}

export interface RefillResponse {
  order_id: string;
  refill_status: string | null;
  refill_requested_at: string | null;
}

/** Error body returned by every ReachFlow Edge Function. */
export interface ApiError {
  error: {
    code: ApiErrorCode;
    message: string;
  };
}

export type ApiErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'bad_request'
  | 'not_found'
  | 'service_unavailable'
  | 'insufficient_funds'
  | 'price_changed'
  | 'quantity_out_of_range'
  | 'invalid_url'
  | 'invalid_drip_feed'
  | 'refill_not_supported'
  | 'refill_not_eligible'
  | 'fulfilment_failed'
  | 'method_not_allowed'
  | 'internal';

/* Admin */

export interface AdminBalanceResponse {
  balance_usd: number;
  currency: string;
  threshold_usd: number;
  low_balance: boolean;
}

export interface SyncServicesSummary {
  fetched: number;
  inserted: number;
  updated: number;
  repriced: number;
  paused: number;
  missing_upstream: number;
}

export type AdminServicePatch = Partial<
  Pick<
    ServiceRow,
    | 'display_name'
    | 'description'
    | 'platform'
    | 'category_label'
    | 'service_type'
    | 'sell_rate_bdt'
    | 'supports_dripfeed'
    | 'supports_refill'
    | 'is_active'
    | 'sort_order'
  >
>;

export type AdminSettingsPatch = Partial<
  Pick<SettingsRow, 'usd_to_bdt' | 'markup_pct' | 'min_margin_pct' | 'margin_policy' | 'low_balance_usd'>
>;

/** Service row as the admin page sees it (includes wholesale cost, never the browser of a customer). */
export type AdminService = ServiceRow & { margin_pct: number };

export type AdminRequest =
  | { action: 'overview' }
  | { action: 'sync-services' }
  | { action: 'provider-balance' }
  | { action: 'update-settings'; settings: AdminSettingsPatch }
  | { action: 'update-service'; id: string; patch: AdminServicePatch }
  | { action: 'reprice-all' }
  | { action: 'credit-wallet'; email: string; amount_bdt: number; note?: string };

export interface AdminOverviewResponse {
  settings: SettingsRow;
  services: AdminService[];
  balance: AdminBalanceResponse | null;
}
