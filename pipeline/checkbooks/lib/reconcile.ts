// Reconciliation checks every checkbook file carries (docs/checkbooks-method.md, "Reconciliation").
// Sums inside a year must agree to the dollar (or to the source's rounding). A checkbook total
// never equals Census or the state's annual report, because they count different things; those
// comparisons pass as "explained" while the ratio stays in the state's documented band and close to
// its usual level, and fail otherwise, which catches a missing month, a doubled page or a wrong year.
import {
  roundingTolerance,
  type CheckbookReconciliation,
  type CheckbookYear,
  type ReconciliationCheck,
} from "../../../schema/checkbook.ts";
import { entryOf, firstOf, itemAt, lastOf, must } from "../../../shared/must.ts";
import { centsToDollars } from "./apportion.ts";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function equality(
  check: ReconciliationCheck,
  y: CheckbookYear,
  ours: number,
  tolerance: number,
  sourceId: string,
  what: string,
): CheckbookReconciliation {
  const gap = ours - y.total;
  const ok = Math.abs(gap) <= tolerance;
  return {
    check,
    fiscalYear: y.fiscalYear,
    ours,
    theirs: y.total,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? `${what} equal the year's total${tolerance > 0 ? ` within the source's rounding ($${tolerance.toLocaleString("en-US")})` : ""}.`
      : `${what} differ from the year's total by $${gap.toLocaleString("en-US")}.`,
    sourceId,
  };
}

/** Categories, agencies, payees and months against the year's total. */
export function internalChecks(y: CheckbookYear, sourceId: string): CheckbookReconciliation[] {
  const checks: CheckbookReconciliation[] = [];
  if (Array.isArray(y.byCategory))
    checks.push(
      equality(
        "category_sum",
        y,
        sum(y.byCategory.map((c) => c.amount)),
        roundingTolerance(y.precision, y.byCategory.length),
        sourceId,
        "Categories",
      ),
    );
  checks.push(
    equality(
      "agency_sum",
      y,
      sum(y.byAgency.map((a) => a.amount)),
      roundingTolerance(y.precision, y.byAgency.length),
      sourceId,
      "Agencies",
    ),
  );
  if ("rows" in y.payees)
    checks.push(
      equality(
        "payee_sum",
        y,
        sum(y.payees.rows.map((r) => r.amount)) +
          y.payees.individuals.amount +
          y.payees.notItemized.amount +
          y.payees.other,
        0,
        sourceId,
        "Listed payees, payments to individuals, unitemized payments and all other payees",
      ),
    );
  if (y.monthly.kind === "value")
    checks.push(
      equality(
        "monthly_sum",
        y,
        sum(y.monthly.months.map((m) => m.amount)),
        roundingTolerance(y.precision, y.monthly.months.length),
        sourceId,
        "Months",
      ),
    );
  return checks;
}

/** Our total against the same source's own total, fetched by a separate query. */
export function sourceTotalCheck(
  y: CheckbookYear,
  sourceTotal: number,
  sourceId: string,
): CheckbookReconciliation {
  const ok = Math.abs(y.total - sourceTotal) <= roundingTolerance(y.precision, 1);
  return {
    check: "source_total",
    fiscalYear: y.fiscalYear,
    ours: y.total,
    theirs: sourceTotal,
    ratio: null,
    status: ok ? "pass" : "fail",
    note: ok
      ? "The total equals the source's own total for the year, queried separately."
      : `The total differs from the source's own total by $${(y.total - sourceTotal).toLocaleString("en-US")}.`,
    sourceId,
  };
}

/**
 * A year's internal checks, then its total against the source's own total in cents, the check's
 * note saying what that total is (`about`) where the source total needs saying.
 */
export function yearChecks(
  y: CheckbookYear,
  sourceId: string,
  sourceCents: number,
  about?: string,
): CheckbookReconciliation[] {
  const check = sourceTotalCheck(y, centsToDollars(sourceCents), sourceId);
  const note = about === undefined ? check.note : `${check.note} ${about}`;
  return [...internalChecks(y, sourceId), { ...check, note }];
}

export interface RatioBand {
  /** Lowest and highest expected checkbook / comparator ratio for this state. */
  low: number;
  high: number;
  /** Largest allowed distance from the state's median ratio over the years compared. */
  maxDrift: number;
  /** Why the two figures differ: shown with every comparison. */
  explanation: string;
  /** Years whose ratio is known to sit outside the band or drift, with the reason. */
  explainedYears?: Readonly<Record<number, string>>;
}

/**
 * Compare checkbook totals with another published total by year (Census general expenditure, the
 * state's expense ledger or ACFR). Returns one check per year present in both.
 */
export function ratioChecks(
  check: ReconciliationCheck,
  years: readonly CheckbookYear[],
  theirs: ReadonlyMap<number, { amount: number; sourceId: string }>,
  band: RatioBand,
): CheckbookReconciliation[] {
  const pairs = years
    .filter((y) => y.complete && theirs.has(y.fiscalYear))
    .map((y) => ({ y, t: entryOf(theirs, y.fiscalYear) }));
  const ratios = pairs.map(({ y, t }) => y.total / t.amount).sort((a, b) => a - b);
  const median = ratios.length === 0 ? 0 : itemAt(ratios, Math.floor((ratios.length - 1) / 2));
  return pairs.map(({ y, t }) => {
    const ratio = Math.round((y.total / t.amount) * 10_000) / 10_000;
    const inBand = ratio >= band.low && ratio <= band.high;
    const steady = Math.abs(ratio - median) <= band.maxDrift;
    const known = band.explainedYears?.[y.fiscalYear];
    const status = inBand && steady ? "explained" : known ? "explained" : "fail";
    const why = !inBand
      ? `outside the expected range ${band.low}–${band.high}`
      : !steady
        ? `more than ${band.maxDrift} from the usual ratio ${median.toFixed(2)}`
        : `within the expected range ${band.low}–${band.high}`;
    return {
      check,
      fiscalYear: y.fiscalYear,
      ours: y.total,
      theirs: t.amount,
      ratio,
      status,
      note: `Ratio ${ratio.toFixed(2)}, ${why}. ${known ?? band.explanation}`,
      sourceId: t.sourceId,
    };
  });
}

/** "0.66-0.74": the lowest and highest ratio of one comparison, as a justification quotes them. */
export function ratioRange(
  checks: readonly CheckbookReconciliation[],
  check: ReconciliationCheck = "census_ratio",
): string {
  const ratios = checks.filter((r) => r.check === check).map((r) => must(r.ratio, "r.ratio"));
  return `${Math.min(...ratios).toFixed(2)}-${Math.max(...ratios).toFixed(2)}`;
}

/** "Observed FY2016-FY2024: 0.91-1.02.": the years and range of one comparison's ratios. */
export function observedRatios(
  checks: readonly CheckbookReconciliation[],
  check: ReconciliationCheck = "census_ratio",
): string {
  const years = checks.filter((r) => r.check === check).map((r) => r.fiscalYear);
  return `Observed FY${firstOf(years)}-FY${lastOf(years)}: ${ratioRange(checks, check)}.`;
}

/** "FY2016 0.98, FY2017 1.01": each year's ratio in one comparison, its year after `prefix`. */
export const ratioList = (
  checks: readonly CheckbookReconciliation[],
  check: ReconciliationCheck,
  prefix = "FY",
): string =>
  checks
    .filter((r) => r.check === check)
    .map((r) => `${prefix}${r.fiscalYear} ${must(r.ratio, "r.ratio").toFixed(2)}`)
    .join(", ");
