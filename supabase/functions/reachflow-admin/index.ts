/**
 * POST /functions/v1/reachflow-admin   (admins only)
 * Body: AdminRequest, one of:
 *   overview          settings, full catalog with margins, provider balance
 *   sync-services     pull the provider catalog, update cost / limits, protect margins
 *   provider-balance  upstream USD balance with a low-balance flag
 *   update-settings   exchange rate, markup, margin floor, policy, threshold
 *   update-service    curate a service (rename, platform, price, active...)
 *   reprice-all       recompute every sell rate from the current settings
 *   credit-wallet     manual top-up for a customer (by email)
 */

import { planCatalogSync, repriceAll, withMargin } from '../_shared/catalog.ts';
import { HttpError, handler, json, readJson } from '../_shared/http.ts';
import { safollowFromEnv, SAFollowError } from '../_shared/safollow.ts';
import { requireAdmin, serviceClient, type SupabaseClient } from '../_shared/supabase.ts';
import {
  type AdminBalanceResponse,
  type AdminOverviewResponse,
  type AdminRequest,
  type AdminServicePatch,
  type AdminSettingsPatch,
  PLATFORMS,
  SERVICE_TYPES,
  type ServiceRow,
  type SettingsRow,
} from '../_shared/types.ts';

async function getSettings(db: SupabaseClient): Promise<SettingsRow> {
  const { data, error } = await db.from('reachflow_settings').select('*').eq('id', true).single();
  if (error) throw error;
  return normaliseSettings(data as SettingsRow);
}

function normaliseSettings(s: SettingsRow): SettingsRow {
  return {
    ...s,
    usd_to_bdt: Number(s.usd_to_bdt),
    markup_pct: Number(s.markup_pct),
    min_margin_pct: Number(s.min_margin_pct),
    low_balance_usd: Number(s.low_balance_usd),
  };
}

async function getAllServices(db: SupabaseClient): Promise<ServiceRow[]> {
  const rows: ServiceRow[] = [];
  for (let from = 0;; from += 1000) {
    const { data, error } = await db
      .from('reachflow_services')
      .select('*')
      .order('platform')
      .order('sort_order')
      .order('display_name')
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as ServiceRow[]).map((s) => ({
      ...s,
      provider_rate_usd: Number(s.provider_rate_usd),
      sell_rate_bdt: Number(s.sell_rate_bdt),
    })));
    if (!data || data.length < 1000) return rows;
  }
}

async function providerBalance(threshold: number): Promise<AdminBalanceResponse> {
  const { balance, currency } = await safollowFromEnv().balance();
  return { balance_usd: balance, currency, threshold_usd: threshold, low_balance: balance < threshold };
}

function num(value: unknown, name: string, { min = 0, max = 1e9 } = {}): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n) || n < min || n > max) {
    throw new HttpError('bad_request', `${name} must be a number between ${min} and ${max}.`);
  }
  return n;
}

function settingsPatch(input: unknown): AdminSettingsPatch {
  if (typeof input !== 'object' || input === null) throw new HttpError('bad_request', 'settings is required.');
  const s = input as Record<string, unknown>;
  const patch: AdminSettingsPatch = {};
  if (s.usd_to_bdt !== undefined) patch.usd_to_bdt = num(s.usd_to_bdt, 'USD to BDT', { min: 1, max: 1000 });
  if (s.markup_pct !== undefined) patch.markup_pct = num(s.markup_pct, 'Markup %', { max: 1000 });
  if (s.min_margin_pct !== undefined) patch.min_margin_pct = num(s.min_margin_pct, 'Margin floor %', { max: 1000 });
  if (s.low_balance_usd !== undefined) patch.low_balance_usd = num(s.low_balance_usd, 'Low balance threshold', { max: 1e6 });
  if (s.margin_policy !== undefined) {
    if (s.margin_policy !== 'reprice' && s.margin_policy !== 'pause') throw new HttpError('bad_request', 'Unknown margin policy.');
    patch.margin_policy = s.margin_policy;
  }
  return patch;
}

function servicePatch(input: unknown): AdminServicePatch {
  if (typeof input !== 'object' || input === null) throw new HttpError('bad_request', 'patch is required.');
  const p = input as Record<string, unknown>;
  const patch: AdminServicePatch = {};
  const text = (v: unknown, name: string, max: number) => {
    if (typeof v !== 'string' || !v.trim() || v.length > max) throw new HttpError('bad_request', `${name} is required (max ${max} characters).`);
    return v.trim();
  };
  if (p.display_name !== undefined) patch.display_name = text(p.display_name, 'Name', 120);
  if (p.category_label !== undefined) patch.category_label = text(p.category_label, 'Category', 60);
  if (p.description !== undefined) patch.description = p.description === null || p.description === '' ? null : text(p.description, 'Description', 500);
  if (p.platform !== undefined) {
    if (!(PLATFORMS as readonly unknown[]).includes(p.platform)) throw new HttpError('bad_request', 'Unknown platform.');
    patch.platform = p.platform as ServiceRow['platform'];
  }
  if (p.service_type !== undefined) {
    if (!(SERVICE_TYPES as readonly unknown[]).includes(p.service_type)) throw new HttpError('bad_request', 'Unknown service type.');
    patch.service_type = p.service_type as ServiceRow['service_type'];
  }
  if (p.sell_rate_bdt !== undefined) patch.sell_rate_bdt = Math.round(num(p.sell_rate_bdt, 'Price per 1,000', { min: 0.01, max: 1e7 }) * 100) / 100;
  if (p.sort_order !== undefined) patch.sort_order = Math.trunc(num(p.sort_order, 'Sort order', { max: 100000 }));
  for (const key of ['supports_dripfeed', 'supports_refill', 'is_active'] as const) {
    if (p[key] !== undefined) {
      if (typeof p[key] !== 'boolean') throw new HttpError('bad_request', `${key} must be true or false.`);
      patch[key] = p[key] as boolean;
    }
  }
  return patch;
}

