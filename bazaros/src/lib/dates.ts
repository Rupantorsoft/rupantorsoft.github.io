/** Is this a real calendar date (YYYY-MM-DD)? For dates that come from the address bar. */
export function isIsoDate(value: string | null | undefined): value is string {
  if (!value || !/^2\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(value); // 2026-02-30 would roll over to March
}

/** Is this a real month (YYYY-MM)? */
export function isIsoMonth(value: string | null | undefined): value is string {
  return isIsoDate(`${value}-01`);
}

/** "2026-12-15 22:30" in the business's timezone: spreadsheets read it as a date and time. */
export function sheetDateTime(iso: string, timeZone = "Asia/Dhaka"): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "short" }).format(new Date(iso));
}
