// School systems that Census counts as part of a city government ("dependent school systems").
//
// Census's government units list has a tab of dependent school systems, but it does not name the
// government each one belongs to. These are the systems that belong to our cities, by Census ID,
// and the run checks them against the list: each ID must be there, in the right state, of the
// expected type, and every municipal system whose mailing city is one of our cities must be
// listed here. Spending by a dependent school system is in its parent government's Census
// finances, so the run also checks that each city listed here reports K-12 spending.
import { readSheetRecords } from "./sheet.ts";

export interface DependentSystem {
  censusId: string;
  name: string;
  /** Census's unit type: the kind of government the system depends on. */
  unitType: string;
  state: string;
  mailingCity: string;
  level: string;
}

export function parseDependentSystems(bytes: Buffer, sheet: string): DependentSystem[] {
  return readSheetRecords(bytes, sheet).map((r) => {
    const s: DependentSystem = {
      censusId: r.CENSUS_ID_PID6 ?? "",
      name: (r.UNIT_NAME ?? "").trim(),
      unitType: r.UNIT_TYPE ?? "",
      state: r.FIPS_STATE ?? "",
      mailingCity: (r.CITY ?? "").trim(),
      level: r.SCHOOL_LEVEL_DESCRIPTION ?? "",
    };
    if (!/^\d{6}$/.test(s.censusId) || !/^\d{2}$/.test(s.state) || s.name === "") {
      throw new Error(`Unexpected dependent school system row: ${JSON.stringify(r)}`);
    }
    return s;
  });
}

export const MUNICIPAL = "2 - MUNICIPAL";
export const STATE = "0 - STATE";
export const POST_SECONDARY = "04 - POST-SECONDARY";

export interface CitySchools {
  /** Census IDs of the city's dependent school systems. */
  systems: readonly string[];
  /** Census's unit type for these systems, when it is not municipal (see note). */
  unitType?: string;
  note?: string;
}

export const CITY_SCHOOL_SYSTEMS: Record<string, CitySchools> = {
  "0203000": { systems: ["183691"] },
  "0908000": { systems: ["160236"] },
  "2360545": { systems: ["120627"] },
  "2404000": { systems: ["160328"] },
  "2507000": { systems: ["120734"] },
  "3345140": { systems: ["160409"] },
  "3651000": { systems: ["109543", "250768", "121536", "160435"] },
  "4459000": {
    systems: ["213310"],
    unitType: STATE,
    note: "Census's 2024 government units list classes the Providence Public School District as dependent on the state government, but Census's finance data counts the district's spending in the City of Providence's finances, so the city's totals include its schools.",
  },
  "4752004": { systems: ["122109"] },
  "5182000": { systems: ["160512"] },
};

// Mailing cities are matched whole ("SOUTH PORTLAND" is not Portland), ignoring case and spaces.
const normalize = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "");

/** Problems with the table, given the list and our cities (ID -> display name and state). */
export function checkSchoolTable(
  list: DependentSystem[],
  cities: { id: string; name: string; stateId: string }[],
): string[] {
  const problems: string[] = [];
  const byId = new Map(list.map((s) => [s.censusId, s]));
  for (const [placeId, entry] of Object.entries(CITY_SCHOOL_SYSTEMS)) {
    const city = cities.find((c) => c.id === placeId);
    if (!city) {
      problems.push(`School table lists ${placeId}, which is not one of the cities`);
      continue;
    }
    for (const id of entry.systems) {
      const s = byId.get(id);
      if (!s) problems.push(`${city.name}: dependent school system ${id} is not in Census's list`);
      else if (s.state !== city.stateId)
        problems.push(`${city.name}: ${s.name} is in state ${s.state}`);
      else if (s.unitType !== (entry.unitType ?? MUNICIPAL))
        problems.push(`${city.name}: ${s.name} is ${s.unitType}`);
    }
  }
  for (const s of list) {
    if (s.unitType !== MUNICIPAL) continue;
    const city = cities.find(
      (c) => c.stateId === s.state && normalize(c.name) === normalize(s.mailingCity),
    );
    if (city && !CITY_SCHOOL_SYSTEMS[city.id]?.systems.includes(s.censusId)) {
      problems.push(
        `${city.name}: Census lists ${s.name} (${s.censusId}); add it or explain why not`,
      );
    }
  }
  return problems;
}

/**
 * School systems that were part of one of our cities in earlier survey years and are gone from
 * Census's 2024 list. Their spending is in the city's record for those years only; "who runs
 * what" describes the city today.
 */
export const FORMER_CITY_SCHOOL_SYSTEMS: Record<
  string,
  { surveyYears: readonly number[]; note: string }
> = {
  // Census's 2012 and 2013 directories list no separate Memphis school system, and the city's
  // records hold about $1.1 billion a year of K-12 spending (E12); from 2014 they hold none.
  "4748000": {
    surveyYears: [2012, 2013],
    note: "Includes Memphis City Schools, which Census counted as part of the city government until it merged into Shelby County Schools in July 2013.",
  },
};
