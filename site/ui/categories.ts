// Shared math for the "of every $100" bar and the category list, so both always agree: the top six
// categories by amount, then everything else in one row, each with one whole-number share. The
// shares are rounded once, by the largest-remainder method, so they add up to exactly 100 and the
// bar's "$14" and the list's "14%" for the same row are always the same number.
import type { Amount } from "../../schema/types.ts";

export const TOP_COUNT = 6;

export interface Part {
  label: string;
  amount: Amount;
  /**
   * An aggregate of many small items ("All other programs"): it always joins "Everything else",
   * whatever its size. A source's own named catch-all ("Other revenue") is a category like any
   * other and is ranked by size.
   */
  catchAll?: boolean;
  /** Trusted HTML from receiptBody(): where this part's figure comes from. */
  receipt?: string | undefined;
  /** A definition for the label, opened on tap like a glossary term. */
  definition?: Definition | undefined;
  /** A short line under the row's name in the list: what the figure includes. */
  note?: string | undefined;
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
  /** Whole share of 100, from the one rounding both the bar and the list show. */
  whole: number;
  receipt?: string | undefined;
  definition?: Definition | undefined;
  note?: string | undefined;
}

/** What the rows are called in "Everything else": "3 smaller categories", "9 more programs". */
export interface Noun {
  one: string;
  many: string;
}

export const CATEGORIES: Noun = { one: "category", many: "categories" };
export const PROGRAMS: Noun = { one: "program", many: "programs" };

export interface Split {
  top: Slice[];
  /** The categories folded into "Everything else", largest first. Empty when nothing was folded. */
  rest: Slice[];
  /** Words under "Everything else": "3 smaller categories", or "9 more programs and all others". */
  restNote: string;
  /** Sum of `rest`; null when nothing was folded. */
  restAmount: number | null;
  restShare: number | null;
  /** Whole share of 100 for "Everything else"; null when nothing was folded. */
  restWhole: number | null;
  /** Sum of every reported category. Shares are of this total. */
  total: number;
  /** Categories with no reported figure, by label. Never counted as zero. */
  notReported: string[];
  /** Categories this measure doesn't count (outside its accounting basis), by label. */
  outsideBasis: string[];
  /** Categories recorded as a real zero, by label: named once, not listed as "$0" rows. */
  none: string[];
}

type Ranked = Slice & { catchAll: boolean };

/**
 * Splits categories into the top six and everything else. Not-applicable categories drop out,
 * not-reported and outside-basis ones are listed separately. A row whose whole share would be 0
 * (under $1 of every $100) never takes one of the six places: it joins "Everything else", and the
 * full list in the drawer still names it. A lone leftover keeps its own name rather than becoming
 * "Everything else (1 category)", unless it is that small.
 */
export function splitTop(
  parts: readonly Part[],
  topCount = TOP_COUNT,
  noun: Noun = CATEGORIES,
): Split {
  const reported: Ranked[] = [];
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
      whole: 0,
      catchAll: part.catchAll === true,
      receipt: part.receipt,
      definition: part.definition,
      note: part.note,
    });
  }
  const total = reported.reduce((sum, s) => sum + s.amount, 0);
  const sorted = reported
    .map((s) => ({ ...s, share: total > 0 ? s.amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
  // Under half of one percent rounds to no dollars at all: such a row is never one of the six.
  const shown = (s: Ranked) => !s.catchAll && s.share >= 0.005;
  let top = sorted.filter(shown).slice(0, topCount);
  // An aggregate of many items ("All other programs") goes last: it isn't one thing to act on.
  const order = (list: Ranked[]) => [
    ...list.filter((s) => !s.catchAll),
    ...list.filter((s) => s.catchAll),
  ];
  let rest = order(sorted.filter((s) => !top.includes(s)));
  if (rest.length === 1 && rest[0] !== undefined && shown(rest[0])) {
    top = [...top, ...rest];
    rest = [];
  }
  // One rounding for both the bar and the list. A row the rounding still gives 0 (it can happen
  // just above half a percent) moves into "Everything else", and the shares are rounded again.
  let wholes = roundRows(top, rest);
  while (top.some((s, i) => wholes[i] === 0)) {
    const moved = top.filter((s, i) => wholes[i] === 0);
    top = top.filter((s) => !moved.includes(s));
    rest = order([...rest, ...moved].sort((a, b) => b.amount - a.amount));
    wholes = roundRows(top, rest);
  }
  const strip = (
    { label, amount, share, receipt, definition, note }: Ranked,
    whole: number,
  ): Slice => ({
    label,
    amount,
    share,
    whole,
    ...(receipt === undefined ? {} : { receipt }),
    ...(definition === undefined ? {} : { definition }),
    ...(note === undefined ? {} : { note }),
  });
  const restAmount = rest.length === 0 ? null : rest.reduce((sum, s) => sum + s.amount, 0);
  return {
    top: top.map((s, i) => strip(s, wholes[i] ?? 0)),
    rest: rest.map((s) => strip(s, Math.round(s.share * 100))),
    restNote: restWords(rest, noun),
    restAmount,
    restShare: restAmount === null || total === 0 ? null : restAmount / total,
    restWhole: rest.length === 0 ? null : (wholes[top.length] ?? 0),
    total,
    notReported,
    outsideBasis,
    none,
  };
}

function roundRows(top: readonly Ranked[], rest: readonly Ranked[]): number[] {
  const shares = top.map((s) => s.share);
  if (rest.length > 0) shares.push(rest.reduce((sum, s) => sum + s.share, 0));
  return dollarsOfHundred(shares);
}

function restWords(rest: readonly Ranked[], noun: Noun): string {
  const n = rest.length;
  // One row is named rather than counted: "Payments from local governments".
  if (n === 1) return rest[0]?.label ?? "";
  const aggregate = rest.find((s) => s.catchAll);
  if (aggregate === undefined) return `${n} smaller ${noun.many}`;
  // "All other programs" is many programs in one row: "9 more programs and all others".
  return `${n - 1} more ${n - 1 === 1 ? noun.one : noun.many} and all others`;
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

/** "14%", and "Under 1%" for a share that rounds to nothing. */
export function wholePercent(whole: number): string {
  return whole === 0 ? "Under 1%" : `${whole}%`;
}
