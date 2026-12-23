import type { SERVICE_FILTERS } from "./names";
import type { ReachflowService } from "./products";

interface Wanted {
  q: string;
  platform: string | null;
  status: keyof typeof SERVICE_FILTERS | null;
}

type Fields = Pick<ReachflowService, "display_name" | "provider_name" | "provider_service_id" | "platform" | "is_active" | "paused_for_margin">;

/** The catalog as ReachFlow sends it, narrowed to a search and the two filters. */
export function filterServices<T extends Fields>(services: T[], { q, platform, status }: Wanted): T[] {
  const needle = q.toLowerCase();
  return services.filter((s) =>
    (!needle || s.display_name.toLowerCase().includes(needle) || (s.provider_name ?? "").toLowerCase().includes(needle) || String(s.provider_service_id) === needle) &&
    (!platform || s.platform === platform) &&
    (!status || { active: s.is_active, inactive: !s.is_active, paused: s.paused_for_margin }[status]));
}
