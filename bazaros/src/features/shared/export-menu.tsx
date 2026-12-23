"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { sheetDateTime } from "@/lib/dates";
import { download, toCsv, toXlsx, type Cell } from "@/lib/export";

/** CSV + Excel download of what the table shows. Money goes out as plain numbers so Excel can sum it. */
export function ExportMenu({ filename, headers, rows }: { filename: string; headers: string[]; rows: Cell[][] }) {
  const { t } = useI18n();
  const stamp = sheetDateTime(new Date().toISOString()).slice(0, 10);
  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1" role="group" aria-label={t.ui.export}>
      <span className="hidden items-center gap-1.5 px-2 text-sm text-slate-400 sm:inline-flex">
        <Download aria-hidden className="size-4" />
        {t.ui.export}
      </span>
      <Button type="button" size="sm" variant="ghost" onClick={() => download(`${filename}-${stamp}.csv`, toCsv(headers, rows), "text/csv;charset=utf-8")}>
        {t.ui.csv}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        onClick={() => download(`${filename}-${stamp}.xlsx`, toXlsx(filename, headers, rows), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")}
      >
        {t.ui.excel}
      </Button>
    </div>
  );
}
