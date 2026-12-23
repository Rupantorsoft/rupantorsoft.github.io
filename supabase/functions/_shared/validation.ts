/**
 * Order request validation. Pure functions so they can be unit tested.
 */

import { priceOrder } from './pricing.ts';
import type { ApiErrorCode, Platform, PlaceOrderRequest, ServiceRow } from './types.ts';

export const MIN_DRIP_INTERVAL_MINS = 5;
export const MAX_DRIP_RUNS = 1000;
export const MAX_DRIP_INTERVAL_MINS = 60 * 24 * 7;
export const MAX_COMMENT_LINES = 10_000;
/** Quantities are stored as Postgres integers. */
export const MAX_TOTAL_QUANTITY = 2_147_483_647;

/** Hostnames accepted per platform (subdomains included). */
const PLATFORM_HOSTS: Record<Platform, string[]> = {
  facebook: ['facebook.com', 'fb.com', 'fb.watch', 'fb.me'],
  instagram: ['instagram.com', 'instagr.am'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
  x: ['x.com', 'twitter.com'],
  telegram: ['t.me', 'telegram.me', 'telegram.org'],
};

export class ValidationError extends Error {
  constructor(readonly code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

/** Returns the normalised https URL, or throws ValidationError('invalid_url'). */
export function validateTargetUrl(input: unknown, platform: Platform): string {
  if (typeof input !== 'string' || !input.trim()) {
    throw new ValidationError('invalid_url', 'Paste the link to your post, profile or video.');
  }
  let value = input.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ValidationError('invalid_url', 'That link does not look right. Check it and try again.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ValidationError('invalid_url', 'Only web links (https://) are supported.');
  }
  if (url.username || url.password || value.length > 2048) {
    throw new ValidationError('invalid_url', 'That link does not look right. Check it and try again.');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const allowed = PLATFORM_HOSTS[platform];
  if (!allowed.some((h) => host === h || host.endsWith(`.${h}`))) {
    throw new ValidationError('invalid_url', `This service needs a ${platformLabel(platform)} link.`);
  }
  url.protocol = 'https:';
  return url.toString();
}

export function platformLabel(platform: Platform): string {
  return {
    facebook: 'Facebook',
    instagram: 'Instagram',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    x: 'X (Twitter)',
    telegram: 'Telegram',
  }[platform];
}

function toInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export interface ValidatedOrder {
  targetUrl: string;
  quantity: number;
  runs: number | null;
  interval: number | null;
  comments: string | null;
  totalQuantity: number;
  totalBdt: number;
}

type OrderService = Pick<
  ServiceRow,
  'platform' | 'service_type' | 'min_qty' | 'max_qty' | 'supports_dripfeed' | 'sell_rate_bdt' | 'is_active'
>;

/** Validates a place-order request against the chosen service and prices it. */
export function validateOrder(body: Partial<PlaceOrderRequest>, service: OrderService): ValidatedOrder {
  if (!service.is_active) throw new ValidationError('service_unavailable', 'This service is not available right now.');

  const targetUrl = validateTargetUrl(body.target_url, service.platform);

  let comments: string | null = null;
  let quantity = toInt(body.quantity);

  if (service.service_type === 'Custom Comments') {
    const lines = String(body.comments ?? '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) throw new ValidationError('bad_request', 'Add at least one comment, one per line.');
    if (lines.length > MAX_COMMENT_LINES) throw new ValidationError('bad_request', 'Too many comments.');
    comments = lines.join('\n');
    // For custom comments the quantity is the number of comments.
    quantity = lines.length;
  }

  if (quantity === null || quantity <= 0) throw new ValidationError('bad_request', 'Enter a quantity.');
  if (quantity < service.min_qty || quantity > service.max_qty) {
    throw new ValidationError(
      'quantity_out_of_range',
      `Quantity must be between ${service.min_qty.toLocaleString('en-US')} and ${service.max_qty.toLocaleString('en-US')}.`,
    );
  }

  let runs: number | null = null;
  let interval: number | null = null;
  const requestedRuns = body.runs === undefined || body.runs === null ? 1 : toInt(body.runs);
  if (requestedRuns === null || requestedRuns < 1) throw new ValidationError('invalid_drip_feed', 'Runs must be a whole number.');
  if (requestedRuns > 1) {
    if (!service.supports_dripfeed) throw new ValidationError('invalid_drip_feed', 'Natural Flow is not available for this service.');
    if (service.service_type === 'Custom Comments') {
      throw new ValidationError('invalid_drip_feed', 'Natural Flow is not available for custom comments.');
    }
    const requestedInterval = toInt(body.interval);
    if (requestedInterval === null || requestedInterval < MIN_DRIP_INTERVAL_MINS) {
      throw new ValidationError('invalid_drip_feed', `The gap between drops must be at least ${MIN_DRIP_INTERVAL_MINS} minutes.`);
    }
    if (requestedRuns > MAX_DRIP_RUNS || requestedInterval > MAX_DRIP_INTERVAL_MINS) {
      throw new ValidationError('invalid_drip_feed', 'That schedule is too long.');
    }
    runs = requestedRuns;
    interval = requestedInterval;
  }

  const { totalQuantity, totalBdt } = priceOrder(quantity, runs ?? 1, Number(service.sell_rate_bdt));
  if (totalQuantity > MAX_TOTAL_QUANTITY) throw new ValidationError('invalid_drip_feed', 'That schedule is too long.');
  return { targetUrl, quantity, runs, interval, comments, totalQuantity, totalBdt };
}
