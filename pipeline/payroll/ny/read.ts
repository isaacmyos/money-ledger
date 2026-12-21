// Read New York's cached server-side sums (fetch.ts) into the shared row shapes (lib/types.ts). The
// listing counts filled positions by title, each title under one agency (or "Multiple Agencies"),
// so each filled position becomes one position row, keyed by its group and its place in it (kept in
// memory, never written). A missing column, a blank title or a count that isn't a whole number
// stops the run.
import type { PositionRow } from "../lib/types.ts";
import { cellText, count, countedPositions } from "../lib/counted.ts";
import { readSodaRows } from "../../lib/soda.ts";

/** One agency and title, and the filled positions the server summed in it. */
export interface NyGroup {
  /** The listing's agency code ("XXXXX" for a title in more than one agency), or null. */
  code: string | null;
  /** The agency name as the listing writes it, or one made from the code when it gives none. */
  agency: string;
  title: string;
  level: string | null;
  jurisdiction: string | null;
  n: number;
}

/**
 * The agency's name for the pages: the listing's own, or, when it gives a code with no name (three
 * codes do), "Agency code <code>", and "No agency given" when it gives neither.
 */
export function agencyName(code: string | null, description: string): string {
  if (description !== "") return description;
  return code === null ? "No agency given" : `Agency code ${code}`;
}

/** groups.json (filled positions by agency and title) to groups. */
export function readGroups(path: string): NyGroup[] {
  const rows = readSodaRows(path);
  if (rows.length === 0) throw new Error(`${path}: no rows`);
  if (rows.length >= 50_000) throw new Error(`${path}: the LIMIT was reached`);
  return rows.map((r, i) => {
    const where = `${path} row ${i + 1}`;
    for (const c of ["title_name", "n"]) if (!(c in r)) throw new Error(`${where}: no ${c}`);
    const code = cellText(r.agency_code) || null;
    const title = cellText(r.title_name);
    if (title === "") throw new Error(`${where}: blank title`);
    const n = count(r.n, where);
    if (n === 0) throw new Error(`${where}: a group with no filled position`);
    return {
      code,
      agency: agencyName(code, cellText(r.agency_description)),
      title,
      level: cellText(r.level_description) || null,
      jurisdiction: cellText(r.jurisdictional_classification_description) || null,
      n,
    };
  });
}

/**
 * Groups to positions: one per filled position. The listing has no pay rate, hire date, schedule,
 * appointment type or division, so none is passed.
 */
export const nyPositions = (groups: readonly NyGroup[]): PositionRow[] =>
  countedPositions(
    groups.map((g) => ({ department: g.agency, title: g.title, n: g.n, code: g.code })),
  );
