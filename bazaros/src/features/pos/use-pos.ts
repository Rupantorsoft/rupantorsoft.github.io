"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { downloadCatalog } from "./catalog";
import type { PosDb } from "./db";
import { syncOutbox } from "./outbox";
import type { PaperWidth } from "./receipt";
import { supabaseSyncApi } from "./sync-api";
import type { PosContext } from "./types";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

/** The browser's connection status, live. */
export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

const PRINTER_KEY = "bazaros-printer";
export interface PrinterSettings {
  paper: PaperWidth;
  auto: boolean;
}

/** Per-device printer settings (each counter can have a different printer). */
export function usePrinterSettings(): [PrinterSettings, (s: PrinterSettings) => void] {
  // The POS renders in the browser only (see pos-loader.tsx), so localStorage is available here.
  const [settings, setSettings] = useState<PrinterSettings>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PRINTER_KEY) ?? "null") as Partial<PrinterSettings> | null;
      return { paper: saved?.paper === 58 ? 58 : 80, auto: Boolean(saved?.auto) };
    } catch {
      return { paper: 80, auto: false };
    }
  });
  const save = useCallback((s: PrinterSettings) => {
    setSettings(s);
    localStorage.setItem(PRINTER_KEY, JSON.stringify(s));
  }, []);
  return [settings, save];
}

const SYNC_EVERY_MS = 30_000;
const CATALOG_EVERY_MS = 5 * 60_000;

/**
 * Keeps the device and the server in step: pushes the outbox (now, when back online, every 30s and
 * when the tab becomes visible) and refreshes the catalog (on open and every 5 minutes while online).
 */
export function useSyncEngine(db: PosDb, ctx: PosContext, online: boolean) {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const api = useMemo(() => supabaseSyncApi(supabase), [supabase]);
  const [catalogState, setCatalogState] = useState<{ loading: boolean; error: string | null }>(() => ({ loading: navigator.onLine, error: null }));

  const [planEnded, setPlanEnded] = useState(false);

  // No "syncing" flag here: the outbox marks rows "syncing" while a request is in flight, and the UI
  // reads that live from IndexedDB.
  const sync = useCallback((): Promise<void> => {
    if (!navigator.onLine) return Promise.resolve();
    return syncOutbox(db, ctx.businessId, api).then((r) => setPlanEnded(r.planEnded));
  }, [db, ctx.businessId, api]);

  /** Downloads the catalog. State changes only in the request's callbacks, so effects may call it. */
  const refreshCatalog = useCallback((): Promise<void> => {
    if (!navigator.onLine) return Promise.resolve();
    return downloadCatalog(supabase, db, ctx).then(
      () => setCatalogState({ loading: false, error: null }),
      (e: unknown) => setCatalogState({ loading: false, error: e instanceof Error ? e.message : String(e) }),
    );
  }, [supabase, db, ctx]);

  useEffect(() => {
    void refreshCatalog().then(sync);
    const syncTimer = setInterval(() => void sync(), SYNC_EVERY_MS);
    const catalogTimer = setInterval(() => void refreshCatalog(), CATALOG_EVERY_MS);
    const onVisible = () => document.visibilityState === "visible" && void sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(syncTimer);
      clearInterval(catalogTimer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshCatalog, sync]);

  // Back online: push right away.
  useEffect(() => {
    if (online) void sync();
  }, [online, sync]);

  return { sync, planEnded, refreshCatalog, catalogLoading: catalogState.loading, catalogError: catalogState.error };
}
