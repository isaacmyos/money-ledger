// Employees counted on an open-data portal's server by department and job title (a SoQL GROUP BY),
// where the roster has no employee key, name or pay: each counted employee becomes one position,
// keyed by its group and its place in it (kept in memory, never written).
import { readSodaRows } from "../../lib/soda.ts";
import type { PositionRow } from "./types.ts";

/** One department and job title, and how many employees the server counted in it. */
export interface CountedGroup {
  department: string;
  title: string;
  n: number;
  /** The department's code, where the answer gives one. */
  code?: string | null;
}

/** A cell's text with its spaces collapsed. */
export const cellText = (s: string | undefined) => (s ?? "").trim().replace(/\s+/g, " ");

/** A SODA count as written ("5314") to a number; anything else stops the run. */
export function count(s: string | undefined, where: string): number {
  if (s === undefined || !/^\d+$/.test(s)) throw new Error(`${where}: not a count: "${s}"`);
  return Number(s);
}

/** A cached answer of employees by department, job_title and n; under the 50,000-row limit. */
export function readCountedGroups(path: string): CountedGroup[] {
  const rows = readSodaRows(path);
  if (rows.length === 0) throw new Error(`${path}: no rows`);
  if (rows.length >= 50_000) throw new Error(`${path}: the LIMIT was reached`);
  return rows.map((r, i) => {
    const where = `${path} row ${i + 1}`;
    for (const c of ["department", "job_title", "n"])
      if (!(c in r)) throw new Error(`${where}: no ${c}`);
    const department = cellText(r.department);
    const title = cellText(r.job_title);
    if (department === "" || title === "") throw new Error(`${where}: blank department or title`);
    return { department, title, n: count(r.n, where) };
  });
}

/**
 * Groups to positions: one per employee counted. The roster has no pay rate, hire date,
 * appointment type, schedule or division.
 */
export function countedPositions(groups: readonly CountedGroup[]): PositionRow[] {
  const out: PositionRow[] = [];
  groups.forEach((g, gi) => {
    for (let i = 0; i < g.n; i++)
      out.push({
        person: `g${gi}:${i}`,
        active: true,
        agency: { code: g.code ?? null, name: g.department },
        division: null,
        job: g.title,
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
  });
  return out;
}
