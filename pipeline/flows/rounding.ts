import { itemAt, addAt } from "../../shared/must.ts";
/** Whole dollars, rounding half away from zero. */
export function centsToDollars(cents: number): number {
  const dollars = Math.round(Math.abs(cents) / 100);
  return cents < 0 ? -dollars : dollars;
}

/**
 * Round each part (in cents) to whole dollars so the parts add up to `targetDollars` exactly.
 * The few dollars of difference go to the parts that were rounded furthest the wrong way, so no
 * part moves by more than a dollar from plain rounding when the target is the rounded sum.
 */
export function apportionTo(partsCents: number[], targetDollars: number): number[] {
  const rounded = partsCents.map(centsToDollars);
  let difference = targetDollars - rounded.reduce((sum, dollars) => sum + dollars, 0);
  if (Math.abs(difference) > partsCents.length) {
    throw new Error(
      `Parts are ${difference} dollars away from ${targetDollars}; refusing to apportion`,
    );
  }
  const step = difference > 0 ? 1 : -1;
  const order = partsCents
    .map((cents, index) => ({ index, error: (cents / 100 - itemAt(rounded, index)) * step }))
    .sort((a, b) => b.error - a.error || a.index - b.index);
  for (let i = 0; difference !== 0; i = (i + 1) % order.length) {
    addAt(rounded, itemAt(order, i).index, step);
    difference -= step;
  }
  return rounded;
}

export const sumOf = (values: number[]): number =>
  values.reduce((total, value) => total + value, 0);
