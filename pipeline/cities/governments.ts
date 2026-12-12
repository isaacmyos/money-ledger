// Cities whose government is also the county-level government: Census lists no separate county
// government for the county area the city's finance unit sits in. Each needs a decision on whose
// residents a per-person figure divides by, and the run fails if Census's directory shows such a
// city that is not listed here.
//
// The rule: when the city government serves a whole county that is larger than the city place
// (a consolidated city-county whose county also holds other towns), per-person figures use the
// county's population, because the government's county services and taxes reach every resident.
// Where the place and the county are the same area, or the county has no government at all, the
// place population is used.

export interface CountyLevelGovernment {
  /** Our place ID. */
  placeId: string;
  /** FIPS codes (state + county) of the county areas the government covers. */
  counties: readonly string[];
  /** Whose residents per-person figures use. */
  population: "place" | "counties";
  /** Shown on the record, in plain English. */
  note: string;
}

export const COUNTY_LEVEL_GOVERNMENTS: readonly CountyLevelGovernment[] = [
  {
    placeId: "0203000",
    counties: ["02020"],
    population: "place",
    note: "The Municipality of Anchorage is a unified city and borough government; Census reports its finances as one city government. The municipality and the borough are the same area.",
  },
  {
    placeId: "0667000",
    counties: ["06075"],
    population: "place",
    note: "The City and County of San Francisco is one government with city and county duties, and Census reports it as one city government.",
  },
  {
    placeId: "0820000",
    counties: ["08031"],
    population: "place",
    note: "The City and County of Denver is one government with city and county duties, and Census reports it as one city government.",
  },
  {
    placeId: "0908000",
    counties: ["09120"],
    population: "place",
    note: "Connecticut has no county governments.",
  },
  {
    placeId: "1235000",
    counties: ["12031"],
    population: "counties",
    note: "The City of Jacksonville is consolidated with Duval County and serves as its county government, including in the county's four other cities. Census reports it as one city government, so per-person figures use Duval County's population.",
  },
  {
    placeId: "1517000",
    counties: ["15003"],
    population: "counties",
    note: "The City and County of Honolulu governs all of Honolulu County. Hawaii has no incorporated cities; Census reports the City and County as a city government, so per-person figures use Honolulu County's population.",
  },
  {
    placeId: "1836000",
    counties: ["18097"],
    population: "counties",
    note: "Indianapolis and Marion County have a consolidated government, and Census lists no separate Marion County government, so the city's finances include county services for all of Marion County. Per-person figures use Marion County's population.",
  },
  {
    placeId: "2148003",
    counties: ["21111"],
    population: "counties",
    note: "Louisville/Jefferson County Metro Government is consolidated with Jefferson County and serves the whole county, including its smaller cities. Census reports it as one city government, so per-person figures use Jefferson County's population.",
  },
  {
    placeId: "2255000",
    counties: ["22071"],
    population: "place",
    note: "The City of New Orleans and Orleans Parish are the same area; Census reports one city government.",
  },
  {
    placeId: "2404000",
    counties: ["24510"],
    population: "place",
    note: "Baltimore is an independent city outside any county; it carries out county duties itself.",
  },
  {
    placeId: "2507000",
    counties: ["25025"],
    population: "place",
    note: "Census lists no Suffolk County government. Per-person figures use the City of Boston's own population.",
  },
  {
    placeId: "3651000",
    counties: ["36005", "36047", "36061", "36081", "36085"],
    population: "place",
    note: "New York City's five boroughs are counties with no county governments of their own; the city government carries out county duties for all five.",
  },
  {
    placeId: "4260000",
    counties: ["42101"],
    population: "place",
    note: "The City of Philadelphia and Philadelphia County are the same area and have one government.",
  },
  {
    placeId: "4459000",
    counties: ["44007"],
    population: "place",
    note: "Rhode Island has no county governments.",
  },
  {
    placeId: "4752004",
    counties: ["47037"],
    population: "counties",
    note: "The Metropolitan Government of Nashville and Davidson County serves the whole county, including its smaller cities. Census reports it as one city government, so per-person figures use Davidson County's population.",
  },
  {
    placeId: "5182000",
    counties: ["51810"],
    population: "place",
    note: "Virginia Beach is an independent city outside any county; it carries out county duties itself.",
  },
];
