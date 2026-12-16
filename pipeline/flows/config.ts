import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");
export const FLOWS_DIR = join(ROOT, "data", "flows");
export const PLACES_DIR = join(ROOT, "data", "places");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "flows.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "flows.json");
export const RAW_REL_DIR = "data/raw/flows";

/**
 * FY2025 (2024-10-01 to 2025-09-30) is closed and past USAspending's reporting windows. FY2026
 * also closed on 2026-09-30, but its submissions were certified only in November 2026, late
 * agency corrections are still arriving, and Census has not published a 2026 population estimate.
 */
export const FISCAL_YEAR = 2025;
export const PERIOD = { start: "2024-10-01", end: "2025-09-30" };

/**
 * The trend (data/flows/trend.json) runs from FY2019, the first year the original Minnesota site
 * showed, to FISCAL_YEAR, plus the year after it, marked as still being reported.
 */
export const TREND_FIRST_YEAR = 2019;
export const TREND_FILE = join(ROOT, "data", "flows", "trend.json");
/** A federal fiscal year runs from October 1 of the year before to September 30. */
export const periodOf = (year: number): { start: string; end: string } => ({
  start: `${year - 1}-10-01`,
  end: `${year}-09-30`,
});

export const API = "https://api.usaspending.gov/api/v2";
export const GEOGRAPHY_URL = `${API}/search/spending_by_geography/`;
export const CATEGORY_URL = `${API}/search/spending_by_category/`;
export const RECIPIENT_URL = `${API}/recipient/`;
export const OVER_TIME_URL = `${API}/search/spending_over_time/`;
/** Pages a person can open (the API endpoints answer only POST requests or need a key). */
export const SEARCH_PAGE = "https://www.usaspending.gov/search";
export const RECIPIENT_PAGE = "https://www.usaspending.gov/recipient";
export const FAC_SEARCH_PAGE = "https://app.fac.gov/dissemination/search/";

export const CENSUS_POPULATION_URL =
  "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv";
export const TERMS = "Public domain (US government work)";

export const TOP_AGENCIES = 10;
export const TOP_PROGRAMS = 15;
