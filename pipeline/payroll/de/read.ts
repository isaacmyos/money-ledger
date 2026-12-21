// Read Delaware's positions (the CSV fetch.ts caches) into the shared row shapes (lib/types.ts), and
// Section 1 of the operating budget acts for the cross-check.
//
// The file is already a count: one row per internal program unit (IPU), fund and fiscal year, with a
// full-time-equivalent figure of up to two decimals. The shared aggregation counts whole rows, so
// each year is rounded to whole positions by largest remainders (`wholeUnits`): the year's total,
// rounded, is shared among the departments, and each department's among its appropriation units, so
// the year equals the State's own total rounded and no department or unit moves by a whole position
// or more. Each position becomes one row with no pay, rate, hire date or schedule, under a key made
// from the year and a running number, which stays in memory. Columns are found by header name; a
// missing or extra column, a count that isn't a non-negative number, a fund outside the five, or a
// program unit and fund listed twice in a year stops the run.
import { createReadStream } from "node:fs";
import { readSection1, type Section1 } from "../../budgets/de/act.ts";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { FUNDS, ROW_COLUMNS } from "./config.ts";
import { pdfLayoutText } from "../../lib/pdf.ts";
import { entryOf } from "../../../shared/must.ts";
import { wholePositions } from "../lib/positions.ts";

export interface DeRow {
  year: number;
  /** Six digits: department (2), appropriation unit (4), internal program unit (6). */
  deptid: string;
  department: string;
  apu: string;
  ipu: string;
  fund: (typeof FUNDS)[number];
  /** Full-time equivalents, as published. */
  fte: number;
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export const deptCode = (r: Pick<DeRow, "deptid">) => r.deptid.slice(0, 2);
export const apuCode = (r: Pick<DeRow, "deptid">) => r.deptid.slice(0, 4);

export async function readDeRows(path: string): Promise<DeRow[]> {
  const out: DeRow[] = [];
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
  const seen = new Set<string>();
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
    const where = `positions line ${line}`;
    const year = Number(text(r[idx.fiscalyear]));
    if (!Number.isInteger(year) || year < 2000 || year > 2100)
      throw new Error(`${where}: no fiscal year`);
    const fteText = text(r[idx.amount]);
    if (!/^\d+(\.\d+)?$/.test(fteText)) throw new Error(`${where}: not a count: "${fteText}"`);
    if (text(r[idx.appropriation]) !== "Positions")
      throw new Error(`${where}: a position row whose appropriation isn't "Positions"`);
    const fund = text(r[idx.fund]);
    if (!(FUNDS as readonly string[]).includes(fund)) throw new Error(`${where}: fund ${fund}`);
    const row: DeRow = {
      year,
      deptid: text(r[idx.deptid]),
      department: text(r[idx.department]),
      apu: text(r[idx.apu]),
      ipu: text(r[idx.ipu]),
      fund: fund as DeRow["fund"],
      fte: Number(fteText),
    };
    for (const [k, v] of Object.entries(row)) if (v === "") throw new Error(`${where}: no ${k}`);
    if (!/^\d{6}$/.test(row.deptid)) throw new Error(`${where}: department id ${row.deptid}`);
    const key = `${year} ${row.deptid} ${row.fund}`;
    if (seen.has(key)) throw new Error(`${where}: ${row.deptid} ${row.fund} is listed twice`);
    seen.add(key);
    out.push(row);
  }
  return out;
}

/** Whole positions per department and appropriation unit (keyed by the unit's four-digit code) for one year's rows. */
export const wholeUnits = (rows: readonly DeRow[]): Map<string, number> =>
  wholePositions(rows, deptCode, apuCode);

/** The names each department and unit code takes, from the latest year that lists it. */
export function latestNames(rows: readonly DeRow[]): {
  department: Map<string, string>;
  unit: Map<string, string>;
} {
  const department = new Map<string, string>();
  const unit = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.year - b.year)) {
    department.set(deptCode(r), r.department);
    unit.set(apuCode(r), r.apu);
  }
  return { department, unit };
}

/**
 * One year's appropriation units as position rows: one row per whole position, under its
 * department (by code, named by the department's latest name) and appropriation unit (the division
 * level). The file has no job level, so each row's job is a placeholder the assembler drops
 * (`fields.jobs: false`). `rows` must already be the layer's scope (run.ts leaves the school
 * districts' positions out).
 */
export function dePositions(
  rows: readonly DeRow[],
  year: number,
  names: ReturnType<typeof latestNames>,
): PositionRow[] {
  const whole = wholeUnits(rows.filter((r) => r.year === year));
  const out: PositionRow[] = [];
  let k = 0;
  for (const [unitKey, n] of [...whole].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const code = unitKey.slice(0, 2);
    for (let i = 0; i < n; i++)
      out.push({
        person: `${year}:${k++}`,
        active: true,
        agency: { code, name: entryOf(names.department, code) },
        division: entryOf(names.unit, unitKey),
        job: "budgeted position",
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

// ---------- Section 1 of the operating budget act ----------

/**
 * Section 1 of an act, read with the budget layer's reader (pipeline/budgets/de/act.ts), which
 * checks that the departments add up to the GRAND TOTAL fund by fund. The text is taken once with
 * poppler's pdftotext -layout and split into pages at form feeds.
 */
export function actSection1(path: string): Section1 {
  const pages = pdfLayoutText(path).split("\f");
  return readSection1((p) => pages[p - 1] ?? "", pages.length);
}

/** Positions (all funds, in tenths) of a Section 1 row. */
export const actPositions = (r: Section1["grandTotal"]) =>
  Object.values(r.positions).reduce((s, f) => s + Math.round((f?.value ?? 0) * 10), 0) / 10;
