// Read Seattle's cached server-side counts (fetch.ts) into the shared row shapes (lib/types.ts). The
// wage file has no employee key and the City labels each row a person, so each counted row is its
// own person, keyed by its group and its place in it (kept in memory, never written). A missing
// column, a blank department or title, or a count that isn't a whole number stops the run.
import { cellText, count } from "../lib/counted.ts";
import { readSodaRows } from "../../lib/soda.ts";

/** departments.json (or any "<key>, n" answer) to a map. */
export function readCounts(path: string, key: string): Map<string, number> {
  const out = new Map<string, number>();
  readSodaRows(path).forEach((r, i) => {
    const k = cellText(r[key]);
    if (k === "") throw new Error(`${path} row ${i + 1}: blank ${key}`);
    out.set(k, (out.get(k) ?? 0) + count(r.n, `${path} row ${i + 1}`));
  });
  return out;
}
