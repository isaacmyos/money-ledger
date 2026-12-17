// Read Oregon's grouped salary files (fetch.ts) into the shared row shapes (lib/types.ts). Each
// group is a distinct agency, classification, schedule, service type and salary with its number
// of rows; every row of the State's file is one person in one position, so a group of n becomes n
// positions, each its own person (the file has no employee ID and no names). The person keys are
// made here from the year and a counter, kept in memory and never written. A missing column, an
// unknown schedule or a row with no agency stops the run.
import type { PositionRow } from "../lib/types.ts";
import { OR_SAME_DAY, OR_SCHEDULE, OR_SHARED_AGENCY, OR_VOLUNTEER } from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";

export interface OrYearRows {
  positions: PositionRow[];
  /** Rows read (the groups' counts added up), before any is left out. */
  rows: number;
  /** Annual salaries as written, summed, in cents. */
  salaryCents: number;
  /** Rows left out: "Hire Date and Term Date on Same Day", and unpaid volunteers. */
  sameDay: number;
  volunteers: number;
  /** Rows of the Lottery's file in the year, and their salaries in cents. */
  lotteryRows: number;
  lotterySalaryCents: number;
  /** Rows by full_part_time as written. */
  bySchedule: Map<string, number>;
  /** Rows with the service type Temporary. */
  temporaryService: number;
}

/** SODA rows: every value a string, a null column left out. */
const groups = z.array(z.record(z.string(), z.string().optional()));
type Group = z.infer<typeof groups>[number];

const cents = (s: string | undefined, where: string): number => {
  if (s === undefined || s.trim() === "") return 0;
  if (!/^-?\d+(\.\d+)?$/.test(s.trim())) throw new Error(`${where}: not a number: "${s}"`);
  const [whole = "0", frac = ""] = s.trim().split(".");
  const sign = whole.startsWith("-") ? -1 : 1;
  return sign * (Math.abs(Number(whole)) * 100 + Number((frac + "00").slice(0, 2)));
};

function readGroups(path: string, columns: readonly string[], what: string): Group[] {
  const rows = readJson(path, groups);
  if (rows.length === 0) throw new Error(`${what}: no rows`);
  // SODA leaves a null column out of a row, so check the columns across the whole file.
  for (const c of columns)
    if (!rows.some((g) => g[c] !== undefined)) throw new Error(`${what}: no ${c} column`);
  return rows;
}

function emptyYear(): OrYearRows {
  return {
    positions: [],
    rows: 0,
    salaryCents: 0,
    sameDay: 0,
    volunteers: 0,
    lotteryRows: 0,
    lotterySalaryCents: 0,
    bySchedule: new Map(),
    temporaryService: 0,
  };
}

interface One {
  agencyCode: string | undefined;
  agencyName: string | undefined;
  job: string | undefined;
  schedule: string | undefined;
  service: string | undefined;
  salary: string | undefined;
  n: string | undefined;
}

/** Adds one group's rows to the year. `key` makes the person keys unique within the year. */
function addGroup(out: OrYearRows, g: One, where: string, key: string): number {
  const n = Number(g.n);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`${where}: count "${g.n}"`);
  const salary = cents(g.salary, where);
  out.rows += n;
  out.salaryCents += salary * n;
  const sched = (g.schedule ?? "").trim();
  out.bySchedule.set(sched, (out.bySchedule.get(sched) ?? 0) + n);
  if (sched === OR_SAME_DAY) {
    out.sameDay += n;
    return n;
  }
  const job = (g.job ?? "").trim().replace(/\s+/g, " ");
  if (job.toUpperCase() === OR_VOLUNTEER) {
    out.volunteers += n;
    return n;
  }
  const schedule = OR_SCHEDULE[sched.toUpperCase()];
  if (schedule === undefined) throw new Error(`${where}: full_part_time "${sched}"`);
  const code = (g.agencyCode ?? "").trim();
  const name = (g.agencyName ?? "").trim().replace(/\s+/g, " ");
  if (code === "" || name === "") throw new Error(`${where}: no agency`);
  if ((g.service ?? "").trim().toUpperCase() === "TEMPORARY") out.temporaryService += n;
  const rate = salary > 0 ? salary / 100 : null;
  for (let i = 0; i < n; i++)
    out.positions.push({
      person: `${key}:${i}`,
      active: true,
      // Several licensing boards share one number until fiscal 2023: key those by name.
      agency: { code: code === OR_SHARED_AGENCY ? null : code, name },
      division: null,
      job: job || "Classification not given",
      schedule,
      temporary: false,
      annualRate: rate,
      fte: null,
      hired: null,
    });
  return n;
}

