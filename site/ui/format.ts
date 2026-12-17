// The one number formatter. Every figure on the site goes through this file, so rounding,
// signs, units and the words for missing data are decided in exactly one place.
//
// Rules:
// - Round half away from zero, on the decimal value people read (12.85 -> 12.9).
// - Money under $1 million is shown in full ($999,950). Above that, one decimal under 100 of a
//   unit and none above: $1.2M, $12.8B, $128B, $6.8T. A trailing ".0" is dropped ($2B).
// - A figure that rounds up into the next unit moves to it ($999.96M -> $1B).
// - Fractions of a dollar (per-person figures) show cents under $10: $4.20, <$0.01.
// - Negative numbers use a true minus sign (U+2212).
// - Never print NaN or Infinity: a non-finite input is a bug upstream, so it throws.
import { MONTHS } from "../../pipeline/lib/months.ts";
import type { Amount } from "../../schema/types.ts";

export const MINUS = "\u2212";
/** Joins a number to its unit or a month to its year, so a line never breaks between them. */
export const NBSP = "\u00A0";
export const NOT_REPORTED = "Not reported";
export const NOT_APPLICABLE = "Doesn't apply";
export const NOT_COUNTED = "Not counted in this measure";
/** Why a figure is outside this measure's accounting basis. Shown in the "Not counted here" popover. */
export const NOT_COUNTED_NOTE =
  "This measure leaves it out by definition. For example, Census general spending doesn't count utilities a government runs as businesses. It isn't zero, and the government may still spend on it.";

/** What a component needs to show one figure: rounded text, exact text, and words for screen readers. */
export type Display =
  | { kind: "value"; text: string; exact: string; spoken: string }
  | { kind: "not_reported" }
  | { kind: "not_applicable" }
  | { kind: "outside_basis" };

export type ValueFormat = "money" | "percent" | "change" | "count";

interface Unit {
  size: number;
  letter: string;
  word: string;
}

// Largest first.
const UNITS: readonly Unit[] = [
  { size: 1e12, letter: "T", word: "trillion" },
  { size: 1e9, letter: "B", word: "billion" },
  { size: 1e6, letter: "M", word: "million" },
];

/** Month names, January first: the one list every page and component uses. */
export { MONTHS };

function assertFinite(n: number, what: string): void {
  if (!Number.isFinite(n)) throw new RangeError(`${what} must be a finite number, got ${n}`);
}

/** Half away from zero at `decimals` (0 or more) places, on the decimal string so 12.85 -> 12.9. */
export function roundHalfUp(n: number, decimals: number): number {
  if (!Number.isInteger(decimals) || decimals < 0)
    throw new RangeError(`Bad decimals: ${decimals}`);
  const sign = n < 0 ? -1 : 1;
  const shifted = Math.round(Number(`${Math.abs(n)}e${decimals}`));
  return sign * Number(`${shifted}e-${decimals}`);
}

// Building an Intl.NumberFormat is slow (about 0.1 ms each) and a build formats hundreds of
// thousands of numbers, so one formatter per decimal count is kept (review M23).
const formatters = new Map<number, Intl.NumberFormat>();

