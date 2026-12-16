// What a checkbook's payers are called: a state's agencies, a city's departments, or the source's own
// unit where it publishes something else (Kansas City's cost centers, `agencyUnit` in the file).
import type { CheckbookFile } from "../../schema/checkbook.ts";

export interface AgencyWords {
  one: string;
  many: string;
  /** "a" or "an", for "a department", "an agency", "a cost center". */
  a: string;
  /** Why the rows aren't agencies or departments, for a note; null where they are. */
  why: string | null;
}

export function agencyWords(cb: CheckbookFile | null | undefined, isCity: boolean): AgencyWords {
  const unit = cb?.agencyUnit;
  const one = unit?.one ?? (isCity ? "department" : "agency");
  return {
    one,
    many: unit?.many ?? (isCity ? "departments" : "agencies"),
    a: /^[aeiou]/i.test(one) ? "an" : "a",
    why: unit?.why ?? null,
  };
}

/** "Department", "Cost centers": a word to start a label with. */
export const capitalWord = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
