// Where the local-government pipeline reads and writes, and which Census files hold each year.
//
// Three Census sources, one basis for every state (schema/local.ts):
// - Finances: the Individual Unit Files of the Annual Survey of State and Local Government
//   Finances, 2012-2024. The cities pipeline already caches them (data/raw/cities/, manifest
//   data/raw-manifests/cities.json); this pipeline reads those copies and never downloads them again.
// - Employees: the ASPEP Individual Unit Files, 2012-2025, cached by the workforce pipeline
//   (data/raw/workforce/units/, manifest data/raw-manifests/workforce.json), read the same way.
// - Schools: the Annual Survey of School System Finances (F-33) summary flat files, elsec<yy>t.txt,
//   one per school year, cached here (data/raw/local/f33/, manifest data/raw-manifests/local.json).
//   Listed at https://www2.census.gov/programs-surveys/school-finances/tables/<year>/secondary-education-finance/
//   ("elsec24t.txt", May 7, 2026, for fiscal 2024). 2012-2021 key each system by its 14-digit
//   Census ID (IDCENSUS); from 2022 by state, unit type and 6-digit ID (STATE, UNIT_TYPE, PID6).
import { CENSUS_YEARS } from "../census/years.ts";

export const WORKER = "local";
export const RAW_DIR = "data/raw/local";
export const MANIFEST_PATH = "data/raw-manifests/local.json";
export const SOURCES_PATH = "data/sources/local.json";
export const OUT_DIR = "data/local";
export const CITY_LIST_PATH = "data/cities.json";
export const TERMS = "Public domain (US government work)";

/** The caches other pipelines keep, read here offline (their manifests are never rewritten). */
export const SHARED = {
  finance: { manifest: "data/raw-manifests/cities.json", worker: "cities" },
  employees: { manifest: "data/raw-manifests/workforce.json", worker: "workforce" },
} as const;

/** Finance survey years, oldest first. */
export const FINANCE_YEARS: readonly number[] = CENSUS_YEARS.map((y) => y.year).sort(
  (a, b) => a - b,
);
/** ASPEP years with unit files. */
export const EMPLOYEE_YEARS: readonly number[] = Array.from({ length: 14 }, (_, i) => 2012 + i);
/** F-33 fiscal years. */
export const SCHOOL_YEARS: readonly number[] = Array.from({ length: 13 }, (_, i) => 2012 + i);

const F33 = "https://www2.census.gov/programs-surveys/school-finances/tables";
export function f33Url(year: number): string {
  return `${F33}/${year}/secondary-education-finance/elsec${String(year).slice(2)}t.txt`;
}
export const f33Path = (year: number): string =>
  `${RAW_DIR}/f33/elsec${String(year).slice(2)}t.txt`;

/** The 2024 list of governments: special districts' functions (cities pipeline's cache). */
export const GOV_UNITS_URL =
  "https://www2.census.gov/programs-surveys/gus/datasets/2024/gov_units_2024.zip";

export const SOURCE_IDS = {
  /** The cities pipeline's sources for the finance unit files (data/sources/cities.json). */
  finance: (year: number) => `cities-census-aslgf-units-${year}`,
  /** The workforce pipeline's sources for the ASPEP unit files (data/sources/workforce.json). */
  employees: (year: number) => `workforce-aspep-units-${year}`,
  govUnits: "cities-census-gov-units-2024",
  schools: (year: number) => `local-census-f33-${year}`,
} as const;
