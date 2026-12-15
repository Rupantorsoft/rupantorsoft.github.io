import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Rupantorsoft .rf-badge: tinted pill with an inset ring.
const badgeVariants = cva("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", {
  variants: {
    variant: {
      default: "bg-brand-400/10 text-brand-200 ring-brand-400/30",
      secondary: "bg-white/5 text-slate-300 ring-white/10",
      outline: "text-slate-300 ring-white/15",
      warning: "bg-amber-400/10 text-amber-200 ring-amber-400/30",
      danger: "bg-rose-400/10 text-rose-200 ring-rose-400/30",
      success: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30",
    },
  },
  defaultVariants: { variant: "default" },
});

export function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
