/**
 * Catalog sync: turns the provider's service list into reachflow_services
 * rows, applying the margin policy. Pure (no I/O) so it can be unit tested.
 */

import { applyMarginPolicy, marginPct, type MarginSettings, sellRateFor } from './pricing.ts';
import type { ProviderService } from './safollow.ts';
import type { Platform, ServiceRow, ServiceType, SyncServicesSummary } from './types.ts';

const PLATFORM_PATTERNS: [Platform, RegExp][] = [
  ['instagram', /\binstagram\b|\big\b/i],
  ['facebook', /\bfacebook\b|\bfb\b/i],
  ['tiktok', /\btik\s?tok\b/i],
  ['youtube', /\byou\s?tube\b|\byt\b/i],
  ['telegram', /\btelegram\b/i],
  ['x', /\btwitter\b|\bx\.com\b|^\s*x\b|\bx\s*[-–|]/i],
];

export function detectPlatform(service: Pick<ProviderService, 'name' | 'category'>): Platform | null {
  const text = `${service.category} | ${service.name}`;
  for (const [platform, pattern] of PLATFORM_PATTERNS) if (pattern.test(text)) return platform;
  return null;
}

const CATEGORY_PATTERNS: [string, RegExp][] = [
  ['Comments', /comment/i],
  ['Followers', /follower|subscriber|member/i],
  ['Likes', /like|reaction|heart/i],
  ['Views', /view|watch|play|impression|reach/i],
  ['Shares', /share|repost|retweet/i],
  ['Saves', /save/i],
];

export function detectCategory(service: Pick<ProviderService, 'name' | 'category'>): string {
  const text = `${service.category} ${service.name}`;
  for (const [label, pattern] of CATEGORY_PATTERNS) if (pattern.test(text)) return label;
  return 'Other';
}

/** Only these provider types are supported by the order form. */
export function toServiceType(providerType: string): ServiceType | null {
  const t = providerType.trim().toLowerCase();
  if (t === 'default' || t === '') return 'Default';
  if (t === 'custom comments') return 'Custom Comments';
  return null;
}

/** Largest value a Postgres integer column can hold. */
const MAX_INT = 2_147_483_647;

export type CatalogUpsert = Omit<ServiceRow, 'id' | 'created_at' | 'updated_at'> & { id?: string };

export interface CatalogPlan {
  upserts: CatalogUpsert[];
  /** IDs of active services that no longer exist upstream; deactivate them. */
  deactivate: string[];
  summary: SyncServicesSummary;
}

/**
 * New services come in inactive, with a guessed platform / category and the
 * standard markup, for an admin to curate. Existing services keep their
 * curated fields; only cost, limits and (per policy) price / active change.
 */
export function planCatalogSync(upstream: ProviderService[], existing: ServiceRow[], settings: MarginSettings): CatalogPlan {
  const byProviderId = new Map(existing.map((s) => [s.provider_service_id, s]));
  const seen = new Set<number>();
  const summary: SyncServicesSummary = { fetched: upstream.length, inserted: 0, updated: 0, repriced: 0, paused: 0, missing_upstream: 0 };
  const upserts: CatalogUpsert[] = [];

  for (const p of upstream) {
    // One upsert can't touch the same row twice, so keep the first of any duplicates.
    if (seen.has(p.service)) continue;
    seen.add(p.service);
    const min = Math.min(MAX_INT, Math.max(1, Math.trunc(p.min)));
    const max = Math.min(MAX_INT, Math.max(min, Math.trunc(p.max)));
    const current = byProviderId.get(p.service);

    if (!current) {
      const platform = detectPlatform(p);
      const serviceType = toServiceType(p.type);
      if (!platform || !serviceType) continue;
      upserts.push({
        provider_service_id: p.service,
        provider_name: p.name,
        provider_category: p.category,
        provider_type: p.type,
        display_name: p.name.slice(0, 120),
        description: null,
        platform,
        category_label: detectCategory(p),
        service_type: serviceType,
        provider_rate_usd: p.rate,
        sell_rate_bdt: sellRateFor(p.rate, settings.usd_to_bdt, Math.max(settings.markup_pct, settings.min_margin_pct)),
        min_qty: min,
        max_qty: max,
        supports_dripfeed: p.dripfeed ?? false,
        supports_refill: p.refill ?? false,
        is_active: false,
        sort_order: 100,
        paused_for_margin: false,
      });
      summary.inserted++;
      continue;
    }

    const decision = applyMarginPolicy(
      {
        provider_rate_usd: Number(current.provider_rate_usd),
        sell_rate_bdt: Number(current.sell_rate_bdt),
        is_active: current.is_active,
        paused_for_margin: current.paused_for_margin,
      },
      p.rate,
      settings,
    );

    const changed = Number(current.provider_rate_usd) !== p.rate ||
      current.min_qty !== min ||
      current.max_qty !== max ||
      current.provider_name !== p.name ||
      current.provider_category !== p.category ||
      current.provider_type !== p.type ||
      decision.sell_rate_bdt !== Number(current.sell_rate_bdt) ||
      decision.is_active !== current.is_active ||
      decision.paused_for_margin !== current.paused_for_margin;
    if (!changed) continue;

    if (decision.action === 'repriced' && decision.sell_rate_bdt !== Number(current.sell_rate_bdt)) summary.repriced++;
    if (decision.action === 'paused') summary.paused++;
    summary.updated++;
    upserts.push({
      ...current,
      provider_name: p.name,
      provider_category: p.category,
      provider_type: p.type,
      provider_rate_usd: p.rate,
      min_qty: min,
      max_qty: max,
      sell_rate_bdt: decision.sell_rate_bdt,
      is_active: decision.is_active,
      paused_for_margin: decision.paused_for_margin,
    });
  }

  const deactivate = existing.filter((s) => s.is_active && !seen.has(s.provider_service_id)).map((s) => s.id);
  summary.missing_upstream = deactivate.length;

  // Drop timestamps so the database sets them.
  for (const row of upserts) {
    delete (row as Partial<ServiceRow>).created_at;
    delete (row as Partial<ServiceRow>).updated_at;
  }
  return { upserts, deactivate, summary };
}

/** Recomputes sell rates from the current exchange rate and markup. Returns only the ones that change. */
export function repriceAll(existing: ServiceRow[], settings: MarginSettings): { id: string; sell_rate_bdt: number }[] {
  const target = Math.max(settings.markup_pct, settings.min_margin_pct);
  return existing
    .map((s) => ({ id: s.id, current: Number(s.sell_rate_bdt), sell_rate_bdt: sellRateFor(Number(s.provider_rate_usd), settings.usd_to_bdt, target) }))
    .filter((s) => s.sell_rate_bdt !== s.current)
    .map(({ id, sell_rate_bdt }) => ({ id, sell_rate_bdt }));
}

export function withMargin(s: ServiceRow, usdToBdt: number): ServiceRow & { margin_pct: number } {
  const m = marginPct(Number(s.sell_rate_bdt), Number(s.provider_rate_usd), usdToBdt);
  return { ...s, margin_pct: Number.isFinite(m) ? m : 0 };
}
