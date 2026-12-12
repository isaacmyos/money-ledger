// Missing is never zero. Census lists only non-zero items, so a field with none of its items is
// zero by Census's convention. That is right for a tax a government doesn't levy, and wrong when
// the government simply didn't report: Columbus's 2024 record has no debt items at all, after
// $5.3 billion the year before. This rule tells the two apart, the same way for states and cities.
//
// A field with no items this year is not_reported, with a note, when either:
// - previous year: the same government's same field held at least MATERIAL_SHARE of its total in
//   the survey year before (a field that size doesn't drop to nothing in one year), or
// - size: the field is debt and the government serves at least DEBT_POPULATION_FLOOR people
//   (every state and large city borrows; none of them has no debt at all).
// Otherwise it stays a real zero.
//
// Only the year before counts, not the year after: a field that first appears next year is
// usually new or newly classified, and the zero before it is real. Oregon's corporate activity
// tax is the case in point: Census coded it as a business license tax (T22) in 2021 and as a
// gross receipts tax (T09) from 2022, so Oregon's 2021 general sales tax really is zero.

/** A field's share of its total (revenue or spending, or revenue for debt) that counts as material. */
export const MATERIAL_SHARE = 0.01;
/** Governments this size or larger always have some debt outstanding. */
export const DEBT_POPULATION_FLOOR = 100_000;

export interface AdjacentYear {
  /** Words for the year before, as the note says it: "Census survey 2023 (fiscal 2023)". */
  label: string;
  /** The field's amount that year, in dollars. */
  amount: number;
  /** The total the field is a part of that year (general revenue for debt), in dollars. */
  base: number;
}

export interface MissingInput {
  /** What the field is, in words: "debt outstanding", "federal aid". */
  what: string;
  /** Whether any of the field's items appear in this year's record. */
  hasItems: boolean;
  isDebt: boolean;
  /** Population of the government's area that year, or null when there is none. */
  population: number | null;
  /** The same field in the survey year before, when Census has it. */
  adjacent: readonly AdjacentYear[];
}

const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The note for a field that is not reported rather than zero, or null when zero is real. */
export function missingNote(input: MissingInput): string | null {
  if (input.hasItems) return null;
  const material = input.adjacent.find(
    (a) => a.amount !== 0 && a.base > 0 && Math.abs(a.amount) >= MATERIAL_SHARE * a.base,
  );
  if (material !== undefined) {
    return `Not reported: this year's Census record has none of the items for ${input.what}, but the same government reported ${dollars(material.amount)} in ${material.label}. A figure that size doesn't usually drop to nothing in a year, so we show it as not reported rather than zero.`;
  }
  if (input.isDebt && input.population !== null && input.population >= DEBT_POPULATION_FLOOR) {
    return `Not reported: this year's Census record has no debt items. Every government serving ${input.population.toLocaleString("en-US")} people has some debt, so we show it as not reported rather than zero.`;
  }
  return null;
}

/** True for a receipt note written by missingNote(). */
export const isMissingNote = (note: string | undefined): boolean =>
  note?.startsWith("Not reported:") === true;
