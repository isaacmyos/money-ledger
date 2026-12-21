// Read one pay year of Los Angeles's payroll (the name-free CSV fetch.ts caches) into the shared row
// shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown employment
// type or job status, a row with no record number or department, or a total that isn't the sum of
// its parts stops the run. The file has no names in it to read: the person key is RECORD_NBR,
// which stays in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { LA_COLUMNS, LA_EMPLOYMENT_TYPES } from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { must } from "../../../shared/must.ts";

const STATUSES = new Set(["ACTIVE", "NOT_ACTIVE", "INACTIVE"]);

/** Department numbers to the title the file gives them in the latest year that names them. */
export function readLaDepartments(path: string): Map<string, string> {
  const rows = readJson(
    path,
    z.array(
      z.object({
        fms_dept: z.string().optional(),
        fms_department_title: z.string().optional(),
        last_year: z.string(),
      }),
    ),
  );
  const nameOf = new Map<string, string>();
  const latest = new Map<string, number>();
  for (const r of rows) {
    const code = r.fms_dept?.trim();
    const name = r.fms_department_title?.trim();
    if (code === undefined || code === "" || name === undefined || name === "") continue;
    const y = Number(r.last_year);
    if (y > (latest.get(code) ?? 0)) {
      latest.set(code, y);
      nameOf.set(code, name);
    }
  }
  return nameOf;
}

/** One row of the file, as read. Pay in cents. */
export interface LaRow {
  person: string;
  code: string;
  classGrade: string;
  title: string;
  type: string;
  active: boolean;
  regular: number;
  overtime: number;
  other: number;
  total: number;
}

export interface LaYearFile {
  rows: LaRow[];
  /** Sum of total pay as written, in cents. */
  totalCents: number;
  /** Rows with no job title (the file leaves it blank or writes "NA"). */
  noTitle: number;
  /** Rows with a negative pay figure. */
  negatives: number;
}

const cents = (s: string, where: string): number => {
  if (s.trim() === "") return 0;
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return Math.round(v * 100);
};

export async function readLaFile(path: string, year: number): Promise<LaYearFile> {
  const out: LaYearFile = { rows: [], totalCents: 0, noTitle: 0, negatives: 0 };
  let col: Record<(typeof LA_COLUMNS)[number], number> | null = null;
  let line = 0;
  for await (const c of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<(typeof LA_COLUMNS)[number], number>;
      for (const n of LA_COLUMNS) {
        const i = c.indexOf(n);
        if (i < 0) throw new Error(`${year}: no ${n} column (columns: ${c.join(", ")})`);
        o[n] = i;
      }
      col = o;
      continue;
    }
    const cell = (i: number) => (c[i] ?? "").trim();
    const where = `${year} line ${line}`;
    const person = cell(col.record_nbr);
    if (person === "") throw new Error(`${where}: no record number`);
    const code = cell(col.fms_dept);
    if (code === "") throw new Error(`${where}: no department number`);
    const type = cell(col.employment_type);
    if (LA_EMPLOYMENT_TYPES[type] === undefined)
      throw new Error(`${where}: employment type "${type}"`);
    const status = cell(col.job_status);
    if (!STATUSES.has(status)) throw new Error(`${where}: job status "${status}"`);
    const regular = cents(cell(col.regular_pay), where);
    const overtime = cents(cell(col.overtime_pay), where);
    const other = cents(cell(col.all_other_pay), where);
    const total = cents(cell(col.total_pay), where);
    if (Math.abs(regular + overtime + other - total) > 1)
      throw new Error(`${where}: total pay isn't regular + overtime + other`);
    if (regular < 0 || overtime < 0 || other < 0) out.negatives++;
    let title = cell(col.job_title).replace(/\s+/g, " ");
    if (title === "" || title === "NA") {
      out.noTitle++;
      title = "Title not given";
    }
    out.totalCents += total;
    out.rows.push({
      person,
      code,
      classGrade: cell(col.job_class_pgrade),
      title,
      type,
      active: status === "ACTIVE",
      regular,
      overtime,
      other,
      total,
    });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

/** Who the next year's file paid regular pay, and the department and job class of each of their rows. */
export interface LaFollowing {
  paidRegular: Set<string>;
  jobs: Map<string, Set<string>>;
}

const jobKey = (r: { code: string; classGrade: string }) => `${r.code}|${r.classGrade}`;

export function followingOf(file: LaYearFile): LaFollowing {
  const regular = new Map<string, number>();
  const jobs = new Map<string, Set<string>>();
  for (const r of file.rows) {
    regular.set(r.person, (regular.get(r.person) ?? 0) + r.regular);
    const s = jobs.get(r.person);
    if (s === undefined) jobs.set(r.person, new Set([jobKey(r)]));
    else s.add(jobKey(r));
  }
  return {
    paidRegular: new Set([...regular].filter(([, v]) => v > 0).map(([k]) => k)),
    jobs,
  };
}

export interface LaYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  /** People counted because the file marks them active. */
  byStatus: number;
  /** People counted only because the next year paid them regular pay. */
  byNextYear: number;
}

/**
 * One year's rows as positions and earnings. A person is on the payroll on December 31 when the
 * file marks any of their rows active, or when the next year's file pays them regular pay. Their
 * position there is the active row; failing that, the row whose department and job class they also
 * hold the next year; failing that, all their rows. Among those, the shared rule picks full-time
 * first, then (rows are passed best-paid first) the one with the most regular pay.
 */
export function laYearRows(
  file: LaYearFile,
  next: LaFollowing,
  departments: ReadonlyMap<string, string>,
): LaYearRows {
  const byPerson = new Map<string, LaRow[]>();
  for (const r of file.rows) {
    const list = byPerson.get(r.person);
    if (list === undefined) byPerson.set(r.person, [r]);
    else list.push(r);
  }
  const out: LaYearRows = {
    positions: [],
    earnings: [],
    rows: file.rows.length,
    byStatus: 0,
    byNextYear: 0,
  };
  for (const [person, rows] of byPerson) {
    rows.sort((a, b) => b.regular - a.regular || b.total - a.total);
    const flagged = rows.filter((r) => r.active);
    let held: LaRow[] = [];
    if (flagged.length > 0) {
      held = flagged;
      out.byStatus++;
    } else if (next.paidRegular.has(person)) {
      const later = next.jobs.get(person) ?? new Set<string>();
      const same = rows.filter((r) => later.has(jobKey(r)));
      held = same.length > 0 ? same : rows;
      out.byNextYear++;
    }
    const heldSet = new Set(held);
    for (const r of rows) {
      const name = departments.get(r.code);
      if (name === undefined) throw new Error(`Department number ${r.code} has no title`);
      out.positions.push({
        person,
        active: heldSet.has(r),
        agency: { code: r.code, name },
        division: null,
        job: r.title,
        schedule: must(LA_EMPLOYMENT_TYPES[r.type], `LA_EMPLOYMENT_TYPES[${r.type}]`),
        // The file has no appointment type.
        temporary: false,
        // No pay rate or annual salary is published.
        annualRate: null,
        fte: null,
        // No hire date is published.
        hired: null,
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