function digits(n: number, decimals: number): string {
  let format = formatters.get(decimals);
  if (format === undefined) {
    format = new Intl.NumberFormat("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
    formatters.set(decimals, format);
  }
  return format.format(n);
}

function signOf(n: number, signed: boolean): string {
  if (n < 0) return MINUS;
  return signed && n > 0 ? "+" : "";
}

/** Strips a trailing ".0" so whole units read cleanly: $2B, not $2.0B. */
function trimZero(text: string): string {
  return text.endsWith(".0") ? text.slice(0, -2) : text;
}

function shortMagnitude(abs: number, words: boolean): string {
  if (abs > 0 && abs < 0.005) return "<$0.01";
  if (abs < 10 && !Number.isInteger(roundHalfUp(abs, 2)))
    return `$${digits(roundHalfUp(abs, 2), 2)}`;
  const whole = roundHalfUp(abs, 0);
  const index = UNITS.findIndex((u) => whole >= u.size);
  if (index === -1) return `$${digits(whole, 0)}`;
  for (let i = index; i >= 0; i--) {
    const unit = UNITS[i] as Unit;
    const value = abs / unit.size;
    const decimals = value < 100 ? 1 : 0;
    const rounded = roundHalfUp(value, decimals);
    const bigger = UNITS[i - 1];
    if (rounded >= 1000 && bigger !== undefined) continue;
    const number = trimZero(digits(rounded, rounded < 100 ? 1 : 0));
    return words ? `$${number}${NBSP}${unit.word}` : `$${number}${unit.letter}`;
  }
  throw new RangeError(`Unreachable money magnitude for ${abs}`);
}

export interface MoneyOptions {
  /** "short" (default) rounds for the surface; "exact" shows every dollar, and cents if present. */
  style?: "short" | "exact";
  /** "$12.8 billion" instead of "$12.8B", for sentences and screen readers. */
  words?: boolean;
  /** Show "+" on positive values, for changes. */
  signed?: boolean;
}

export function money(dollars: number, options: MoneyOptions = {}): string {
  assertFinite(dollars, "Money");
  const abs = Math.abs(dollars);
  if (options.style === "exact") {
    const decimals = Number.isInteger(roundHalfUp(abs, 2)) ? 0 : 2;
    const rounded = roundHalfUp(abs, decimals);
    return `${signOf(rounded === 0 ? 0 : dollars, options.signed ?? false)}$${digits(rounded, decimals)}`;
  }
  const text = shortMagnitude(abs, options.words ?? false);
  const zero = text === "$0" || text === "$0.00";
  return `${signOf(zero ? 0 : dollars, options.signed ?? false)}${text}`;
}

/** Dollars per resident, using the population of the same fiscal year. */
export function perPerson(dollars: number, population: number): number {
  assertFinite(dollars, "Money");
  assertFinite(population, "Population");
  if (population <= 0) throw new RangeError(`Population must be positive, got ${population}`);
  return dollars / population;
}

/** A share, given as a fraction (0.031 -> "3.1%"). */
export function percent(fraction: number): string {
  assertFinite(fraction, "Percent");
  if (fraction === 0) return "0%";
  const sign = fraction < 0 ? MINUS : "";
  const p = Math.abs(fraction) * 100;
  if (p < 0.05) return `${sign}<0.1%`;
  if (p < 9.95) return `${sign}${trimZero(digits(roundHalfUp(p, 1), 1))}%`;
  const whole = roundHalfUp(p, 0);
  if (whole >= 100 && p < 100) return `${sign}>99%`;
  return `${sign}${digits(whole, 0)}%`;
}

/** A change, given as a fraction (0.031 -> "+3.1%"). Always signed, one decimal under 100%. */
export function change(fraction: number): string {
  assertFinite(fraction, "Change");
  const p = fraction * 100;
  const abs = Math.abs(p);
  if (roundHalfUp(abs, 1) === 0) return "0.0%";
  if (roundHalfUp(abs, 1) >= 100) return `${signOf(p, true)}${digits(roundHalfUp(abs, 0), 0)}%`;
  return `${signOf(p, true)}${digits(roundHalfUp(abs, 1), 1)}%`;
}

/** A change in whole percent, for table columns (0.021 -> "+2%"). Rounds to 0 as "0%", never "−0%". */
export function wholeChange(fraction: number): string {
  assertFinite(fraction, "Change");
  const whole = roundHalfUp(Math.abs(fraction) * 100, 0);
  if (whole === 0) return "0%";
  return `${signOf(fraction, true)}${digits(whole, 0)}%`;
}

/** Whole counts such as population: 5,717,184. */
export function count(n: number): string {
  assertFinite(n, "Count");
  return `${n < 0 ? MINUS : ""}${digits(roundHalfUp(Math.abs(n), 0), 0)}`;
}

/** Population in words: "5.7 million people", "412,000 people", "1 person". */
export function people(n: number): string {
  assertFinite(n, "Population");
  if (n === 1) return "1 person";
  if (n >= 1e6) {
    const millions = roundHalfUp(n / 1e6, n < 1e8 ? 1 : 0);
    return `${trimZero(digits(millions, n < 1e8 ? 1 : 0))}${NBSP}million people`;
  }
  if (n >= 10_000) return `${digits(roundHalfUp(n / 1000, 0) * 1000, 0)} people`;
  return `${count(n)} people`;
}

export interface FiscalYearShape {
  startMonth: number;
  endMonth: number;
}

function checkFiscalYear(year: number, fy: FiscalYearShape): void {
  if (!Number.isInteger(year))
    throw new RangeError(`Fiscal year must be a whole year, got ${year}`);
  const ok = (m: number) => Number.isInteger(m) && m >= 1 && m <= 12;
  if (!ok(fy.startMonth) || !ok(fy.endMonth)) {
    throw new RangeError(
      `Fiscal year months must be 1 to 12, got ${fy.startMonth} to ${fy.endMonth}`,
    );
  }
  const expectedEnd = fy.startMonth === 1 ? 12 : fy.startMonth - 1;
  if (fy.endMonth !== expectedEnd) {
    throw new RangeError(
      `A fiscal year starting in month ${fy.startMonth} must end in ${expectedEnd}`,
    );
  }
}

/**
 * "fiscal 2024" (short) or "fiscal 2024, July 2023 to June 2024" (long).
 * A fiscal year is named for the calendar year it ends in.
 */
export function fiscalYear(
  year: number,
  fy: FiscalYearShape,
  form: "short" | "long" = "short",
): string {
  checkFiscalYear(year, fy);
  const short = `fiscal${NBSP}${year}`;
  if (form === "short") return short;
  const start = MONTHS[fy.startMonth - 1] as string;
  const end = MONTHS[fy.endMonth - 1] as string;
  if (fy.startMonth === 1) return `${short}, ${start} to ${end}${NBSP}${year}`;
  return `${short}, ${start}${NBSP}${year - 1} to ${end}${NBSP}${year}`;
}

export function yearRange(first: number, last: number): string {
  if (first === last) return `${first}`;
  return `${Math.min(first, last)} to ${Math.max(first, last)}`;
}

/**
 * "2026-12-11" -> "December 11, 2026". Parsed by hand so time zones can't shift the day. The month
 * stays with its day; the year may wrap after the comma, so a narrow tile never splits "2026".
 */
export function date(iso: string, form: "long" | "short" = "long"): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (match === null) throw new RangeError(`Expected an ISO date, got "${iso}"`);
  const [, y, m, d] = match;
  const month = MONTHS[Number(m) - 1];
  if (month === undefined || Number(d) < 1 || Number(d) > 31) {
    throw new RangeError(`Expected an ISO date, got "${iso}"`);
  }
  const name = form === "short" ? month.slice(0, 3) : month;
  return `${name}${NBSP}${Number(d)}, ${y}`;
}