/** One fiscal year of the State's file (fyYYYY.json), with the Lottery's rows for the year. */
export function readOrYear(path: string, fy: number, lottery: readonly Group[]): OrYearRows {
  const out = emptyYear();
  const groups = readGroups(
    path,
    ["agency", "agency_title", "classification", "full_part_time", "annual_salary", "n"],
    `FY${fy}`,
  );
  groups.forEach((g, i) =>
    addGroup(
      out,
      {
        agencyCode: g.agency,
        agencyName: g.agency_title,
        job: g.classification,
        schedule: g.full_part_time,
        service: g.service_type,
        salary: g.annual_salary,
        n: g.n,
      },
      `FY${fy} group ${i + 1}`,
      `s${fy}:${i}`,
    ),
  );
  const before = { rows: out.rows, cents: out.salaryCents };
  lottery
    .filter((g) => g.fiscal_year === String(fy))
    .forEach((g, i) =>
      addGroup(
        out,
        {
          agencyCode: g.agency_1,
          agencyName: g.agency,
          job: g.classification,
          schedule: g.full_part_time,
          service: g.service_type,
          salary: g.salary,
          n: g.n,
        },
        `Lottery FY${fy} group ${i + 1}`,
        `l${fy}:${i}`,
      ),
    );
  out.lotteryRows = out.rows - before.rows;
  out.lotterySalaryCents = out.salaryCents - before.cents;
  if (out.lotteryRows === 0) throw new Error(`FY${fy}: no Lottery rows`);
  return out;
}

/** The Lottery's grouped file (lottery.json), all published years. */
export function readOrLottery(path: string): Group[] {
  return readGroups(
    path,
    ["fiscal_year", "agency_1", "agency", "classification", "full_part_time", "salary", "n"],
    "Lottery",
  );
}

/** The portal's own sums by year (totals.json, lottery-totals.json): rows and salary cents. */
export function readOrTotals(path: string): Map<number, { rows: number; cents: number }> {
  const rows = readJson(path, groups);
  return new Map(
    rows.map((r) => [
      Number(r.fiscal_year),
      { rows: Number(r.rows), cents: cents(r.salary, `totals ${r.fiscal_year}`) },
    ]),
  );
}

/** Rows by year and agency number (agencies.json). */
export function readOrAgencyRows(path: string): Map<number, Map<string, number>> {
  const out = new Map<number, Map<string, number>>();
  for (const r of readJson(path, groups)) {
    const fy = Number(r.fiscal_year);
    const m = out.get(fy) ?? new Map<string, number>();
    m.set(r.agency ?? "", Number(r.rows));
    out.set(fy, m);
  }
  return out;
}

/** Rows by year and classification for the offices in OR_OFFICES (offices.json). */
export function readOrOffices(path: string): Map<number, Map<string, number>> {
  const out = new Map<number, Map<string, number>>();
  for (const r of readJson(path, groups)) {
    const fy = Number(r.fiscal_year);
    const m = out.get(fy) ?? new Map<string, number>();
    m.set(r.classification ?? "", Number(r.rows));
    out.set(fy, m);
  }
  return out;
}
