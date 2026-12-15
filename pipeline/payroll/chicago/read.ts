// Read one payroll year of Chicago's payroll costing (the name-free CSV fetch.ts caches: pay summed
// by employee dataset ID, department code, title code and pay element, with the part paid in the
// year's last payroll period) into the shared row shapes (lib/types.ts). Columns are found by header
// name; a missing column, a name column, a blank amount, an unknown department or title code stops
// the run, and an unmapped pay element stops it in earningsFromPayLines. The person key is the
// City's employee dataset ID, which stays in memory.
import { createReadStream, readFileSync } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PayLine, PositionRow, Schedule } from "../lib/types.ts";
import { chiPayKind } from "./config.ts";

const COLUMNS = [
  "employee_dataset_id",
  "department_code",
  "title_code",
  "pay_element",
  "paid",
  "paid_last_period",
] as const;
type Col = (typeof COLUMNS)[number];

/** "D57 - Chicago Police Department" to "Chicago Police Department" (the code is its own column). */
export function stripCode(s: string, code: string): string {
  const t = s.trim().replace(/\s+/g, " ");
  const prefix = `${code} - `;
  return t.startsWith(prefix) ? t.slice(prefix.length).trim() : t;
}

/**
 * Codes to names (departments.json or titles.json): for each code, the name it carries in the
 * latest payroll year that names it, the one on more rows if a year has two (titles renamed).
 */
export function readCodeNames(
  path: string,
  codeKey: "department_code" | "title_code",
  nameKey: "department" | "title",
): Map<string, string> {
  const rows = JSON.parse(readFileSync(path, "utf8")) as Record<string, string | undefined>[];
  const best = new Map<string, { name: string; year: number; rows: number }>();
  for (const r of rows) {
    const code = r[codeKey]?.trim();
    const raw = r[nameKey];
    if (code === undefined || code === "" || raw === undefined) continue;
    const name = stripCode(raw, code);
    if (name === "") continue;
    const year = Number(r.last_year);
    const n = Number(r.rows);
    const b = best.get(code);
    if (b === undefined || year > b.year || (year === b.year && n > b.rows))
      best.set(code, { name, year, rows: n });
  }
  return new Map([...best].map(([k, v]) => [k, v.name]));
}

export interface RosterSchedules {
  /** Job title (upper case, as the roster writes it) to full-time and part-time people. */
  byTitle: Map<string, { full: number; part: number }>;
  full: number;
  part: number;
}

/** The current roster's people by job title and schedule (roster-schedules.json). */
export function readRosterSchedules(path: string): RosterSchedules {
  const rows = JSON.parse(readFileSync(path, "utf8")) as {
    job_titles?: string;
    full_or_part_time?: string;
    people: string;
  }[];
  const out: RosterSchedules = { byTitle: new Map(), full: 0, part: 0 };
  for (const r of rows) {
    const title = (r.job_titles ?? "").trim().replace(/\s+/g, " ").toUpperCase();
    const n = Number(r.people);
    const t = out.byTitle.get(title) ?? { full: 0, part: 0 };
    if (r.full_or_part_time === "F") {
      t.full += n;
      out.full += n;
    } else if (r.full_or_part_time === "P") {
      t.part += n;
      out.part += n;
    } else throw new Error(`Roster: schedule "${r.full_or_part_time}" for ${title}`);
    out.byTitle.set(title, t);
  }
  return out;
}

/**
 * A job title's schedule: what most of the current roster's people in that title work; "other"
 * (not known) for a title the current roster doesn't have.
 */
export function scheduleOf(title: string, roster: RosterSchedules): Schedule {
  const t = roster.byTitle.get(title.toUpperCase());
  if (t === undefined) return "other";
  return t.part > t.full ? "part_time" : "full_time";
}

export interface ChiYearRows {
  positions: PositionRow[];
  lines: PayLine[];
  rows: number;
  /** Sum of the amount column as written, in cents, every pay element included. */
  totalCents: number;
  /** Expense reimbursements and mileage left out, in cents. */
  notPayCents: number;
  /** People on the payroll at the end of the year, by department code (before the primary pick). */
  activePositions: number;
  /** Active people whose title the current roster doesn't have (schedule not known). */
  scheduleUnknownTitles: Set<string>;
}

