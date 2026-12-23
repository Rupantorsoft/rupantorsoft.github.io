/**
 * Stand-in for the parts of Supabase the console uses, for tests only. Tokens carry the claims that
 * iam.access_token_hook adds, except for nohook@example.com, whose token is what a failing hook gives.
 * boss@example.com owns a shop where cashier@example.com works; for other people console_overview fails.
 */
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PASSWORD = "correct-horse";
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const refreshTokens = new Map<string, string>();
const loggedOut: string[] = [];
/** Seconds a new token lives. Tests lower it to force a renewal. */
let life = 3600;

const SHOP = "00000000-0000-4000-8000-000000000001";
const newTeam = () => [
  { id: "00000000-0000-4000-8000-0000000000a1", email: "boss@example.com", role: "owner", pending: false, is_self: true },
  { id: "00000000-0000-4000-8000-0000000000a2", email: "cashier@example.com", role: "cashier", pending: false, is_self: false },
];
let team = newTeam();
/** Single-use, as account-open's tokens are. */
const loginTokens = new Map<string, string>();

const userOf = (email: string) => ({ id: `id-${email}`, aud: "authenticated", role: "authenticated", email, app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" });

function session(email: string) {
  const now = Math.floor(Date.now() / 1000);
  const hook = email === "nohook@example.com" ? {} : { org_id: "org-1", global_role: "super_admin", app_entitlements: { bazaros: "owner", reachflow: "owner" } };
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: `id-${email}`, email, role: "authenticated", iat: now, exp: now + life, jti: randomUUID(), ...hook })}`;
  const access_token = `${body}.${createHmac("sha256", "test").update(body).digest("base64url")}`;
  const refresh_token = randomUUID();
  refreshTokens.set(refresh_token, email);
  return { access_token, refresh_token, token_type: "bearer", expires_in: life, expires_at: now + life, user: userOf(email) };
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
    case "/test/logouts":
      return send(200, loggedOut);
    case "/auth/v1/token": {
      const grant = url.searchParams.get("grant_type");
      if (grant === "password") return body.password === PASSWORD ? send(200, session(body.email)) : fail(400, "invalid_credentials");
      if (grant === "pkce") return body.auth_code === "good-code" && body.code_verifier ? send(200, session("google@example.com")) : fail(400, "bad_code");
      const email = refreshTokens.get(body.refresh_token);
      return email ? send(200, session(email)) : fail(400, "refresh_token_not_found");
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
    case "/test/reset":
      team = newTeam();
      return send(200, {});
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
    default:
      return send(404, {});
  }
}).listen(Number(process.argv[2]));
