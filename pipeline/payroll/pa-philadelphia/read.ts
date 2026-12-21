// Read one calendar year of Philadelphia's payroll (the name-free CSV fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown
// salary type, a department with no name, or a person with two rows in one quarter stops the run.
// The file has no names in it to read: the person key is the opaque row id Carto computed
// (config.ts `rowsQuery`).
import { createReadStream, readFileSync } from "node:fs";
import { csvRecords, csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import {
  PHL_DEPARTMENT_ALIASES,
  PHL_IMPLAUSIBLE_QUARTER,
  PHL_LAST_QUARTER,
  PHL_PART_TIME_TITLES,
  PHL_SALARY_TYPES,
  PHL_TEMPORARY_TITLE,
} from "./config.ts";
import { firstOf } from "../../../shared/must.ts";

const COLUMNS = [
  "person",
  "quarter",
  "department_number",
  "department_name",
  "title",
  "salary_type",
  "base_salary",
  "base_gross_pay_qtd",
  "overtime_gross_pay_qtd",
  "longevity_gross_pay_qtd",
  "post_separation_gross_pay_qtd",
  "miscellaneous_gross_pay_qtd",
] as const;

/** Cents from a decimal string as written ("-7029.87", "160522.9", ""), without float error. */
export function centsOf(s: string | undefined, where = ""): number {
  const t = (s ?? "").trim();
  if (t === "") return 0;
  if (!/^-?\d+(\.\d*)?$/.test(t)) throw new Error(`${where}: not an amount: "${t}"`);
  const neg = t.startsWith("-");
  const [whole = "0", frac = ""] = t.replace("-", "").split(".");
  const c = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  return neg ? -c : c;
}

/** Department numbers and the names they carry (departments.csv). */
export interface PhlDepartments {
  /** Department number to the name it carries in the latest year that names it. */
  nameOf: Map<string, string>;
}

export async function readPhlDepartments(path: string): Promise<PhlDepartments> {
  const nameOf = new Map<string, string>();
  const latest = new Map<string, number>();
  for await (const r of csvRecords(createReadStream(path, { encoding: "utf8" }))) {
    const name = (r.department_name ?? "").trim();
    const code = PHL_DEPARTMENT_ALIASES[name] ?? String(Number(r.department_number));
    if (name === "" || code === "NaN") throw new Error(`departments: bad row ${JSON.stringify(r)}`);
    if (PHL_DEPARTMENT_ALIASES[name] !== undefined) continue;
    const y = Number(r.last_year);
    if (y > (latest.get(code) ?? 0)) {
      latest.set(code, y);
      nameOf.set(code, name);
    }
  }
  for (const [name, code] of Object.entries(PHL_DEPARTMENT_ALIASES))
    if (!nameOf.has(code)) throw new Error(`Alias "${name}": no department ${code}`);
  return { nameOf };
}

export interface PhlNetted {
  quarter: number;
  department: string;
  title: string;
  /** Base and miscellaneous pay as written, and what base pay is after netting, in cents. */
  base: number;
  miscellaneous: number;
  netted: number;
}

export interface PhlYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Rows by quarter. */
  rowsByQuarter: Map<number, number>;
  rows: number;
  /** Sum of the five pay columns as written, in cents. */
  totalCents: number;
  /** Fourth-quarter rows paid base pay, by salary type (before people are counted once). */
  bySalaryType: Map<string, number>;
  /** Fourth-quarter rows with a row but no base pay (not counted as employees). */
  lastQuarterUnpaid: number;
  /** Rows whose base pay held an entry and its reversal (netted). */
  netted: PhlNetted[];
  /** Negative pay figures, as written. */
  negatives: number;
}