const money = (s: string, where: string): number => {
  const t = s.trim();
  if (t === "") throw new Error(`${where}: a blank amount`);
  const v = Number(t);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return v;
};

export async function readChiYear(
  path: string,
  year: number,
  departments: ReadonlyMap<string, string>,
  titles: ReadonlyMap<string, string>,
  roster: RosterSchedules,
): Promise<ChiYearRows> {
  const out: ChiYearRows = {
    positions: [],
    lines: [],
    rows: 0,
    totalCents: 0,
    notPayCents: 0,
    activePositions: 0,
    scheduleUnknownTitles: new Set(),
  };
  // Regular pay in the year's last period, by person, department and title, in cents.
  const last = new Map<string, Map<string, number>>();
  let idx: Record<Col, number> | null = null;
  let line = 0;
  for await (const cells of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    const where = `Chicago ${year} line ${line}`;
    if (idx === null) {
      const found = {} as Record<Col, number>;
      for (const c of COLUMNS) {
        const i = cells.indexOf(c);
        if (i < 0) throw new Error(`${where}: no ${c} column (columns: ${cells.join(", ")})`);
        found[c] = i;
      }
      for (const h of cells)
        if (/name|^employee$/i.test(h)) throw new Error(`${where}: a name column (${h})`);
      idx = found;
      continue;
    }
    const i = idx;
    const get = (c: Col) => (cells[i[c]] ?? "").trim();
    const person = get("employee_dataset_id");
    if (person === "") throw new Error(`${where}: no employee dataset ID`);
    const dept = get("department_code");
    const title = get("title_code");
    if (!departments.has(dept)) throw new Error(`${where}: department code "${dept}" has no name`);
    if (!titles.has(title)) throw new Error(`${where}: title code "${title}" has no name`);
    const element = get("pay_element");
    const paid = money(get("paid"), where);
    const inLast = money(get("paid_last_period"), where);
    out.rows++;
    out.totalCents += Math.round(paid * 100);
    const kind = chiPayKind(element);
    if (kind === null) out.notPayCents += Math.round(paid * 100);
    out.lines.push({ person, payType: element, amount: paid });
    if (kind !== "regular") continue;
    const key = `${dept}\t${title}`;
    let m = last.get(person);
    if (m === undefined) last.set(person, (m = new Map()));
    m.set(key, (m.get(key) ?? 0) + Math.round(inLast * 100));
  }
  if (out.rows === 0) throw new Error(`Chicago ${year}: no rows`);

  // Positions: each department and title that paid a person regular pay in the year, the one that
  // paid the most in the last period first (the shared primary-position rule keeps that order).
  for (const [person, m] of last) {
    const list = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    for (const [key, cents] of list) {
      const [dept, title] = key.split("\t") as [string, string];
      const job = titles.get(title)!;
      const active = cents > 0;
      const schedule = scheduleOf(job, roster);
      if (active) {
        out.activePositions++;
        if (schedule === "other") out.scheduleUnknownTitles.add(job);
      }
      out.positions.push({
        person,
        active,
        agency: { code: dept, name: departments.get(dept)! },
        division: null,
        job,
        schedule,
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
    }
  }
  return out;
}

/** The portal's own sums by payroll year and pay element (totals.json), amounts in cents. */
export function readChiTotals(
  path: string,
): Map<number, { rows: number; lastPeriod: number; cents: Map<string, number> }> {
  const rows = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  const cents = (s: string | undefined) => {
    const t = (s ?? "0").trim();
    const neg = t.startsWith("-");
    const [whole = "0", frac = ""] = t.replace(/^-/, "").split(".");
    const v = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
    return neg ? -v : v;
  };
  const out = new Map<number, { rows: number; lastPeriod: number; cents: Map<string, number> }>();
  for (const r of rows) {
    const y = Number(r.payroll_year);
    const e = out.get(y) ?? { rows: 0, lastPeriod: 0, cents: new Map<string, number>() };
    e.rows += Number(r.rows);
    e.lastPeriod = Math.max(e.lastPeriod, Number(r.last_period));
    e.cents.set(r.pay_element!, (e.cents.get(r.pay_element!) ?? 0) + cents(r.paid));
    out.set(y, e);
  }
  return out;
}
