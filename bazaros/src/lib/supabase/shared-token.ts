"use client";

import { withBasePath } from "@/lib/config";

let current: Promise<{ access_token: string; expires_at: number } | null> | null = null;

async function load() {
  // The console's address, outside the base path.
  const response = await fetch("/auth/token", { cache: "no-store" });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Could not check the login (${response.status})`);
  return response.json();
}

/**
 * The shared login's access token for calls straight to Supabase, kept in memory only and renewed when it has less
 * than a minute left. The same as accessToken() in the website's assets/js/session.js. Throws while offline, as a
 * failed request does, so the POS keeps its sales and tries again.
 */
export async function sharedAccessToken(): Promise<string> {
  const asked = current;
  const known = await asked?.catch(() => null);
  const good = known && known.expires_at * 1000 > Date.now() + 60_000;
  // Calls made at the same moment share one request.
  if (!good && current === asked) current = load();
  const token = (await current)?.access_token;
  // Without this, the call would go out as an anonymous visitor and the POS would see an empty shop.
  if (!token) throw new Error(`Signed out: open ${withBasePath("/app")} and log in again`);
  return token;
}
