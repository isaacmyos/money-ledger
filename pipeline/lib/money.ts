// Census reports money in thousands of dollars; the site stores whole dollars. Every conversion
// goes through here so a missed or doubled factor of 1,000 has one place to hide, and one test.

export const DOLLARS_PER_THOUSAND = 1000;

/** Whole dollars from a whole number of thousands. Throws on fractions and unsafe magnitudes. */
export function thousandsToDollars(thousands: number): number {
  if (!Number.isInteger(thousands)) {
    throw new Error(`Expected whole thousands of dollars, got ${thousands}`);
  }
  const dollars = thousands * DOLLARS_PER_THOUSAND;
  if (!Number.isSafeInteger(dollars)) throw new Error(`Amount out of range: ${thousands} thousand`);
  return dollars;
}

/** Parse a Census amount cell ("12345", "12345.0", " 12,345 ") as whole thousands, or null. */
export function parseThousands(text: string | undefined): number | null {
  if (text === undefined) return null;
  const cleaned = text.trim().replace(/,/g, "");
  if (!/^-?\d+(\.0+)?$/.test(cleaned)) return null;
  return Number.parseInt(cleaned, 10);
}
