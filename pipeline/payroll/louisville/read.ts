// Read Louisville's cached pages (fetch.ts: rows without names, with a person key computed on the
// server) into rows by calendar year, and those into the shared row shapes (lib/types.ts). Fields
// are found by name; a missing field, a name field, a non-numeric amount or an unknown department
// stops the run. The person key stays in memory.
import { readFileSync } from "node:fs";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { LOU_AGENCIES, NO_DEPARTMENT, ROW_FIELDS } from "./config.ts";

/** One row of the file: a person's pay in one department and job title in one calendar year. */
export interface LouRow {
  objectId: number;
  /**
   * The lowest ObjectId among the rows carrying the same name, in any year (server-side); a row
   * whose name is blank is its own person.
   */
  person: string;
  year: number;
  /** Department, spaces collapsed; null when blank. */
  department: string | null;
  /** jobTitle, spaces collapsed; null when blank. */
  job: string | null;
  annualRate: number;
  regular: number;
  overtime: number;
  incentive: number;
  /** YTD_Total as written. */
  total: number;
}

const clean = (s: unknown): string | null => {
  if (s === null || s === undefined) return null;
  if (typeof s !== "string") throw new Error(`not text: ${JSON.stringify(s)}`);
  const t = s.replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
};

const amount = (v: unknown, where: string): number => {
  if (v === null || v === undefined) return 0;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}: not a number`);
  return v;
};

/** The ObjectIds of rows whose name is blank (blank-names.json). */
export function readBlankNames(path: string): Set<number> {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: { attributes: Record<string, unknown> }[];
  };
  if (d.error !== undefined || !Array.isArray(d.features))
    throw new Error(`${path}: ${JSON.stringify(d.error ?? "no features")}`);
  return new Set(
    d.features.map(({ attributes: a }) => {
      if (typeof a.ObjectId !== "number") throw new Error(`${path}: no ObjectId`);
      return a.ObjectId;
    }),
  );
}

/** One cached page (rows-NNN.json) to rows. */
export function readPage(
  path: string,
  blank: ReadonlySet<number> = new Set(),
): { rows: LouRow[]; more: boolean } {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: { attributes: Record<string, unknown> }[];
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  const rows: LouRow[] = [];
  for (const [i, f] of d.features.entries()) {
    const a = f.attributes;
    const where = `${path} row ${i}`;
    for (const k of Object.keys(a))
      if (/name/i.test(k)) throw new Error(`${where}: a name field (${k})`);
    for (const k of [...ROW_FIELDS, "person_key"])
      if (!(k in a)) throw new Error(`${where}: no ${k} field`);
    const year = a.CalYear;
    if (typeof year !== "number") throw new Error(`${where}: no calendar year`);
    // The file's Other column is blank on every row; stop if it ever isn't, so it gets read.
    if (a.Other !== null) throw new Error(`${where}: Other is filled (${String(a.Other)})`);
    if (typeof a.YTD_Total !== "number") throw new Error(`${where}: no YTD_Total`);
    const objectId = amount(a.ObjectId, where);
    rows.push({
      objectId,
      person: blank.has(objectId) ? `blank:${objectId}` : String(a.person_key),
      year,
      department: clean(a.Department),
      job: clean(a.jobTitle),
      annualRate: amount(a.Annual_Rate, where),
      regular: amount(a.Regular_Rate, where),
      overtime: amount(a.Overtime_Rate, where),
      incentive: amount(a.Incentive_Allowance, where),
      total: amount(a.YTD_Total, where),
    });
  }
  return { rows, more: d.exceededTransferLimit === true };
}

/** Every page, rows grouped by calendar year; the row count must equal the server's. */
export function readAllRows(
  pages: readonly string[],
  expected: number,
  blank: ReadonlySet<number> = new Set(),
): Map<number, LouRow[]> {
  const byYear = new Map<number, LouRow[]>();
  const seen = new Set<number>();
  let n = 0;
  for (const [i, p] of pages.entries()) {
    const { rows, more } = readPage(p, blank);
    if (more !== i < pages.length - 1) throw new Error(`${p}: unexpected page end`);
    for (const r of rows) {
      if (seen.has(r.objectId)) throw new Error(`${p}: ObjectId ${r.objectId} twice`);
      seen.add(r.objectId);
      n++;
      const list = byYear.get(r.year);
      if (list === undefined) byYear.set(r.year, [r]);
      else list.push(r);
    }
  }
  if (n !== expected) throw new Error(`The pages hold ${n} rows; the table has ${expected}`);
  return byYear;
}

const AGENCY_OF = new Map(
  LOU_AGENCIES.flatMap((a) => a.departments.map((d) => [d, { code: a.code, name: a.name }])),
);

/** A department's agency (code and today's name). */
export function departmentAgency(department: string | null): { code: string; name: string } {
  if (department === null) return { ...NO_DEPARTMENT };
  const a = AGENCY_OF.get(department);
  if (a === undefined) throw new Error(`Department with no agency: "${department}"`);
  return a;
}

/**
 * Regular, overtime and other pay of one row. Other pay is the incentive and allowance column plus
 * whatever YTD_Total holds beyond the three pay columns (the file's Other column is blank), so the
 * three always add up to YTD_Total.
 */
export function rowPay(r: LouRow): { regular: number; overtime: number; other: number } {
  return { regular: r.regular, overtime: r.overtime, other: r.total - r.regular - r.overtime };
}

/** What YTD_Total holds beyond regular, overtime and incentive pay (the unlabeled rest). */
export const unlabeled = (r: LouRow) => r.total - r.regular - r.overtime - r.incentive;

export interface LouYear {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  people: number;
}

/**
 * One calendar year's rows to positions and earnings. A person's rows are their positions; the one
 * that paid them the most regular pay comes first (the shared rule then keeps that order, as every
 * position has the same schedule and no rate). `active` says who counts in the headcount.
 */
export function toShared(rows: readonly LouRow[], active: (person: string) => boolean): LouYear {
  const by = new Map<string, LouRow[]>();
  for (const r of rows) {
    const list = by.get(r.person);
    if (list === undefined) by.set(r.person, [r]);
    else list.push(r);
  }
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  for (const [person, list] of by) {
    const sorted = [...list].sort(
      (a, b) => b.regular - a.regular || b.total - a.total || a.objectId - b.objectId,
    );
    const on = active(person);
    for (const r of sorted) {
      positions.push({
        person,
        active: on,
        agency: departmentAgency(r.department),
        division: null,
        job: r.job ?? "Job title not given",
        // No full- or part-time field: the annual rate is the hourly rate times the position's
        // own yearly hours, so part-time positions have part-time rates, and without the schedule
        // full-time salaries can't be told apart (definitions.salary).
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
      earnings.push({ person, ...rowPay(r), total: r.total });
    }
  }
  return { positions, earnings, rows: rows.length, people: by.size };
}
