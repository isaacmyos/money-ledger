// Census city and town population estimates (SUB-EST<vintage>.csv, all geographies in one file).
//
// Summary levels used here: 040 state, 050 county, 162 incorporated place (including the
// "balance" of a consolidated city), 170 consolidated city, 172 place within a consolidated city.
import { csvRecords } from "../lib/csv.ts";
import { must } from "../../shared/must.ts";

export interface PopRow {
  sumlev: string;
  state: string;
  county: string;
  place: string;
  /** For summary level 172: the consolidated city the place sits in. */
  concit: string;
  funcstat: string;
  name: string;
  stateName: string;
  /** Year -> July 1 resident population. */
  population: Map<number, number>;
}

const SUMMARY_LEVELS = new Set(["040", "050", "162", "170", "172"]);

/** Parse the file's bytes (Latin-1, as Census publishes it). */
export function parseSubEst(bytes: Buffer): PopRow[] {
  const rows: PopRow[] = [];
  for (const r of csvRecords(bytes.toString("latin1"))) {
    if (!SUMMARY_LEVELS.has(r.SUMLEV ?? "")) continue;
    const population = new Map<number, number>();
    for (const [column, text] of Object.entries(r)) {
      const year = /^POPESTIMATE(\d{4})$/.exec(column)?.[1];
      if (!year) continue;
      const value = Number(text);
      if (!Number.isSafeInteger(value) || value < 0) {
        throw new Error(`Bad population ${text} for ${r.NAME} in ${year}`);
      }
      population.set(Number(year), value);
    }
    if (population.size === 0) throw new Error("SUB-EST file has no POPESTIMATE columns");
    rows.push({
      sumlev: must(r.SUMLEV, "r.SUMLEV"),
      state: must(r.STATE, "r.STATE"),
      county: must(r.COUNTY, "r.COUNTY"),
      place: must(r.PLACE, "r.PLACE"),
      concit: must(r.CONCIT, "r.CONCIT"),
      funcstat: must(r.FUNCSTAT, "r.FUNCSTAT"),
      name: must(r.NAME, "r.NAME"),
      stateName: must(r.STNAME, "r.STNAME"),
      population,
    });
  }
  return rows;
}

export function populationIn(row: PopRow, year: number): number {
  const value = row.population.get(year);
  if (value === undefined) throw new Error(`No ${year} estimate for ${row.name}`);
  return value;
}

/** Census functional status "S": a statistical area (CDP) with no government of its own. */
export const isStatistical = (row: PopRow) => row.funcstat === "S";
