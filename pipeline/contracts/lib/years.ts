// Year labels and completeness for the contracts pipeline. A period is complete when it ended
// before the data's own date; labels are in words, as readers see them.
import { MONTHS } from "../../../shared/months.ts";

const monthName = (m: number): string => MONTHS[m - 1]!;

/** "December 15, 2026" from "2026-12-15". */
export const dateWords = (iso: string): string =>
  `${monthName(Number(iso.slice(5, 7)))} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

/** The fiscal year `iso` falls in, for a year starting in `startMonth` (1 for calendar years). */
export function yearOf(iso: string, startMonth: number): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  return startMonth > 1 && m >= startMonth ? y + 1 : y;
}

export function yearLabel(year: number, startMonth: number): string {
  if (startMonth === 1) return `Calendar year ${year}`;
  const end = startMonth === 1 ? 12 : startMonth - 1;
  return `Fiscal year ${year} (${monthName(startMonth)} ${year - 1} to ${monthName(end)} ${year})`;
}

/** True when the year ended before `asOf`. */
export function yearComplete(year: number, startMonth: number, asOf: string): boolean {
  return yearOf(asOf, startMonth) > year;
}

export const activeLabel = (asOf: string): string => `Active on ${dateWords(asOf)}`;
