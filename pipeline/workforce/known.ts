// Census's own inconsistencies that the reconciliation found, each checked by hand
// (docs/workforce-method.md, "Reconciliation"). Census's numbers are never changed: each case is
// accepted only with exactly these values, and the record says so in a note. Anything else that
// fails to reconcile still fails the run.
import type { WorkforceFunction } from "../../schema/workforce.ts";
import { firstOf } from "../../shared/must.ts";

/**
 * A figure Census revised after printing its per-year state table. The records use Census's
 * current figure (the time-series table); the table's figure is in the note.
 */
export interface PublishedRevision {
  year: number;
  fips: string;
  scope: "state_government" | "state_and_local";
  line: "totals" | WorkforceFunction;
  field: "fullTimeMarchPayroll" | "totalMarchPayroll";
  ours: number;
  published: number;
}

const OK_2021_POLICE_GAP = 4_077_092;

/**
 * Oklahoma, March 2021: the time-series table has $4,077,092 more full-time payroll for police
 * officers in the state government (and so in state and local) than the 2021 state tables printed
 * in May 2022. The nation's 2021 line differs by the same amount, so it is one revision.
 */
export const PUBLISHED_REVISIONS: readonly PublishedRevision[] = (
  [
    ["state_government", "police_officers", "fullTimeMarchPayroll", 6_067_550],
    ["state_government", "totals", "fullTimeMarchPayroll", 273_346_936],
    ["state_government", "totals", "totalMarchPayroll", 295_882_961],
    ["state_and_local", "police_officers", "fullTimeMarchPayroll", 44_634_219],
    ["state_and_local", "totals", "fullTimeMarchPayroll", 823_329_164],
    ["state_and_local", "totals", "totalMarchPayroll", 866_199_808],
  ] as const
).map(([scope, line, field, ours]) => ({
  year: 2021,
  fips: "40",
  scope,
  line,
  field,
  ours,
  published: ours - OK_2021_POLICE_GAP,
}));

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** One note for a record's revisions: what the per-year table printed, and what is used here. */
export function revisionNote(
  revisions: readonly PublishedRevision[],
  label: (line: WorkforceFunction) => string,
): string {
  const parts = revisions.map((r) => {
    const what =
      r.line === "totals"
        ? r.field === "totalMarchPayroll"
          ? "total March payroll"
          : "full-time March payroll, all functions"
        : `${label(r.line)}, full-time March payroll`;
    return `${what} ${dollars(r.published)} (now ${dollars(r.ours)})`;
  });
  const year = firstOf(revisions).year;
  return `Census revised these figures after printing its ${year} state table; the figures here are Census's current ones. The ${year} table printed: ${parts.join("; ")}.`;
}

/** A unit's total line that doesn't equal the sum of its function lines, as Census published it. */
export interface UnitGap {
  placeId: string;
  year: number;
  field: "fullTimeEmployees";
  total: number;
  functions: number;
}

export const UNIT_GAPS: readonly UnitGap[] = [
  // Providence, 2018: the total line (flag C, analyst-corrected) says 4,352 full-time employees;
  // the function lines add to 4,353.
  { placeId: "4459000", year: 2018, field: "fullTimeEmployees", total: 4352, functions: 4353 },
];

export const unitGapNote = (g: UnitGap): string =>
  `Census's total line lists ${g.total.toLocaleString("en-US")} full-time employees, and its function lines add to ${g.functions.toLocaleString("en-US")}. Both are shown as published.`;

/**
 * Survey years whose unit files' state-government rows don't match Census's published state
 * table: in 2014 and 2015 they differ by up to 9% (full-time employees) and 16% (part-time
 * payroll), while the published tables equal the time-series table exactly. Every other year
 * matches to the employee, and payroll to within rounding.
 */
export const STATE_ROW_MISMATCH_YEARS: readonly number[] = [2014, 2015];
