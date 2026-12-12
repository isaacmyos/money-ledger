// The figures Census gives for one government (or one state's governments) and one function line.

export interface LineFigures {
  fullTimeEmployees: number;
  /** Whole dollars, March (a 31-day month). */
  fullTimeMarchPayroll: number;
  partTimeEmployees: number;
  partTimeMarchPayroll: number;
  /** Null where the source has no full-time equivalent (unit files from 2019 on). */
  fullTimeEquivalent: number | null;
}

/** A published table's line: it also states the totals of full- and part-time. */
export interface PublishedLine extends LineFigures {
  fullTimeEquivalent: number;
  totalEmployees: number;
  totalMarchPayroll: number;
}

const FIELDS = [
  "fullTimeEmployees",
  "fullTimeMarchPayroll",
  "partTimeEmployees",
  "partTimeMarchPayroll",
] as const;

/** Field-by-field sum; full-time equivalent is null if any part lacks it. */
export function sumLines(lines: readonly LineFigures[]): LineFigures {
  const out: LineFigures = {
    fullTimeEmployees: 0,
    fullTimeMarchPayroll: 0,
    partTimeEmployees: 0,
    partTimeMarchPayroll: 0,
    fullTimeEquivalent: 0,
  };
  for (const line of lines) {
    for (const f of FIELDS) out[f] += line[f];
    out.fullTimeEquivalent =
      out.fullTimeEquivalent === null || line.fullTimeEquivalent === null
        ? null
        : out.fullTimeEquivalent + line.fullTimeEquivalent;
  }
  return out;
}

export const ZERO_LINE: LineFigures = {
  fullTimeEmployees: 0,
  fullTimeMarchPayroll: 0,
  partTimeEmployees: 0,
  partTimeMarchPayroll: 0,
  fullTimeEquivalent: 0,
};

/** A whole, non-negative number from a fixed-width or delimited field; anything else fails. */
export function wholeNumber(text: string, where: string): number {
  const t = text.trim();
  if (!/^\d+$/.test(t)) throw new Error(`${where}: "${text}" is not a whole number`);
  const n = Number(t);
  if (!Number.isSafeInteger(n)) throw new Error(`${where}: ${t} is too large`);
  return n;
}
