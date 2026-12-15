// Read Austin's workforce counts (the CSV fetch.ts caches) into the shared row shapes
// (lib/types.ts). The file is already aggregated: each row is a count of employees in one fiscal
// year, department, position title, staffing level and employee class. Each counted employee
// becomes one position row with no pay, rate, hire date or schedule, under a person key made from
// the row and a running number, which stays in memory. Columns are found by header name; a missing
// or extra column, a count that isn't a whole number above zero, or an empty department or title
// stops the run.
import { createReadStream, readFileSync } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { ROW_COLUMNS } from "./config.ts";

/** One row of the counts file, as read. */
export interface AusCount {
  year: number;
  department: string;
  title: string;
  level: string;
  class: string;
  /** Employees counted. */
  n: number;
  /** The portal rows summed into this one (one per ethnicity, gender and age cell). */
  rows: number;
}

/** The portal's own figures for one year (totals.json). */
export interface AusTotals {
  year: number;
  rows: number;
  n: number;
  departments: number;
  titles: number;
  nodept: number;
  notitle: number;
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

function whole(v: string | undefined, where: string): number {
  const s = text(v);
  if (!/^\d+$/.test(s) || Number(s) <= 0)
    throw new Error(`${where}: not a count above zero: "${v}"`);
  return Number(s);
}

export async function readAusCounts(path: string): Promise<AusCount[]> {
  const out: AusCount[] = [];
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
  for await (const r of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (idx === null) {
      const header = r.map((h) => h.trim());
      for (const c of ROW_COLUMNS)
        if (!header.includes(c)) throw new Error(`no ${c} column (columns: ${header.join(", ")})`);
      for (const h of header)
        if (!(ROW_COLUMNS as readonly string[]).includes(h))
          throw new Error(`unexpected column ${h}: the answer must hold no other`);
      idx = Object.fromEntries(ROW_COLUMNS.map((c) => [c, header.indexOf(c)])) as Index;
      continue;
    }
    const where = `counts line ${line}`;
    const year = whole(r[idx.year], `${where} year`);
    const department = text(r[idx.department]);
    const title = text(r[idx.title]);
    if (department === "") throw new Error(`${where}: no department`);
    if (title === "") throw new Error(`${where}: no title`);
    out.push({
      year,
      department,
      title,
      level: text(r[idx.level]),
      class: text(r[idx.class]),
      n: whole(r[idx.n], `${where} n`),
      rows: whole(r[idx.rows], `${where} rows`),
    });
  }
  return out;
}

export function readAusTotals(path: string): Map<number, AusTotals> {
  const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  const out = new Map<number, AusTotals>();
  for (const r of raw) {
    const num = (k: string) => {
      const v = r[k];
      if (v === undefined || !/^\d+$/.test(v)) throw new Error(`totals: ${k} is "${v}"`);
      return Number(v);
    };
    const t: AusTotals = {
      year: num("year"),
      rows: num("rows"),
      n: num("n"),
      departments: num("departments"),
      titles: num("titles"),
      nodept: num("nodept"),
      notitle: num("notitle"),
    };
    out.set(t.year, t);
  }
  return out;
}

/** One year's counts as position rows: one row per counted employee, all on the headcount date. */
export function ausPositions(counts: readonly AusCount[], year: number): PositionRow[] {
  const out: PositionRow[] = [];
  let k = 0;
  for (const c of counts) {
    if (c.year !== year) continue;
    for (let i = 0; i < c.n; i++)
      out.push({
        person: `${year}:${k++}`,
        active: true,
        agency: { code: null, name: c.department },
        division: null,
        job: c.title,
        // No full- or part-time field: declared `none` in run.ts, so the pages leave it out.
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
  }
  return out;
}
