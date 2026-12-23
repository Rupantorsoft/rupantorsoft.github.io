import { Bot, ShoppingBag, TrendingUp } from "lucide-react";
import type { AppSlug } from "@/lib/auth/claims";

const ICONS = { bazaros: ShoppingBag, postpilot: Bot, reachflow: TrendingUp } as const;

export function AppIcon({ app, className }: { app: AppSlug; className?: string }) {
  const Icon = ICONS[app];
  return <Icon aria-hidden className={className} />;
}
