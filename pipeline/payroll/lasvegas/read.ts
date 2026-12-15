// Read Las Vegas's cached pages (fetch.ts: rows without names, with a person key computed on the
// server) into rows by year, and those into the shared row shapes (lib/types.ts). Fields are found
// by name; a missing field, a name field, a non-numeric amount, a Year_Ending that isn't December
// 31 (but for the one placeholder row) or an unknown organization code stops the run. The person
// key stays in memory.
import { readFileSync } from "node:fs";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { HOURLY_WORK_GROUP, LV_AGENCIES, ROW_FIELDS } from "./config.ts";

/** One row of the file: a person's pay in one organization and job in one calendar year. */
export interface LvRow {
  objectId: number;
  /** The lowest ObjectId among the year's rows carrying the same name (server-side). */
  person: string;
  /** How many of the year's rows carry that name (server-side). */
  personRows: number;
  /** The calendar year the row's Year_Ending (December 31) closes; null for the placeholder. */
  year: number | null;
  organization: string;
  job: string;
  workGroup: string;
  gross: number;
  base: number;
  longevity: number;
  overtime: number;
  other: number;
  separation: number;
  buybacks: number;
  /** Employer costs that aren't wages, kept only to be left out knowingly. */
  pers: number;
  erPaid: number;
}

const clean = (s: unknown, where: string): string => {
  if (typeof s !== "string") throw new Error(`${where}: not text: ${JSON.stringify(s)}`);
  return s.replace(/\s+/g, " ").trim();
};

