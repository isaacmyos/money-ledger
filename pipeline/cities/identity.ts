// The government a city's figures come from must be the same government in every survey year.
// It is found each year by FIPS state and place code (findUnit in run.ts), and then checked here by
// name, county and population. Census IDs can't link the years: Census changed its ID scheme in
// 2017 (units.ts), so Huntsville is 01204500100000 in 2012-2016 and 012089207520 from 2017.
import type { Government } from "./units.ts";

/** How far Census's directory population may be from the population estimate for its year. */
export const POPULATION_TOLERANCE = 0.15;

/**
 * Other county names Census has used for one of our cities' governments. Everything else must
 * match the newest year's directory exactly.
 */
export const COUNTY_NAME_HISTORY: Readonly<Record<string, { names: string[]; why: string }>> = {
  "0203000": {
    names: ["Anchorage City and Borough"],
    why: "The 2012-2016 directories call Anchorage's county area Anchorage City and Borough, and later ones Anchorage Municipality.",
  },
  "0908000": {
    names: ["Fairfield"],
    why: "Connecticut's planning regions replaced its counties as county equivalents in 2022. The 2017-2021 files, re-released in 2024, already name Bridgeport's region (Greater Bridgeport), and the 2012-2016 files name Fairfield County.",
  },
};

export interface IdentityInput {
  city: string;
  placeId: string;
  surveyYear: number;
  unit: Government;
  /** The newest year's government, which every other year must match. */
  expected: Pick<Government, "name" | "countyName">;
  /**
   * Population estimates for the year Census's directory gives its population for: the place, the
   * balance a consolidated city is ranked by, and the counties a city-county government serves.
   * Census's directory uses one or another, so the nearest must be within the tolerance.
   */
  estimates: readonly number[];
}

export function identityProblems(input: IdentityInput): string[] {
  const { unit, expected } = input;
  const where = `${input.city} ${input.surveyYear} (${unit.id})`;
  const problems: string[] = [];
  if (unit.name !== expected.name)
    problems.push(`${where}: Census names it ${unit.name}, not ${expected.name}`);
  const counties = [expected.countyName, ...(COUNTY_NAME_HISTORY[input.placeId]?.names ?? [])];
  if (!counties.includes(unit.countyName))
    problems.push(`${where}: county ${unit.countyName}, not ${counties.join(" or ")}`);
  if (unit.population === null) {
    problems.push(`${where}: Census lists no population`);
  } else {
    const count = unit.population.count;
    const gaps = input.estimates.filter((e) => e > 0).map((e) => Math.abs(count / e - 1));
    if (gaps.length === 0) problems.push(`${where}: no population estimate to compare with`);
    else if (Math.min(...gaps) > POPULATION_TOLERANCE)
      problems.push(
        `${where}: Census lists ${count.toLocaleString("en-US")} people (${unit.population.year}), more than ${POPULATION_TOLERANCE * 100}% from every estimate (${input.estimates.map((e) => e.toLocaleString("en-US")).join(", ")})`,
      );
  }
  return problems;
}
