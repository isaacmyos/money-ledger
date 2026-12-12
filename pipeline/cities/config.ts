// Where the cities pipeline reads and writes, and the rules that pick the cities.
import { CENSUS_YEARS, GS00_URL } from "../census/years.ts";

export const WORKER = "cities";
export const RAW_DIR = "data/raw/cities";
export const MANIFEST_PATH = "data/raw-manifests/cities.json";
export const SOURCES_PATH = "data/sources/cities.json";
export const CITY_LIST_PATH = "data/cities.json";
export const PLACES_DIR = "data/places";
export const TERMS = "Public domain (US government work)";

/** Every incorporated place with at least this many residents is included. */
export const POPULATION_THRESHOLD = 500_000;

/** Census city and town population estimates, vintage 2025 (SUB-EST2025, all geographies). */
export const POPEST = {
  vintage: 2025,
  /** The estimate year used to pick the cities: the latest in the vintage. */
  selectionYear: 2025,
  url: "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv",
  firstYear: 2020,
} as const;

/** Census finance survey years, newest first: each city uses the newest year that includes it. */
export const FINANCE_YEARS: readonly number[] = [2024, 2023, 2022];

export function unitZipUrl(year: number): string {
  const y = CENSUS_YEARS.find((c) => c.year === year);
  if (!y) throw new Error(`No Census Individual Unit File is configured for ${year}`);
  return y.unitZipUrl;
}

/**
 * Census Government Organization: the government units list for fiscal years ending by June 30,
 * 2024, whose "DEP School Dist" tab lists the school systems that are part of another government.
 */
export const GOV_UNITS = {
  year: 2024,
  url: "https://www2.census.gov/programs-surveys/gus/datasets/2024/gov_units_2024.zip",
  dependentSchoolsSheet: "DEP School Dist",
} as const;

/**
 * Census publishes totals for municipal governments by state only for Census of Governments
 * years. Hawaii has one municipal government, the City and County of Honolulu, so its published
 * 2022 totals are Honolulu's own and check our definition of the totals against Census's.
 */
export const PUBLISHED_CHECK = {
  year: 2022,
  url: GS00_URL,
  state: "15",
  unitId: "152003183701",
} as const;

export const SOURCE_IDS = {
  popest: "cities-census-popest-sub-est2025",
  units: (year: number) => `cities-census-aslgf-units-${year}`,
  govUnits: "cities-census-gov-units-2024",
  gs00: "cities-census-gs00localfin-2022",
} as const;
