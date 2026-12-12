// Build one workforce record (a place, a scope, a year) from Census's lines.
import {
  WORKFORCE_FUNCTIONS,
  type FunctionLine,
  type Quantity,
  type Ratio,
  type WorkforceFunction,
  type WorkforceRecord,
  type WorkforceScope,
  type WorkforceTotals,
} from "../../schema/workforce.ts";
import type { LineFigures, PublishedLine } from "./figures.ts";

export interface Lines {
  /** A published table states its own totals of full- and part-time; a unit file doesn't. */
  total: LineFigures | PublishedLine;
  byFunction: Record<WorkforceFunction, LineFigures>;
}

export interface RecordInput {
  placeId: string;
  scope: WorkforceScope;
  year: number;
  /** Census's lines, or why there are none. */
  lines: Lines | "not_reported" | "not_applicable";
  population: WorkforceRecord["population"];
  receipts: WorkforceRecord["receipts"];
  notes: string[];
  censusUnit?: WorkforceRecord["censusUnit"];
}

const value = (amount: number): Quantity => ({ kind: "value", amount });

export const compactLine = (line: LineFigures): FunctionLine => ({
  ft: line.fullTimeEmployees,
  pt: line.partTimeEmployees,
  fte: line.fullTimeEquivalent,
  ftPay: line.fullTimeMarchPayroll,
  ptPay: line.partTimeMarchPayroll,
});

function totalsOf(lines: Lines | "not_reported" | "not_applicable"): WorkforceTotals {
  if (lines === "not_reported" || lines === "not_applicable") {
    const kind = { kind: lines } as const;
    return {
      fullTimeEmployees: kind,
      partTimeEmployees: kind,
      fullTimeEquivalent: kind,
      fullTimeMarchPayroll: kind,
      partTimeMarchPayroll: kind,
      totalEmployees: kind,
      totalMarchPayroll: kind,
    };
  }
  const t = lines.total;
  const published = "totalEmployees" in t ? t : null;
  return {
    fullTimeEmployees: value(t.fullTimeEmployees),
    partTimeEmployees: value(t.partTimeEmployees),
    fullTimeEquivalent:
      t.fullTimeEquivalent === null ? { kind: "not_reported" } : value(t.fullTimeEquivalent),
    fullTimeMarchPayroll: value(t.fullTimeMarchPayroll),
    partTimeMarchPayroll: value(t.partTimeMarchPayroll),
    totalEmployees: value(published?.totalEmployees ?? t.fullTimeEmployees + t.partTimeEmployees),
    totalMarchPayroll: value(
      published?.totalMarchPayroll ?? t.fullTimeMarchPayroll + t.partTimeMarchPayroll,
    ),
  };
}

/** One decimal place: employees per 10,000 residents. */
const perTenThousand = (count: number, population: number) =>
  Math.round((count / population) * 100_000) / 10;

function derive(
  totals: WorkforceTotals,
  population: WorkforceRecord["population"],
): WorkforceRecord["derived"] {
  const per10k = (q: Quantity): Ratio => {
    if (q.kind !== "value") return q;
    if (population === null) return { kind: "not_reported" };
    return { kind: "value", amount: perTenThousand(q.amount, population.count) };
  };
  const ft = totals.fullTimeEmployees;
  const pay = totals.fullTimeMarchPayroll;
  let averageFullTimeMarchPay: Ratio;
  if (ft.kind !== "value") averageFullTimeMarchPay = ft;
  else if (pay.kind !== "value") averageFullTimeMarchPay = pay;
  // No full-time employees: there is no average to take.
  else if (ft.amount === 0) averageFullTimeMarchPay = { kind: "not_applicable" };
  else averageFullTimeMarchPay = { kind: "value", amount: Math.round(pay.amount / ft.amount) };
  return {
    employeesPer10kResidents: per10k(totals.totalEmployees),
    fullTimeEquivalentPer10kResidents: per10k(totals.fullTimeEquivalent),
    averageFullTimeMarchPay,
  };
}

export function buildRecord(input: RecordInput): WorkforceRecord {
  const totals = totalsOf(input.lines);
  const lines = input.lines;
  const population = lines === "not_applicable" ? null : input.population;
  return {
    placeId: input.placeId,
    scope: input.scope,
    year: input.year,
    payPeriod: `March ${input.year}`,
    totals,
    byFunction:
      lines === "not_reported" || lines === "not_applicable"
        ? { kind: lines }
        : {
            kind: "value",
            lines: Object.fromEntries(
              WORKFORCE_FUNCTIONS.map((f) => [f, compactLine(lines.byFunction[f])]),
            ) as Record<WorkforceFunction, FunctionLine>,
          },
    population,
    derived: derive(totals, population),
    ...(input.censusUnit ? { censusUnit: input.censusUnit } : {}),
    receipts: input.receipts,
    notes: input.notes,
  };
}
