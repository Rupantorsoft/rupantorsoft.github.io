import * as React from "react";
import { cn } from "@/lib/utils";

// Rupantorsoft .form-field / .field-light
export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[15px] text-white transition",
        "placeholder:text-slate-500 focus:border-brand-400 focus:bg-brand-400/5 focus:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-rose-400/70",
        className,
      )}
      {...props}
    />
  );
}
