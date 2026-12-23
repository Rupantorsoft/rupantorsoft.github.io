/**
 * Stand-in for the parts of Supabase Auth the console uses, for tests only. Tokens carry the claims that
 * iam.access_token_hook adds, except for nohook@example.com, whose token is what a failing hook gives.
 */
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PASSWORD = "correct-horse";
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
const refreshTokens = new Map<string, string>();
const loggedOut: string[] = [];
/** Seconds a new token lives. Tests lower it to force a renewal. */
let life = 3600;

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
    default:
      return send(404, {});
  }
}).listen(Number(process.argv[2]));
