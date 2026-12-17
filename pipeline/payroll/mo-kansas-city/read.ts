// Read Kansas City's employee counts (the CSV fetch.ts caches) into the shared row shapes
// (lib/types.ts). The file is already a count: one row per department, one column per count date,
// and the City's own total row ("City of KCMO"). Each counted filled position becomes one position
// row with no pay, rate, hire date or schedule, under a person key made from the year and a running
// number, which stays in memory. Columns are found by header name; a missing or extra column, a
// count that isn't a whole number, a repeated or empty department, or a missing total row stops
// the run. An empty cell is no count (Housing on June 7, 2021, before it was listed).
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { KC_COUNTS, ROW_COLUMNS, TOTAL_ROW, type KcColumn } from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";

/** One department's counts: null where the cell is empty. */
export interface KcDepartment {
  department: string;
  counts: Record<KcColumn, number | null>;
}

export interface KcTable {
  departments: KcDepartment[];
  /** The City's own total row. */
  total: Record<KcColumn, number>;
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

function count(v: string | undefined, where: string): number | null {
  const s = text(v);
  if (s === "") return null;
  if (!/^\d+$/.test(s)) throw new Error(`${where}: not a whole count: "${v}"`);
  return Number(s);
}

export async function readKcCounts(path: string): Promise<KcTable> {
  const departments: KcDepartment[] = [];
  let total: Record<KcColumn, number> | null = null;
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
    const department = text(r[idx.department]);
    if (department === "") throw new Error(`${where}: no department`);
    const counts = Object.fromEntries(
      KC_COUNTS.map((c) => [c.as, count(r[idx![c.as]], `${where} ${c.as}`)]),
    ) as Record<KcColumn, number | null>;
    if (department === TOTAL_ROW) {
      if (total !== null) throw new Error(`${where}: a second ${TOTAL_ROW} row`);
      for (const c of KC_COUNTS)
        if (counts[c.as] === null) throw new Error(`${where}: no City total for ${c.as}`);
      total = counts as Record<KcColumn, number>;
      continue;
    }
    if (departments.some((d) => d.department === department))
      throw new Error(`${where}: ${department} is listed twice`);
    departments.push({ department, counts });
  }
  if (total === null) throw new Error(`no ${TOTAL_ROW} row`);
  return { departments, total };
}

/** The column descriptions (columns.json): field name to description. */
export function readKcColumns(path: string): Map<string, string> {
  const raw = readJson(
    path,
    z.array(z.object({ fieldName: z.string(), description: z.string().optional() })),
  );
  return new Map(raw.map((c) => [c.fieldName, (c.description ?? "").trim()]));
}

/** One department's filled positions on a count date (0 where the cell is empty). */
export const kcCount = (d: KcDepartment, column: KcColumn) => d.counts[column] ?? 0;

/**
 * One count's departments as position rows: one row per filled position, all on the count date.
 * The file has no job level, so each position's job is its department (run.ts labels the job level
 * "department"; docs/payroll-requests.md asks for a file with no job level).
 */
export function kcPositions(table: KcTable, column: KcColumn, year: number): PositionRow[] {
  const out: PositionRow[] = [];
  let k = 0;
  for (const d of table.departments) {
    const n = kcCount(d, column);
    for (let i = 0; i < n; i++)
      out.push({
        person: `${year}:${k++}`,
        active: true,
        agency: { code: null, name: d.department },
        division: null,
        job: d.department,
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
