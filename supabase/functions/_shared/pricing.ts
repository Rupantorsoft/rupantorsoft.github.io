/**
 * ReachFlow pricing and margin rules. Pure functions, shared by the Edge
 * Functions and unit tests. Rates are always "per 1,000 units".
 *
 * Markup and margin are both expressed over cost:
 *   margin % = (sell price - wholesale cost in BDT) / wholesale cost in BDT * 100
 */

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Wholesale cost of 1,000 units in BDT. */
export function costBdtPer1000(providerRateUsd: number, usdToBdt: number): number {
  return providerRateUsd * usdToBdt;
}

/** Customer price per 1,000 in BDT for a given markup. Rounded up to the next 0.01. */
export function sellRateFor(providerRateUsd: number, usdToBdt: number, markupPct: number): number {
  const raw = costBdtPer1000(providerRateUsd, usdToBdt) * (1 + markupPct / 100);
  return Math.ceil(round2(raw * 100)) / 100;
}

/** Margin % of a sell rate over wholesale cost. Infinity when the cost is zero. */
export function marginPct(sellRateBdt: number, providerRateUsd: number, usdToBdt: number): number {
  const cost = costBdtPer1000(providerRateUsd, usdToBdt);
  if (cost <= 0) return Number.POSITIVE_INFINITY;
  return round2(((sellRateBdt - cost) / cost) * 100);
}

export interface OrderPrice {
  totalQuantity: number;
  totalBdt: number;
}

/** Total quantity (per-run quantity x runs) and price for an order. */
export function priceOrder(quantity: number, runs: number, sellRateBdt: number): OrderPrice {
  const totalQuantity = quantity * Math.max(1, runs);
  const totalBdt = Math.max(0.01, round2((totalQuantity / 1000) * sellRateBdt));
  return { totalQuantity, totalBdt };
}

/** Refund for a Partial order: the undelivered share of what the customer paid. */
export function partialRefundBdt(remains: number, totalQuantity: number, sellTotalBdt: number): number {
  if (!(remains > 0) || !(totalQuantity > 0)) return 0;
  const share = Math.min(remains, totalQuantity) / totalQuantity;
  return round2(share * sellTotalBdt);
}

export interface MarginSettings {
  usd_to_bdt: number;
  markup_pct: number;
  min_margin_pct: number;
  margin_policy: 'reprice' | 'pause';
}

export interface MarginInput {
  provider_rate_usd: number;
  sell_rate_bdt: number;
  is_active: boolean;
  paused_for_margin: boolean;
}

export interface MarginDecision {
  sell_rate_bdt: number;
  is_active: boolean;
  paused_for_margin: boolean;
  action: 'none' | 'repriced' | 'paused' | 'resumed';
}

/**
 * Protects the margin after a wholesale price change.
 *  - margin still >= floor: keep the price (and resume a service we paused earlier)
 *  - below floor + 'reprice': raise the price back to the standard markup
 *    (or the floor, whichever is higher)
 *  - below floor + 'pause': deactivate the service until an admin acts
 */
export function applyMarginPolicy(service: MarginInput, newRateUsd: number, settings: MarginSettings): MarginDecision {
  const margin = marginPct(service.sell_rate_bdt, newRateUsd, settings.usd_to_bdt);

  if (margin >= settings.min_margin_pct) {
    if (service.paused_for_margin) {
      return { sell_rate_bdt: service.sell_rate_bdt, is_active: true, paused_for_margin: false, action: 'resumed' };
    }
    return { sell_rate_bdt: service.sell_rate_bdt, is_active: service.is_active, paused_for_margin: false, action: 'none' };
  }

  if (settings.margin_policy === 'pause') {
    return {
      sell_rate_bdt: service.sell_rate_bdt,
      is_active: false,
      // Only remember the pause if we were the ones who turned it off.
      paused_for_margin: service.is_active || service.paused_for_margin,
      action: service.is_active ? 'paused' : 'none',
    };
  }

  const target = Math.max(settings.markup_pct, settings.min_margin_pct);
  return {
    sell_rate_bdt: sellRateFor(newRateUsd, settings.usd_to_bdt, target),
    is_active: service.is_active || service.paused_for_margin,
    paused_for_margin: false,
    action: 'repriced',
  };
}

/** Human duration: "45 mins", "5 hours", "1.5 hours", "2 days". */
export function formatDuration(totalMins: number): string {
  if (totalMins < 60) return `${totalMins} mins`;
  if (totalMins >= 1440 && totalMins % 1440 === 0) return `${totalMins / 1440} day${totalMins === 1440 ? '' : 's'}`;
  const hours = round2(totalMins / 60);
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/** Plain-English drip-feed summary, e.g. "200 likes every 60 mins for 5 hours". */
export function describeSchedule(quantity: number, runs: number, intervalMins: number, unit = 'units'): string {
  return `${quantity.toLocaleString('en-US')} ${unit} every ${intervalMins} mins for ${formatDuration(runs * intervalMins)}`;
}
