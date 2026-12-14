/**
 * Sanitises a post-login `next` target so it can only point inside BazarOS (no open redirects).
 * Returns an app-relative path WITHOUT the base path (Next.js redirect() and <Link> add it).
 */
export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  if (!next) return fallback;
  let path = next.trim();
  // Accept values that already carry the base path, e.g. from request.nextUrl.href.
  if (path.startsWith("/saas/bazaros/")) path = path.slice("/saas/bazaros".length);
  else if (path === "/saas/bazaros") path = "/";
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\") || /[\u0000-\u001f]/.test(path)) {
    return fallback;
  }
  try {
    // A relative path resolved against a dummy origin must stay on that origin.
    const url = new URL(path, "https://bazaros.invalid");
    if (url.origin !== "https://bazaros.invalid") return fallback;
    const clean = `${url.pathname}${url.search}`;
    // Never bounce back into the auth screens.
    if (/^\/(login|signup|auth)(\/|$|\?)/.test(clean)) return fallback;
    return clean;
  } catch {
    return fallback;
  }
}
