// Read one fiscal year of Vermont's payroll (the name-free CSV fetch.ts caches) into the shared row
// shapes (lib/types.ts). Columns are found by header name; a missing or extra column, an amount that
// isn't a number, a job type or agency field we don't know, or a row with no person key stops the
// run. The file has no names in it to read: the person key is the opaque row identifier the portal
// computed (config.ts), which stays in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow, Schedule } from "../lib/types.ts";
import { isTemporaryType, ROW_COLUMNS, VT_OTHER_TYPES, VT_PERMANENT, vtOrg } from "./config.ts";
import { readSodaRows } from "../../lib/soda.ts";
import { firstOf, itemAt } from "../../../shared/must.ts";

/** One row of the file, as read. Amounts in cents. */
export interface VtRow {
  person: string;
  agency: string;
  department: string;
  title: string;
  /** The publisher's job type; "" when the row has none. */
  jobType: string;
  pay: number;
  overtime: number;
  other: number;
  total: number;
}

export interface VtYearFile {
  year: number;
  rows: VtRow[];
  /** Sums of the columns as written, in cents. */
  sums: { pay: number; overtime: number; other: number; total: number };
  /** Rows whose pay, overtime and other pay don't add up to their total pay. */
  unbalanced: number;
  /** Rows with total pay of zero or less (corrections). */
  nonPositive: number;
  /** Rows with no job type. */
  noJobType: number;
}

/** An amount as SODA writes it ("60360", "65358.91", "-23.28"), to cents. */
export function vtCents(v: string, where: string): number {
  const s = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  return Math.round(Number(s) * 100);
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export async function readVtFile(path: string, year: number): Promise<VtYearFile> {
  const out: VtYearFile = {
    year,
    rows: [],
    sums: { pay: 0, overtime: 0, other: 0, total: 0 },
    unbalanced: 0,
    nonPositive: 0,
    noJobType: 0,
  };
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
  for await (const r of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (idx === null) {
      const header = r.map((h) => h.trim());
      for (const c of ROW_COLUMNS)
        if (!header.includes(c))
          throw new Error(`fiscal ${year}: no ${c} column (columns: ${header.join(", ")})`);
      for (const h of header)
        if (!(ROW_COLUMNS as readonly string[]).includes(h))
          throw new Error(`fiscal ${year}: unexpected column ${h}: the answer must hold no other`);
      idx = Object.fromEntries(ROW_COLUMNS.map((c) => [c, header.indexOf(c)])) as Index;
      continue;
    }
    const where = `fiscal ${year} line ${line}`;
    const person = text(r[idx.person]);
    if (!/^row-[\w.~-]+$/.test(person)) throw new Error(`${where}: no person key`);
    const agency = text(r[idx.agency]);
    const department = text(r[idx.department]);
    const title = text(r[idx.title]);
    if (agency === "" || department === "" || title === "")
      throw new Error(`${where}: no agency, department or job title`);
    const jobType = text(r[idx.job_type]);
    if (jobType === "") out.noJobType++;
    else if (
      !(VT_PERMANENT as readonly string[]).includes(jobType) &&
      !(VT_OTHER_TYPES as readonly string[]).includes(jobType) &&
      !isTemporaryType(jobType)
    )
      throw new Error(`${where}: unknown job type "${jobType}"`);
    const row: VtRow = {
      person,
      agency,
      department,
      title,
      jobType,
      pay: vtCents(r[idx.pay] ?? "", `${where} pay`),
      overtime: vtCents(r[idx.overtime] ?? "", `${where} overtime`),
      other: vtCents(r[idx.other] ?? "", `${where} other`),
      total: vtCents(r[idx.total] ?? "", `${where} total`),
    };
    if (row.pay + row.overtime + row.other !== row.total) out.unbalanced++;
    if (row.total <= 0) out.nonPositive++;
    out.sums.pay += row.pay;
    out.sums.overtime += row.overtime;
    out.sums.other += row.other;
    out.sums.total += row.total;
    out.rows.push(row);
  }
  if (out.rows.length === 0) throw new Error(`fiscal ${year}: no rows`);
  return out;
}

/** The portal's own figures for a year (totals-fy<year>.json). Amounts in cents. */
export interface VtTotals {
  rows: number;
  pay: number;
  overtime: number;
  other: number;
  total: number;
  /** Rows without the multiple-record flag. */
  single: number;
  /** Distinct names among flagged rows (only the count comes back). */
  multiNames: number;
  unbalanced: number;
  nonPositive: number;
}

export function readVtTotals(path: string, year: number): VtTotals {
  const json = readSodaRows(path);
  if (!Array.isArray(json) || json.length !== 1)
    throw new Error(`fiscal ${year}: totals answer not one row`);
  const r = firstOf(json);
  const num = (k: string) => {
    const v = r[k];
    if (v === undefined || !/^-?\d+(\.\d+)?$/.test(v))
      throw new Error(`fiscal ${year}: totals ${k} is "${v}"`);
    return Number(v);
  };
  const c = (k: string) => vtCents(r[k] ?? "", `fiscal ${year} totals ${k}`);
  return {
    rows: num("rows"),
    pay: c("sum_pay"),
    overtime: c("sum_overtime"),
    other: c("sum_other"),
    total: c("sum_total"),
    single: num("single"),
    multiNames: num("multinames"),
    unbalanced: num("unbalanced"),
    nonPositive: num("nonpositive"),
  };
}

/** The job type as a schedule: the stand-in fields.schedule declares (run.ts). */
export function vtSchedule(jobType: string): Schedule {
  return (VT_PERMANENT as readonly string[]).includes(jobType) ? "full_time" : "other";
}

export interface VtYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Distinct person keys in the year. */
  people: number;
  /** People with more than one row in the year. */
  multiRow: number;
  /** People with rows in more than one of the site's agencies. */
  multiAgency: number;
  /** People whose rows net to zero or less: not counted in the headcount. */
  notPaid: number;
  /** People counted in a job with no job type. */
  noJobTypeCounted: number;
}

