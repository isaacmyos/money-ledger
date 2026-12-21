import { capture, scalarText } from "../../shared/must.ts";
// Money read from sources. Census reports thousands of dollars and the site stores whole dollars:
// every such conversion goes through here, so a missed or doubled factor of 1,000 has one place to
// hide, and one test. Ledgers and APIs report dollars and cents, read to whole cents here.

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

/**
 * Whole cents from a decimal amount as text ("1234.5", "-12", "1,234.56", "$1,234.56"), without
 * floating-point drift: a third decimal place rounds half away from zero, as the publishers' own
 * sums do (Socrata's can carry more than two). Throws on anything that isn't an amount.
 */
export function parseCents(text: string): number {
  const cleaned = text.trim().replace(/[$,\s]/g, "");
  const m = /^(-)?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new Error(`Not an amount: "${text}"`);
  const whole = m[2] === "" ? 0 : Number.parseInt(capture(m, 2), 10);
  const fraction = (m[3] ?? "").padEnd(3, "0");
  let cents = whole * 100 + Number.parseInt(fraction.slice(0, 2), 10);
  if (Number.parseInt(fraction.charAt(2), 10) >= 5) cents += 1;
  const signed = m[1] ? -cents : cents;
  if (!Number.isSafeInteger(signed)) throw new Error(`Amount out of range: "${text}"`);
  return signed;
}

/** Whole cents from dollars a source gives as a number (a JSON amount, a server's sum). */
export const dollarsToCents = (dollars: number): number => Math.round(dollars * 100);

/**
 * Cents from whatever an API answers with: a number, numeric text (parseCents, or an exponent
 * such as "1.5E7"), or nothing at all, which is zero.
 */
export function toCents(v: unknown): number {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return dollarsToCents(v);
  const text = scalarText(v, "an amount");
  if (!/e/i.test(text)) return parseCents(text);
  const dollars = Number(text.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(dollars)) throw new Error(`Not an amount: "${text}"`);
  return dollarsToCents(dollars);
}
