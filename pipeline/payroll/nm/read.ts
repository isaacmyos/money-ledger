// Read New Mexico's name-free yearly files (fetch.ts) into the shared row shapes (lib/types.ts), and
// the portal's branch summaries for the checks. Every filled row is one position held by one
// person: the person key is the row number, made here, kept in memory and never written. Vacant
// rows are counted and left out. The file gives no rate the shared aggregation can read as a
// full-time salary and no date of hire into service (config.ts), so `annualRate` and `hired` are
// null; the salaries are summed here for the Census check and the cross-check. A missing column,
// an unknown status, a name kind that doesn't match the status, or a filled row with no
// organization stops the run.
import { readFileSync } from "node:fs";
import { csvFileRecords } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { NM_BRANCH_COLUMNS, NM_COLUMNS } from "./config.ts";
import { capture, firstOf, itemAt, must } from "../../../shared/must.ts";

export interface NmYearRows {
  /** Filled positions, one person each. */
  positions: PositionRow[];
  rows: number;
  filled: number;
  vacant: number;
  /** Filled positions by the kind of name the export had: classified or named (exempt). */
  classified: number;
  named: number;
  /** Annual salaries of the filled positions as written, summed exactly, then rounded to cents. */
  salaryCents: number;
  /** Filled positions whose position hire date is inside the fiscal year, or after it ends. */
  hiredInYear: number;
  hiredAfterYear: number;
  /** The latest position hire date after the year's end, as an ISO date (null if none). */
  latestHire: string | null;
  /** The earliest position hire date (ISO). */
  earliestHire: string | null;
  /** Filled rows identical to the row before them in every column but the row number. */
  adjacentRepeats: number;
  /** Filled positions with an annual salary under $30,000. */
  under30k: number;
  /** Filled positions with no annual salary, or no position hire date (run.ts stops on either). */
  noSalary: number;
  noHireDate: number;
  /** Filled positions with no job title (run.ts stops on any in a published year). */
  noTitle: number;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/** "08/31/2024" (fiscal 2022 on) or "Jun 16, 2007" (earlier files) to an ISO date. */
export function nmDate(s: string, where: string): string {
  const t = s.trim();
  let m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  m = /^([A-Za-z]{3}) (\d{1,2}), (\d{4})$/.exec(t);
  const month = m ? MONTHS[capture(m, 1).toLowerCase()] : undefined;
  if (m && month !== undefined)
    return `${m[3]}-${String(month).padStart(2, "0")}-${capture(m, 2).padStart(2, "0")}`;
  throw new Error(`${where}: not a date: "${s}"`);
}

/** Amounts are summed exactly in units of 10^-16 dollars (the files write up to 16 decimals). */
const SCALE = 10n ** 16n;

/** Dollars as written ("97507.31952", "95000") to an exact scaled integer (see SCALE). */
export function nmAmount(s: string, where: string): bigint {
  const t = s.trim();
  if (!/^\d+(\.\d+)?$/.test(t)) throw new Error(`${where}: not an amount: "${s}"`);
  const [whole = "0", frac = ""] = t.split(".");
  return BigInt(whole) * SCALE + BigInt((frac + "0".repeat(16)).slice(0, 16));
}

/** A scaled amount (see SCALE) to whole cents, rounded half up. */
export const toCents = (x: bigint): number => Number((x * 100n + SCALE / 2n) / SCALE);

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** One fiscal year's name-free file. */
export async function readNmYear(path: string, fy: number): Promise<NmYearRows> {
  const out: NmYearRows = {
    positions: [],
    rows: 0,
    filled: 0,
    vacant: 0,
    classified: 0,
    named: 0,
    salaryCents: 0,
    hiredInYear: 0,
    hiredAfterYear: 0,
    latestHire: null,
    earliestHire: null,
    adjacentRepeats: 0,
    under30k: 0,
    noSalary: 0,
    noHireDate: 0,
    noTitle: 0,
  };
  const start = `${fy - 1}-07-01`;
  const end = `${fy}-06-30`;
  let header: string[] | null = null;
  let prev: string | null = null;
  let salary = 0n;
  for await (const r of csvFileRecords(path)) {
    if (header === null) {
      header = Object.keys(r);
      for (const c of NM_COLUMNS)
        if (!header.includes(c)) throw new Error(`FY${fy}: no ${c} column (${header.join(", ")})`);
      if (header.some((h) => /name/i.test(h) && h !== "Name Kind"))
        throw new Error(`FY${fy}: a name column (${header.join(", ")})`);
    }
    out.rows++;
    const where = `FY${fy} row ${r.Row}`;
    const status = must(r.Status, "r.Status").trim();
    const kind = must(r["Name Kind"], 'r["Name Kind"]').trim();
    if (status === "Vacant") {
      if (kind !== "vacant") throw new Error(`${where}: vacant, but the name kind is ${kind}`);
      out.vacant++;
      prev = null;
      continue;
    }
    if (status !== "Filled") throw new Error(`${where}: status "${status}"`);
    if (kind !== "classified" && kind !== "named")
      throw new Error(`${where}: filled, but the name kind is ${kind}`);
    out.filled++;
    if (kind === "classified") out.classified++;
    else out.named++;
    const agency = clean(must(r.Organization, "r.Organization"));
    const job = clean(must(r.Position, "r.Position"));
    if (agency === "") throw new Error(`${where}: no organization`);
    if (job === "") out.noTitle++;
    const amount = nmAmount(must(r["Annual Salary"], 'r["Annual Salary"]'), where);
    if (amount <= 0n) out.noSalary++;
    salary += amount;
    if (amount < 30_000n * SCALE) out.under30k++;
    const hired =
      must(r["Position Hire Date"], 'r["Position Hire Date"]').trim() === ""
        ? null
        : nmDate(must(r["Position Hire Date"], 'r["Position Hire Date"]'), where);
    if (hired === null) out.noHireDate++;
    else {
      if (hired >= start && hired <= end) out.hiredInYear++;
      if (hired > end) {
        out.hiredAfterYear++;
        if (out.latestHire === null || hired > out.latestHire) out.latestHire = hired;
      }
      if (out.earliestHire === null || hired < out.earliestHire) out.earliestHire = hired;
    }
    const sig = [kind, job, agency, hired, r["Mid Point Salary"], r["Annual Salary"]].join("|");
    if (sig === prev) out.adjacentRepeats++;
    prev = sig;
    out.positions.push({
      person: `r${r.Row}`,
      active: true,
      agency: { code: null, name: agency },
      division: null,
      job: job || "Title not given",
      // No full- or part-time field and no appointment type (config.ts).
      schedule: "other",
      temporary: false,
      // Annual salaries can't be read as full-time salaries without a schedule (config.ts).
      annualRate: null,
      fte: null,
      // Position Hire Date isn't a hire into service (config.ts).
      hired: null,
    });
  }
  if (header === null) throw new Error(`FY${fy}: empty file`);
  out.salaryCents = toCents(salary);
  return out;
}

export interface NmBranchRow {
  branch: string;
  positions: number;
  filled: number;
  vacant: number;
  /** Cumulative Annual Salary as the portal writes it, in dollars (floating point). */
  salary: number;
}

/** The portal's branch summary for one year: All, Executive, Judicial, Legislative. */
export function readNmBranches(path: string, fy: number): Map<string, NmBranchRow> {
  const lines = readFileSync(path, "utf8")
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const header = firstOf(lines)
    .split(",")
    .map((h) => h.trim());
  for (const c of NM_BRANCH_COLUMNS)
    if (!header.includes(c)) throw new Error(`FY${fy} branches: no ${c} column`);
  const at = (c: string) => header.indexOf(c);
  const out = new Map<string, NmBranchRow>();
  for (const line of lines.slice(1)) {
    const cells = line.split(",");
    const num = (c: string) => {
      const v = Number(cells[at(c)]);
      if (!Number.isFinite(v)) throw new Error(`FY${fy} branches: ${c} "${cells[at(c)]}"`);
      return v;
    };
    const branch = itemAt(cells, at("Branch")).trim();
    out.set(branch, {
      branch,
      positions: num("# of Positions"),
      filled: num("Filled"),
      vacant: num("Vacant"),
      salary: num("Cumulative Annual Salary"),
    });
  }
  for (const b of ["All", "Executive", "Judicial", "Legislative"])
    if (!out.has(b)) throw new Error(`FY${fy} branches: no ${b} row`);
  return out;
}
