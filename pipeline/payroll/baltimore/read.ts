// Read one fiscal year of Baltimore's salary file (the grouped pages fetch.ts caches: employees
// counted by agency, job title, hire date, annual salary and gross pay, without names) into the
// shared row shapes (lib/types.ts). Each group of n employees becomes n people, keyed by the year,
// page, group and a counter: the file has one row per person in a year (run.ts checks the
// service's count of distinct name and hire-date pairs against the rows), and the key stays in
// memory. A missing column, a name column or an unknown field stops the run.
import { readFileSync } from "node:fs";
import type { EarningsRow, PositionRow, Schedule } from "../lib/types.ts";
import { BAL_COLUMNS, HOURLY_BELOW, ROW_FIELDS } from "./config.ts";
import { readArcgis } from "./fetch.ts";

/** One group of the statistics answer. */
export interface BalGroup {
  people: number;
  AgencyID: string | null;
  AgencyName: string | null;
  JobTitle: string | null;
  HireDate: number | null;
  AnnualSalary: number | null;
  GrossPay: number | null;
}

const clean = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");

/** The layer's columns (layer.json) hold every column the adapter reads. */
export function checkColumns(layerPath: string): void {
  const layer = JSON.parse(readFileSync(layerPath, "utf8")) as { fields?: { name: string }[] };
  const names = new Set((layer.fields ?? []).map((f) => f.name));
  for (const c of BAL_COLUMNS)
    if (!names.has(c)) throw new Error(`The salary table has no ${c} column`);
}

/** Every group of one year's cached pages. */
export function readGroups(paths: readonly string[], year: number): BalGroup[] {
  const out: BalGroup[] = [];
  const allowed = new Set<string>(["people", ...ROW_FIELDS]);
  for (const path of paths) {
    const json = readArcgis(path) as { features?: { attributes: Record<string, unknown> }[] };
    for (const f of json.features ?? []) {
      for (const k of Object.keys(f.attributes)) {
        if (!allowed.has(k)) throw new Error(`FY${year} ${path}: unexpected field ${k}`);
      }
      const a = f.attributes as unknown as BalGroup;
      if (!Number.isInteger(a.people) || a.people < 1)
        throw new Error(`FY${year}: a group with ${a.people} people`);
      out.push(a);
    }
  }
  if (out.length === 0) throw new Error(`FY${year}: no rows`);
  return out;
}

/** Why a row isn't on the June 30 roster (config.ts ROSTER_WHERE), or null when it is. */
export function offRoster(
  g: BalGroup,
): "no agency" | "election judge" | "no title" | "no rate" | null {
  const code = clean(g.AgencyID);
  if (code === "" || code === "N/A" || code === "NA") return "no agency";
  if (clean(g.AgencyName).toUpperCase().endsWith("_ELJ")) return "election judge";
  const title = clean(g.JobTitle);
  if (title === "" || title === "NA") return "no title";
  if (g.AnnualSalary === null || !(g.AnnualSalary > 0)) return "no rate";
  return null;
}

/** "Mayors Office (001)" or "HLTH-Health Dept. Location 113" to the agency's name, for old codes. */
export function baseAgencyName(name: string): string {
  return clean(name)
    .replace(/\s*\((?:\d+|MIL|0)\)?$/i, "")
    .replace(/\s+Location\s+\d+$/i, "")
    .trim();
}

/**
 * Agency codes to names: for each code, the name the latest year gives it (the name on more
 * roster rows if a year has two), with older names' unit suffixes taken off.
 */
export function agencyNames(
  years: readonly { year: number; groups: BalGroup[] }[],
): Map<string, string> {
  const best = new Map<string, { name: string; year: number; n: number }>();
  for (const { year, groups } of years) {
    const counts = new Map<string, Map<string, number>>();
    for (const g of groups) {
      if (offRoster(g) !== null) continue;
      const code = clean(g.AgencyID);
      const name = baseAgencyName(g.AgencyName ?? "");
      if (name === "") continue;
      const m = counts.get(code) ?? new Map<string, number>();
      m.set(name, (m.get(name) ?? 0) + g.people);
      counts.set(code, m);
    }
    for (const [code, m] of counts) {
      const [name, n] = [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]!;
      const b = best.get(code);
      if (b === undefined || year > b.year || (year === b.year && n > b.n))
        best.set(code, { name, year, n });
    }
  }
  return new Map([...best].map(([k, v]) => [k, v.name]));
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export interface BalYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Rows (people) in the file for the year, and those on the June 30 roster. */
  rows: number;
  rosterRows: number;
  /** Rows left out, by reason. */
  off: Record<NonNullable<ReturnType<typeof offRoster>>, number>;
  /** Gross pay of every row and of the roster's rows, in cents, as written. */
  allCents: number;
  rosterCents: number;
  /** Roster rows whose rate is hourly, and whose gross pay is blank. */
  hourly: number;
  noGross: number;
  /** Roster rows with a hire date after June 30, or none. */
  hiredAfter: number;
  noHireDate: number;
  /** Salaried roster rows hired before the year that were paid under a quarter of their salary. */
  lowPaidLongServing: number;
  /** Rows with no job title paid $40,000 or more. */
  noTitlePaid40k: number;
}

