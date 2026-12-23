import { describe, expect, it } from "vitest";
import { fetchAll, rowsOf } from "./fetch-all";

const table = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("fetchAll", () => {
  it.each([0, 1, 999, 1000, 1001, 2500])("returns all %i rows", async (n) => {
    const rows = await fetchAll((from, to) => Promise.resolve({ data: table(n).slice(from, to + 1), error: null }));
    expect(rows).toEqual(table(n));
  });

  it("throws when any page fails", async () => {
    const page = (from: number, to: number) =>
      Promise.resolve(from === 0 ? { data: table(5000).slice(from, to + 1), error: null } : { data: null, error: { message: "timeout" } });
    await expect(fetchAll(page)).rejects.toThrow("timeout");
  });
});

it("rowsOf throws a failed query's error", () => {
  expect(rowsOf({ data: [1], error: null })).toEqual([1]);
  expect(() => rowsOf({ data: null, error: { message: "nope" } })).toThrow("nope");
});
