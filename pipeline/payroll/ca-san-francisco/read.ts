// Read one calendar year of San Francisco's payroll (the name-free CSV fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown
// employment type, a row with no person key or department, or a total salary that isn't the sum of
// its parts stops the run. The file has no names in it to read: the person key is an opaque Socrata
// row identifier computed on the portal, which stays in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { SF_COLUMNS, SF_EMPLOYMENT_TYPES } from "./config.ts";
import { firstOf, must } from "../../../shared/must.ts";

/** One row of the file, as read. Pay in cents. */
export interface SfRow {
  person: string;
  /** Paid salaries in the next year (any department or job). */
  nextPaid: boolean;
  /** Paid salaries in the next year in this row's department and job. */
  nextSame: boolean;
  groupCode: string;
  group: string;
  code: string;
  department: string;
  family: string;
  job: string;
  type: string;
  regular: number;
  overtime: number;
  other: number;
  total: number;
  hours: number;
}

export interface SfYearFile {
  year: number;
  rows: SfRow[];
  /** Sum of total salary as written, in cents. */
  totalCents: number;
  /** Rows with a negative pay figure. */
  negatives: number;
  /** Rows with no job title, or no job family ("Untitled" or blank). */
  noTitle: number;
  noFamily: number;
}

const cents = (s: string, where: string): number => {
  if (s.trim() === "") return 0;
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return Math.round(v * 100);
};

const flag = (s: string, where: string): boolean => {
  if (s === "1") return true;
  if (s === "0") return false;
  throw new Error(`${where}: flag "${s}"`);
};

export const NO_TITLE = "Title not given";
export const NO_FAMILY = "Job family not given";

export async function readSfFile(path: string, year: number): Promise<SfYearFile> {
  const out: SfYearFile = {
    year,
    rows: [],
    totalCents: 0,
    negatives: 0,
    noTitle: 0,
    noFamily: 0,
  };
  let col: Record<(typeof SF_COLUMNS)[number], number> | null = null;
  let line = 0;
  for await (const c of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<(typeof SF_COLUMNS)[number], number>;
      for (const n of SF_COLUMNS) {
        const i = c.indexOf(n);
        if (i < 0) throw new Error(`${year}: no ${n} column (columns: ${c.join(", ")})`);
        o[n] = i;
      }
      if (c.includes("employee_identifier")) throw new Error(`${year}: the file has names in it`);
      col = o;
      continue;
    }
    const cell = (i: number) => (c[i] ?? "").trim();
    const where = `${year} line ${line}`;
    const person = cell(col.person);
    if (!person.startsWith("row-")) throw new Error(`${where}: person key "${person}"`);
    const code = cell(col.department_code);
    if (code === "") throw new Error(`${where}: no department code`);
    const type = cell(col.employment_type);
    if (SF_EMPLOYMENT_TYPES[type] === undefined)
      throw new Error(`${where}: employment type "${type}"`);
    const regular = cents(cell(col.salaries), where);
    const overtime = cents(cell(col.overtime), where);
    const other = cents(cell(col.other_salaries), where);
    const total = cents(cell(col.total_salary), where);
    if (Math.abs(regular + overtime + other - total) > 1)
      throw new Error(`${where}: total salary isn't salaries + overtime + other salaries`);
    if (regular < 0 || overtime < 0 || other < 0) out.negatives++;
    let job = cell(col.job).replace(/\s+/g, " ");
    if (job === "") {
      out.noTitle++;
      job = NO_TITLE;
    }
    let family = cell(col.job_family).replace(/\s+/g, " ");
    if (family === "" || family === "Untitled") {
      out.noFamily++;
      family = NO_FAMILY;
    }
    out.totalCents += total;
    out.rows.push({
      person,
      nextPaid: flag(cell(col.next_paid), where),
      nextSame: flag(cell(col.next_same), where),
      groupCode: cell(col.organization_group_code),
      group: cell(col.organization_group),
      code,
      department: cell(col.department),
      family,
      job,
      type,
      regular,
      overtime,
      other,
      total,
      hours: Number(cell(col.hours) || "0"),
    });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

/** Department codes to the name the latest year that has the code writes. */
export function departmentNames(files: readonly SfYearFile[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of [...files].sort((a, b) => a.year - b.year))
    for (const r of f.rows) if (r.department !== "") out.set(r.code, r.department);
  return out;
}

export interface SfYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  /** People counted on December 31, and of them those placed by a same-job row next year. */
  counted: number;
  sameJob: number;
  /** Counted people whose primary position is permanent and who were paid for fewer than 1,040 hours. */
  permanentUnderHalf: number;
  permanent: number;
}

/**
 * One year's rows as positions and earnings. A person is on the payroll on December 31 when they
 * were paid salaries again in the next year. Their position there is the row whose department and
 * job they were also paid in the next year; failing that, all their rows. Among those, the shared
 * rule picks the permanent ("full-time") one first, then (rows are passed best-paid first) the one
 * with the most salaries.
 */
export function sfYearRows(file: SfYearFile, names: ReadonlyMap<string, string>): SfYearRows {
  const byPerson = new Map<string, SfRow[]>();
  for (const r of file.rows) {
    const list = byPerson.get(r.person);
    if (list === undefined) byPerson.set(r.person, [r]);
    else list.push(r);
  }
  const out: SfYearRows = {
    positions: [],
    earnings: [],
    rows: file.rows.length,
    counted: 0,
    sameJob: 0,
    permanentUnderHalf: 0,
    permanent: 0,
  };
  for (const [person, rows] of byPerson) {
    rows.sort((a, b) => b.regular - a.regular || b.total - a.total);
    let held: SfRow[] = [];
    if (rows.some((r) => r.nextPaid)) {
      const same = rows.filter((r) => r.nextSame);
      held = same.length > 0 ? same : rows;
      out.counted++;
      if (same.length > 0) out.sameJob++;
      const primary =
        held.find(
          (r) =>
            must(SF_EMPLOYMENT_TYPES[r.type], `SF_EMPLOYMENT_TYPES[${r.type}]`).schedule ===
            "full_time",
        ) ?? firstOf(held);
      if (primary.type.startsWith("Permanent")) {
        out.permanent++;
        if (rows.reduce((s, r) => s + r.hours, 0) < 1040) out.permanentUnderHalf++;
      }
    }
    const heldSet = new Set(held);
    for (const r of rows) {
      const name = names.get(r.code);
      if (name === undefined) throw new Error(`Department code ${r.code} has no name`);
      const t = must(SF_EMPLOYMENT_TYPES[r.type], `SF_EMPLOYMENT_TYPES[${r.type}]`);
      out.positions.push({
        person,
        active: heldSet.has(r),
        agency: { code: r.code, name },
        // The level between department and job: the City's job family.
        division: r.family,
        job: r.job,
        schedule: t.schedule,
        temporary: t.temporary,
        // No pay rate or annual salary is published.
        annualRate: null,
        fte: null,
        // No hire date is published.
        hired: null,
        // The City's organization group, the tier above a department (Public Protection and so on).
        facets: { tier: r.group === "" ? null : r.group },
      });
      out.earnings.push({
        person,
        regular: r.regular / 100,
        overtime: r.overtime / 100,
        other: r.other / 100,
        total: r.total / 100,
      });
    }
  }
  return out;
}
