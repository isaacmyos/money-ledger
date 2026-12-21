// Read one calendar year of Houston's payroll CSV (fetch.ts caches it) into the shared row shapes
// (lib/types.ts). Columns are found by header name; a missing column, an unknown employment type or
// status, a row with no department, or a pay figure that isn't a number stops the run. The file
// holds no names. Hash1 (a hashed identifier, the same on every row of one person within the year)
// is the person key and stays in memory; Hash2 (one per row), Birth Year, Gender and Race are never
// read. Pay Grade is read only to tell the seasonal grade-03 positions (SEASONAL_GRADE) apart.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow, Schedule } from "../lib/types.ts";
import { capture, must } from "../../../shared/must.ts";

/** The columns read. Not Hash2, Birth Year, Gender, Race or FLSA Status. */
export const HOU_COLUMNS = [
  "Hash1",
  "Pay Grade",
  "EEOJ Code",
  "Employment Type",
  "Department ID",
  "Department Name",
  "Status",
  "Year",
  "Date Position Began",
  "Date Position Ended",
  "Annual Base Salary",
  "Gross Pay",
  "Base Pay",
  "Overtime Pay",
  "Other Pay",
] as const;
type Column = (typeof HOU_COLUMNS)[number];

/** Employment type to schedule and whether it is a temporary appointment. */
export const HOU_EMPLOYMENT_TYPES: Record<string, { schedule: Schedule; temporary: boolean }> = {
  "Full Time": { schedule: "full_time", temporary: false },
  "Part time": { schedule: "part_time", temporary: false },
  "Part Time 30": { schedule: "part_time", temporary: false },
  Temporary: { schedule: "other", temporary: true },
};

export const HOU_STATUSES = new Set(["Active", "Inactive", "Withdrawn"]);

/**
 * Pay grade 03 (written "3" in 2021 and 2022), the lowest, holds seasonal summer positions: from 2021, when it first appears, its
 * positions begin in May to August and are paid a few weeks' pay (run.ts measures it). The 2023
 * file leaves most of them open at the year's end, so they are never counted as held on December 31.
 */
export const SEASONAL_GRADE = "3";

/** "D: Protective Service Workers" to "Protective Service Workers"; blank to a plain label. */
export function jobCategory(code: string): string {
  const t = code.trim().replace(/\s+/g, " ");
  if (t === "") return "Job category not given";
  const m = /^[A-H]: (.+)$/.exec(t);
  if (!m) throw new Error(`EEO job category "${code}"`);
  return capture(m, 1);
}

/** A pay figure in dollars, as written; blank is 0. Reports whether it was written rounded (1.37E+03). */
export function money(s: string, where: string): { cents: number; rounded: boolean } {
  const t = s.trim();
  if (t === "") return { cents: 0, rounded: false };
  if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) throw new Error(`${where}: not a number: "${s}"`);
  return { cents: Math.round(Number(t) * 100), rounded: /e/i.test(t) };
}

/** "12/31/2023" or "1/4/2022" to [year, month, day]; blank is null. */
export function mdy(s: string, where: string): [number, number, number] | null {
  const t = s.trim();
  if (t === "") return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) throw new Error(`${where}: date "${s}"`);
  return [Number(m[3]), Number(m[1]), Number(m[2])];
}

/** One row of the file, as read. Pay in cents. */
export interface HouRow {
  person: string;
  /** Pay grade as written, numeric grades without leading zeros. */
  grade: string;
  /** The month the position's record began (not a hire date), or null. */
  beganMonth: number | null;
  deptId: string;
  deptName: string;
  job: string;
  type: string;
  status: string;
  /** The position's record has no end date, or one on or after December 31 of the year. */
  openAtYearEnd: boolean;
  /** Annual Base Salary in dollars; null when 0. */
  salary: number | null;
  gross: number;
  base: number;
  overtime: number;
  other: number;
  /** Any of the four pay figures written rounded in scientific notation. */
  rounded: boolean;
}

export interface HouYearFile {
  rows: HouRow[];
  /** Lines with every field blank (the 2020 file has one); the portal counts them as rows. */
  blankLines: number;
  /** Sums of the columns as written, in cents. */
  sums: { gross: number; base: number; overtime: number; other: number };
  /** Rows with a pay figure written rounded, and the gross minus the parts on those rows (cents). */
  roundedRows: number;
  roundedGap: number;
}

