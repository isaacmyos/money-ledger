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
import { execFileSync } from "node:child_process";
import { createReadStream } from "node:fs";
import { readSection1, type Section1 } from "../../budgets/de/act.ts";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { FUNDS, ROW_COLUMNS } from "./config.ts";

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

/** Full-time equivalents in hundredths, exactly (the file has at most two decimals). */
export const hundredths = (fte: number) => Math.round(fte * 100);

/** Rows' published total, in full-time equivalents to two decimals. */
export const totalOf = (rows: readonly DeRow[]) =>
  rows.reduce((s, r) => s + hundredths(r.fte), 0) / 100;

/**
 * Whole numbers for parts with exact figures (in hundredths), by largest remainders: each part
 * gets the whole part of its figure, and the units left to reach `target` go to the parts with the
 * largest fractions (ties by key). Every part ends within one of its own figure, as long as the
 * target lies between the sums of the parts rounded down and rounded up.
 */
export function apportion(
  parts: readonly { key: string; h: number }[],
  target: number,
): Map<string, number> {
  const out = new Map<string, number>();
  let given = 0;
  for (const p of parts) {
    const whole = Math.floor(p.h / 100);
    out.set(p.key, (out.get(p.key) ?? 0) + whole);
    given += whole;
  }
  if (out.size !== parts.length) throw new Error("apportion: a key is repeated");
  const byFraction = parts
    .filter((p) => p.h % 100 > 0)
    .sort((a, b) => (b.h % 100) - (a.h % 100) || (a.key < b.key ? -1 : 1));
  const left = target - given;
  if (left < 0 || left > byFraction.length)
    throw new Error(`cannot round ${parts.length} parts to ${target}`);
  for (const p of byFraction.slice(0, left)) out.set(p.key, out.get(p.key)! + 1);
  return out;
}

/** Hundredths of a full-time equivalent, summed by a key. */
function sums(rows: readonly DeRow[], key: (r: DeRow) => string): { key: string; h: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + hundredths(r.fte));
  return [...m].map(([k, h]) => ({ key: k, h }));
}

/**
 * Whole positions per department and appropriation unit for one year's rows: the year's total,
 * rounded, is shared out among the departments by largest remainders, and each department's among
 * its units, so the year equals the total rounded and every department and unit is within one
 * position of its own total. Keyed by the unit's four-digit code.
 */
export function wholeUnits(rows: readonly DeRow[]): Map<string, number> {
  const total = rows.reduce((s, r) => s + hundredths(r.fte), 0);
  const departments = apportion(sums(rows, deptCode), Math.round(total / 100));
  const out = new Map<string, number>();
  for (const [dept, n] of departments) {
    const units = apportion(
      sums(
        rows.filter((r) => deptCode(r) === dept),
        apuCode,
      ),
      n,
    );
    for (const [k, v] of units) out.set(k, v);
  }
  return out;
}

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
        agency: { code, name: names.department.get(code)! },
        division: names.unit.get(unitKey)!,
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
  const pages = execFileSync("pdftotext", ["-layout", path, "-"], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  }).split("\f");
  return readSection1((p) => pages[p - 1] ?? "", pages.length);
}

/** Positions (all funds, in tenths) of a Section 1 row. */
export const actPositions = (r: Section1["grandTotal"]) =>
  Object.values(r.positions).reduce((s, f) => s + Math.round((f?.value ?? 0) * 10), 0) / 10;