/**
 * One year's rows as positions and earnings. A person held a position in the year when their rows
 * net to more than zero; they are counted in their main row: a classified or exempt row before any
 * other (the shared rule's schedule rank), then the row that paid them the most (rows are passed
 * best first, so the shared rule's last tie-break, the publisher's order, picks it).
 */
export function vtYearRows(file: VtYearFile): VtYearRows {
  const byPerson = new Map<string, VtRow[]>();
  for (const r of file.rows) {
    const list = byPerson.get(r.person);
    if (list === undefined) byPerson.set(r.person, [r]);
    else list.push(r);
  }
  const out: VtYearRows = {
    positions: [],
    earnings: [],
    people: byPerson.size,
    multiRow: 0,
    multiAgency: 0,
    notPaid: 0,
    noJobTypeCounted: 0,
  };
  for (const [person, rows] of byPerson) {
    if (rows.length > 1) out.multiRow++;
    rows.sort((a, b) => b.total - a.total);
    const orgs = rows.map((r) => vtOrg(r.agency, r.department));
    if (new Set(orgs.map((o) => o.agency)).size > 1) out.multiAgency++;
    const held = rows.reduce((s, r) => s + r.total, 0) > 0;
    if (!held) out.notPaid++;
    const ranked = rows
      .map((r, i) => ({ r, i }))
      .sort(
        (a, b) =>
          Number(vtSchedule(a.r.jobType) !== "full_time") -
            Number(vtSchedule(b.r.jobType) !== "full_time") || a.i - b.i,
      );
    if (held && firstOf(ranked).r.jobType === "") out.noJobTypeCounted++;
    for (const [i, r] of rows.entries()) {
      const org = itemAt(orgs, i);
      out.positions.push({
        person,
        active: held,
        agency: { code: null, name: org.agency },
        division: org.division,
        job: r.title,
        // No full- or part-time field: the job type stands in (fields.schedule "proxy").
        schedule: vtSchedule(r.jobType),
        temporary: isTemporaryType(r.jobType),
        // No pay rate, annual salary or hire date is published.
        annualRate: null,
        fte: null,
        hired: null,
      });
      out.earnings.push({
        person,
        regular: r.pay / 100,
        overtime: r.overtime / 100,
        other: r.other / 100,
        total: r.total / 100,
      });
    }
  }
  return out;
}
