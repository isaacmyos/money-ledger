// Which pension systems belong to each of the 64 city governments.
//
// The rule is Census's own: a system belongs to the city when the 2019 pension id file gives it the
// city government's nine-digit parent code (ids.ts). That covers every system in the 2019 file,
// including ones whose names don't say whose they are ("MUNICIPAL PENSION" is Philadelphia's,
// "EMPLOYEES RETIREMENT SYSTEM" in Rhode Island is Providence's). Census files a few systems of
// city-owned bodies under the city as well (Los Angeles Water and Power, Denver Water, Nashville
// Electric Service, the Dallas-Fort Worth airport board under Dallas); they stay, as Census has them.
//
// Systems missing from the 2019 file (it was a sample year) have no parent code. The ones below
// are named for the city government's own employees, police or fire and are added by name.
// Left out on purpose: systems of other places with the city's name in theirs (North Little Rock,
// Jacksonville Beach, East Providence, South Burlington, West Chicago...), county systems, school
// districts and special districts (transit, ports, housing), and three bodies Census lists only
// once with no parent code: the Wilmington Parking Authority and Wilmington Parks Trust Commission
// plans and the Memphis City School Board plan (2017 only).
import type { ParentIds } from "./ids.ts";

export interface NamedSystem {
  pid: string;
  /** The name as Census gives it, checked against the unit files. */
  name: string;
}

export const ADDED_BY_NAME: Readonly<Record<string, readonly NamedSystem[]>> = {
  "0908000": [{ pid: "241533", name: "BRIDGEPORT POLICE RET PLAN B (POST 6/3/81)" }],
  "1077580": [
    { pid: "241691", name: "WILMINGTON NONUNIFORMED EMPLOYEES PLAN I" },
    { pid: "241692", name: "WILMINGTON NONUNIFORMED EMPL. PLAN II" },
    { pid: "241693", name: "WILMINGTON NONUNIFORMED EMPL. PLAN III" },
  ],
  "2255000": [
    { pid: "105772", name: "NEW ORLEANS FIREMENS PENSION RELIEF FUND" },
    { pid: "185749", name: "NEW ORLEANS POLICE PENSION FUND" },
  ],
  "2938000": [
    { pid: "121139", name: "KANSAS CITY POLICE DEPT CIVILIAN EMPLOYEES RETIREMENT SYSTEM" },
  ],
  "4260000": [
    { pid: "223049", name: "PHILADELPHIA CITY FIRE PENSION PLAN" },
    { pid: "223050", name: "PHILADELPHIA CITY POLICE PENSION PLAN" },
  ],
  "4819000": [{ pid: "222131", name: "DALLAS POLICE AND FIRE PENSION SYSTEM-SUPPLEMENTAL" }],
  "5363000": [
    { pid: "114628", name: "SEATTLE POLICE RELIEF AND PENSION FUND" },
    { pid: "187885", name: "SEATTLE FIREMENS PENSION FUND" },
  ],
};

export interface CitySystemRef {
  pid: string;
  attribution: "census_parent_id" | "name";
}

/** The city's systems: by Census's parent code, then the named additions. */
export function citySystems(
  cityId: string,
  parentId: string,
  parents: ParentIds,
  names: ReadonlyMap<string, readonly string[]>,
): CitySystemRef[] {
  const out: CitySystemRef[] = [];
  for (const [pid, parent] of parents) {
    if (parent === parentId) out.push({ pid, attribution: "census_parent_id" });
  }
  for (const added of ADDED_BY_NAME[cityId] ?? []) {
    if (parents.has(added.pid))
      throw new Error(`${added.pid} has a 2019 parent code; the parent rule decides it`);
    if (!names.get(added.pid)?.some((n) => n === added.name))
      throw new Error(`${cityId}: no unit-file system ${added.pid} named "${added.name}"`);
    out.push({ pid: added.pid, attribution: "name" });
  }
  return out.sort((a, b) => a.pid.localeCompare(b.pid));
}
