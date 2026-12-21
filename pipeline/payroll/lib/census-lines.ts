// Census's employment lines for a government (data/workforce/<id>.json, from the Annual Survey of
// Public Employment & Payroll), read the way the payroll checks set a place's file beside them:
// one record per survey year, and the sum of a few function lines (higher education, schools).
import { join } from "node:path";
import {
  validateWorkforceFile,
  type FunctionLine,
  type WorkforceRecord,
} from "../../../schema/workforce.ts";
import { parseJsonText } from "../../../shared/read-json.ts";
import { readFileSync } from "node:fs";

/** Census's two higher-education functions: instruction, and everything else. */
export const HIGHER_EDUCATION = ["higher_education_instruction", "higher_education_other"] as const;

/** Full-time and part-time employees and March payroll, summed over some function lines. */
export interface LineSum {
  ft: number;
  pt: number;
  ftPay: number;
  ptPay: number;
}

/** The state government's records in data/workforce/<placeId>.json, by survey year. */
export function stateGovernmentRecords(
  repoRoot: string,
  placeId: string,
): Map<number, WorkforceRecord> {
  const path = join(repoRoot, "data", "workforce", `${placeId}.json`);
  const file = validateWorkforceFile(parseJsonText(readFileSync(path, "utf8"), path), path);
  return new Map(
    file.records.filter((r) => r.scope === "state_government").map((r) => [r.year, r]),
  );
}

/** The sum of `functions`' lines in a record; an error when Census reported none by function. */
export function sumLines(record: WorkforceRecord, functions: readonly string[]): LineSum {
  if (record.byFunction.kind !== "value")
    throw new Error(`Census ${record.year}: no employees by function`);
  const lines: Readonly<Record<string, FunctionLine | undefined>> = record.byFunction.lines;
  const sum: LineSum = { ft: 0, pt: 0, ftPay: 0, ptPay: 0 };
  for (const k of functions) {
    const l = lines[k];
    if (l === undefined) throw new Error(`Census ${record.year}: no ${k} line`);
    sum.ft += l.ft;
    sum.pt += l.pt;
    sum.ftPay += l.ftPay;
    sum.ptPay += l.ptPay;
  }
  return sum;
}

/**
 * Higher education's employees and March payroll in each year Census reported the state
 * government by function: what a state payroll without its universities is compared against.
 */
export function higherEducationByYear(
  repoRoot: string,
  placeId: string,
): Map<number, { employees: number; marchPayroll: number }> {
  const out = new Map<number, { employees: number; marchPayroll: number }>();
  for (const [year, r] of stateGovernmentRecords(repoRoot, placeId)) {
    if (r.byFunction.kind !== "value") continue;
    const h = sumLines(r, HIGHER_EDUCATION);
    out.set(year, { employees: h.ft + h.pt, marchPayroll: h.ftPay + h.ptPay });
  }
  return out;
}

/** Employees, full- and part-time, of `functions`' lines in a record. */
export function employeesOf(record: WorkforceRecord, functions: readonly string[]): number {
  const s = sumLines(record, functions);
  return s.ft + s.pt;
}

/** March payroll, full- and part-time, of `functions`' lines in a record. */
export function marchPayrollOf(record: WorkforceRecord, functions: readonly string[]): number {
  const s = sumLines(record, functions);
  return s.ftPay + s.ptPay;
}

/** Higher education's employees, and how many of them are part-time, in a record. */
export function higherEducationOf(record: WorkforceRecord): { people: number; partTime: number } {
  const h = sumLines(record, HIGHER_EDUCATION);
  return { people: h.ft + h.pt, partTime: h.pt };
}
