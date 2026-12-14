import { Store } from "lucide-react";
import { withBasePath } from "@/lib/config";
import { cn } from "@/lib/utils";

/** The Rupantorsoft logo + word mark, exactly as on rupantorsoft.com. */
export function RupantorsoftLogo({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span className={cn("flex shrink-0 items-center gap-3", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny static logo, same file as the main site */}
      <img src={withBasePath("/brand/logo-96.webp")} alt="" width={size} height={size} style={{ width: size, height: size }} />
      <span className="font-display text-xl font-bold tracking-tight text-white">
        Rupantor<span className="text-brand-400">soft</span>
      </span>
    </span>
  );
}

/** BazarOS product mark: gradient tile + "Bazar" / "OS" word mark (like ReachFlow's). */
export function BazarosMark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="inline-flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand-300 to-violet-500 text-ink-950">
        <Store aria-hidden className="size-4.5" strokeWidth={2.25} />
      </span>
      {compact ? null : (
        <span className="font-display text-lg font-bold tracking-tight text-white">
          Bazar<span className="text-brand-400">OS</span>
        </span>
      )}
    </span>
  );
}
