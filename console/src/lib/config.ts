import "server-only";

/** Public origin, such as https://rupantorsoft.com. Behind the rewrite the request's own host is Vercel's. */
export function siteOrigin(): string {
  return new URL(process.env.SITE_URL ?? "http://localhost:3000").origin;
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
  const url = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Set SUPABASE_URL and SUPABASE_ANON_KEY (see .env.example)");
  return { url, anonKey };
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
