export const PAGE_SIZE = 25;

export function pageNumber(raw: string | undefined): number {
  return Math.max(1, Math.min(10_000, Number.parseInt(raw ?? "1", 10) || 1));
}

/** "/admin/businesses" + { q: "rahim", page: 2 } → "/admin/businesses?q=rahim&page=2". Empty values and page 1 are left out. */
export function adminHref(path: string, params: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined || value === "" || (key === "page" && value === 1)) continue;
    q.set(key, String(value));
  }
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** The calendar day (YYYY-MM-DD) in Dhaka: what a date input needs. */
export function dhakaDay(at: string | Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}
