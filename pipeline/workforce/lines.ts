// Census's lines for one government (or one state's governments) in one year, by our functions.
import {
  TOTAL_LINE,
  WORKFORCE_FUNCTION_INFO,
  WORKFORCE_FUNCTIONS,
  WORKFORCE_SUBTOTALS,
  type WorkforceFunction,
} from "../../schema/workforce.ts";
import { PAYROLL_ROUNDING, TOTAL_PAYROLL_ROUNDING } from "./checks.ts";
import { sumLines, type LineFigures, type PublishedLine } from "./figures.ts";
import type { Lines } from "./record.ts";
import { IMPUTED_FLAGS, type UnitLine } from "./units.ts";

/** A published table's lines (keyed by AGG_DESC): every function and total must be there. */
export function publishedTableLines(
  rows: ReadonlyMap<string, PublishedLine>,
  where: string,
): { lines: Lines; problems: string[] } {
  const get = (code: string) => {
    const row = rows.get(code);
    if (!row) throw new Error(`${where}: no ${code} line`);
    return row;
  };
  const total = get(TOTAL_LINE.aggDesc);
  const byFunction = Object.fromEntries(
    WORKFORCE_FUNCTIONS.map((f) => [f, get(WORKFORCE_FUNCTION_INFO[f].aggDesc)]),
  ) as Record<WorkforceFunction, PublishedLine>;
  const problems: string[] = [];
  const check = (label: string, line: PublishedLine) => {
    if (line.totalEmployees !== line.fullTimeEmployees + line.partTimeEmployees)
      problems.push(`${where} ${label}: total employees aren't full-time plus part-time`);
    const payrollGap =
      line.totalMarchPayroll - line.fullTimeMarchPayroll - line.partTimeMarchPayroll;
    if (Math.abs(payrollGap) > TOTAL_PAYROLL_ROUNDING)
      problems.push(`${where} ${label}: total payroll isn't full-time plus part-time`);
  };
  check(TOTAL_LINE.aggDesc, total);
  for (const f of WORKFORCE_FUNCTIONS) check(f, byFunction[f]);
  // Census's subtotals are sums of their parts (counts exactly; payroll within rounding).
  for (const s of WORKFORCE_SUBTOTALS) {
    const published = get(s.aggDesc);
    const sum = sumLines(s.parts.map((p) => byFunction[p]));
    if (
      published.fullTimeEmployees !== sum.fullTimeEmployees ||
      published.partTimeEmployees !== sum.partTimeEmployees ||
      Math.abs(published.fullTimeMarchPayroll - sum.fullTimeMarchPayroll) > PAYROLL_ROUNDING ||
      Math.abs(published.partTimeMarchPayroll - sum.partTimeMarchPayroll) > PAYROLL_ROUNDING
    ) {
      problems.push(`${where}: ${s.label} (${s.aggDesc}) isn't the sum of its parts`);
    }
  }
  return { lines: { total, byFunction }, problems };
}

const ITEM_FUNCTION = new Map(
  WORKFORCE_FUNCTIONS.map((f) => [WORKFORCE_FUNCTION_INFO[f].item, f] as const),
);

/**
 * A unit's lines (keyed by item code). Census lists a function only where the government has
 * employees or payroll in it, and its total line is the sum of the listed ones, so a function that
 * isn't listed is a recorded zero.
 */
export function unitLines(
  items: ReadonlyMap<string, UnitLine>,
  year: number,
  where: string,
): { lines: Lines; imputedFullTimeShare: number } {
  const total = items.get(TOTAL_LINE.item);
  if (!total) throw new Error(`${where}: no total line (item ${TOTAL_LINE.item})`);
  const zero: LineFigures = {
    fullTimeEmployees: 0,
    fullTimeMarchPayroll: 0,
    partTimeEmployees: 0,
    partTimeMarchPayroll: 0,
    fullTimeEquivalent: total.fullTimeEquivalent === null ? null : 0,
  };
  const byFunction = Object.fromEntries(WORKFORCE_FUNCTIONS.map((f) => [f, zero])) as Record<
    WorkforceFunction,
    LineFigures
  >;
  let imputed = 0;
  for (const [item, line] of items) {
    if (item === TOTAL_LINE.item) continue;
    const f = ITEM_FUNCTION.get(item);
    if (!f) throw new Error(`${where}: unknown item ${item} in ${year}`);
    byFunction[f] = line;
    if (IMPUTED_FLAGS.has(line.flags[0])) imputed += line.fullTimeEmployees;
  }
  const share = total.fullTimeEmployees > 0 ? imputed / total.fullTimeEmployees : 0;
  return {
    lines: { total, byFunction },
    imputedFullTimeShare: Math.round(share * 10_000) / 10_000,
  };
}
