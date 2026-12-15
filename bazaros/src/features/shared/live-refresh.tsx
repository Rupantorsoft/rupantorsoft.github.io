"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/client";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

/**
 * Re-renders the page (server data) when money moves in this business: Supabase Realtime on cash_ledger
 * and register_sessions. Realtime applies RLS, so only this business's rows ever arrive.
 */
export function LiveRefresh({ businessId, tables = ["cash_ledger"] }: { businessId: string; tables?: ("cash_ledger" | "register_sessions")[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = tables.join(",");

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    // Join with the USER's token. The session is read from the cookie asynchronously; a channel that joins
    // before that uses the anon key, and RLS then silently filters out every row.
    void supabase.auth.getSession().then(async ({ data }) => {
      if (cancelled || !data.session) return;
      await supabase.realtime.setAuth(data.session.access_token);
      if (cancelled) return;
      channel = supabase.channel(`live:${businessId}:${key}`);
      for (const table of key.split(",")) {
        channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `business_id=eq.${businessId}` }, () => {
          // Several rows land together (a sale writes 2–3 ledger rows): refresh once.
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => router.refresh(), 400);
        });
      }
      channel.subscribe((status) => setLive(status === "SUBSCRIBED"));
    });
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [businessId, key, router]);

  return (
    <span
      className={cn("pill-live", !live && "bg-white/5 text-slate-400 ring-white/10 before:animate-none before:bg-slate-500")}
      data-testid="live-indicator"
      data-live={live}
    >
      {t.cashflow.live}
    </span>
  );
}
