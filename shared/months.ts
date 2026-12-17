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

/** A month's number from its name: 1 for "January" to 12 for "December", 0 for anything else. */
export const monthNumber = (name: string): number =>
  (MONTHS as readonly string[]).indexOf(name) + 1;
