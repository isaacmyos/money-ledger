import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(here, "..", "..");

export const FIRST_FISCAL_YEAR = 2015;
export const DATA_DIR = join(ROOT, "data");
export const FEDERAL_DIR = join(DATA_DIR, "federal");
export const PLACE_FILE = join(DATA_DIR, "places", "us.json");
export const SOURCES_FILE = join(DATA_DIR, "sources", "federal.json");
export const MANIFEST_FILE = join(DATA_DIR, "raw-manifests", "federal.json");
// Raw responses are cached for offline rebuilds; they are not committed.
export const RAW_CACHE_DIR = join(DATA_DIR, "raw", "federal");

export const FISCAL_DATA_BASE =
  "https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1";
export const MTS_DATASET_PAGE =
  "https://fiscaldata.treasury.gov/datasets/monthly-treasury-statement/";
export const MSPD_DATASET_PAGE =
  "https://fiscaldata.treasury.gov/datasets/monthly-statement-public-debt/";

export const CENSUS_2019_URL =
  "https://www2.census.gov/programs-surveys/popest/datasets/2010-2019/national/totals/nst-est2019-alldata.csv";
export const CENSUS_2025_URL =
  "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv";

export const TERMS = "Public domain (US government work)";
