// Pick the cities: every incorporated place with 500,000 or more residents, plus the largest
// incorporated place in each state, by Census's latest city and town estimates.
//
// Census ranks consolidated cities by their "balance" (the consolidated city minus the separately
// incorporated places inside it), and so does this rule. The government behind a balance is the
// consolidated city, so that is the city we record.
import { DC_FIPS, STATES } from "../census/states.ts";
import { POPEST, POPULATION_THRESHOLD } from "./config.ts";
import { isStatistical, populationIn, type PopRow } from "./popest.ts";

export interface CityChoice {
  /** State FIPS + place FIPS of the government (the consolidated city for a balance). */
  id: string;
  stateId: string;
  name: string;
  slug: string;
  /** The estimates row that qualified, and its population in the selection year. */
  qualifying: { name: string; placeId: string; population: number };
  reasons: { population500k: boolean; largestInState: boolean };
}

export interface Exclusion {
  id: string;
  name: string;
  reason: string;
}

/**
 * Hawaii has no incorporated places. Its largest city government is the City and County of
 * Honolulu, whose Census finance directory entry carries FIPS place code 17000. The estimates
 * file lists only the Urban Honolulu census-designated place, a statistical area.
 */
export const HONOLULU = {
  id: "1517000",
  stateId: "15",
  name: "Honolulu",
  cdpId: "1571550",
} as const;

/** Display names where Census's legal name would read oddly. */
const DISPLAY_NAMES: Record<string, string> = {
  "1608830": "Boise",
  "1836000": "Indianapolis",
  "2148003": "Louisville",
  "3651000": "New York City",
  "4752004": "Nashville",
};

const LEGAL_SUFFIX = / (city|town|village|municipality)$/;

function displayName(id: string, censusName: string): string {
  const override = DISPLAY_NAMES[id];
  if (override) return override;
  if (!LEGAL_SUFFIX.test(censusName)) {
    throw new Error(`No display name for ${id} (${censusName}); add one to DISPLAY_NAMES`);
  }
  return censusName.replace(LEGAL_SUFFIX, "");
}

const kebab = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function postal(stateId: string): string {
  const s = STATES.find((x) => x.fips === stateId);
  if (!s) throw new Error(`Unknown state ${stateId}`);
  return s.postal.toLowerCase();
}

/** The government behind a place row: itself, or the consolidated city for a balance. */
function governmentId(row: PopRow, rows: PopRow[]): string {
  if (row.funcstat !== "F") return row.state + row.place;
  const within = rows.find(
    (r) => r.sumlev === "172" && r.state === row.state && r.place === row.place,
  );
  if (!within || within.concit === "00000") {
    throw new Error(`Cannot find the consolidated city for ${row.name}`);
  }
  return row.state + within.concit;
}

export function selectCities(rows: PopRow[]): { cities: CityChoice[]; excluded: Exclusion[] } {
  const year = POPEST.selectionYear;
  const places = rows.filter((r) => r.sumlev === "162");
  const excluded: Exclusion[] = [];
  const chosen = new Map<string, CityChoice>();

  const add = (row: PopRow, reason: keyof CityChoice["reasons"]) => {
    const id = governmentId(row, rows);
    const existing = chosen.get(id);
    if (existing) {
      existing.reasons[reason] = true;
      return;
    }
    const name = displayName(id, row.name);
    chosen.set(id, {
      id,
      stateId: row.state,
      name,
      slug: `${postal(row.state)}/${kebab(name)}`,
      qualifying: {
        name: row.name,
        placeId: row.state + row.place,
        population: populationIn(row, year),
      },
      reasons: { population500k: false, largestInState: false, [reason]: true },
    });
  };

  for (const row of places) {
    if (row.state === DC_FIPS) {
      excluded.push({
        id: row.state + row.place,
        name: row.name,
        reason:
          "The District of Columbia is a state-equivalent with one government; it is covered with the states, not repeated as a city.",
      });
      continue;
    }
    if (isStatistical(row)) {
      if (row.state + row.place !== HONOLULU.cdpId) {
        throw new Error(`Unexpected statistical area in the city estimates: ${row.name}`);
      }
      excluded.push({
        id: HONOLULU.cdpId,
        name: row.name,
        reason:
          "A census-designated place (a statistical area with no government). Hawaii's city government is the City and County of Honolulu, included instead.",
      });
      continue;
    }
    if (populationIn(row, year) >= POPULATION_THRESHOLD) add(row, "population500k");
  }

  for (const state of STATES) {
    if (state.fips === DC_FIPS) continue;
    const candidates = places
      .filter((r) => r.state === state.fips && !isStatistical(r))
      .sort((a, b) => populationIn(b, year) - populationIn(a, year));
    const largest = candidates[0];
    if (largest) {
      if (candidates[1] && populationIn(candidates[1], year) === populationIn(largest, year)) {
        throw new Error(`Two places tie for largest in ${state.name}`);
      }
      add(largest, "largestInState");
      continue;
    }
    if (state.fips !== HONOLULU.stateId) throw new Error(`No incorporated places in ${state.name}`);
    const county = rows.find((r) => r.sumlev === "050" && r.state === "15" && r.county === "003");
    if (!county) throw new Error("Honolulu County is missing from the estimates");
    chosen.set(HONOLULU.id, {
      id: HONOLULU.id,
      stateId: HONOLULU.stateId,
      name: HONOLULU.name,
      slug: `hi/${kebab(HONOLULU.name)}`,
      qualifying: {
        name: "City and County of Honolulu (Honolulu County)",
        placeId: HONOLULU.id,
        population: populationIn(county, year),
      },
      reasons: { population500k: false, largestInState: true },
    });
  }

  const cities = [...chosen.values()].sort((a, b) => a.id.localeCompare(b.id));
  const slugs = new Set(cities.map((c) => c.slug));
  if (slugs.size !== cities.length) throw new Error("Two cities share a slug");
  return { cities, excluded: excluded.sort((a, b) => a.id.localeCompare(b.id)) };
}
