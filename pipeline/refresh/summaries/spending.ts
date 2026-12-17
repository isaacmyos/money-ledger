// The place layers that count money by year: checkbooks, payroll, budgets, budget execution,
// grants, contracts, capital and tax breaks. One series per dataset and measure.
import {
  MEASURE_LABELS,
  isPositionsMeasure,
  type BudgetCycleFile,
  type BudgetExecutionFile,
} from "../../../schema/budgets.ts";
import type { CapitalFile } from "../../../schema/capital.ts";
import type { CheckbookFile } from "../../../schema/checkbook.ts";
import type { ContractsFile } from "../../../schema/contracts.ts";
import type { GrantsFile } from "../../../schema/grants.ts";
import type { PayrollFile } from "../../../schema/payroll.ts";
import type { TaxBreaksFile } from "../../../schema/tax-breaks.ts";
import { fiscalYearEnds, settledButLatest, series, type Series } from "../series.ts";

const SCOPE_WORDS: Record<string, string> = {
  all_funds: "all funds",
  general_fund: "general fund",
  non_general_fund: "other funds",
};

export function summarizeCheckbook(file: CheckbookFile): Series[] {
  return series(
    file.placeId,
    "payments",
    "Payments",
    file.years.map((y) => ({
      period: `FY${y.fiscalYear}`,
      year: y.fiscalYear,
      ends: fiscalYearEnds(y.fiscalYear, file.fiscalYearStartMonth),
      value: y.total,
      settled: y.complete,
    })),
  );
}

export function summarizePayroll(file: PayrollFile): Series[] {
  const points = (value: (y: PayrollFile["years"][number]) => number) =>
    settledButLatest(
      file.years.map((y) => ({
        period: `${file.yearBasis.kind === "fiscal" ? "FY" : ""}${y.year}`,
        year: y.year,
        ends: y.periodEnd,
        value: value(y),
      })),
    );
  return [
    ...series(
      file.placeId,
      "headcount",
      "Employees",
      points((y) => y.headcount),
      "count",
    ),
    ...(file.fields.wages
      ? series(
          file.placeId,
          "wages",
          "Wages paid",
          points((y) => y.wages.total),
        )
      : []),
  ];
}

/** Each stage's book totals; a printed book doesn't change, so every period is settled. */
export function summarizeBudgetCycle(file: BudgetCycleFile): Series[] {
  const out = new Map<string, Series & { points: Series["points"][number][] }>();
  for (const snapshot of file.snapshots)
    for (const total of snapshot.totals) {
      const key = `${snapshot.stage}-${total.measure}-${total.scope}`;
      const s = out.get(key) ?? {
        placeId: file.placeId,
        key,
        label: `${MEASURE_LABELS[total.measure]}, ${SCOPE_WORDS[total.scope]}, ${snapshot.stage}`,
        unit: isPositionsMeasure(total.measure) ? "count" : "dollars",
        points: [],
      };
      s.points.push({
        period: `FY${snapshot.fiscalYear} ${snapshot.stage}`,
        year: snapshot.fiscalYear,
        ends: fiscalYearEnds(snapshot.fiscalYear, file.fiscalYearStartMonth),
        value: total.value.amount,
        settled: true,
      });
      out.set(key, s);
    }
  return [...out.values()];
}

/** Spending so far against the budget, by fiscal year; a year settles when it has ended. */
export function summarizeExecution(file: BudgetExecutionFile): Series[] {
  const seen = new Set<string>();
  const points = new Map<string, Series["points"][number][]>();
  for (const t of file.tables) {
    if (t.total.spent === null || seen.has(`${t.scope} ${t.fiscalYear}`)) continue;
    seen.add(`${t.scope} ${t.fiscalYear}`);
    const list = points.get(t.scope) ?? [];
    list.push({
      period: `FY${t.fiscalYear}`,
      year: t.fiscalYear,
      ends: fiscalYearEnds(t.fiscalYear, file.fiscalYearStartMonth),
      value: t.total.spent,
      settled: t.status === "ended",
    });
    points.set(t.scope, list);
  }
  return [...points].flatMap(([scope, list]) =>
    series(file.placeId, `spent-${scope}`, `Spent, ${SCOPE_WORDS[scope] ?? scope}`, list),
  );
}

export function summarizeGrants(file: GrantsFile): Series[] {
  const checkbook = file.checkbook?.status === "built" ? file.checkbook.years : [];
  return [
    ...series(
      file.placeId,
      "grants-checkbook",
      "Grants in the checkbook",
      checkbook.map((y) => ({
        period: `FY${y.fiscalYear}`,
        year: y.fiscalYear,
        value: y.total,
        settled: y.complete,
      })),
    ),
    ...series(
      file.placeId,
      "grants-subawards",
      "Federal subawards passed on",
      (file.subawards?.years ?? []).map((y) => ({
        period: `FFY${y.fiscalYear}`,
        year: y.fiscalYear,
        ends: `${y.fiscalYear}-09-30`,
        value: y.total,
        settled: y.settled,
      })),
    ),
  ];
}

export function summarizeContracts(file: ContractsFile): Series[] {
  return file.datasets.flatMap((d) =>
    series(
      file.placeId,
      `contracts-${d.id}`,
      d.name,
      d.periods.map((p) => ({
        period: p.label,
        year: p.year,
        value: p.total,
        settled: p.complete,
      })),
    ),
  );
}

/** Capital plans: a planned period is a forecast, and so is the newest adopted one. */
export function summarizeCapital(file: CapitalFile): Series[] {
  return file.datasets.flatMap((d) => {
    const latest = Math.max(...d.periods.map((p) => p.year));
    return series(
      file.placeId,
      `capital-${d.id}`,
      d.name,
      d.periods.map((p) => ({
        period: p.label,
        year: p.year,
        value: p.total,
        settled: !p.planned && p.year < latest,
      })),
    );
  });
}

/** A tax expenditure report: how many lines it lists, by edition. */
export function summarizeTaxBreaks(file: TaxBreaksFile): Series[] {
  const { edition } = file.report;
  return series(
    file.placeId,
    "tax-break-lines",
    "Tax breaks listed",
    [
      {
        period: `${edition} edition`,
        year: edition,
        value: file.tables.reduce((n, t) => n + t.rows.length, 0),
        settled: true,
      },
    ],
    "count",
  );
}