export async function readHoustonFile(path: string, year: number): Promise<HouYearFile> {
  const out: HouYearFile = {
    rows: [],
    blankLines: 0,
    sums: { gross: 0, base: 0, overtime: 0, other: 0 },
    roundedRows: 0,
    roundedGap: 0,
  };
  let col: Record<Column, number> | null = null;
  let line = 0;
  for await (const c of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<Column, number>;
      for (const n of HOU_COLUMNS) {
        const i = c.indexOf(n);
        if (i < 0) throw new Error(`${year}: no "${n}" column (columns: ${c.join(", ")})`);
        o[n] = i;
      }
      col = o;
      continue;
    }
    if (c.every((x) => x.trim() === "")) {
      out.blankLines++;
      continue;
    }
    const cell = (n: Column) => (c[must(col, "col")[n]] ?? "").trim();
    const where = `${year} line ${line}`;
    const person = cell("Hash1");
    if (person === "") throw new Error(`${where}: no Hash1`);
    if (cell("Year") !== String(year)) throw new Error(`${where}: year "${cell("Year")}"`);
    const deptId = cell("Department ID");
    const deptName = cell("Department Name").replace(/\s+/g, " ");
    if (deptId === "" || deptName === "") throw new Error(`${where}: no department`);
    const type = cell("Employment Type");
    if (HOU_EMPLOYMENT_TYPES[type] === undefined)
      throw new Error(`${where}: employment type "${type}"`);
    const status = cell("Status");
    if (!HOU_STATUSES.has(status)) throw new Error(`${where}: status "${status}"`);
    const end = mdy(cell("Date Position Ended"), where);
    const openAtYearEnd =
      end === null || end[0] > year || (end[0] === year && end[1] === 12 && end[2] === 31);
    const gross = money(cell("Gross Pay"), where);
    const base = money(cell("Base Pay"), where);
    const overtime = money(cell("Overtime Pay"), where);
    const other = money(cell("Other Pay"), where);
    const rounded = gross.rounded || base.rounded || overtime.rounded || other.rounded;
    if (rounded) {
      out.roundedRows++;
      out.roundedGap += gross.cents - (base.cents + overtime.cents + other.cents);
    } else if (gross.cents !== base.cents + overtime.cents + other.cents) {
      throw new Error(`${where}: gross pay isn't base + overtime + other`);
    }
    const salary = money(cell("Annual Base Salary"), where).cents / 100;
    out.sums.gross += gross.cents;
    out.sums.base += base.cents;
    out.sums.overtime += overtime.cents;
    out.sums.other += other.cents;
    out.rows.push({
      person,
      // Numeric grades lose their leading zeros ("03" and "3" are one grade).
      grade: /^\d+$/.test(cell("Pay Grade"))
        ? String(Number(cell("Pay Grade")))
        : cell("Pay Grade"),
      beganMonth: mdy(cell("Date Position Began"), where)?.[1] ?? null,
      deptId,
      deptName,
      job: jobCategory(cell("EEOJ Code")),
      type,
      status,
      openAtYearEnd,
      salary: salary > 0 ? salary : null,
      gross: gross.cents,
      base: base.cents,
      overtime: overtime.cents,
      other: other.cents,
      rounded,
    });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

export interface HouYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** People whose only open position on December 31 is marked Inactive (not counted). */
  inactiveOnly: number;
  /** People whose only Active open position on December 31 is a seasonal one (not counted). */
  seasonalOnly: number;
}

/**
 * One year's rows as positions and earnings. A row is a position held during the year with the pay
 * it earned, so a person's rows add up. A position is held on December 31 when its status is
 * Active, its record has no end date before then and it is not a seasonal one (SEASONAL_GRADE). A row's gross pay is its total unless one of
 * its figures is written rounded, in which case it has none (its parts count).
 */
export function houstonYearRows(
  file: HouYearFile,
  departments: ReadonlyMap<string, string>,
): HouYearRows {
  const out: HouYearRows = { positions: [], earnings: [], inactiveOnly: 0, seasonalOnly: 0 };
  const active = new Set<string>();
  const inactive = new Set<string>();
  const seasonal = new Set<string>();
  for (const r of file.rows) {
    const open = r.status === "Active" && r.openAtYearEnd;
    const held = open && r.grade !== SEASONAL_GRADE;
    if (held) active.add(r.person);
    else if (open) seasonal.add(r.person);
    else if (r.status === "Inactive" && r.openAtYearEnd) inactive.add(r.person);
    const t = must(HOU_EMPLOYMENT_TYPES[r.type], `HOU_EMPLOYMENT_TYPES[${r.type}]`);
    out.positions.push({
      person: r.person,
      active: held,
      agency: { code: r.deptId, name: departments.get(r.deptId) ?? r.deptName },
      // No level between department and job category is published.
      division: null,
      job: r.job,
      schedule: t.schedule,
      temporary: t.temporary,
      annualRate: r.salary,
      fte: null,
      // "Date Position Began" is when the row's position record began, not a hire date.
      hired: null,
    });
    out.earnings.push({
      person: r.person,
      regular: r.base / 100,
      overtime: r.overtime / 100,
      other: r.other / 100,
      total: r.rounded ? null : r.gross / 100,
    });
  }
  out.inactiveOnly = [...inactive].filter((p) => !active.has(p) && !seasonal.has(p)).length;
  out.seasonalOnly = [...seasonal].filter((p) => !active.has(p)).length;
  return out;
}
