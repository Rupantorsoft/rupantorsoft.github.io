import { AUTH_COOKIE_OPTIONS } from "@/lib/config";

/**
 * Which login BazarOS uses. The shared one is the console's (../console, served at /auth): one HttpOnly cookie
 * for the whole of rupantorsoft.com, which page scripts can't read. NEXT_PUBLIC_SHARED_SESSION=off (and a new
 * deployment) goes back to BazarOS's own login pages; local development uses that too, without the console.
 */
export const SHARED_SESSION = process.env.NEXT_PUBLIC_SHARED_SESSION !== "off";

/** The same cookie as SESSION_COOKIE in console/src/lib/config.ts. Keep the two in step. */
export const SHARED_COOKIE_OPTIONS = {
  name: "rs-session",
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  ...(process.env.SESSION_COOKIE_DOMAIN ? { domain: process.env.SESSION_COOKIE_DOMAIN } : {}),
} as const;

/** Until then, a counter that is still signed in with BazarOS's own cookie stays signed in. */
export const OWN_SESSIONS_END = Date.UTC(2027, 1, 1);

interface Cookie {
  name: string;
  value?: string;
}

/** Whether the cookie holds a session: "name", or its parts "name.0", "name.1" when it is long. */
const holds = (session: string, { name, value }: Cookie) =>
  value !== "" && name.startsWith(session) && /^(\.\d+)?$/.test(name.slice(session.length));

/** BazarOS's own session cookies among these. */
export function ownSessionCookies(cookies: readonly Cookie[]): string[] {
  return cookies.filter((c) => holds(AUTH_COOKIE_OPTIONS.name, c)).map((c) => c.name);
}

/** True while this browser is signed in with BazarOS's own cookie and not with the shared one. */
export function usesOwnSession(cookies: readonly Cookie[], now = Date.now()): boolean {
  if (!SHARED_SESSION) return true;
  if (cookies.some((c) => holds(SHARED_COOKIE_OPTIONS.name, c))) return false;
  return now < OWN_SESSIONS_END && ownSessionCookies(cookies).length > 0;
}

export function sessionCookieOptions(cookies: readonly Cookie[]) {
  return usesOwnSession(cookies) ? AUTH_COOKIE_OPTIONS : SHARED_COOKIE_OPTIONS;
}
