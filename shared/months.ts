/** Month names, January first: the one list the pipelines and the site (site/ui/format.ts) use. */
export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export type MonthName = (typeof MONTHS)[number];

/** A month's number from its name: 1 for "January" to 12 for "December", 0 for anything else. */
export const monthNumber = (name: string): number => MONTHS.findIndex((m) => m === name) + 1;

/** A month's name from its number, 1 for January to 12 for December; an error for anything else. */
export function monthName(n: number): MonthName {
  const name = Number.isInteger(n) && n >= 1 ? MONTHS[n - 1] : undefined;
  if (name === undefined) throw new RangeError(`No month ${n}`);
  return name;
}

/** "2024-10-01", or a timestamp that starts with one, to "October 1, 2024": dates readers see. */
export function dateInWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) throw new Error(`Not an ISO date: ${iso}`);
  return `${monthName(Number(m[2]))} ${Number(m[3])}, ${m[1]}`;
}
