import * as React from "react";
import { cn } from "@/lib/utils";

/** Native select in the Rupantorsoft field style (native = best on phones and with keyboards). */
export function Select({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-12 w-full rounded-xl border border-white/10 bg-ink-900 px-4 text-[15px] text-white transition focus:border-brand-400 focus:outline-none disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-[15px] text-white transition placeholder:text-slate-400 focus:border-brand-400 focus:bg-brand-400/5 focus:outline-none",
        className,
      )}
      {...props}
    />
  );
}