export async function readPhlYear(
  path: string,
  year: number,
  departments: PhlDepartments,
): Promise<PhlYearRows> {
  const out: PhlYearRows = {
    positions: [],
    earnings: [],
    rowsByQuarter: new Map(),
    rows: 0,
    totalCents: 0,
    bySalaryType: new Map(),
    lastQuarterUnpaid: 0,
    netted: [],
    negatives: 0,
  };
  const seen = new Set<string>();
  let col: Record<(typeof COLUMNS)[number], number> | null = null;
  let line = 0;
  for await (const c of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<(typeof COLUMNS)[number], number>;
      for (const n of COLUMNS) {
        const i = c.indexOf(n);
        if (i < 0) throw new Error(`${year}: no ${n} column (columns: ${c.join(", ")})`);
        o[n] = i;
      }
      col = o;
      continue;
    }
    const cell = (i: number) => (c[i] ?? "").trim();
    const where = `${year} line ${line}`;
    const person = cell(col.person);
    if (person === "") throw new Error(`${where}: no person key`);
    const quarter = Number(cell(col.quarter));
    if (![1, 2, 3, 4].includes(quarter))
      throw new Error(`${where}: quarter "${cell(col.quarter)}"`);
    if (seen.has(`${person} ${quarter}`))
      throw new Error(`${where}: a person with two rows in quarter ${quarter}`);
    seen.add(`${person} ${quarter}`);
    out.rowsByQuarter.set(quarter, (out.rowsByQuarter.get(quarter) ?? 0) + 1);
    out.rows++;

    const deptName = cell(col.department_name);
    const code = PHL_DEPARTMENT_ALIASES[deptName] ?? String(Number(cell(col.department_number)));
    const agencyName = departments.nameOf.get(code);
    if (agencyName === undefined) throw new Error(`${where}: department ${code} has no name`);
    const salaryType = cell(col.salary_type);
    if (!PHL_SALARY_TYPES.has(salaryType)) throw new Error(`${where}: salary type "${salaryType}"`);
    const title = cell(col.title).replace(/\s+/g, " ");

    let base = centsOf(cell(col.base_gross_pay_qtd), where);
    const overtime = centsOf(cell(col.overtime_gross_pay_qtd), where);
    const longevity = centsOf(cell(col.longevity_gross_pay_qtd), where);
    const postSeparation = centsOf(cell(col.post_separation_gross_pay_qtd), where);
    let misc = centsOf(cell(col.miscellaneous_gross_pay_qtd), where);
    const parts = [base, overtime, longevity, postSeparation, misc];
    out.totalCents += parts.reduce((s, x) => s + x, 0);
    if (parts.some((x) => x < 0)) out.negatives++;
    if (base > PHL_IMPLAUSIBLE_QUARTER * 100) {
      // An entry and its reversal (config.ts): net them, so regular and other pay aren't swollen
      // by the same amount in opposite directions. The row's total is unchanged.
      if (misc >= 0 || -misc > base)
        throw new Error(`${where}: base pay of ${base / 100} in one quarter, not offset`);
      out.netted.push({
        quarter,
        department: agencyName,
        title,
        base,
        miscellaneous: misc,
        netted: base + misc,
      });
      base += misc;
      misc = 0;
    }
    // Each row is one quarter's pay: the parts of a person's year.
    out.earnings.push({
      person,
      regular: base / 100,
      overtime: overtime / 100,
      other: (longevity + postSeparation + misc) / 100,
      total: null,
    });

    if (quarter !== PHL_LAST_QUARTER) continue;
    const active = base > 0;
    if (!active) {
      out.lastQuarterUnpaid++;
      continue;
    }
    out.bySalaryType.set(salaryType, (out.bySalaryType.get(salaryType) ?? 0) + 1);
    const salaried = salaryType === "Salaried";
    const schedule = !salaried
      ? "other"
      : PHL_PART_TIME_TITLES.has(title)
        ? "part_time"
        : "full_time";
    const rate = salaried ? Number(cell(col.base_salary) || "0") : 0;
    out.positions.push({
      person,
      active,
      agency: { code, name: agencyName },
      division: null,
      job: title || "Title not given",
      schedule,
      temporary: PHL_TEMPORARY_TITLE.test(title),
      annualRate: rate > 0 ? rate : null,
      fte: null,
      hired: null,
    });
  }
  if (out.rows === 0) throw new Error(`${year}: no rows`);
  return out;
}

/** The portal's sums by year and quarter (totals.csv), in cents. */
export interface PhlQuarterTotal {
  year: number;
  quarter: number;
  rows: number;
  paidBase: number;
  base: number;
  overtime: number;
  longevity: number;
  postSeparation: number;
  miscellaneous: number;
}

export function readPhlTotals(path: string): PhlQuarterTotal[] {
  const lines = readFileSync(path, "utf8").trim().split(/\r?\n/);
  const head = firstOf(lines).split(",");
  const at = (name: string) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`totals: no ${name} column`);
    return i;
  };
  const i = {
    year: at("calendar_year"),
    quarter: at("quarter"),
    rows: at("rows"),
    paidBase: at("paid_base"),
    base: at("base"),
    overtime: at("overtime"),
    longevity: at("longevity"),
    postSeparation: at("post_separation"),
    miscellaneous: at("miscellaneous"),
  };
  return lines.slice(1).map((l) => {
    const c = l.split(",");
    return {
      year: Number(c[i.year]),
      quarter: Number(c[i.quarter]),
      rows: Number(c[i.rows]),
      paidBase: Number(c[i.paidBase]),
      base: centsOf(c[i.base], "totals"),
      overtime: centsOf(c[i.overtime], "totals"),
      longevity: centsOf(c[i.longevity], "totals"),
      postSeparation: centsOf(c[i.postSeparation], "totals"),
      miscellaneous: centsOf(c[i.miscellaneous], "totals"),
    };
  });
}

/** A quarter's pay, all five columns, in cents. */
export const quarterCents = (t: PhlQuarterTotal) =>
  t.base + t.overtime + t.longevity + t.postSeparation + t.miscellaneous;
