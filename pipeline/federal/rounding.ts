import { centsToDollars } from "./money.ts";
import { itemAt, addAt } from "../../shared/must.ts";

/**
 * Round each part to whole dollars so that the parts add up to the rounded total.
 * Plain rounding can leave the parts a dollar or two off; the difference goes to the
 * parts that were rounded the furthest the wrong way, so no figure moves by more than $1.
 */
export function apportionDollars(partsCents: number[], totalCents: number): number[] {
  if (partsCents.reduce((sum, cents) => sum + cents, 0) !== totalCents) {
    throw new Error("Parts do not add up to the total in cents; refusing to apportion");
  }
  const rounded = partsCents.map(centsToDollars);
  let difference = centsToDollars(totalCents) - rounded.reduce((sum, dollars) => sum + dollars, 0);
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
