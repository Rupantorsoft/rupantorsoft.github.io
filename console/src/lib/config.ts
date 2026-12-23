import "server-only";

// Public values, the same as in the website's own scripts (assets/js/account/core.js). The variables
// replace them in local development and tests. Never put a secret or service_role key here.
const SUPABASE_URL = "https://byekvckxvsqsxpsiefzl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e";
const DEFAULT_SITE = process.env.NODE_ENV === "production" ? "https://rupantorsoft.com" : "http://localhost:3000";

/** Public origin, such as https://rupantorsoft.com. Behind the rewrite the request's own host is Vercel's. */
export function siteOrigin(): string {
  return new URL(process.env.SITE_URL || DEFAULT_SITE).origin;
}

export function publicUrl(path: string): URL {
  return new URL(path, siteOrigin());
}

/** Where Supabase sends people back to after an email link or Google. */
export function callbackUrl(next: string): string {
  const url = publicUrl("/auth/callback");
  url.searchParams.set("next", next);
  return url.toString();
}

export function supabaseEnv(): { url: string; anonKey: string } {
  return { url: process.env.SUPABASE_URL || SUPABASE_URL, anonKey: process.env.SUPABASE_ANON_KEY || SUPABASE_PUBLISHABLE_KEY };
}

/**
 * The one session cookie of rupantorsoft.com. Page scripts can't read it; they ask /auth/token for a
 * short-lived access token instead. Never name it "sb-…": Post Pilot's logout clears every sb- cookie.
 */
export const SESSION_COOKIE = {
  name: "rs-session",
  path: "/",
  httpOnly: true,
  sameSite: "lax",
  secure: siteOrigin().startsWith("https://"),
  ...(process.env.SESSION_COOKIE_DOMAIN ? { domain: process.env.SESSION_COOKIE_DOMAIN } : {}),
} as const;
