"use client";

import { CloudOff, Loader2, Printer, RefreshCw, TriangleAlert, Wifi } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n/client";
import { formatTime } from "@/i18n/date";
import { fill, localDigits } from "@/i18n/format";
import { formatBDT } from "@/lib/money";
import { cn } from "@/lib/utils";
import { rpcErrorMessage } from "@/lib/rpc-error";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { OutboxEntry } from "./db";
import { isSignedOut } from "./outbox";
import type { ReceiptData } from "./receipt-data";

/** Why a bill hasn't reached the server, in the user's language (the stored error is technical English). */
export function syncErrorMessage(t: Dictionary, message: string): string {
  if (isSignedOut({ message })) return t.pos.sync.signedOut;
  if (/failed to fetch|networkerror|load failed/i.test(message)) return t.pos.sync.noConnection;
  return rpcErrorMessage(t, { message });
}

/** The always-visible sync indicator in the POS toolbar. */
export function SyncBadge({
  online,
  syncing,
  pending,
  failed,
  onClick,
}: {
  online: boolean;
  syncing: boolean;
  pending: number;
  failed: number;
  onClick: () => void;
}) {
  const { t, lang } = useI18n();
  const n = (x: number) => localDigits(x, lang);
  const label = failed > 0
    ? fill(t.pos.sync.failed, { count: n(failed) })
    : pending > 0
      ? fill(t.pos.sync.pending, { count: n(pending) })
      : syncing
        ? t.pos.sync.syncing
        : t.pos.sync.allSynced;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="sync-badge"
      data-pending={pending}
      data-failed={failed}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition",
        failed > 0
          ? "border-rose-400/40 bg-rose-400/10 text-rose-200"
          : !online
            ? "border-amber-400/40 bg-amber-400/10 text-amber-100"
            : pending > 0 || syncing
              ? "border-brand-400/40 bg-brand-400/10 text-brand-100"
              : "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
      )}
    >
      {syncing ? <Loader2 aria-hidden className="size-4 animate-spin" /> : online ? <Wifi aria-hidden className="size-4" /> : <CloudOff aria-hidden className="size-4" />}
      <span className="hidden sm:inline">{online ? t.pos.sync.online : t.pos.sync.offline} ·</span>
      <span>{label}</span>
    </button>
  );
}

export function SyncPanel({
  open,
  onOpenChange,
  online,
  syncing,
  entries,
  catalogAt,
  onRetry,
  onRefreshCatalog,
  onReprint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  online: boolean;
  syncing: boolean;
  entries: readonly OutboxEntry[];
  catalogAt: number | null;
  onRetry: () => void;
  onRefreshCatalog: () => void;
  onReprint: (receipt: ReceiptData) => void;
}) {
  const { t, lang } = useI18n();
  const statusVariant = { pending: "warning", syncing: "default", synced: "success", failed: "danger" } as const;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogTitle>{t.pos.sync.title}</DialogTitle>
        <DialogDescription>
          {catalogAt ? fill(t.pos.sync.catalogAt, { time: formatTime(catalogAt, lang) }) : null}
        </DialogDescription>

        {!online ? (
          <p className="mt-4 rounded-xl bg-amber-400/10 px-4 py-3 text-sm text-amber-100 ring-1 ring-inset ring-amber-400/25">{t.pos.sync.offlineNote}</p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={onRetry} disabled={!online || syncing}>
            {syncing ? <Loader2 aria-hidden className="animate-spin" /> : <RefreshCw aria-hidden />}
            {t.pos.sync.retry}
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={onRefreshCatalog} disabled={!online}>
            {t.pos.sync.refresh}
          </Button>
        </div>

        <h3 className="mt-6 text-sm font-semibold text-slate-400">{t.pos.sync.recent}</h3>
        {entries.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">{t.pos.sync.none}</p>
        ) : (
          <ul className="mt-3 divide-y divide-white/5 rounded-xl border border-white/[0.07]">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
                <span className="font-semibold text-white">
                  {e.kind === "sale" ? e.receiptNo : `${t.pos.sync.customer}: ${String(e.args.name ?? "")}`}
                </span>
                <span className="text-slate-500">{formatTime(e.createdAt, lang)}</span>
                {e.total !== undefined ? <span className="tabular-nums text-slate-300">{formatBDT(e.total, { lang })}</span> : null}
                <Badge variant={statusVariant[e.status]} className="ml-auto">{t.pos.sync.statuses[e.status]}</Badge>
                {e.receipt ? (
                  <Button type="button" size="sm" variant="ghost" onClick={() => e.receipt && onReprint(e.receipt)} aria-label={`${t.pos.sync.reprint} ${e.receiptNo ?? ""}`}>
                    <Printer aria-hidden />
                  </Button>
                ) : null}
                {e.lastError && e.status !== "synced" ? (
                  <p className="flex w-full items-start gap-1.5 text-xs text-rose-300">
                    <TriangleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    {syncErrorMessage(t, e.lastError)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
