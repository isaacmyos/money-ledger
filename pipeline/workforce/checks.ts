// Reconciliation rules shared by the pipeline run and the tests.
import { SPENDING_FUNCTIONS, type SpendingFunction } from "../../schema/types.ts";
import {
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  type FunctionLine,
  type Quantity,
  type WorkforceByFunction,
  type WorkforceRecord,
  type WorkforceTotals,
} from "../../schema/workforce.ts";
import type { PublishedLine } from "./figures.ts";
import { PUBLISHED_REVISIONS, UNIT_GAPS, type PublishedRevision } from "./known.ts";
import { must } from "../../shared/must.ts";

/**
 * Census rounds each function line's payroll to the dollar (it converts reported pay periods to a
 * 31-day March), so from 2017 on the lines can miss the total by a few dollars. A dollar per line
 * bounds that. Employee counts must add up exactly.
 */
export const PAYROLL_ROUNDING = WORKFORCE_FUNCTIONS.length;

/** Census's state-and-local estimates round total payroll on its own: up to a dollar off. */
export const TOTAL_PAYROLL_ROUNDING = 1;

/** A totals field and the function-line field that adds up to it. */
const PARTS = {
  fullTimeEmployees: "ft",
  partTimeEmployees: "pt",
  fullTimeEquivalent: "fte",
  fullTimeMarchPayroll: "ftPay",
  partTimeMarchPayroll: "ptPay",
} as const satisfies Partial<Record<keyof WorkforceTotals, keyof FunctionLine>>;
type PartField = keyof typeof PARTS;

const amountOf = (q: Quantity): number | null => (q.kind === "value" ? q.amount : null);

/** Sum of one field over the function lines; null if the record has none or a line lacks it. */
export function functionSum(record: WorkforceRecord, field: PartField): number | null {
  if (record.byFunction.kind !== "value") return null;
  let sum = 0;
  for (const f of WORKFORCE_FUNCTIONS) {
    const n = record.byFunction.lines[f][PARTS[field]];
    if (n === null) return null;
    sum += n;
  }
  return sum;
}

/** The known revision matching a published-table mismatch exactly, if there is one. */
export function knownRevision(
  m: Omit<PublishedRevision, "field"> & { field: keyof PublishedLine },
): PublishedRevision | undefined {
  return PUBLISHED_REVISIONS.find(
    (r) =>
      r.year === m.year &&
      r.fips === m.fips &&
      r.scope === m.scope &&
      r.line === m.line &&
      r.field === m.field &&
      r.ours === m.ours &&
      r.published === m.published,
  );
}

/**
 * Problems with "the functions add up to the totals" (counts exactly, payroll within rounding),
 * and with "the total is full-time plus part-time". Census's known gaps (known.ts) are accepted.
 */
export function sumProblems(record: WorkforceRecord): string[] {
  const where = `${record.placeId} ${record.scope} ${record.year}`;
  const problems: string[] = [];
  const t = record.totals;
  if (record.byFunction.kind !== "value") {
    const kinds = new Set(Object.values(t).map((q) => q.kind));
    if (kinds.size !== 1 || !kinds.has(record.byFunction.kind))
      problems.push(`${where}: function lines are ${record.byFunction.kind} but totals aren't`);
    return problems;
  }
  const fields: PartField[] = [
    "fullTimeEmployees",
    "partTimeEmployees",
    "fullTimeMarchPayroll",
    "partTimeMarchPayroll",
  ];
  for (const field of fields) {
    const total = amountOf(t[field]);
    const sum = functionSum(record, field);
    const allowed = field.endsWith("Payroll") ? PAYROLL_ROUNDING : 0;
    const known = UNIT_GAPS.some(
      (g) =>
        g.placeId === record.placeId &&
        g.year === record.year &&
        g.field === field &&
        g.total === total &&
        g.functions === sum,
    );
    if (total === null || sum === null || (Math.abs(total - sum) > allowed && !known))
      problems.push(`${where} ${field}: total ${total}, functions add to ${sum}`);
  }
  // Full-time equivalents: either both the total and every line have one, or neither does.
  if (
    (amountOf(t.fullTimeEquivalent) === null) !==
    (functionSum(record, "fullTimeEquivalent") === null)
  )
    problems.push(
      `${where}: full-time equivalent is reported for the total or the lines, not both`,
    );
  const pairs: [Quantity, Quantity, Quantity, number][] = [
    [t.totalEmployees, t.fullTimeEmployees, t.partTimeEmployees, 0],
    [t.totalMarchPayroll, t.fullTimeMarchPayroll, t.partTimeMarchPayroll, TOTAL_PAYROLL_ROUNDING],
  ];
  for (const [total, a, b, allowed] of pairs) {
    const x = amountOf(total);
    const y = amountOf(a);
    const z = amountOf(b);
    if (x === null || y === null || z === null || Math.abs(x - y - z) > allowed)
      problems.push(`${where}: total ${x} is not full-time ${y} plus part-time ${z}`);
  }
  return problems;
}

