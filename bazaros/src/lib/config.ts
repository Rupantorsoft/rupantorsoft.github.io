import { BASE_PATH } from "./base-path";

export { BASE_PATH };

/**
 * Prefixes the base path for the places Next.js does NOT do it automatically:
 * raw fetch() calls to our own Route Handlers, <img src>, next/image src, service-worker
 * registration and cookie paths. <Link href> and router.push() are prefixed by Next.js:
 * never pass withBasePath() output to them.
 */
export function withBasePath(path: string): string {
  if (!path.startsWith("/")) throw new Error(`withBasePath expects an absolute path, got "${path}"`);
  if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return path === "/" ? BASE_PATH : `${BASE_PATH}${path}`;
}

/** Canonical public URL of the app, base path included, without a trailing slash. */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? `http://localhost:3000${BASE_PATH}`;
  const url = raw.replace(/\/+$/, "");
  if (!url.endsWith(BASE_PATH)) {
    throw new Error(`NEXT_PUBLIC_SITE_URL must end with ${BASE_PATH} (got "${raw}")`);
  }
  return url;
}

/** Supabase Auth redirect target (email confirmation, magic link, OAuth). */
export function authCallbackUrl(next?: string): string {
  const url = `${siteUrl()}/auth/callback`;
  return next ? `${url}?next=${encodeURIComponent(next)}` : url;
}

/** Public Supabase settings. Throws a readable error instead of failing deep inside supabase-js. */
export function supabasePublicEnv(): { url: string; anonKey: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (see .env.example)",
    );
  }
  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Auth cookies are scoped to the base path and get their own name, so they never collide with
 * (or leak to) the other apps on rupantorsoft.com (Post Pilot, ReachFlow, …).
 */
export const AUTH_COOKIE_OPTIONS = {
  name: "sb-bazaros-auth",
  path: BASE_PATH,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

/**
 * Public origin for absolute redirects from Route Handlers and the proxy. Behind the rupantorsoft.com
 * reverse proxy the request's own host can be the BazarOS deployment's internal host, so prefer
 * NEXT_PUBLIC_SITE_URL's origin and fall back to the request origin (local dev without the variable).
 */
export function publicOrigin(requestOrigin: string): string {
  return process.env.NEXT_PUBLIC_SITE_URL ? new URL(siteUrl()).origin : requestOrigin;
}

/** Absolute public URL for an in-app path (base path added): use in Route Handler redirects. */
export function publicAppUrl(path: string, requestOrigin: string): URL {
  return new URL(withBasePath(path), publicOrigin(requestOrigin));
}