/**
 * A date as precise as its source gives it: "2026-12-10" -> "December 10, 2026", "2026-11" ->
 * "November 2026", "2026" -> "2026". Anything else is shown as it is.
 */
export function dateWords(d: string): string {
  const m = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(d);
  if (m === null) return d;
  const [, year, mm, dd] = m;
  const month = mm === undefined ? undefined : MONTHS[Number(mm) - 1];
  if (month === undefined) return year ?? d;
  return dd === undefined ? `${month} ${year}` : `${month} ${Number(dd)}, ${year}`;
}

export interface Comparison {
  text: string;
  direction: "up" | "down" | "same";
  /** Shown on tap, like an exact figure: for a change after inflation, the change in actual dollars. */
  detail?: { label: string; text: string } | undefined;
}

/**
 * Plain words comparing a figure with a baseline: "3.1% more than fiscal 2023",
 * "2.4% less than the median state", "About the same as fiscal 2023".
 * Neutral on purpose: more or less, never better or worse.
 * Returns null when there is no meaningful percentage (a zero or negative baseline).
 */
export function compare(
  current: number,
  baseline: number,
  baselineLabel: string,
  /** What is compared, when the words around it don't say: "per resident". */
  measure?: string,
): Comparison | null {
  assertFinite(current, "Current value");
  assertFinite(baseline, "Baseline");
  if (baseline <= 0) return null;
  const diff = (current - baseline) / baseline;
  const what = measure === undefined ? "" : ` ${measure}`;
  if (roundHalfUp(Math.abs(diff) * 100, 1) < 0.5) {
    return { text: `About the same${what} as ${baselineLabel}`, direction: "same" };
  }
  const size = change(Math.abs(diff)).slice(1);
  const up = diff > 0;
  return {
    text: `${size} ${up ? "more" : "less"}${what} than ${baselineLabel}`,
    direction: up ? "up" : "down",
  };
}

function valueDisplay(n: number, format: ValueFormat): Display {
  switch (format) {
    case "money":
      return {
        kind: "value",
        text: money(n),
        exact: money(n, { style: "exact" }),
        spoken: money(n, { words: true }),
      };
    case "percent": {
      const exact = `${digits(roundHalfUp(n * 100, 2), 2)}%`;
      return { kind: "value", text: percent(n), exact, spoken: percent(n) };
    }
    case "change":
      return { kind: "value", text: change(n), exact: change(n), spoken: change(n) };
    case "count":
      return { kind: "value", text: count(n), exact: count(n), spoken: count(n) };
  }
}

/** Turns any Amount into a Display. The only way components get figure text. */
export function show(amount: Amount, format: ValueFormat = "money"): Display {
  switch (amount.kind) {
    case "value":
      return valueDisplay(amount.amount, format);
    case "not_reported":
      return { kind: "not_reported" };
    case "not_applicable":
      return { kind: "not_applicable" };
    case "outside_basis":
      return { kind: "outside_basis" };
  }
}

/**
 * A per-resident figure. The exact text shows the formula, because derived numbers show their
 * work: "$4,512.37 per resident: $25,123,456,789 ÷ 5,567,890 residents". "Per resident" is the
 * site's one term for it (review M8).
 */
export function showPerPerson(total: Amount, population: number | null | undefined): Display {
  if (total.kind !== "value") return show(total);
  if (population === null || population === undefined) return { kind: "not_reported" };
  const each = perPerson(total.amount, population);
  const formula = `${money(total.amount, { style: "exact" })} ÷ ${count(population)} residents`;
  return {
    kind: "value",
    text: money(each),
    exact: `${money(each, { style: "exact" })} per resident: ${formula}`,
    spoken: `${money(each, { words: true })} per resident`,
  };
}

/** The text a figure shows on the surface, including the words for missing data. */
export function surfaceText(display: Display): string {
  switch (display.kind) {
    case "value":
      return display.text;
    case "not_reported":
      return NOT_REPORTED;
    case "not_applicable":
      return NOT_APPLICABLE;
    case "outside_basis":
      return NOT_COUNTED;
  }
}
