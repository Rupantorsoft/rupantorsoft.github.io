import { Store } from "lucide-react";
import { cn } from "@/lib/utils";

/** BazarOS word mark. Plain text so it stays sharp in print and in both languages. */
export function BrandMark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
        <Store aria-hidden className="size-4.5" />
      </span>
      <span className="text-lg">BazarOS</span>
      {compact ? null : <span className="hidden text-xs font-normal text-muted-foreground sm:inline">by Rupantorsoft</span>}
    </span>
  );
}
