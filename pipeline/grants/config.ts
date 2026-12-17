// Paths and constants of the grants pipeline (docs/grants-method.md).
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..", "..");
export const GRANTS_DIR = join(ROOT, "data", "grants");
export const MANIFEST_FILE = join(ROOT, "data", "raw-manifests", "grants.json");
export const SOURCES_FILE = join(ROOT, "data", "sources", "grants.json");
export const RAW_REL_DIR = "data/raw/grants";

/**
 * Subaward years: federal fiscal years by subaward date, from FY2019 (the flows trend's first
 * year) to FY2026. FY2026 ended on September 30, 2026, but primes report subawards after the
 * month they make them and correct them later, so it is marked as still being reported, as the
 * flows trend marks it.
 */
export const SUBAWARD_FIRST_YEAR = 2019;
export const SUBAWARD_LAST_YEAR = 2026;
export const SUBAWARD_SETTLED_THROUGH = 2025;

export const API = "https://api.usaspending.gov/api/v2";
export const OVER_TIME_URL = `${API}/search/spending_over_time/`;
export const CATEGORY_RECIPIENT_URL = `${API}/search/spending_by_category/recipient/`;
export const AWARD_URL = `${API}/search/spending_by_award/`;
export const AWARD_COUNT_URL = `${API}/search/spending_by_award_count/`;
/** The page a person can open for the same search (the API answers POST only). */
export const SEARCH_PAGE = "https://www.usaspending.gov/search";
export const USASPENDING_TERMS = "Public domain (US government work)";

/** Grant prime award types: block, formula, project grants and cooperative agreements. */
export const GRANT_TYPES = ["02", "03", "04", "05"];
/** USAspending's business-category tag for state governments and their agencies. */
export const STATE_GOVERNMENT_TAG = "regional_and_state_government";

/** A federal fiscal year runs from October 1 of the year before to September 30. */
export const periodOf = (fy: number) => ({
  start_date: `${fy - 1}-10-01`,
  end_date: `${fy}-09-30`,
});

export const federalYearLabel = (fy: number) =>
  `Federal fiscal year ${fy} (October ${fy - 1} to September ${fy})`;
