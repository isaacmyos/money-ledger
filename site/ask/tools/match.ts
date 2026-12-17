// Matching the names publishers give agencies, job titles and payees to the words a reader uses.
import { norm } from "../places.ts";

const STOP = new Set(["the", "of", "and", "a", "an", "in", "for", "state", "dept", "department"]);
/** A name's words, without the ones every agency name has. */
export const tokens = (s: string): string[] =>
  norm(s)
    .split(" ")
    .filter((t) => t !== "" && !STOP.has(t));
/**
 * How well a name matches a query: publishers abbreviate titles ("Corr Officer 2", "Transp
 * Generalist"), so a word matches when either is a prefix of the other (3 letters or more).
 */
function matchScore(name: string, query: string): number {
  const q = tokens(query);
  if (q.length === 0) return 0;
  const n = tokens(name);
  let hit = 0;
  for (const w of q)
    if (
      n.some(
        (x) => x === w || (x.length >= 3 && w.length >= 3 && (x.startsWith(w) || w.startsWith(x))),
      )
    )
      hit++;
  return hit === q.length ? hit + (norm(name) === norm(query) ? 10 : 0) : 0;
}

/** The five rows whose names match best, the largest first among equals. */
export function best<T extends { name: string; employees: number }>(
  rows: readonly T[],
  q: string,
): T[] {
  return rows
    .map((r) => ({ r, s: matchScore(r.name, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.r.employees - a.r.employees)
    .slice(0, 5)
    .map((x) => x.r);
}
