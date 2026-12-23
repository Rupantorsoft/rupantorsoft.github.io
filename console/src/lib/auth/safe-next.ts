/** Where people land after logging in when they weren't on their way anywhere. */
export const HOME = "/app";

/** A ?next= target on this site, or HOME. Never another site, and never back into the login pages. */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.length > 500) return HOME;
  let url: URL;
  try {
    url = new URL(raw, "https://site.invalid");
  } catch {
    return HOME;
  }
  if (url.origin !== "https://site.invalid") return HOME;
  if (/^\/auth\/(login|signup|forgot|callback|logout|token)(\/|$)/.test(url.pathname)) return HOME;
  // A path such as "/.//evil.com" parses to "//evil.com", which a browser reads as another site.
  if (url.pathname.startsWith("//")) return HOME;
  return url.pathname + url.search + url.hash;
}

/** Whether this app serves the path. The website and the products serve the rest of rupantorsoft.com. */
export function isOurs(path: string): boolean {
  return /^\/(app|auth|admin)([/?#]|$)/.test(path) && !/^\/admin\/cms([/?#]|$)/.test(path);
}
