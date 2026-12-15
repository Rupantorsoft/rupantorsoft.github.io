"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { Table as TableIcon, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyRow, Table, Td, Th } from "@/features/shared/page-header";
import { useI18n } from "@/i18n/client";
import { formatBDT, toBanglaDigits, toPoisha } from "@/lib/money";

export interface FlowPoint {
  date: string; // YYYY-MM-DD
  inflow: number;
  outflow: number;
}

// Validated for the dark panel surface (#0a1224) with the dataviz palette validator:
// lightness band, chroma, CVD ΔE 12.0 (deutan), normal-vision ΔE 20.5, contrast ≥ 3:1 all PASS.
const IN_COLOR = "#0b8fb4"; // brand-600
const OUT_COLOR = "#8b5cf6"; // violet-500

/** Daily money in vs money out: two series, thin grouped bars, legend, hover tooltip, table view. */
export function FlowChart({ data }: { data: FlowPoint[] }) {
  const { t, lang } = useI18n();
  const [asTable, setAsTable] = useState(false);
  const money = (n: number) => formatBDT(toPoisha(n), { lang, decimals: "auto" });
  const day = (iso: string) => {
    const d = String(Number(iso.slice(8, 10)));
    return lang === "bn" ? toBanglaDigits(d) : d;
  };
  const fullDate = (iso: string) =>
    new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
  const compact = (n: number) => {
    const s = n >= 100000 ? `${Math.round(n / 1000) / 100}L` : n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(Math.round(n));
    return `৳${lang === "bn" ? toBanglaDigits(s) : s}`;
  };

  return (
    <div className="panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-white">{t.cashflow.last30}</h2>
        <div className="flex items-center gap-4">
          {/* Legend: identity is never colour alone (swatch + text in the text colour) */}
          <ul className="flex gap-4 text-sm text-slate-300">
            <li className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm" style={{ background: IN_COLOR }} />{t.cashflow.inflow}</li>
            <li className="inline-flex items-center gap-2"><span aria-hidden className="size-3 rounded-sm" style={{ background: OUT_COLOR }} />{t.cashflow.outflow}</li>
          </ul>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAsTable((v) => !v)} aria-pressed={asTable}>
            {asTable ? <BarChart3 aria-hidden /> : <TableIcon aria-hidden />}
            <span className="sr-only">{asTable ? t.ui.showChart : t.ui.showTable}</span>
          </Button>
        </div>
      </div>

      {asTable ? (
        <Table className="max-h-80 overflow-y-auto">
          <thead>
            <tr>
              <Th>{t.ui.date}</Th>
              <Th align="right">{t.cashflow.inflow}</Th>
              <Th align="right">{t.cashflow.outflow}</Th>
              <Th align="right">{t.cashflow.net}</Th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <EmptyRow colSpan={4}>{t.cashflow.noEntries}</EmptyRow>
            ) : (
              data.slice().reverse().map((p) => (
                <tr key={p.date}>
                  <Td className="text-slate-400">{fullDate(p.date)}</Td>
                  <Td align="right">{money(p.inflow)}</Td>
                  <Td align="right">{money(p.outflow)}</Td>
                  <Td align="right" className="font-semibold text-white">{money(p.inflow - p.outflow)}</Td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      ) : (
        <div className="h-64" role="img" aria-label={`${t.cashflow.last30}: ${t.cashflow.inflow} / ${t.cashflow.outflow}`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barGap={2} barCategoryGap="20%" margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.06)" />
              <XAxis dataKey="date" tickFormatter={day} tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
              <YAxis tickFormatter={compact} tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} width={52} />
              <Tooltip
                cursor={{ fill: "rgba(255,255,255,0.04)" }}
                content={(props: TooltipContentProps<ValueType, NameType>) => {
                  const p = props.payload?.[0]?.payload as FlowPoint | undefined;
                  if (!props.active || !p) return null;
                  return (
                    <div className="rounded-xl border border-white/10 bg-ink-900/95 px-3 py-2 text-sm shadow-xl backdrop-blur">
                      <p className="mb-1 font-semibold text-white">{fullDate(p.date)}</p>
                      <p className="flex items-center gap-2 text-slate-300"><span className="size-2.5 rounded-sm" style={{ background: IN_COLOR }} />{t.cashflow.inflow}: <span className="ml-auto tabular-nums text-white">{money(p.inflow)}</span></p>
                      <p className="flex items-center gap-2 text-slate-300"><span className="size-2.5 rounded-sm" style={{ background: OUT_COLOR }} />{t.cashflow.outflow}: <span className="ml-auto tabular-nums text-white">{money(p.outflow)}</span></p>
                    </div>
                  );
                }}
              />
              <Bar dataKey="inflow" name={t.cashflow.inflow} fill={IN_COLOR} radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={false} />
              <Bar dataKey="outflow" name={t.cashflow.outflow} fill={OUT_COLOR} radius={[4, 4, 0, 0]} maxBarSize={12} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
