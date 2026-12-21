// Read one calendar year of Connecticut's payroll (the name-free CSVs fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown
// employee class or schedule, a record with no person key or an agency with no code stops the run.
// The files have no names in them to read: the person key is the opaque record identifier the
// portal computed (config.ts `payQuery`).
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow, Schedule } from "../lib/types.ts";
import { CT_AGENCY_ALIASES, CT_CLASSES } from "./config.ts";
import { capture, entryOf, firstOf } from "../../../shared/must.ts";

async function* records<C extends string>(
  path: string,
  columns: readonly C[],
  label: string,
): AsyncGenerator<{ cell: (c: C) => string; line: number }> {
  let col: Record<C, number> | null = null;
  let line = 0;
  for await (const r of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<C, number>;
      for (const n of columns) {
        const i = r.indexOf(n);
        if (i < 0) throw new Error(`${label}: no ${n} column (columns: ${r.join(", ")})`);
        o[n] = i;
      }
      col = o;
      continue;
    }
    const c = col;
    yield { cell: (n: C) => (r[c[n]] ?? "").trim(), line };
  }
}

/** Dollars as written to cents, exactly (no floating-point sums). */
export function toCents(s: string, where: string): number {
  const t = s.trim();
  if (t === "") return 0;
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new Error(`${where}: not an amount: "${s}"`);
  const neg = t.startsWith("-");
  const [whole = "0", frac = ""] = (neg ? t.slice(1) : t).split(".");
  const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  // Sums of two-decimal amounts never carry a third decimal; stop if one does.
  if (/[1-9]/.test(frac.slice(2))) throw new Error(`${where}: more than cents: "${s}"`);
  return neg ? -c : c;
}

/** Union-find over record identifiers: records with a common person key are one person. */
class People {
  private parent = new Map<string, string>();
  find(x: string): string {
    let root = x;
    for (let p = this.parent.get(root); p !== undefined && p !== root; p = this.parent.get(root))
      root = p;
    if (!this.parent.has(x)) this.parent.set(x, x);
    // Point every record on the path straight at the root.
    for (let y = x; y !== root;) {
      const next: string = entryOf(this.parent, y);
      this.parent.set(y, root);
      y = next;
    }
    return root;
  }
  join(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb);
  }
}

export interface CtPay {
  /** Each employment record's person (the smallest record identifier of the person's records). */
  personOf: Map<string, string>;
  earnings: EarningsRow[];
  rows: number;
  checks: number;
  /** Column sums as written, in cents. */
  cents: { regular: number; overtime: number; other: number; gross: number };
  /** Records seen under more than one hire date (one record, two rows). */
  splitRecords: number;
}

const PAY_COLUMNS = [
  "rec",
  "person",
  "regular_pay",
  "overtime_pay",
  "other_pay",
  "gross_pay",
  "checks",
] as const;

export async function readCtPay(path: string, year: number): Promise<CtPay> {
  const people = new People();
  const raw: { rec: string; regular: number; overtime: number; other: number; gross: number }[] =
    [];
  const cents = { regular: 0, overtime: 0, other: 0, gross: 0 };
  const seen = new Set<string>();
  let splitRecords = 0;
  let checks = 0;
  for await (const { cell, line } of records(path, PAY_COLUMNS, `CT pay ${year}`)) {
    const where = `CT pay ${year} line ${line}`;
    const rec = cell("rec");
    const person = cell("person");
    if (rec === "" || person === "") throw new Error(`${where}: no record or person key`);
    if (seen.has(rec)) splitRecords++;
    seen.add(rec);
    people.join(rec, person);
    const r = {
      rec,
      regular: toCents(cell("regular_pay"), where),
      overtime: toCents(cell("overtime_pay"), where),
      other: toCents(cell("other_pay"), where),
      gross: toCents(cell("gross_pay"), where),
    };
    cents.regular += r.regular;
    cents.overtime += r.overtime;
    cents.other += r.other;
    cents.gross += r.gross;
    checks += Number(cell("checks"));
    raw.push(r);
  }
  if (raw.length === 0) throw new Error(`CT pay ${year}: no rows`);
  const personOf = new Map<string, string>();
  for (const rec of seen) personOf.set(rec, people.find(rec));
  // Gross pay a little above the three columns: the rest is counted as other pay (config.ts).
  const earnings: EarningsRow[] = raw.map((r) => ({
    person: entryOf(personOf, r.rec),
    regular: r.regular / 100,
    overtime: r.overtime / 100,
    other: (r.gross - r.regular - r.overtime) / 100,
    total: r.gross / 100,
  }));
  return { personOf, earnings, rows: raw.length, checks, cents, splitRecords };
}

const DECEMBER_COLUMNS = [
  "rec",
  "agency_code",
  "agency_name",
  "department_name",
  "job",
  "employee_class",
  "schedule",
  "job_kind",
  "rate",
  "hired",
  "terminated",
  "last_check",
  "december_regular",
] as const;

