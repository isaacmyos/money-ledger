// Reconciliation every payroll file carries (schema/payroll.ts PAYROLL_CHECKS). Sums inside a year
// agree to the dollar. A payroll file never equals Census's survey (ASPEP): Census counts one March
// pay period and the whole state government, while a payroll file counts the people on the
// publisher's own payroll on its headcount date. Those comparisons pass as "explained" while the
// ratio stays in the place's documented band, and fail otherwise, the way checkbooks reconcile
// with Census spending (pipeline/checkbooks/lib/reconcile.ts).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PayrollReconciliation } from "../../../schema/payroll.ts";
import { validateWorkforceFile } from "../../../schema/workforce.ts";
import type { YearResult } from "./aggregate.ts";
import { entryOf, must } from "../../../shared/must.ts";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** a / b to four decimals, as every ratio check records it. */
export const ratio4 = (a: number, b: number) => Math.round((a / b) * 10_000) / 10_000;

/** Regular + overtime + other against the publisher's own totals (when it has them). */
export function wageSplitCheck(y: YearResult, sourceId: string): PayrollReconciliation {
  const theirs = y.publishedTotal ?? y.partsTotal;
  const gap = y.partsTotal - theirs;
  const ok = Math.abs(gap) <= 3;
  return {
    check: "wage_split",
    year: y.period.year,
    ours: y.partsTotal,
    theirs,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? y.publishedTotal === null
        ? "The publisher gives no total of its own; total wages are regular plus overtime plus other."
        : "Regular, overtime and other wages add up to the publisher's total wages, to the dollar."
      : `Regular, overtime and other wages differ from the publisher's total by ${usd(gap)}.`,
    sourceId,
  };
}

/** Our total wages against the publisher's total-wages column, summed as written. */
export function sourceTotalCheck(
  y: YearResult,
  columnTotal: number,
  sourceId: string,
  what: string,
): PayrollReconciliation {
  const gap = y.wages.total - columnTotal;
  const ok = Math.abs(gap) <= 1;
  return {
    check: "source_total",
    year: y.period.year,
    ours: y.wages.total,
    theirs: columnTotal,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? `Total wages equal the sum of ${what}.`
      : `Total wages differ from the sum of ${what} by ${usd(gap)}.`,
    sourceId,
  };
}

/** Agencies (and the folded rest) against the headcount and the current staff's wages. */
export function treeSumCheck(y: YearResult, sourceId: string): PayrollReconciliation {
  const n = y.agencies.reduce((s, a) => s + a.n, 0) + (y.otherAgencies?.n ?? 0);
  return {
    check: "tree_sum",
    year: y.period.year,
    ours: n,
    theirs: y.headcount,
    ratio: null,
    status: n === y.headcount ? "pass" : "fail",
    note:
      n === y.headcount
        ? "Employees by agency, with the agencies too small to list, add up to the headcount."
        : `Employees by agency add up to ${n.toLocaleString("en-US")}, not the headcount.`,
    sourceId,
  };
}

export interface AspepYear {
  year: number;
  employees: number;
  marchPayroll: number;
  sourceId: string;
}

/**
 * Census ASPEP's figures for the same government from data/workforce/<id>.json: the state
 * government for a state, the city government for a city.
 */
export function aspepFigures(repoRoot: string, placeId: string): Map<number, AspepYear> {
  const path = join(repoRoot, "data", "workforce", `${placeId}.json`);
  const file = validateWorkforceFile(JSON.parse(readFileSync(path, "utf8")), path);
  const scope = placeId.length === 7 ? "city_government" : "state_government";
  const out = new Map<number, AspepYear>();
  for (const r of file.records) {
    if (r.scope !== scope) continue;
    const e = r.totals.totalEmployees;
    const p = r.totals.totalMarchPayroll;
    if (e.kind !== "value" || p.kind !== "value") continue;
    out.set(r.year, {
      year: r.year,
      employees: e.amount,
      marchPayroll: p.amount,
      sourceId: r.receipts.totals.sourceId,
    });
  }
  return out;
}

