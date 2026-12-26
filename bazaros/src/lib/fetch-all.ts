interface Result<T> {
  data: T | null;
  error: { message: string } | null;
}

/** PostgREST returns at most this many rows per request (max_rows), whatever `.limit()` asks for. */
const PAGE = 1000;

/**
 * Every row of a query, 1000 at a time. A list or a total built from one request is silently cut at 1000 rows,
 * so use this wherever a shop can have more. The query must have a stable order: end it with a unique column.
 */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Result<T[]>>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const data = rowsOf(await page(from, from + PAGE - 1));
    all.push(...data);
    if (data.length < PAGE) return all;
  }
}

/** The rows, or the error thrown: a failed query must show an error page, never ৳0. */
export function rowsOf<T>({ data, error }: Result<T[]>): T[] {
  if (error) throw new Error(error.message);
  return data ?? [];
}