/** Agency code (aliases applied) to the name it carries in the latest file that names it. */
export async function readCtAgencyNames(paths: readonly string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const path of paths) {
    const count = new Map<string, Map<string, number>>();
    for await (const { cell } of records(path, DECEMBER_COLUMNS, path)) {
      const code = agencyCode(cell("agency_code"));
      const name = cell("agency_name");
      if (code === "" || name === "") continue;
      const m = count.get(code) ?? new Map<string, number>();
      m.set(name, (m.get(name) ?? 0) + 1);
      count.set(code, m);
    }
    // Later files overwrite earlier ones; within a file, the name on the most rows.
    for (const [code, m] of count)
      names.set(code, firstOf([...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)))[0]);
  }
  return names;
}

const agencyCode = (s: string) => {
  const c = s.trim().toUpperCase();
  return CT_AGENCY_ALIASES[c] ?? c;
};

/** "2025-12-26T00:00:00.000" or "2025-12-26" to an ISO date, or null. */
export function isoDate(s: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s.trim());
  if (m === null) return null;
  return Number.isNaN(Date.parse(`${m[1]}T00:00:00Z`)) ? null : capture(m, 1);
}

export interface CtDecember {
  positions: PositionRow[];
  /** Records with December checks, and those counted as employed on December 31. */
  records: number;
  active: number;
  /** Records paid regular pay in December whose termination date is on or before December 31. */
  terminated: number;
  /** Records with December checks but no regular pay in them (payouts, final checks, reversals). */
  noRegular: number;
  /** Active records with no usable hire date (missing, or after December 31). */
  noHire: number;
  /** Active records by employee class. */
  byClass: Map<string, number>;
}

export async function readCtDecember(
  path: string,
  year: number,
  headcountDate: string,
  personOf: ReadonlyMap<string, string>,
  agencyNames: ReadonlyMap<string, string>,
): Promise<CtDecember> {
  interface Row {
    get: (c: (typeof DECEMBER_COLUMNS)[number]) => string;
    lastCheck: string;
    regular: number;
    where: string;
  }
  const byRec = new Map<string, { rows: Row[]; regular: number; terminated: string | null }>();
  for await (const { cell, line } of records(path, DECEMBER_COLUMNS, `CT December ${year}`)) {
    const where = `CT December ${year} line ${line}`;
    const rec = cell("rec");
    if (rec === "") throw new Error(`${where}: no record key`);
    const snapshot = Object.fromEntries(DECEMBER_COLUMNS.map((c) => [c, cell(c)]));
    const row: Row = {
      get: (c) => snapshot[c] ?? "",
      lastCheck: cell("last_check"),
      regular: toCents(cell("december_regular"), where),
      where,
    };
    const e = byRec.get(rec) ?? { rows: [], regular: 0, terminated: null };
    e.rows.push(row);
    e.regular += row.regular;
    const t = isoDate(cell("terminated"));
    if (t !== null && (e.terminated === null || t > e.terminated)) e.terminated = t;
    byRec.set(rec, e);
  }
  const out: CtDecember = {
    positions: [],
    records: byRec.size,
    active: 0,
    terminated: 0,
    noRegular: 0,
    noHire: 0,
    byClass: new Map(),
  };
  for (const [rec, e] of byRec) {
    // The record as its last December check gives it (ties: the larger regular pay, then file order).
    const r = e.rows.reduce((a, b) =>
      b.lastCheck > a.lastCheck || (b.lastCheck === a.lastCheck && b.regular > a.regular) ? b : a,
    );
    const person = personOf.get(rec);
    if (person === undefined) throw new Error(`${r.where}: record has no pay in ${year}`);
    const cls = r.get("employee_class");
    const kind = CT_CLASSES[cls];
    if (kind === undefined) throw new Error(`${r.where}: employee class "${cls}" has no mapping`);
    const fp = r.get("schedule");
    if (fp !== "F" && fp !== "P") throw new Error(`${r.where}: full/part "${fp}"`);
    const schedule: Schedule = kind.other ? "other" : fp === "F" ? "full_time" : "part_time";
    const code = agencyCode(r.get("agency_code"));
    if (code === "") throw new Error(`${r.where}: no agency code`);
    const name = agencyNames.get(code) ?? `Agency ${code}`;
    let active = e.regular > 0;
    if (!active) out.noRegular++;
    else if (e.terminated !== null && e.terminated <= headcountDate) {
      out.terminated++;
      active = false;
    }
    const hired = isoDate(r.get("hired"));
    const hiredOk = hired !== null && hired <= headcountDate ? hired : null;
    if (active) {
      out.active++;
      out.byClass.set(cls, (out.byClass.get(cls) ?? 0) + 1);
      if (hiredOk === null) out.noHire++;
    }
    const rateText = r.get("rate");
    const rate = rateText === "" ? 0 : Number(rateText);
    if (!Number.isFinite(rate)) throw new Error(`${r.where}: annual rate "${rateText}"`);
    const department = r.get("department_name");
    out.positions.push({
      person,
      active,
      agency: { code, name },
      division: department === "" ? null : department,
      job: r.get("job").replace(/\s+/g, " ") || "Job not given",
      schedule,
      temporary: kind.temporary,
      annualRate: rate > 0 ? Math.round(rate * 100) / 100 : null,
      fte: null,
      hired: hiredOk,
    });
  }
  return out;
}