export interface Band {
  min: number;
  max: number;
  justification: string;
}

/**
 * Payroll headcount against ASPEP employees, year by year (the payroll's year Y against Census's
 * March of year Y, which falls inside it), and annual wages against ASPEP's one-month March
 * payroll. A ratio outside its band fails.
 */
export function aspepChecks(
  years: readonly YearResult[],
  aspep: ReadonlyMap<number, AspepYear>,
  headcountBand: Band,
  wageBand: Band,
  government: "state government" | "city government" = "state government",
): PayrollReconciliation[] {
  const out: PayrollReconciliation[] = [];
  for (const y of years) {
    const a = aspep.get(y.period.year);
    if (a === undefined) continue;
    const r = ratio4(y.headcount, a.employees);
    const ok = r >= headcountBand.min && r <= headcountBand.max;
    out.push({
      check: "aspep_headcount",
      year: y.period.year,
      ours: y.headcount,
      theirs: a.employees,
      ratio: r,
      status: ok ? "explained" : "fail",
      note: `Ratio ${r.toFixed(2)} (${ok ? "within" : "outside"} the expected ${headcountBand.min}–${headcountBand.max}): ${y.headcount.toLocaleString("en-US")} people on the payroll against Census's ${a.employees.toLocaleString("en-US")} ${government} employees in March ${a.year}. ${headcountBand.justification}`,
      sourceId: a.sourceId,
    });
    const w = ratio4(y.wages.total, a.marchPayroll);
    const wok = w >= wageBand.min && w <= wageBand.max;
    out.push({
      check: "aspep_payroll",
      year: y.period.year,
      ours: y.wages.total,
      theirs: a.marchPayroll,
      ratio: w,
      status: wok ? "explained" : "fail",
      note: `The year's wages are ${w.toFixed(2)} times Census's one-month March ${a.year} payroll (${wok ? "within" : "outside"} the expected ${wageBand.min}–${wageBand.max}). ${wageBand.justification}`,
      sourceId: a.sourceId,
    });
  }
  return out;
}

/** Our figure against one published elsewhere for the same year; equal within `tolerance`. */
export function publishedCheck(
  year: number,
  ours: number,
  theirs: number,
  tolerance: number,
  what: string,
  sourceId: string,
): PayrollReconciliation {
  const ok = Math.abs(ours - theirs) <= tolerance;
  return {
    check: "published_crosscheck",
    year,
    ours,
    theirs,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok ? `${what}: the same.` : `${what}: ours differs by ${Math.abs(ours - theirs)}.`,
    sourceId,
  };
}

/**
 * The file's headcount and wages against Census's state government in each year the ASPEP checks
 * compared, as the notes quote them, and the same without higher education, which a state's own
 * payroll file leaves out (the universities run their own payrolls).
 */
export function aspepRatios(
  years: readonly YearResult[],
  checks: readonly PayrollReconciliation[],
  aspep: ReadonlyMap<number, AspepYear>,
  higherEd: ReadonlyMap<number, { employees: number; marchPayroll: number }>,
): {
  years: number[];
  head: number[];
  wages: number[];
  withoutHigherEd: { year: number; head: number; wages: number }[];
} {
  const head = checks.filter((r) => r.check === "aspep_headcount");
  const compared = head.map((r) => r.year);
  return {
    years: compared,
    head: head.map((r) => must(r.ratio, "a headcount ratio")),
    wages: checks
      .filter((r) => r.check === "aspep_payroll")
      .map((r) => must(r.ratio, "a payroll ratio")),
    withoutHigherEd: compared.map((year) => {
      const a = entryOf(aspep, year);
      const h = entryOf(higherEd, year);
      const y = must(
        years.find((x) => x.period.year === year),
        `${year} among the years built`,
      );
      return {
        year,
        head: y.headcount / (a.employees - h.employees),
        wages: y.wages.total / (a.marchPayroll - h.marchPayroll),
      };
    }),
  };
}
