import { itemAt, addAt } from "../../../shared/must.ts";
// Whole-dollar rows that add up exactly to a whole-dollar total. Sources give cents; rounding each
// row on its own can leave the rows a few dollars off the total, so the leftover dollars go to the
// rows with the largest remainders (the largest-remainder method), and sums reconcile exactly.

/** Whole dollars, rounded half away from zero, from whole cents. */
export function centsToDollars(cents: number): number {
  return Math.sign(cents) * Math.round(Math.abs(cents) / 100);
}

/** Dollars for each row (in cents) that sum to `targetDollars` (default: the rounded sum). */
export function apportion(cents: readonly number[], targetDollars?: number): number[] {
  const total = cents.reduce((a, b) => a + b, 0);
  const target = targetDollars ?? centsToDollars(total);
  const base = cents.map((c) => Math.floor(c / 100));
  let left = target - base.reduce((a, b) => a + b, 0);
  if (left < 0 || left > cents.length)
    throw new Error(
      `Cannot apportion ${total} cents to ${target} dollars over ${cents.length} rows`,
    );
  const order = cents
    .map((c, i) => ({ i, rem: c - itemAt(base, i) * 100 }))
    .sort((a, b) => b.rem - a.rem || a.i - b.i);
  const out = [...base];
  for (const { i } of order) {
    if (left === 0) break;
    addAt(out, i, 1);
    left -= 1;
  }
  return out;
}
