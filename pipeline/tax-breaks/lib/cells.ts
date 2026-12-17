// A report's printed figures as whole dollars, and its marks for figures it doesn't give, kept as
// marks (schema/tax-breaks.ts): missing is never zero.
import type { TaxBreakCell } from "../../../schema/tax-breaks.ts";

/**
 * Whole dollars from a printed number in the report's unit ("1,234.5" in millions), exactly: the
 * digits are scaled as text, so no floating-point rounding creeps in. Null if it isn't a number.
 */
export function scaledDollars(text: string, unit: number): number | null {
  const t = text.replace(/[$,\s]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const neg = t.startsWith("-");
  const [whole, frac = ""] = t.replace(/^-/, "").split(".") as [string, string?];
  const places = Math.round(Math.log10(unit));
  if (10 ** places !== unit) throw new Error(`unit ${unit} is not a power of ten`);
  if (frac.length > places) throw new Error(`${text}: more decimals than the unit allows`);
  const digits = `${whole}${frac.padEnd(places, "0")}`;
  const n = Number(digits);
  if (!Number.isSafeInteger(n)) throw new Error(`${text}: out of range`);
  return neg ? -n : n;
}

/** A printed cell: a number in the unit, or one of the report's marks, mapped by `marks`. */
export function cellOf(
  text: string,
  unit: number,
  marks: Readonly<Record<string, Exclude<TaxBreakCell, number>>>,
): TaxBreakCell {
  const t = text.trim();
  const mark = marks[t];
  if (mark !== undefined) return mark;
  const n = scaledDollars(t, unit);
  if (n === null) throw new Error(`Not a figure or a known mark: "${text}"`);
  return n;
}

/** The sum of the figures among cells (marks left out), for checks against printed totals. */
export const sumFigures = (cells: readonly TaxBreakCell[]): number =>
  cells.reduce<number>((s, c) => (typeof c === "number" ? s + c : s), 0);
