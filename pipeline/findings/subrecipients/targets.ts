// The governments whose pass-through money the subrecipient layer follows: the 50 states, DC and
// the 64 cities, each with the name forms the FAC read asks for. The read is narrowed on FAC's
// side by name prefixes (retrievalPatterns) only to keep it within the API's rate limit; which
// rows count is decided here, exactly, by match.ts.
import { join } from "node:path";
import { STATES } from "../../census/states.ts";
import { cityList } from "../../cities/list.ts";
import { readJson } from "../../../shared/read-json.ts";
import { ROOT } from "../fac-api.ts";

export interface Target {
  placeId: string;
  kind: "state" | "city";
  name: string; // "Minnesota", "Minneapolis", "New York City"
  /** Two-letter postal code: the state's own, or the city's state. */
  postal: string;
}

export function targets(): Target[] {
  const cities = readJson(join(ROOT, "data/cities.json"), cityList).cities;
  return [
    ...STATES.map((s) => ({
      placeId: s.fips,
      kind: "state" as const,
      name: s.name,
      postal: s.postal,
    })),
    ...cities.map((c) => ({ placeId: c.id, kind: "city" as const, name: c.name, postal: c.state })),
  ];
}

/**
 * The name prefixes the FAC read asks for, lower-case, in four groups so each read stays small.
 * Every name match.ts can accept starts with one of these; names that don't (an agency known only
 * by its initials, "Department of Education, State of Hawaii") are outside this layer, and the
 * method doc says so.
 */
export function retrievalPatterns(all: readonly Target[]): string[][] {
  const states = all.filter((t) => t.kind === "state");
  const cityNames = [...new Set(all.filter((t) => t.kind === "city").map((t) => t.name))];
  const lower = (s: string): string => s.toLowerCase();
  const half = Math.ceil(states.length / 2);
  const stateGroup = (group: readonly Target[]): string[] =>
    group.flatMap((s) => [`${lower(s.name)}*`, `${lower(s.postal)} *`]);
  const cityHalf = Math.ceil(cityNames.length / 2);
  const cityGroup = (group: readonly string[]): string[] =>
    group.flatMap((c) => [`${lower(c)}*`, `city of ${lower(c)}*`]);
  return [
    [...stateGroup(states.slice(0, half)), "state of *", "the state of *", "commonwealth of *"],
    [...stateGroup(states.slice(half)), "nys *", "government of the district of columbia*"],
    // The cities in two halves: one read of all 129 prefixes timed out at FAC.
    [
      ...cityGroup(cityNames.slice(0, cityHalf)),
      "the city of *",
      "city and county of *",
      "city & county of *",
    ],
    [
      ...cityGroup(cityNames.slice(cityHalf)),
      "municipality of anchorage*",
      "metropolitan government of nashville*",
    ],
  ];
}
