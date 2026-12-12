// Shared math for the "of every $100" bar and the category list, so both always agree:
// the top six categories by amount, then everything else in one row.
import type { Amount } from "../../schema/types.ts";

export const TOP_COUNT = 6;

export interface Part {
  label: string;
  amount: Amount;
  /** A source's own catch-all ("Other"): it always joins "Everything else", whatever its size. */
  catchAll?: boolean;
  /** Trusted HTML from receiptBody(): where this part's figure comes from. */
  receipt?: string | undefined;
  /** A definition for the label, opened on tap like a glossary term. */
  definition?: Definition | undefined;
}

export interface Definition {
  text: string;
  href: string;
}

export interface Slice {
  label: string;
  amount: number;
  /** Fraction of the reported total. */
  share: number;
  receipt?: string | undefined;
  definition?: Definition | undefined;
}

export interface Split {
  top: Slice[];
  /** The categories folded into "Everything else", largest first. Empty when nothing was folded. */
  rest: Slice[];
  /** Words under "Everything else": "3 smaller categories", or, when the source's own catch-all
   *  is in it (it can be larger than rows shown), "3 categories, including “Other”". */
  restNote: string;
  /** Sum of `rest`; null when nothing was folded. */
  restAmount: number | null;
  restShare: number | null;
  /** Sum of every reported category. Shares are of this total. */
  total: number;
  /** Categories with no reported figure, by label. Never counted as zero. */
  notReported: string[];
  /** Categories this measure doesn't count (outside its accounting basis), by label. */
  outsideBasis: string[];
  /** Categories recorded as a real zero, by label: named once, not listed as "$0" rows. */
  none: string[];
}

/**
 * Splits categories into the top six and everything else. Not-applicable categories drop out,
 * not-reported and outside-basis ones are listed separately, and a lone leftover keeps its own name rather than
 * becoming "Everything else (1 category)".
 */
export function splitTop(parts: readonly Part[], topCount = TOP_COUNT): Split {
  const reported: (Slice & { catchAll: boolean })[] = [];
  const notReported: string[] = [];
  const outsideBasis: string[] = [];
  const none: string[] = [];
  for (const part of parts) {
    if (part.amount.kind === "not_reported") notReported.push(part.label);
    if (part.amount.kind === "outside_basis") outsideBasis.push(part.label);
    if (part.amount.kind !== "value") continue;
    if (part.amount.amount === 0) {
      none.push(part.label);
      continue;
    }
    if (part.amount.amount < 0) {
      throw new RangeError(`"${part.label}" is negative; shares need amounts of zero or more`);
    }
    reported.push({
      label: part.label,
      amount: part.amount.amount,
      share: 0,
      catchAll: part.catchAll === true,
      receipt: part.receipt,
      definition: part.definition,
    });
  }
  const total = reported.reduce((sum, s) => sum + s.amount, 0);
  const sorted = reported
    .map((s) => ({ ...s, share: total > 0 ? s.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  const named = sorted.filter((s) => !s.catchAll);
  const catchAlls = sorted.filter((s) => s.catchAll);
  let top = named.slice(0, topCount);
  // A source's own "Other" goes last: it isn't a category readers can act on.
  let rest = [...named.slice(topCount), ...catchAlls];
  if (rest.length === 1 && rest[0]?.catchAll === false) {
    top = [...top, ...rest];
    rest = [];
  }
  const strip = ({ label, amount, share, receipt, definition }: Slice): Slice => ({
    label,
    amount,
    share,
    ...(receipt === undefined ? {} : { receipt }),
    ...(definition === undefined ? {} : { definition }),
  });
  const restAmount = rest.length === 0 ? null : rest.reduce((sum, s) => sum + s.amount, 0);
  const n = rest.length;
  const kinds = `categor${n === 1 ? "y" : "ies"}`;
  const other = rest.find((s) => s.catchAll);
  // A catch-all can be larger than the rows shown, so "smaller" would be wrong (review M4).
  const restNote =
    other === undefined
      ? `${n} smaller ${kinds}`
      : n === 1
        ? other.label
        : `${n} ${kinds}, including “${other.label.split(":")[0] ?? other.label}”`;
  return {
    top: top.map(strip),
    rest: rest.map(strip),
    restNote,
    restAmount,
    restShare: restAmount === null || total === 0 ? null : restAmount / total,
    total,
    notReported,
    outsideBasis,
    none,
  };
}

/**
 * Whole dollars of every $100, summing to exactly 100 (largest remainder method).
 * Ties go to the earlier, larger item so the result is stable.
 */
export function dollarsOfHundred(amounts: readonly number[]): number[] {
  const total = amounts.reduce((sum, a) => sum + a, 0);
  if (total <= 0) return amounts.map(() => 0);
  const exact = amounts.map((a) => (a / total) * 100);
  const floors = exact.map(Math.floor);
  let left = 100 - floors.reduce((sum, f) => sum + f, 0);
  const order = exact
    .map((e, i) => ({ i, remainder: e - Math.floor(e) }))
    .sort((a, b) => b.remainder - a.remainder || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left--;
  }
  return floors;
}
