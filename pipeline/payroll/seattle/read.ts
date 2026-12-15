// Read Seattle's cached server-side counts (fetch.ts) into the shared row shapes (lib/types.ts). The
// wage file has no employee key and the City labels each row a person, so each counted row is its
// own person, keyed by its group and its place in it (kept in memory, never written). A missing
// column, a blank department or title, or a count that isn't a whole number stops the run.
import type { PositionRow } from "../lib/types.ts";
import { readSoda } from "./fetch.ts";

/** One department and job title, and how many employees the server counted in it. */
export interface SeaGroup {
  department: string;
  title: string;
  n: number;
}

const text = (s: unknown) => (typeof s === "string" ? s.trim().replace(/\s+/g, " ") : "");

/** A SODA count as written ("14534") to a number; anything else stops the run. */
export function count(s: string | undefined, where: string): number {
  if (s === undefined || !/^\d+$/.test(s)) throw new Error(`${where}: not a count: "${s}"`);
  return Number(s);
}

/** groups.json (employees by department and job title) to groups. */
export function readGroups(path: string): SeaGroup[] {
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

/** departments.json (or any "<key>, n" answer) to a map. */
export function readCounts(path: string, key: string): Map<string, number> {
  const out = new Map<string, number>();
  readSoda(path).forEach((r, i) => {
    const k = text(r[key]);
    if (k === "") throw new Error(`${path} row ${i + 1}: blank ${key}`);
    out.set(k, (out.get(k) ?? 0) + count(r.n, `${path} row ${i + 1}`));
  });
  return out;
}

/**
 * Groups to positions: one per employee counted. No pay rate is passed: the file has no full- or
 * part-time field, so its hourly rates can't be read as full-time salaries (`ratesWithoutSchedule`),
 * and it has no hire date, appointment type or division.
 */
export function seaPositions(groups: readonly SeaGroup[]): PositionRow[] {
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
