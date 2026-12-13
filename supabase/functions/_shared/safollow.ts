/**
 * SAFollowClient: typed, server-only client for the SAFollow API v2.
 *
 * The upstream fulfilment provider is an implementation detail of ReachFlow:
 * nothing from this module (provider name, service IDs, USD rates, order IDs,
 * raw errors or the API key) may be returned to the browser.
 *
 * API quirks handled here:
 *   - every call is a POST with an application/x-www-form-urlencoded body
 *   - the target link parameter is `url` (not `link`)
 *   - the reference parameter is spelled `order_refference` (double "f")
 *   - numbers usually arrive as strings ("0.90"), so responses are normalised
 *   - failures can come back as HTTP 200 with `{ "error": "..." }`
 */

export const SAFOLLOW_ENDPOINT = 'https://safollow.com/api/v2';

/** Max order IDs per batch status request. */
export const SAFOLLOW_BATCH_LIMIT = 100;

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type ProviderAction = 'services' | 'add' | 'status' | 'refill' | 'refill_status' | 'balance';

export interface ProviderService {
  service: number;
  name: string;
  type: string;
  category: string;
  /** Wholesale USD price per 1,000. */
  rate: number;
  min: number;
  max: number;
  /** Present on some panels; undefined when the provider does not say. */
  refill?: boolean;
  dripfeed?: boolean;
}

export interface ProviderAddParams {
  service: number;
  url: string;
  quantity: number;
  /** One comment per line; sent newline-encoded. */
  comments?: string | string[];
  /** Our own order UUID; sent as `order_refference`. */
  orderReference?: string;
  /** Drip-feed: number of runs (> 1). */
  runs?: number;
  /** Drip-feed: minutes between runs. */
  interval?: number;
}

export interface ProviderOrderStatus {
  charge: number | null;
  start_count: number | null;
  status: string;
  remains: number | null;
  currency: string | null;
}

/** Batch status: one entry per requested order ID. */
export type ProviderBatchStatus = Record<string, ProviderOrderStatus | { error: string }>;

export interface ProviderBalance {
  balance: number;
  currency: string;
}

export type SAFollowErrorKind =
  /** The provider answered with `{ error }`. */
  | 'provider'
  /** HTTP status outside 2xx. */
  | 'http'
  /** fetch failed (DNS, TLS, connection reset...). */
  | 'network'
  /** No answer within `timeoutMs`. */
  | 'timeout'
  /** The answer was not the JSON shape we expected. */
  | 'parse'
  /** We refused to send the request (bad arguments). */
  | 'invalid_request';

export class SAFollowError extends Error {
  readonly kind: SAFollowErrorKind;
  readonly action: ProviderAction;
  readonly httpStatus?: number;
  /** Raw payload for server-side logs only. Never send to the client. */
  readonly raw?: unknown;

  constructor(
    kind: SAFollowErrorKind,
    action: ProviderAction,
    message: string,
    opts: { httpStatus?: number; raw?: unknown; cause?: unknown } = {},
  ) {
    super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
    this.name = 'SAFollowError';
    this.kind = kind;
    this.action = action;
    this.httpStatus = opts.httpStatus;
    this.raw = opts.raw;
  }

  /**
   * True when the provider may or may not have acted on the request
   * (timeout / network drop after sending). Callers decide how to handle it.
   */
  get ambiguous(): boolean {
    return this.kind === 'timeout' || this.kind === 'network';
  }
}

export interface SAFollowLogger {
  error(message: string, details?: Record<string, unknown>): void;
}

export interface SAFollowClientOptions {
  apiKey: string;
  endpoint?: string;
  /** Default 20 s. */
  timeoutMs?: number;
  fetch?: typeof fetch;
  logger?: SAFollowLogger;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

function toBool(value: unknown): boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value).toLowerCase();
  if (['1', 'true', 'yes'].includes(s)) return true;
  if (['0', 'false', 'no', ''].includes(s)) return false;
  return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function providerErrorOf(value: unknown): string | null {
  if (isRecord(value) && 'error' in value && value.error !== undefined && value.error !== null) {
    return String(value.error);
  }
  return null;
}

function assertPositiveInt(action: ProviderAction, name: string, value: unknown): asserts value is number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new SAFollowError('invalid_request', action, `${name} must be a positive integer`);
  }
}