/** Census's total full-time equivalent minus the sum of its functions' (null if either is missing). */
export function fteGap(record: WorkforceRecord): number | null {
  const total = amountOf(record.totals.fullTimeEquivalent);
  const sum = functionSum(record, "fullTimeEquivalent");
  return total === null || sum === null ? null : total - sum;
}

/** The record's figures for one line: its totals, or one function line, by published field. */
export type LineValues = Partial<Record<keyof PublishedLine, number | null>>;

export function totalsValues(t: WorkforceTotals): LineValues {
  return Object.fromEntries(Object.entries(t).map(([k, q]) => [k, amountOf(q)]));
}

/** A function line's stored figures (its totals of full- and part-time aren't stored). */
export function lineValues(line: FunctionLine): LineValues {
  return {
    fullTimeEmployees: line.ft,
    partTimeEmployees: line.pt,
    fullTimeEquivalent: line.fte,
    fullTimeMarchPayroll: line.ftPay,
    partTimeMarchPayroll: line.ptPay,
  };
}

/**
 * Every figure the record has for a line must equal the published line, or differ by no more than
 * `tolerance` for the fields it names; `accept` lets a known revision pass.
 */
export function publishedProblems(
  where: string,
  ours: LineValues,
  /** The source's figures; a null one (a file without full-time equivalents) isn't compared. */
  published: Partial<Record<keyof PublishedLine, number | null>>,
  options: {
    tolerance?: Partial<Record<keyof PublishedLine, number>>;
    accept?: (field: keyof PublishedLine, ours: number | null, published: number) => boolean;
  } = {},
): string[] {
  const problems: string[] = [];
  for (const [field, theirs] of Object.entries(published) as [
    keyof PublishedLine,
    number | null,
  ][]) {
    if (theirs === null || !(field in ours)) continue;
    const mine = ours[field] ?? null;
    const allowed = options.tolerance?.[field] ?? 0;
    if (mine !== null && Math.abs(mine - theirs) <= allowed) continue;
    if (options.accept?.(field, mine, theirs)) continue;
    problems.push(`${where} ${field}: ours ${mine}, published ${theirs}`);
  }
  return problems;
}

/** One spending function's figures: the sums of its workforce lines (a FunctionLine's fields). */
export type SpendingFunctionFigures =
  ({ kind: "value" } & FunctionLine) | { kind: "not_reported" } | { kind: "not_applicable" };

/**
 * The record's function lines grouped by the site's spending functions (WORKFORCE_FUNCTION_INFO).
 * A spending function with no workforce line (interest on debt) is not_applicable.
 */
export function bySpendingFunction(
  byFunction: WorkforceByFunction,
): Record<SpendingFunction, SpendingFunctionFigures> {
  const out = {} as Record<SpendingFunction, SpendingFunctionFigures>;
  for (const sf of SPENDING_FUNCTIONS) {
    const parts = WORKFORCE_FUNCTIONS.filter(
      (f) => WORKFORCE_FUNCTION_INFO[f].spendingFunction === sf,
    );
    if (parts.length === 0) out[sf] = { kind: "not_applicable" };
    else if (byFunction.kind !== "value") out[sf] = { kind: byFunction.kind };
    else {
      const lines = parts.map((p) => byFunction.lines[p]);
      const fte = lines.some((l) => l.fte === null)
        ? null
        : lines.reduce((s, l) => s + must(l.fte, "l.fte"), 0);
      out[sf] = {
        kind: "value",
        ft: lines.reduce((s, l) => s + l.ft, 0),
        pt: lines.reduce((s, l) => s + l.pt, 0),
        fte,
        ftPay: lines.reduce((s, l) => s + l.ftPay, 0),
        ptPay: lines.reduce((s, l) => s + l.ptPay, 0),
      };
    }
  }
  return out;
}
