export const PAGE_SIZE = 50;

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

/** What was searched for, and how many rows to skip. */
export function readList(params: Awaited<SearchParams>): { q: string; offset: number } {
  const offset = Number(one(params.offset));
  return { q: one(params.q).trim().slice(0, 100), offset: Number.isInteger(offset) && offset > 0 && offset < 1e6 ? offset : 0 };
}

export const LOG_SOURCES = { admin: "অ্যাডমিন", cms: "ওয়েবসাইট CMS", bazaros: "BazarOS", postpilot: "Post Pilot" } as const;
export type LogSource = keyof typeof LOG_SOURCES;

export function readAudit(params: Awaited<SearchParams>): { source: LogSource | null; before: string | null } {
  const [source, before] = [one(params.source), one(params.before)];
  return { source: Object.hasOwn(LOG_SOURCES, source) ? (source as LogSource) : null, before: before && !Number.isNaN(Date.parse(before)) ? before : null };
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);