function normaliseStatus(raw: Record<string, unknown>): ProviderOrderStatus {
  return {
    charge: toNumber(raw.charge),
    start_count: toNumber(raw.start_count),
    status: String(raw.status ?? '').trim(),
    remains: toNumber(raw.remains),
    currency: raw.currency === undefined || raw.currency === null ? null : String(raw.currency),
  };
}

/* ------------------------------------------------------------------ */
/* Client                                                              */
/* ------------------------------------------------------------------ */

export class SAFollowClient {
  readonly #apiKey: string;
  readonly #endpoint: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;
  readonly #logger: SAFollowLogger;

  constructor(options: SAFollowClientOptions) {
    if (!options.apiKey) throw new Error('SAFollowClient: apiKey is required');
    this.#apiKey = options.apiKey;
    this.#endpoint = options.endpoint ?? SAFOLLOW_ENDPOINT;
    this.#timeoutMs = options.timeoutMs ?? 20_000;
    this.#fetch = options.fetch ?? fetch;
    this.#logger = options.logger ?? {
      error: (message, details) => console.error(`[safollow] ${message}`, details ?? {}),
    };
  }

  /** Low-level call. Returns parsed JSON or throws SAFollowError. */
  async #call(action: ProviderAction, params: Record<string, string | number | undefined> = {}): Promise<unknown> {
    const body = new URLSearchParams({ key: this.#apiKey, action });
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') body.set(name, String(value));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    let response: Response;
    try {
      response = await this.#fetch(this.#endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body,
        signal: controller.signal,
      });
    } catch (cause) {
      const timedOut = controller.signal.aborted;
      const error = new SAFollowError(
        timedOut ? 'timeout' : 'network',
        action,
        timedOut ? `Provider did not answer within ${this.#timeoutMs} ms` : 'Could not reach provider',
        { cause },
      );
      this.#logger.error(error.message, { action, kind: error.kind, cause: String(cause) });
      throw error;
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text().catch(() => '');
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = undefined;
    }

    if (!response.ok) {
      const error = new SAFollowError('http', action, `Provider HTTP ${response.status}`, {
        httpStatus: response.status,
        raw: payload ?? text.slice(0, 2000),
      });
      this.#logger.error(error.message, { action, status: response.status, raw: error.raw });
      throw error;
    }

    if (payload === undefined || payload === null) {
      const error = new SAFollowError('parse', action, 'Provider returned a non-JSON body', { raw: text.slice(0, 2000) });
      this.#logger.error(error.message, { action, raw: error.raw });
      throw error;
    }

    const providerError = providerErrorOf(payload);
    if (providerError !== null) {
      const error = new SAFollowError('provider', action, providerError, { raw: payload });
      this.#logger.error('Provider returned an error', { action, raw: payload });
      throw error;
    }

    return payload;
  }

  #parseError(action: ProviderAction, message: string, raw: unknown): SAFollowError {
    const error = new SAFollowError('parse', action, message, { raw });
    this.#logger.error(message, { action, raw });
    return error;
  }

  /** action=services: the full upstream catalog. */
  async services(): Promise<ProviderService[]> {
    const payload = await this.#call('services');
    if (!Array.isArray(payload)) throw this.#parseError('services', 'Expected an array of services', payload);

    const services: ProviderService[] = [];
    for (const item of payload) {
      if (!isRecord(item)) continue;
      const service = toNumber(item.service);
      const rate = toNumber(item.rate);
      const min = toNumber(item.min);
      const max = toNumber(item.max);
      if (service === null || rate === null || min === null || max === null) continue;
      services.push({
        service,
        name: String(item.name ?? ''),
        type: String(item.type ?? 'Default'),
        category: String(item.category ?? ''),
        rate,
        min,
        max,
        refill: toBool(item.refill),
        dripfeed: toBool(item.dripfeed),
      });
    }
    return services;
  }

  /** action=add: places an order and returns the provider order ID. */
  async add(params: ProviderAddParams): Promise<{ order: number }> {
    assertPositiveInt('add', 'service', params.service);
    assertPositiveInt('add', 'quantity', params.quantity);
    if (!params.url || typeof params.url !== 'string') {
      throw new SAFollowError('invalid_request', 'add', 'url is required');
    }
    const hasRuns = params.runs !== undefined;
    const hasInterval = params.interval !== undefined;
    if (hasRuns !== hasInterval) {
      throw new SAFollowError('invalid_request', 'add', 'runs and interval must be sent together');
    }
    if (hasRuns) {
      assertPositiveInt('add', 'runs', params.runs);
      assertPositiveInt('add', 'interval', params.interval);
    }

    const comments = Array.isArray(params.comments)
      ? params.comments.map((c) => c.trim()).filter(Boolean).join('\n')
      : params.comments?.replace(/\r\n?/g, '\n').trim();

    const payload = await this.#call('add', {
      service: params.service,
      url: params.url,
      quantity: params.quantity,
      comments: comments || undefined,
      order_refference: params.orderReference,
      runs: params.runs,
      interval: params.interval,
    });

    const order = isRecord(payload) ? toNumber(payload.order) : null;
    if (order === null || !Number.isInteger(order) || order <= 0) {
      throw this.#parseError('add', 'Provider did not return an order ID', payload);
    }
    return { order };
  }

  /** action=status for one order. */
  async status(order: number): Promise<ProviderOrderStatus> {
    assertPositiveInt('status', 'order', order);
    const payload = await this.#call('status', { order });
    if (!isRecord(payload) || !('status' in payload)) {
      throw this.#parseError('status', 'Unexpected status payload', payload);
    }
    return normaliseStatus(payload);
  }

  /** action=status for up to 100 orders. Entries the provider rejects come back as `{ error }`. */
  async statusBatch(orders: number[]): Promise<ProviderBatchStatus> {
    if (orders.length === 0) return {};
    if (orders.length > SAFOLLOW_BATCH_LIMIT) {
      throw new SAFollowError('invalid_request', 'status', `At most ${SAFOLLOW_BATCH_LIMIT} orders per batch`);
    }
    orders.forEach((order) => assertPositiveInt('status', 'orders[]', order));

    const payload = await this.#call('status', { orders: orders.join(',') });
    if (!isRecord(payload)) throw this.#parseError('status', 'Unexpected batch status payload', payload);

    const result: ProviderBatchStatus = {};
    for (const [id, entry] of Object.entries(payload)) {
      const entryError = providerErrorOf(entry);
      if (entryError !== null) result[id] = { error: entryError };
      else if (isRecord(entry) && 'status' in entry) result[id] = normaliseStatus(entry);
      else result[id] = { error: 'Unexpected entry' };
    }
    return result;
  }

  /** action=refill: returns the provider refill ID. */
  async refill(order: number): Promise<{ refill: number }> {
    assertPositiveInt('refill', 'order', order);
    const payload = await this.#call('refill', { order });
    const refill = isRecord(payload) ? toNumber(payload.refill) : null;
    if (refill === null) throw this.#parseError('refill', 'Provider did not return a refill ID', payload);
    return { refill };
  }

  /** action=refill_status. */
  async refillStatus(refill: number): Promise<{ status: string }> {
    assertPositiveInt('refill_status', 'refill', refill);
    const payload = await this.#call('refill_status', { refill });
    if (!isRecord(payload) || payload.status === undefined || payload.status === null) {
      throw this.#parseError('refill_status', 'Unexpected refill status payload', payload);
    }
    return { status: String(payload.status) };
  }

  /** action=balance. */
  async balance(): Promise<ProviderBalance> {
    const payload = await this.#call('balance');
    const balance = isRecord(payload) ? toNumber(payload.balance) : null;
    if (balance === null || !isRecord(payload)) throw this.#parseError('balance', 'Unexpected balance payload', payload);
    return { balance, currency: String(payload.currency ?? 'USD') };
  }
}

/** Builds a client from the SAFOLLOW_API_KEY secret. Server-side only. */
export function safollowFromEnv(): SAFollowClient {
  const apiKey = Deno.env.get('SAFOLLOW_API_KEY');
  if (!apiKey) throw new Error('SAFOLLOW_API_KEY is not set');
  return new SAFollowClient({ apiKey });
}

/** Maps a provider status string onto ReachFlow's order status, or null if unknown. */
export function mapProviderStatus(status: string): 'Pending' | 'Processing' | 'In progress' | 'Partial' | 'Completed' | 'Canceled' | null {
  const s = status.trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (s === 'pending') return 'Pending';
  if (s === 'processing') return 'Processing';
  if (s === 'in progress' || s === 'inprogress') return 'In progress';
  if (s === 'partial') return 'Partial';
  if (s === 'completed' || s === 'complete') return 'Completed';
  if (s === 'canceled' || s === 'cancelled' || s === 'refunded') return 'Canceled';
  return null;
}