const cents = (d: number) => Math.round(d * 100);

export function readBalYear(
  groups: readonly BalGroup[],
  year: number,
  names: ReadonlyMap<string, string>,
): BalYearRows {
  const headcountDay = `${year}-06-30`;
  const yearStart = Date.parse(`${year - 1}-07-01T00:00:00Z`);
  const out: BalYearRows = {
    positions: [],
    earnings: [],
    rows: 0,
    rosterRows: 0,
    off: { "no agency": 0, "election judge": 0, "no title": 0, "no rate": 0 },
    allCents: 0,
    rosterCents: 0,
    hourly: 0,
    noGross: 0,
    hiredAfter: 0,
    noHireDate: 0,
    lowPaidLongServing: 0,
    noTitlePaid40k: 0,
  };
  groups.forEach((g, gi) => {
    out.rows += g.people;
    const gross = g.GrossPay;
    if (gross !== null) out.allCents += cents(gross) * g.people;
    const title = clean(g.JobTitle);
    if ((title === "" || title === "NA") && gross !== null && gross >= 40_000)
      out.noTitlePaid40k += g.people;
    const why = offRoster(g);
    if (why !== null) {
      out.off[why] += g.people;
      return;
    }
    out.rosterRows += g.people;
    const code = clean(g.AgencyID);
    const name = names.get(code);
    if (name === undefined) throw new Error(`FY${year}: agency code ${code} has no name`);
    const rate = g.AnnualSalary!;
    const hourly = rate < HOURLY_BELOW;
    const schedule: Schedule = hourly ? "other" : "full_time";
    const hired = g.HireDate === null ? null : isoDay(g.HireDate);
    if (hired === null) out.noHireDate += g.people;
    else if (hired > headcountDay) out.hiredAfter += g.people;
    if (
      !hourly &&
      rate >= 20_000 &&
      gross !== null &&
      gross < rate * 0.25 &&
      g.HireDate !== null &&
      g.HireDate < yearStart
    )
      out.lowPaidLongServing += g.people;
    if (hourly) out.hourly += g.people;
    if (gross === null) out.noGross += g.people;
    for (let k = 0; k < g.people; k++) {
      const person = `${year}:${gi}:${k}`;
      out.positions.push({
        person,
        active: true,
        agency: { code, name },
        division: null,
        job: title,
        schedule,
        temporary: false,
        // An hourly rate can't be made yearly: the file gives no hours.
        annualRate: hourly ? null : rate,
        fte: null,
        hired,
      });
      if (gross !== null) {
        out.rosterCents += cents(gross);
        // Gross pay is one figure: the file doesn't split overtime or other pay from it.
        out.earnings.push({ person, regular: gross, overtime: 0, other: 0, total: null });
      }
    }
  });
  return out;
}

/** The service's own sums by fiscal year (totals.json or roster-totals.json). */
export function readTotals(
  path: string,
): Map<number, { rows: number; grossCents: number; withGross: number; withHire: number }> {
  const json = readArcgis(path) as { features?: { attributes: Record<string, unknown> }[] };
  const out = new Map<
    number,
    { rows: number; grossCents: number; withGross: number; withHire: number }
  >();
  for (const f of json.features ?? []) {
    const a = f.attributes;
    const m = /^FY(\d{4})$/.exec(String(a.FiscalYear));
    if (m === null) throw new Error(`${path}: fiscal year "${String(a.FiscalYear)}"`);
    out.set(Number(m[1]), {
      rows: Number(a.rows),
      // The service sums in floating point; rounded to the cent.
      grossCents: Math.round(Number(a.gross ?? 0) * 100),
      withGross: Number(a.with_gross),
      withHire: Number(a.with_hire),
    });
  }
  return out;
}

/** A count-only answer ({"count": n}). */
export function readCount(path: string): number {
  const n = (readArcgis(path) as { count?: unknown }).count;
  if (typeof n !== "number") throw new Error(`${path}: no count`);
  return n;
}

/** Rows by fiscal year from a one-statistic answer (youth.json). */
export function readYearCounts(path: string): Map<number, number> {
  const json = readArcgis(path) as { features?: { attributes: Record<string, unknown> }[] };
  return new Map(
    (json.features ?? []).map((f) => [
      Number(String(f.attributes.FiscalYear).slice(2)),
      Number(f.attributes.rows),
    ]),
  );
}