const amount = (v: unknown, where: string): number => {
  if (v === null || v === undefined) return 0;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}: not a number`);
  return v;
};

/**
 * The calendar year a Year_Ending closes. The service stores December 31 of the year at 20:00 UTC
 * (noon, Pacific standard time, on December 31); the placeholder row has January 1, 2026.
 */
export function yearOf(ms: unknown, where: string): number | null {
  if (typeof ms !== "number") throw new Error(`${where}: no Year_Ending`);
  const d = new Date(ms - 8 * 3_600_000);
  if (d.getUTCMonth() === 11 && d.getUTCDate() === 31) return d.getUTCFullYear();
  return null;
}

/** One cached page (rows-NNN.json) to rows. */
export function readPage(path: string): { rows: LvRow[]; more: boolean } {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: { attributes: Record<string, unknown> }[];
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  const rows: LvRow[] = [];
  for (const [i, f] of d.features.entries()) {
    const a = f.attributes;
    const where = `${path} row ${i}`;
    for (const k of Object.keys(a))
      if (/name/i.test(k)) throw new Error(`${where}: a name field (${k})`);
    for (const k of [...ROW_FIELDS, "person_key", "person_rows"])
      if (!(k in a)) throw new Error(`${where}: no ${k} field`);
    rows.push({
      objectId: amount(a.ObjectId, where),
      person: String(a.person_key),
      personRows: amount(a.person_rows, where),
      year: yearOf(a.Year_Ending, where),
      organization: clean(a.Organization, where),
      job: clean(a.Job, where),
      workGroup: clean(a.Work_Group, where),
      gross: amount(a.Gross_Wages, where),
      base: amount(a.Base_Salary, where),
      longevity: amount(a.Longevity_Pay, where),
      overtime: amount(a.Overtime, where),
      other: amount(a.Other, where),
      separation: amount(a.Seperation_Pay, where),
      buybacks: amount(a.Annual_Buybacks, where),
      pers: amount(a.PERS_Contributions, where),
      erPaid: amount(a.ER_Paid, where),
    });
  }
  return { rows, more: d.exceededTransferLimit === true };
}

/** A placeholder row: "-" for organization, job and work group, no pay, no year. */
export const isPlaceholder = (r: LvRow): boolean =>
  r.year === null &&
  r.organization === "-" &&
  r.job === "-" &&
  r.workGroup === "-" &&
  r.gross === 0 &&
  r.base === 0;

/**
 * Every page, rows grouped by year; the row count must equal the server's, and every row must have
 * a year but placeholders, which are counted and set aside.
 */
export function readAllRows(
  pages: readonly string[],
  expected: number,
): { byYear: Map<number, LvRow[]>; placeholders: LvRow[] } {
  const byYear = new Map<number, LvRow[]>();
  const placeholders: LvRow[] = [];
  const seen = new Set<number>();
  let n = 0;
  for (const [i, p] of pages.entries()) {
    const { rows, more } = readPage(p);
    if (more !== i < pages.length - 1) throw new Error(`${p}: unexpected page end`);
    for (const r of rows) {
      if (seen.has(r.objectId)) throw new Error(`${p}: ObjectId ${r.objectId} twice`);
      seen.add(r.objectId);
      n++;
      if (r.year === null) {
        if (!isPlaceholder(r)) throw new Error(`${p}: ObjectId ${r.objectId} has no year`);
        placeholders.push(r);
        continue;
      }
      const list = byYear.get(r.year);
      if (list === undefined) byYear.set(r.year, [r]);
      else list.push(r);
    }
  }
  if (n !== expected) throw new Error(`The pages hold ${n} rows; the table has ${expected}`);
  return { byYear, placeholders };
}

/**
 * An organization's agency, from the code it starts with ("FR - Suppression" is the Department of
 * Fire and Rescue's Suppression division), and the division: the organization's own name after the
 * code, or the whole name when it starts with another code folded into the agency (CD_BS, PW_OM).
 */
export function organizationAgency(org: string): { code: string; name: string; division: string } {
  const head = org.split(" ")[0]!;
  for (const a of LV_AGENCIES)
    for (const prefix of a.prefixes) {
      if (head !== prefix) continue;
      const rest = org
        .slice(prefix.length)
        .replace(/^\s*-\s*/, "")
        .trim();
      return {
        code: a.code,
        name: a.name,
        division: prefix !== a.code || rest === "" ? org : rest,
      };
    }
  throw new Error(`Organization with no agency: "${org}"`);
}

/** Regular, overtime and other pay of one row. */
export function rowPay(r: LvRow): { regular: number; overtime: number; other: number } {
  return {
    regular: r.base,
    overtime: r.overtime,
    other: r.longevity + r.other + r.separation + r.buybacks,
  };
}

export interface LvYear {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  people: number;
  /** Rows whose Gross_Wages differ from the sum of their pay columns by more than a cent. */
  grossMismatches: number;
}

/**
 * One year's rows to positions and earnings. A person's rows are their positions (a few a year
 * change organization or job); the one that paid them the most base pay comes first, and the
 * shared rule keeps that order, as no position has a rate or an FTE. The work group stands in for
 * the schedule: the hourly work group is "other", every other one "full_time". `active` says who
 * counts in the headcount.
 */
export function toShared(rows: readonly LvRow[], active: (person: string) => boolean): LvYear {
  const by = new Map<string, LvRow[]>();
  let grossMismatches = 0;
  for (const r of rows) {
    const list = by.get(r.person);
    if (list === undefined) by.set(r.person, [r]);
    else list.push(r);
    const p = rowPay(r);
    if (Math.abs(r.gross - (p.regular + p.overtime + p.other)) > 0.01) grossMismatches++;
  }
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  for (const [person, list] of by) {
    const sorted = [...list].sort(
      (a, b) => b.base - a.base || b.gross - a.gross || a.objectId - b.objectId,
    );
    const on = active(person);
    for (const r of sorted) {
      const ag = organizationAgency(r.organization);
      positions.push({
        person,
        active: on,
        agency: { code: ag.code, name: ag.name },
        division: ag.division,
        job: r.job === "" ? "Job not given" : r.job,
        schedule: r.workGroup === HOURLY_WORK_GROUP ? "other" : "full_time",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
      earnings.push({ person, ...rowPay(r), total: r.gross });
    }
  }
  return { positions, earnings, rows: rows.length, people: by.size, grossMismatches };
}
