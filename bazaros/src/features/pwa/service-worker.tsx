"use client";

import { useEffect } from "react";
import { BASE_PATH, withBasePath } from "@/lib/config";

const POS_PATH = withBasePath("/app/pos");

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration(`${BASE_PATH}/`);
}

/**
 * Registers /saas/bazaros/sw.js (scope /saas/bazaros/) in production builds, then hands it the
 * assets this page already loaded and, on the POS, asks it to keep the POS page for offline starts.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    (async () => {
      try {
        await navigator.serviceWorker.register(withBasePath("/sw.js"), { scope: `${BASE_PATH}/` });
        const ready = await navigator.serviceWorker.ready;
        if (cancelled || !ready.active) return;
        const urls = performance
          .getEntriesByType("resource")
          .map((e) => e.name)
          .filter((u) => u.includes(`${BASE_PATH}/_next/static/`));
        ready.active.postMessage({ type: "warm", urls });
        if (location.pathname === POS_PATH) ready.active.postMessage({ type: "cache-page", url: POS_PATH });
      } catch {
        // No service worker (private mode, old browser): the app still works online.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return null;
}

/** On the login page: forget any cached POS page (signed out, or a different person at the counter). */
export function ClearOfflinePages() {
  useEffect(() => {
    registration()
      .then((reg) => reg?.active?.postMessage({ type: "clear-pages" }))
      .catch(() => undefined);
  }, []);
  return null;
}
