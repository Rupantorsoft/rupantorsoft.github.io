import { cn } from "@/lib/utils";

export function PageHeader({ title, description, actions, className }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-6 flex flex-wrap items-end justify-between gap-4", className)}>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{title}</h1>
        {description ? <p className="mt-1 text-slate-400">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, tone = "default", hint, testId }: { label: string; value: string; tone?: "default" | "good" | "bad" | "warn" | "brand"; hint?: string; testId?: string }) {
  const tones = {
    default: "text-white",
    good: "text-emerald-300",
    bad: "text-rose-300",
    warn: "text-amber-200",
    brand: "text-brand-300",
  } as const;
  return (
    <div className="glass-card p-5">
      <p className="text-sm text-slate-400">{label}</p>
      <p className={cn("mt-1 font-display text-2xl font-bold tabular-nums", tones[tone])} data-testid={testId}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;

/** Dark table in the Rupantorsoft .rf-table style. Focusable, so a wide table can be scrolled with the keyboard. */
export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div tabIndex={0} className={cn("relative overflow-x-auto rounded-2xl border border-white/[0.07] bg-ink-900/60", className)}>
      <table className="w-full text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className, align = "left" }: { children?: React.ReactNode; className?: string; align?: "left" | "right" | "center" }) {
  return (
    <th className={cn("whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400", ALIGN[align], className)}>
      {children}
    </th>
  );
}
export function Td({ children, className, align = "left", colSpan }: { children?: React.ReactNode; className?: string; align?: "left" | "right" | "center"; colSpan?: number }) {
  return (
    <td colSpan={colSpan} className={cn("border-t border-white/5 px-4 py-3 align-middle", ALIGN[align], align === "right" && "tabular-nums", className)}>
      {children}
    </td>
  );
}

export function EmptyRow({ colSpan, children }: { colSpan: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="border-t border-white/5 px-4 py-10 text-center text-slate-400">{children}</td>
    </tr>
  );
}
