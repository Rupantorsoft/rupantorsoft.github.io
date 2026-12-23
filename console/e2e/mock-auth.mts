/**
 * Stand-in for the parts of Supabase the console uses, for tests only. Tokens carry the claims that
 * iam.access_token_hook adds, except for nohook@example.com, whose token is what a failing hook gives.
 * boss@example.com owns a shop where cashier@example.com works; for other people console_overview fails.
 * boss is also the super admin, rfadmin@example.com has only ReachFlow's admin panel, client@example.com and
 * editor@example.com only use the CMS, and for noadmin@example.com admin_me fails, as before its migration is run.
 * closed@example.com's organization has ReachFlow turned off.
 * Refresh tokens are single-use as in Supabase: a used one still works for 10 seconds, or while its replacement is
 * unused, and gives the replacement. Later than that it ends the whole session.
 */
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PASSWORD = "correct-horse";
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
type Refresh = { email: string; family: string; usedAt: number; next: string };
const refreshTokens = new Map<string, Refresh>();
const endedFamilies = new Set<string>();
let renewals = 0;
let reuses = 0;
const loggedOut: string[] = [];
/** Seconds a new token lives. Tests lower it to force a renewal. */
let life = 3600;

const SHOP = "00000000-0000-4000-8000-000000000001";
const newTeam = () => [
  { id: "00000000-0000-4000-8000-0000000000a1", email: "boss@example.com", role: "owner", pending: false, is_self: true },
  { id: "00000000-0000-4000-8000-0000000000a2", email: "cashier@example.com", role: "cashier", pending: false, is_self: false },
];
let team = newTeam();
const ORG = "00000000-0000-4000-8000-0000000000b1";
const newOrg = () => ({ id: ORG, name: "Test Traders", plan: "growth", owner_email: "boss@example.com", created_at: "2026-01-01T00:00:00Z", members: 2, apps: { bazaros: true, reachflow: true } as Record<string, boolean> });
let org = newOrg();
const newStaff = (): Record<string, Record<string, string>> => ({ "boss@example.com": { cms: "super_admin", bazaros: "admin", postpilot: "admin" }, "rfadmin@example.com": { reachflow: "admin" }, "editor@example.com": { cms: "editor" } });
let staff = newStaff();
const CASHIER = "00000000-0000-4000-8000-0000000000c2";
let log: object[] = [];
/** What the product tools change. */
const newTools = () => ({
  sub: { plan: "growth", status: "trialing", ends_at: "2099-01-01T00:00:00Z" as string | null },
  payments: [] as Record<string, unknown>[],
  changes: [] as object[],
  settings: { usd_to_bdt: 120, markup_pct: 40, min_margin_pct: 15, margin_policy: "reprice", low_balance_usd: 20 },
  services: [
    { id: "00000000-0000-4000-8000-0000000000d1", provider_service_id: 71, provider_name: "FB likes", display_name: "পেজ লাইক", platform: "facebook", category_label: "লাইক", service_type: "Default", provider_rate_usd: 0.5, sell_rate_bdt: 84, min_qty: 100, max_qty: 10000, supports_dripfeed: true, supports_refill: false, is_active: true, paused_for_margin: false, sort_order: 0, margin_pct: 40 },
    { id: "00000000-0000-4000-8000-0000000000d2", provider_service_id: 72, provider_name: "TT views", display_name: "TikTok ভিউ", platform: "tiktok", category_label: "ভিউ", service_type: "Default", provider_rate_usd: 0.1, sell_rate_bdt: 13, min_qty: 100, max_qty: 10000, supports_dripfeed: false, supports_refill: false, is_active: false, paused_for_margin: true, sort_order: 0, margin_pct: 8 },
  ] as Record<string, unknown>[],
  patches: [] as object[],
  wallet: 0,
  account: { id: CASHIER, email: "cashier@example.com", name: "Cashier", last_sign_in_at: null, tokens: 1200, token_limit: null as number | null, pages: 2, broken: 1, suspended: false, is_admin: false },
});
let tools = newTools();
/** Single-use, as account-open's tokens are. */
const loginTokens = new Map<string, string>();

