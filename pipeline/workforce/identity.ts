// Which ASPEP government is each city's, and checks that it is the same government every year.
//
// The city list (data/cities.json) names each city's government by its 12-character finance ID
// (Fin_PID, from 2017). ASPEP files from 2021 on carry the same government's "new individual unit
// ID", which is that ID's last six digits; the newest year's directory gives the 14-character ID
// that every ASPEP year uses. Each year's unit is then checked: a municipality (type 2) in the
// city's state, with the newest name (or a name Census used in one year, listed below), and a
// population Census lists within POPULATION_TOLERANCE of an estimate for the city.
import { POPULATION_TOLERANCE } from "../cities/identity.ts";
import type { CityEntry } from "../cities/list.ts";
import type { Unit } from "./units.ts";
import { firstOf } from "../../shared/must.ts";

export const MUNICIPALITY_TYPE = "2";

/** Names the 2014 directory used for three governments; every other year uses the newest name. */
export const NAME_HISTORY: Readonly<Record<string, readonly string[]>> = {
  "2255000": ["THE CITY OF NEW ORLEANS"],
  "3651000": ["NEW YORK CITY"],
  "4967000": ["SALT LAKE CITY CORPORATION"],
};

const normal = (name: string) => name.toUpperCase().replace(/\s+/g, " ").trim();

/** The city's unit in a directory from 2021 on, found by the finance ID's last six digits. */
export function unitByNewId(directory: ReadonlyMap<string, Unit>, city: CityEntry): Unit {
  const newId = city.financeUnit.censusId.slice(6);
  const found = [...directory.values()].filter((u) => u.newId === newId);
  if (found.length !== 1) {
    throw new Error(`${city.name}: ${found.length} ASPEP units have new ID ${newId}`);
  }
  return firstOf(found);
}

export interface IdentityInput {
  city: CityEntry;
  year: number;
  unit: Unit;
  /** The newest year's unit. */
  expected: Unit;
  /** Estimates for the year of Census's listed population: place, qualifying place, area. */
  estimates: readonly number[];
}

export function identityProblems(input: IdentityInput): string[] {
  const { city, unit, expected } = input;
  const where = `${city.name} ${input.year} (${unit.id})`;
  const problems: string[] = [];
  if (unit.id !== expected.id) problems.push(`${where}: not ${expected.id}`);
  if (unit.id[2] !== MUNICIPALITY_TYPE) problems.push(`${where}: not a municipality`);
  if (unit.fipsState !== city.id.slice(0, 2))
    problems.push(`${where}: FIPS state ${unit.fipsState}, not ${city.id.slice(0, 2)}`);
  const names = [expected.name, ...(NAME_HISTORY[city.id] ?? [])].map(normal);
  if (!names.includes(normal(unit.name)))
    problems.push(`${where}: Census names it ${unit.name}, not ${expected.name}`);
  if (input.year >= 2021 && unit.newId !== expected.newId)
    problems.push(`${where}: new ID ${unit.newId}, not ${expected.newId}`);
  if (unit.population === null) {
    problems.push(`${where}: Census lists no population`);
  } else {
    const count = unit.population.count;
    const gaps = input.estimates.filter((e) => e > 0).map((e) => Math.abs(count / e - 1));
    if (gaps.length === 0 || Math.min(...gaps) > POPULATION_TOLERANCE)
      problems.push(
        `${where}: Census lists ${count} people (${unit.population.year}), more than ${POPULATION_TOLERANCE * 100}% from every estimate (${input.estimates.join(", ")})`,
      );
  }
  return problems;
}
