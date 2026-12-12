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

export const API = "https://api.usaspending.gov/api/v2";
export const GEOGRAPHY_URL = `${API}/search/spending_by_geography/`;
export const CATEGORY_URL = `${API}/search/spending_by_category/`;
export const RECIPIENT_URL = `${API}/recipient/`;
export const SOURCE_PAGE = "https://www.usaspending.gov/";
/** Pages a person can open (the API endpoints answer only POST requests or need a key). */
export const SEARCH_PAGE = "https://www.usaspending.gov/search";
export const RECIPIENT_PAGE = "https://www.usaspending.gov/recipient";
export const FAC_SEARCH_PAGE = "https://app.fac.gov/dissemination/search/";

export const CENSUS_POPULATION_URL =
  "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv";
export const TERMS = "Public domain (US government work)";

export const TOP_AGENCIES = 10;
export const TOP_PROGRAMS = 15;