const userOf = (email: string) => ({ id: `id-${email}`, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

function session(email: string, family: string = randomUUID(), refresh_token: string = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const hook = email === "nohook@example.com" ? {} : { org_id: "org-1", global_role: "super_admin", app_entitlements: { bazaros: "owner", reachflow: "owner" } };
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: `id-${email}`, email, role: "authenticated", iat: now, exp: now + life, jti: randomUUID(), ...hook })}`;
  const access_token = `${body}.${createHmac("sha256", "test").update(body).digest("base64url")}`;
  if (!refreshTokens.has(refresh_token)) refreshTokens.set(refresh_token, { email, family, usedAt: 0, next: "" });
  return { access_token, refresh_token, token_type: "bearer", expires_in: life, expires_at: now + life, user: userOf(email) };
}

function renew(token: string) {
  const known = refreshTokens.get(token);
  if (!known || endedFamilies.has(known.family)) return null;
  renewals++;
  if (known.usedAt) {
    reuses++;
    // The newest token of the session is the one that was never used.
    let newest = known.next;
    while (refreshTokens.get(newest)!.usedAt) newest = refreshTokens.get(newest)!.next;
    if (Date.now() - known.usedAt > 10_000 && newest !== known.next) {
      endedFamilies.add(known.family);
      return null;
    }
    return session(known.email, known.family, newest);
  }
  known.usedAt = Date.now();
  known.next = randomUUID();
  return session(known.email, known.family, known.next);
}

function emailFrom(authorization: string | undefined): string | null {
  const [head, body, signature] = (authorization ?? "").replace("Bearer ", "").split(".");
  if (!body || createHmac("sha256", "test").update(`${head}.${body}`).digest("base64url") !== signature) return null;
  return JSON.parse(Buffer.from(body, "base64url").toString()).email;
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://localhost");
  let raw = "";
  for await (const chunk of request) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  const send = (status: number, value: unknown) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(value));
  };
  const fail = (status: number, code: string) => send(status, { code, error_code: code, msg: code });

  switch (url.pathname) {
    case "/test/life":
      life = Number(url.searchParams.get("seconds"));
      return send(200, {});
    case "/test/renewals":
      return send(200, { renewals, reuses });
    case "/test/logouts":
      return send(200, loggedOut);
    case "/auth/v1/token": {
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") return body.password === PASSWORD ? send(200, session(body.email)) : fail(400, "invalid_credentials");
      if (grant === "pkce") return body.auth_code === "good-code" && body.code_verifier ? send(200, session("google@example.com")) : fail(400, "bad_code");
      const renewed = renew(body.refresh_token);
      return renewed ? send(200, renewed) : fail(400, "refresh_token_not_found");
    }
    case "/auth/v1/user": {
      const email = emailFrom(request.headers.authorization);
      return email ? send(200, userOf(email)) : fail(403, "bad_jwt");
    }
    case "/auth/v1/signup":
      return send(200, { ...userOf(body.email), confirmation_sent_at: "2026-01-01T00:00:00Z" });
    case "/auth/v1/recover":
      return send(200, {});
    case "/auth/v1/logout":
      loggedOut.push(url.searchParams.get("scope") ?? "global");
      response.writeHead(204);
      return response.end();
    case "/auth/v1/verify": {
      const email = loginTokens.get(body.token_hash);
      loginTokens.delete(body.token_hash);
      return email ? send(200, session(email)) : fail(403, "otp_expired");
    }
    case "/functions/v1/account-open": {
      const email = emailFrom(request.headers.authorization);
      if (!email || email === "nohook@example.com") return fail(403, "forbidden");
      const token_hash = randomUUID();
      loginTokens.set(token_hash, email);
      return send(200, { token_hash });
    }
  }

  // The database, as the signed-in person.
  const email = emailFrom(request.headers.authorization);
  const boss = email === "boss@example.com";
  const raise = (message: string) => send(400, { code: "P0001", message });
  switch (url.pathname) {
    case "/test/patches":
      return send(200, tools.patches);
    case "/test/reset":
      team = newTeam();
      org = newOrg();
      staff = newStaff();
      tools = newTools();
      log = [];
      return send(200, {});
    case "/rest/v1/rpc/admin_me":
      return email === "noadmin@example.com" ? send(404, { code: "PGRST202", message: "Could not find the function" }) : send(200, staff[email ?? ""] ?? {});
    case "/rest/v1/rpc/cms_me":
      return send(200, { member: ["client@example.com", "editor@example.com"].includes(email ?? "") ? { role: "x" } : null });
    case "/rest/v1/rpc/bazaros_accept_invites":
      return send(200, 0);
    case "/rest/v1/rpc/console_overview":
      if (!boss) return send(404, { code: "PGRST202", message: "Could not find the function" });
      return send(200, {
        org: { name: "Test Traders", role: "owner" },
        apps: ["bazaros", "reachflow"],
        apps_off: [],
        people: [{ email: "boss@example.com", name: "Boss", org_role: "owner", apps: { bazaros: "owner", reachflow: "owner" } }],
      });
    case "/rest/v1/rpc/app_closed":
      return send(200, email === "closed@example.com" && body.p_app === "reachflow");
    case "/rest/v1/rpc/reachflow_is_admin":
      return send(200, Boolean(staff[email ?? ""]?.reachflow));
    case "/rest/v1/reachflow_services":
      return send(200, tools.services.filter((s) => s.is_active));
    case "/rest/v1/business_members":
      return send(200, boss ? [{ role: "owner", business: { id: SHOP, name: "Test Shop" } }] : []);
    case "/rest/v1/subscriptions":
      return send(200, boss ? [{ business_id: SHOP, plan: "growth", status: "active", trial_ends_at: null, current_period_end: "2099-01-01T00:00:00Z" }] : []);
    case "/rest/v1/reachflow_wallets":
      return send(200, boss ? [{ balance_bdt: "250.50" }] : []);
    case "/rest/v1/rpc/bazaros_team":
      return boss && body.p_business_id === SHOP ? send(200, team) : raise("not_authorized: team");
    case "/rest/v1/rpc/bazaros_invite_member":
      if (team.some((m) => m.email === body.p_email)) return raise("already_member: email");
      team.push({ id: randomUUID(), email: body.p_email, role: body.p_role, pending: true, is_self: false });
      return send(200, null);
    case "/rest/v1/rpc/bazaros_set_member_role":
      team = team.map((m) => (m.id === body.p_id ? { ...m, role: body.p_role } : m));
      return send(200, null);
    case "/rest/v1/rpc/bazaros_remove_member":
      team = team.filter((m) => m.id !== body.p_id);
      return send(200, null);
  }

  // The products' admin functions check their own admin lists.
  const path = url.pathname.replace(/^\/(rest\/v1\/rpc|functions\/v1)\//, "");
  const admin = staff[email ?? ""] ?? {};
  if (path === "reachflow-admin" || path === "reachflow-sync-status" || path === "reachflow_admin_users") {
    const refuse = (status: number, code: string, message: string) => send(status, { error: { code, message } });
    if (!admin.reachflow) return refuse(403, "forbidden", "Admins only.");
    if (path === "reachflow_admin_users") {
      return send(200, [{ id: CASHIER, email: "cashier@example.com", full_name: "Cashier", is_admin: false, balance_bdt: tools.wallet, order_count: 3, spent_bdt: 90, total_count: 1 }]);
    }
    if (path === "reachflow-sync-status") return send(200, { checked: 4, updated: 1, refunds: 0, refunded_bdt: 0, errors: 0 });
    switch (body.action) {
      case "overview":
        return send(200, { settings: tools.settings, services: tools.services, balance: { balance_usd: 12.5, threshold_usd: tools.settings.low_balance_usd, low_balance: 12.5 < tools.settings.low_balance_usd } });
      case "update-settings":
        for (const [key, value] of Object.entries(body.settings)) Object.assign(tools.settings, { [key]: key === "margin_policy" ? value : Number(value) });
        return send(200, { settings: tools.settings });
      case "update-service":
        tools.patches.push(body.patch);
        tools.services = tools.services.map((s) => (s.id === body.id ? { ...s, ...body.patch, sell_rate_bdt: Number(body.patch.sell_rate_bdt ?? s.sell_rate_bdt) } : s));
        return send(200, {});
      case "credit-wallet":
        if (body.email !== "cashier@example.com") return refuse(404, "not_found", "No account with that email.");
        tools.wallet += body.amount_bdt;
        return send(200, { credited_bdt: body.amount_bdt, reference: "x" });
      default:
        return refuse(400, "bad_request", "Unknown action.");
    }
  }
  if (path === "get_billing_plans") {
    return send(200, [["free", 0, 0], ["starter", 499, 4990], ["growth", 999, 9990], ["pro", 1999, 19990]].map(([plan, monthly_price, yearly_price]) => ({ plan, monthly_price, yearly_price })));
  }
  if (path.startsWith("bazaros_admin_")) {
    if (!admin.bazaros) return send(403, { code: "42501", message: "not_authorized: platform admins only" });
    const shop = { id: SHOP, name: "Test Shop", phone: "01700000000", owner_email: "boss@example.com", created_at: "2026-01-01T00:00:00Z", ...tools.sub, state: tools.sub.status };
    switch (path) {
      case "bazaros_admin_overview":
        return send(200, { businesses: 1, new_this_month: 0, trialing: 1, active: 0, expired: 0, ending_soon: 0, revenue_this_month: 0, revenue_total: 0, payments_this_month: 0 });
      case "bazaros_admin_businesses":
        return send(200, body.p_state && body.p_state !== shop.state ? [] : [{ ...shop, total_count: 1 }]);
      case "bazaros_admin_payments":
        return send(200, tools.payments.map((p) => ({ ...p, business_id: SHOP, business_name: "Test Shop", total_count: tools.payments.length })));
      case "bazaros_admin_business":
        if (body.p_business_id !== SHOP) return raise("not_found: business");
        return send(200, { ...shop, address: null, last_activity_at: null, usage: { sales: 5, invoices: 0, products: 9, contacts: 2 }, payments: tools.payments, changes: tools.changes,
          members: [{ email: "boss@example.com", name: "Boss", role: "owner", is_active: true }] });
      case "bazaros_admin_record_payment":
        if (tools.payments.some((p) => p.provider_trx_id === body.p_reference && p.id !== body.p_client_ref)) return raise("invalid_input: this reference is already used by another payment");
        tools.payments.unshift({ id: body.p_client_ref, created_at: "2026-12-23T10:00:00Z", plan: body.p_plan, period: body.p_period, provider: "manual", amount: Number(body.p_amount), status: "paid", provider_trx_id: body.p_reference });
        tools.sub = { plan: body.p_plan, status: "active", ends_at: "2099-02-01T00:00:00Z" };
        return send(200, {});
      case "bazaros_admin_set_subscription":
        tools.sub = { plan: body.p_plan, status: body.p_status, ends_at: body.p_until && `${body.p_until}T17:59:59Z` };
        tools.changes.unshift({ id: tools.changes.length, created_at: "2026-12-23T10:00:00Z", action: "subscription.admin_changed", new_data: tools.sub, reason: body.p_reason, actor_email: email });
        return send(200, null);
    }
  }
  if (path.startsWith("postpilot_admin_")) {
    if (!admin.postpilot) return send(403, { code: "42501", message: "not_authorized: Post Pilot admins only" });
    if (path === "postpilot_admin_set_token_limit") tools.account.token_limit = body.p_limit;
    if (path === "postpilot_admin_set_suspended") tools.account.suspended = body.p_on;
    if (path !== "postpilot_admin_accounts") return send(200, null);
    const rows = body.p_filter === "suspended" && !tools.account.suspended ? [] : [tools.account];
    return send(200, { accounts: 1, suspended: Number(tools.account.suspended), pages: 2, broken_pages: 1, tokens: 1200, total: rows.length, rows });
  }

  if (!url.pathname.startsWith("/rest/v1/rpc/admin_")) return send(404, {});
  if (staff[email ?? ""]?.cms !== "super_admin") return send(403, { code: "42501", message: "not_authorized: super admins only" });
  const write = (action: string, target: string) =>
    log.unshift({ key: `admin${log.length}`, at: "2026-12-23T10:00:00.123456+00:00", source: "admin", action, actor: email, target_type: "x", target });
  switch (url.pathname.slice("/rest/v1/rpc/".length)) {
    case "admin_overview":
      return send(200, { users: 1234, new_users: 3, organizations: 1, staff: 2, apps: { bazaros: 1, reachflow: 1 }, plans: { growth: 1 }, sync_error: null });
    case "admin_organizations": {
      const rows = org.name.toLowerCase().includes(body.p_search.toLowerCase()) ? [org] : [];
      return send(200, { total: rows.length, rows });
    }
    case "admin_organization":
      if (body.p_id !== ORG) return send(200, null);
      return send(200, {
        ...org,
        shops: [{ id: SHOP, name: "Test Shop", plan: "growth", status: "active", trial_ends_at: null, current_period_end: "2099-01-01T00:00:00Z" }],
        people: [{ id: CASHIER, email: "cashier@example.com", name: "Cashier", org_role: "member", apps: { bazaros: "cashier" } }],
      });
    case "admin_set_entitlement":
      org.apps[body.p_app] = body.p_active;
      write(body.p_active ? "app.enable" : "app.disable", `${org.name} · ${body.p_app}`);
      return send(200, null);
    case "admin_users": {
      const row = { id: CASHIER, email: "cashier@example.com", name: "Cashier", created_at: "2026-01-01T00:00:00Z", last_sign_in_at: null, staff: staff["cashier@example.com"] ?? {}, orgs: [{ id: ORG, name: org.name, role: "member" }] };
      const rows = !body.p_staff || staff["cashier@example.com"] ? [row] : [];
      return send(200, { total: rows.length, rows });
    }
    case "admin_set_staff":
      if (body.p_on) staff["cashier@example.com"] = { [body.p_module]: "admin" };
      else delete staff["cashier@example.com"];
      write(body.p_on ? "staff.grant" : "staff.revoke", `cashier@example.com · ${body.p_module}`);
      return send(200, null);
    case "admin_audit":
      return send(200, body.p_source && body.p_source !== "admin" ? [] : log);
    default:
      return send(404, {});
  }
}).listen(Number(process.argv[2]));
