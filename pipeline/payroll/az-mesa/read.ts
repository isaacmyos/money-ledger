// Read Mesa's cached server-side counts (fetch.ts) into the shared row shapes (lib/types.ts). The
// roster has no employee key or name; it has a row for each current employee, so each counted row
// is its own person, keyed by its group and its place in it (kept in memory, never written). A
// missing column, a blank department or title, or a count that isn't a whole number stops the run.
import type { PositionRow } from "../lib/types.ts";
import { readSoda } from "./fetch.ts";

/** One department and job title, and how many employees the server counted in it. */
export interface MesaGroup {
  department: string;
  title: string;
  n: number;
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

/** A SODA count as written ("5314") to a number; anything else stops the run. */
export function count(s: string | undefined, where: string): number {
  if (s === undefined || !/^\d+$/.test(s)) throw new Error(`${where}: not a count: "${s}"`);
  return Number(s);
}

/** groups.json (employees by department and job title) to groups. */
export function readGroups(path: string): MesaGroup[] {
  const rows = readSoda(path);
  if (rows.length === 0) throw new Error(`${path}: no rows`);
  if (rows.length >= 50_000) throw new Error(`${path}: the LIMIT was reached`);
  return rows.map((r, i) => {
    const where = `${path} row ${i + 1}`;
    for (const c of ["department", "job_title", "n"])
      if (!(c in r)) throw new Error(`${where}: no ${c}`);
    const department = text(r.department);
    const title = text(r.job_title);
    if (department === "" || title === "") throw new Error(`${where}: blank department or title`);
    return { department, title, n: count(r.n, where) };
  });
}

/** departments.json (employees by department and sworn status). */
export function readDepartments(path: string): { department: string; sworn: boolean; n: number }[] {
  return readSoda(path).map((r, i) => {
    const where = `${path} row ${i + 1}`;
    const department = text(r.department);
    if (department === "") throw new Error(`${where}: blank department`);
    // A checkbox column: SODA answers true or false (as JSON booleans).
    const sworn = String(r.sworn as unknown);
    if (sworn !== "true" && sworn !== "false") throw new Error(`${where}: sworn is "${sworn}"`);
    return { department, sworn: sworn === "true", n: count(r.n, where) };
  });
}

/**
 * A job title marked part-time or seasonal in its own words ("RECREATION ASST - PT-NB",
 * "LIFEGUARD - SEASONAL-NB"). Read only for the notes: a title isn't an appointment type.
 */
export const PART_TIME_TITLE = /(^|[^A-Z])PT([^A-Z]|$)|PART[ -]?TIME/;
export const SEASONAL_TITLE = /SEASONAL/;

/**
 * Groups to positions: one per employee counted. The roster has no pay rate, hire date,
 * appointment type, schedule or division.
 */
export function mesaPositions(groups: readonly MesaGroup[]): PositionRow[] {
  const out: PositionRow[] = [];
  groups.forEach((g, gi) => {
    for (let i = 0; i < g.n; i++)
      out.push({
        person: `g${gi}:${i}`,
        active: true,
        agency: { code: null, name: g.department },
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
