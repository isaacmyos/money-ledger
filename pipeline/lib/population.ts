// Census Population Estimates Program: July 1 resident population by state.
import { csvRecords } from "./csv.ts";
import { must } from "../../shared/must.ts";

/** state FIPS ("27") -> year -> population */
export type StatePopulation = Map<string, Map<number, number>>;

function put(out: StatePopulation, fips: string, year: number, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Bad population ${value} for ${fips} in ${year}`);
  }
  const years = out.get(fips) ?? new Map<number, number>();
  years.set(year, (years.get(year) ?? 0) + value);
  out.set(fips, years);
}

/**
 * A vintage totals file such as NST-EST2025-ALLDATA.csv: one row per geography, with
 * POPESTIMATE<year> columns. Only state rows (SUMLEV 040) are kept.
 */
function checked(out: StatePopulation): StatePopulation {
  for (const [fips, years] of out) {
    for (const [year, total] of years) {
      if (total <= 0) throw new Error(`Population total for ${fips} in ${year} is ${total}`);
    }
  }
  return out;
}

export function parseVintageStateTotals(csv: string): StatePopulation {
  const out: StatePopulation = new Map();
  for (const row of csvRecords(csv)) {
    if (row.SUMLEV !== "040") continue;
    for (const [column, text] of Object.entries(row)) {
      const year = /^POPESTIMATE(\d{4})$/.exec(column)?.[1];
      if (year) put(out, must(row.STATE, "row.STATE").padStart(2, "0"), Number(year), Number(text));
    }
  }
  return checked(out);
}

/**
 * The 2010-2020 intercensal state file by age, sex, race and Hispanic origin
 * (sc-est2020int-alldata6.csv). The total is the sum over all ages and the six race groups for
 * both sexes (SEX 0) and all origins (ORIGIN 0); those race groups are mutually exclusive.
 */
export function parseIntercensalStateTotals(csv: string): StatePopulation {
  const out: StatePopulation = new Map();
  for (const row of csvRecords(csv)) {
    if (row.SUMLEV !== "040" || row.SEX !== "0" || row.ORIGIN !== "0") continue;
    if (!["1", "2", "3", "4", "5", "6"].includes(row.RACE ?? "")) continue;
    for (const [column, text] of Object.entries(row)) {
      const year = /^POPESTIMATE(\d{4})$/.exec(column)?.[1];
      if (year) put(out, must(row.STATE, "row.STATE").padStart(2, "0"), Number(year), Number(text));
    }
  }
  return checked(out);
}
