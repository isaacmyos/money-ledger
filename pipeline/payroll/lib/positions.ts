// Positions published as full-time equivalents with up to two decimals (Delaware's and Maryland's
// position files), made into whole positions that add up: the year's total is rounded, then shared
// out among the agencies by largest remainders, and each agency's among its units.
import { entryOf } from "../../../shared/must.ts";

/** A position row: its full-time equivalents, to two decimals. */
export interface FteRow {
  fte: number;
}

/** Full-time equivalents in hundredths, exactly (the file has at most two decimals). */
export const hundredths = (fte: number) => Math.round(fte * 100);

/** Rows' published total, in full-time equivalents to two decimals. */
export const totalOf = (rows: readonly FteRow[]) =>
  rows.reduce((s, r) => s + hundredths(r.fte), 0) / 100;

/**
 * Whole numbers for parts with exact figures (in hundredths), by largest remainders: each part
 * gets the whole part of its figure, and the units left to reach `target` go to the parts with the
 * largest fractions (ties by key). Every part ends within one of its own figure, as long as the
 * target lies between the sums of the parts rounded down and rounded up.
 */
export function apportion(
  parts: readonly { key: string; h: number }[],
  target: number,
): Map<string, number> {
  const out = new Map<string, number>();
  let given = 0;
  for (const p of parts) {
    const whole = Math.floor(p.h / 100);
    out.set(p.key, (out.get(p.key) ?? 0) + whole);
    given += whole;
  }
  if (out.size !== parts.length) throw new Error("apportion: a key is repeated");
  const byFraction = parts
    .filter((p) => p.h % 100 > 0)
    .sort((a, b) => (b.h % 100) - (a.h % 100) || (a.key < b.key ? -1 : 1));
  const left = target - given;
  if (left < 0 || left > byFraction.length)
    throw new Error(`cannot round ${parts.length} parts to ${target}`);
  for (const p of byFraction.slice(0, left)) out.set(p.key, entryOf(out, p.key) + 1);
  return out;
}

/** Hundredths of a full-time equivalent, summed by a key. */
function sums<R extends FteRow>(
  rows: readonly R[],
  key: (r: R) => string,
): { key: string; h: number }[] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + hundredths(r.fte));
  return [...m].map(([k, h]) => ({ key: k, h }));
}

/**
 * Whole positions per agency and unit for one year's rows: the year's total, rounded, is shared
 * out among the agencies by largest remainders, and each agency's among its units, so the year
 * equals its total rounded and every agency and unit is within one position of its own total.
 * Keyed by `unit`.
 */
export function wholePositions<R extends FteRow>(
  rows: readonly R[],
  agency: (r: R) => string,
  unit: (r: R) => string,
): Map<string, number> {
  const total = rows.reduce((s, r) => s + hundredths(r.fte), 0);
  const out = new Map<string, number>();
  for (const [a, n] of apportion(sums(rows, agency), Math.round(total / 100)))
    for (const [k, v] of apportion(
      sums(
        rows.filter((r) => agency(r) === a),
        unit,
      ),
      n,
    ))
      out.set(k, v);
  return out;
}
