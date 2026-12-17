// The row-level records a place adapter hands the shared aggregation (aggregate.ts). An adapter
// reads its publisher's files and maps them to these shapes; everything after that is shared.
//
// `person` is an opaque key that ties a person's positions to their earnings within one year (MMB's
// TEMPORARY_ID, a hash of a name, a row number). It is used for deduplication in memory only and
// never reaches the output. Names are never read into these records at all.
import type { BreakdownKind } from "../../../schema/payroll.ts";

export type Schedule = "full_time" | "part_time" | "other";

/** One position a person held (or holds) in the year. */
export interface PositionRow {
  person: string;
  /** Held on the headcount date (working or on paid leave). */
  active: boolean;
  /** The publisher's agency code, if any, and name. Agencies are keyed by code when there is one. */
  agency: { code: string | null; name: string };
  /** The level between agency and job (department, division, bureau), or null. */
  division: string | null;
  job: string;
  schedule: Schedule;
  /** Temporary, seasonal, limited-term or emergency appointment. */
  temporary: boolean;
  /** The position's pay rate made yearly, in dollars; null when there is none. */
  annualRate: number | null;
  /** Budgeted full-time equivalent of the position (1 = full time); null when not published. */
  fte: number | null;
  /** ISO date tenure counts from; null when unknown. */
  hired: string | null;
  /**
   * Values for the breakdowns (schema/payroll.ts BREAKDOWN_KINDS) where the file has the field:
   * the work-location county, bargaining unit or tier. null or "" is a position with no value.
   */
  facets?: Partial<Record<BreakdownKind, string | null>>;
}

/** What a person was paid in the year, in dollars, all positions together. */
export interface EarningsRow {
  person: string;
  regular: number;
  overtime: number;
  other: number;
  /** The publisher's own total, when it has one: checked against the three parts. */
  total: number | null;
}

/** Pay by pay type, for publishers that list each kind of pay on its own line. */
export interface PayLine {
  person: string;
  /** The publisher's pay-type code or name. */
  payType: string;
  amount: number;
}

export type PayKind = "regular" | "overtime" | "other";

/**
 * How repeated earnings rows for one person are combined:
 * - "identical-repeats": the publisher gives (or repeats) a person's yearly totals on one row;
 *   exact copies are kept once. Rows that differ are parts after all and are added up; the
 *   aggregation counts them (`mergedRows`) so the place can say so in a note.
 * - "sum": each row is a part of the year (a pay period, one position's pay); add them up.
 */
export type EarningsDedupe = "identical-repeats" | "sum";

/** How a place's years are numbered. */
export type YearBasis = { kind: "fiscal"; startMonth: number } | { kind: "calendar" };
