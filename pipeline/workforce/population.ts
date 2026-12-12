// Same-year residents for the per-10,000 figures: Census's July 1 estimate for the calendar year of
// the March pay period. States use their state row (summary level 040); cities use the area
// data/cities.json names for them (the place, or a city-county government's counties), exactly as
// the cities pipeline does. 2012-2019 come from the 2010-2020 intercensal file and 2020 on from the
// vintage 2025 file; their state rows equal the state populations in data/places.
import type { CityEntry } from "../cities/list.ts";
import type { PopRow } from "../cities/popest.ts";

export interface PopulationTable {
  /** Estimates by year, from whichever file covers it. */
  rowsFor(year: number): readonly PopRow[];
  years: readonly number[];
}

const at = (row: PopRow | undefined, year: number): number | undefined => row?.population.get(year);

export function statePopulation(table: PopulationTable, fips: string, year: number): number | null {
  if (!table.years.includes(year)) return null;
  const row = table.rowsFor(year).find((r) => r.sumlev === "040" && r.state === fips);
  return at(row, year) ?? null;
}

/** A place row: incorporated place (162) or consolidated city (170). */
export function placeRow(rows: readonly PopRow[], placeId: string): PopRow | undefined {
  return rows.find(
    (r) => (r.sumlev === "162" || r.sumlev === "170") && r.state + r.place === placeId,
  );
}

export function cityPopulation(
  table: PopulationTable,
  city: CityEntry,
  year: number,
): number | null {
  if (!table.years.includes(year)) return null;
  const rows = table.rowsFor(year);
  const parts = city.population.fips.map((fips) =>
    city.population.basis === "counties"
      ? at(
          rows.find((r) => r.sumlev === "050" && r.state + r.county === fips),
          year,
        )
      : at(placeRow(rows, fips), year),
  );
  if (parts.some((p) => p === undefined)) {
    throw new Error(`${city.name}: no ${year} estimate for ${city.population.fips.join(", ")}`);
  }
  return parts.reduce<number>((sum, p) => sum + p!, 0);
}
