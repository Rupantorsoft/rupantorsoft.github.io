/*
 * BazarOS service worker. Served at /saas/bazaros/sw.js, so its scope is /saas/bazaros/ and it never
 * touches the other Rupantorsoft apps on the same origin.
 *
 *  - /_next/static/** (content-hashed, immutable): cache-first.
 *  - Page navigations: network-first. The Counter POS (/app/pos) and the offline page are kept, so the
 *    POS can START with no internet (cold start), not only keep running after the connection drops.
 *  - Never cached: /api/**, /auth/**, other origins (Supabase), non-GET requests, redirects/errors.
 *  - Signing out (the app posts "clear-pages") drops the cached POS page, so the next person on a shared
 *    counter PC can't open the previous user's page offline.
 *
 * Bump VERSION when this file's caching rules change.
 */
const VERSION = "v2";
const BASE = "/saas/bazaros";
const STATIC_CACHE = `bazaros-static-${VERSION}`;
const PAGE_CACHE = `bazaros-pages-${VERSION}`;
const OFFLINE_URL = `${BASE}/offline`;
const POS_URL = `${BASE}/app/pos`;
const PRECACHE = [OFFLINE_URL, `${BASE}/icons/icon-192.png`, `${BASE}/icons/bazaros.svg`, `${BASE}/manifest.webmanifest`];
const MAX_STATIC = 400;
const NETWORK_TIMEOUT_MS = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC_CACHE);
      // Individually, so one missing file doesn't abort the install.
      await Promise.all(
        PRECACHE.map((url) =>
          fetch(url, { cache: "reload", credentials: "same-origin" })
            .then((res) => (res.ok ? cache.put(url, res) : undefined))
            .catch(() => undefined),
        ),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([STATIC_CACHE, PAGE_CACHE]);
      for (const key of await caches.keys()) {
        if (key.startsWith("bazaros-") && !keep.has(key)) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

function inScope(url) {
  return url.origin === self.location.origin && (url.pathname === BASE || url.pathname.startsWith(`${BASE}/`));
}
function isStatic(url) {
  return url.pathname.startsWith(`${BASE}/_next/static/`) || url.pathname.startsWith(`${BASE}/icons/`) || url.pathname.startsWith(`${BASE}/brand/`);
}
function neverCache(url) {
  return url.pathname.startsWith(`${BASE}/api/`) || url.pathname.startsWith(`${BASE}/auth/`) || url.pathname === `${BASE}/sw.js`;
}
/** Pages worth keeping for offline: the POS (the installed app's start URL). */
function cacheablePage(url) {
  return url.pathname === POS_URL;
}
function cacheable(res) {
  return res && res.ok && res.type === "basic" && !res.redirected;
}

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (cacheable(res)) {
    await cache.put(request, res.clone());
    trim(STATIC_CACHE, MAX_STATIC);
  }
  return res;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

async function networkFirstPage(event, url) {
  const pages = await caches.open(PAGE_CACHE);
  const key = `${url.origin}${url.pathname}`; // one copy per page, whatever the query string
  try {
    const network = fetch(event.request);
    let res;
    try {
      res = await withTimeout(network, NETWORK_TIMEOUT_MS);
    } catch (e) {
      // A slow connection is not an offline one: with no saved copy to show, keep waiting for the page.
      if (await pages.match(key)) throw e;
      res = await network;
    }
    if (cacheablePage(url) && cacheable(res)) await pages.put(key, res.clone());
    // Bounced to the login page (signed out / session expired) or the locked page (plan ended): forget the
    // cached POS page. Unsent sales are in IndexedDB and stay there.
    if (res.redirected && [`${BASE}/login`, `${BASE}/app/locked`].includes(new URL(res.url).pathname)) await pages.delete(POS_URL);
    return res;
  } catch {
    const cached = await pages.match(key);
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL);
    return offline || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!inScope(url) || neverCache(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstPage(event, url));
    return;
  }
  if (isStatic(url)) {
    event.respondWith(cacheFirst(request));
  }
  // Everything else (RSC payloads, the manifest, images): straight to the network.
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (event.origin && event.origin !== self.location.origin) return;
  if (data.type === "clear-pages") {
    event.waitUntil(caches.delete(PAGE_CACHE));
  } else if (data.type === "warm" && Array.isArray(data.urls)) {
    // The page lists the JS/CSS/fonts it loaded before this worker controlled it; keep them for offline.
    event.waitUntil(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        for (const raw of data.urls.slice(0, 200)) {
          let u;
          try { u = new URL(raw, self.location.origin); } catch { continue; }
          if (!inScope(u) || !isStatic(u) || (await cache.match(u.href))) continue;
          try {
            const res = await fetch(u.href, { credentials: "same-origin" });
            if (cacheable(res)) await cache.put(u.href, res);
          } catch { /* offline: try again next time */ }
        }
      })(),
    );
  } else if (data.type === "cache-page" && typeof data.url === "string") {
    // The POS asks to keep itself for offline right after the worker is installed.
    event.waitUntil(
      (async () => {
        let u;
        try { u = new URL(data.url, self.location.origin); } catch { return; }
        if (!inScope(u) || !cacheablePage(u)) return;
        try {
          const res = await fetch(u.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
          if (cacheable(res)) await (await caches.open(PAGE_CACHE)).put(`${u.origin}${u.pathname}`, res);
        } catch { /* offline */ }
      })(),
    );
  }
});