Deno.serve(handler('reachflow-admin', async (req) => {
  const admin = await requireAdmin(req);
  const db = serviceClient();
  const body = await readJson<AdminRequest>(req) as AdminRequest;

  switch (body.action) {
    case 'overview': {
      const settings = await getSettings(db);
      const services = (await getAllServices(db)).map((s) => withMargin(s, settings.usd_to_bdt));
      let balance: AdminBalanceResponse | null = null;
      try {
        balance = await providerBalance(settings.low_balance_usd);
      } catch (error) {
        console.error('[reachflow-admin] balance failed', error instanceof SAFollowError ? error.raw : error);
      }
      const response: AdminOverviewResponse = { settings, services, balance };
      return json(req, response);
    }

    case 'provider-balance': {
      const settings = await getSettings(db);
      try {
        return json(req, await providerBalance(settings.low_balance_usd));
      } catch (error) {
        console.error('[reachflow-admin] balance failed', error instanceof SAFollowError ? error.raw : error);
        throw new HttpError('fulfilment_failed', 'Could not reach the fulfilment provider.');
      }
    }

    case 'sync-services': {
      const settings = await getSettings(db);
      let upstream;
      try {
        upstream = await safollowFromEnv().services();
      } catch (error) {
        console.error('[reachflow-admin] services failed', error instanceof SAFollowError ? error.raw : error);
        throw new HttpError('fulfilment_failed', 'Could not fetch the catalog from the fulfilment provider.');
      }
      // An empty answer is an upstream fault; syncing it would switch every service off.
      if (upstream.length === 0) {
        throw new HttpError('fulfilment_failed', 'Could not fetch the catalog from the fulfilment provider.');
      }
      const plan = planCatalogSync(upstream, await getAllServices(db), settings);
      const rows = plan.upserts.map(({ id: _id, ...row }) => row);
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await db
          .from('reachflow_services')
          .upsert(rows.slice(i, i + 500), { onConflict: 'provider_service_id', defaultToNull: false });
        if (error) throw error;
      }
      // IDs travel in the URL, so keep each request short.
      for (let i = 0; i < plan.deactivate.length; i += 100) {
        const { error } = await db.from('reachflow_services').update({ is_active: false }).in('id', plan.deactivate.slice(i, i + 100));
        if (error) throw error;
      }
      console.log('[reachflow-admin] catalog synced by', admin.id, plan.summary);
      return json(req, plan.summary);
    }

    case 'update-settings': {
      const patch = settingsPatch(body.settings);
      const { data, error } = await db.from('reachflow_settings').update(patch).eq('id', true).select('*').single();
      if (error) throw error;
      return json(req, { settings: normaliseSettings(data as SettingsRow) });
    }

    case 'update-service': {
      if (typeof body.id !== 'string') throw new HttpError('bad_request', 'id is required.');
      const patch = servicePatch(body.patch);
      // An admin decision overrides an automatic margin pause.
      const update = patch.is_active !== undefined ? { ...patch, paused_for_margin: false } : patch;
      const { data, error } = await db.from('reachflow_services').update(update).eq('id', body.id).select('*').maybeSingle();
      if (error) throw error;
      if (!data) throw new HttpError('not_found', 'Service not found.');
      const settings = await getSettings(db);
      return json(req, { service: withMargin({ ...(data as ServiceRow), provider_rate_usd: Number(data.provider_rate_usd), sell_rate_bdt: Number(data.sell_rate_bdt) }, settings.usd_to_bdt) });
    }

    case 'reprice-all': {
      const settings = await getSettings(db);
      const services = await getAllServices(db);
      const updates = repriceAll(services, settings);
      // Catalogs run to thousands of rows; one at a time would hit the function's time limit.
      for (let i = 0; i < updates.length; i += 25) {
        const results = await Promise.all(
          updates.slice(i, i + 25).map((u) => db.from('reachflow_services').update({ sell_rate_bdt: u.sell_rate_bdt }).eq('id', u.id)),
        );
        for (const { error } of results) if (error) throw error;
      }
      return json(req, { repriced: updates.length });
    }

    case 'credit-wallet': {
      const amount = Math.round(num(body.amount_bdt, 'Amount', { min: 1, max: 1_000_000 }) * 100) / 100;
      if (typeof body.email !== 'string' || !body.email.includes('@')) throw new HttpError('bad_request', 'Enter the customer email.');
      const { data: userId, error: findError } = await db.rpc('reachflow_find_user_id', { p_email: body.email });
      if (findError) throw findError;
      if (!userId) throw new HttpError('not_found', 'No account with that email.');
      const reference = crypto.randomUUID();
      const { error } = await db.rpc('reachflow_credit_wallet', {
        p_user_id: userId,
        p_amount: amount,
        p_type: 'topup',
        p_reference_id: reference,
        p_note: (typeof body.note === 'string' && body.note.trim().slice(0, 200)) || 'Wallet top-up',
        p_metadata: { method: 'manual', credited_by: admin.id },
      });
      if (error) throw error;
      return json(req, { credited_bdt: amount, reference });
    }

    default:
      throw new HttpError('bad_request', 'Unknown action.');
  }
}));
