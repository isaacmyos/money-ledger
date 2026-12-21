// Where the workforce pipeline reads and writes, and which Census files hold each year.
//
// Census Annual Survey of Public Employment & Payroll (ASPEP), https://www.census.gov/programs-surveys/apes.html
// - States (state government; state and local combined), every year: Census's published time-series
//   tables on data.census.gov, from their bulk downloads (GS00EMP01 state and local, GS00EMP02 state).
//   They carry Census's latest revisions; the per-year workbooks for 2022 and 2023 are the earlier
//   preliminary release and differ (docs/workforce-method.md).
// - Cities, every year: the Individual Unit Files (<yy>empid and <yy>empst), one zip per year.
// - Reconciliation: the per-year published state tables for 2012 and 2013 (fixed-width estimate
//   files inside the downloadable-data zips) and 2020 and 2021 (workbooks).
import { POPEST, POPEST_2010S } from "../cities/config.ts";
import { must } from "../../shared/must.ts";
import { lastOf } from "../../shared/must.ts";

export const WORKER = "workforce";
export const RAW_DIR = "data/raw/workforce";
export const MANIFEST_PATH = "data/raw-manifests/workforce.json";
export const SOURCES_PATH = "data/sources/workforce.json";
export const OUT_DIR = "data/workforce";
export const CITY_LIST_PATH = "data/cities.json";
export const TERMS = "Public domain (US government work)";

export const FIRST_YEAR = 2012;
export const LAST_YEAR = 2025;
export const YEARS: readonly number[] = Array.from(
  { length: LAST_YEAR - FIRST_YEAR + 1 },
  (_, i) => FIRST_YEAR + i,
);

const APES = "https://www2.census.gov/programs-surveys/apes";
const D = `${APES}/datasets`;

/** Census's published time-series tables (data.census.gov GOVSEMPTIMESERIES), bulk downloads. */
export const BULK_TABLES = {
  state_and_local: {
    table: "GS00EMP01",
    url: `${APES}/data/GS00EMP01.zip`,
    page: "https://data.census.gov/table/GOVSEMPTIMESERIES.GS00EMP01",
    govType: "001",
  },
  state_government: {
    table: "GS00EMP02",
    url: `${APES}/data/GS00EMP02.zip`,
    page: "https://data.census.gov/table/GOVSEMPTIMESERIES.GS00EMP02",
    govType: "002",
  },
} as const;

/** The survey methodology: reference period, definitions, FTE method, sample design. */
export const METHODOLOGY = {
  year: 2025,
  url: `${APES}/technical-documentation/methodology/25_methodology.pdf`,
} as const;

export interface UnitYear {
  year: number;
  url: string;
  /** Directory and data file names inside the zip. */
  idFile: RegExp;
  dataFile: RegExp;
  /** Census of Governments years (ending in 2 and 7) cover every government; others sample. */
  censusOfGovernments: boolean;
}

const unitZipUrls: Record<number, string> = {
  2012: `${D}/2012/annual-apes/2012_downloadable_data.zip`,
  2013: `${D}/2013/annual-apes/2013_downloadable_data.zip`,
  2014: `${D}/2014/annual-apes/2014_individual_unit_files.zip`,
  2015: `${D}/2015/annual-apes/2015_individual_unit_files.zip`,
  2016: `${D}/2016/annual-apes/2016_downloadable_data.zip`,
  2017: `${D}/2017/2017_individual_unit_files.zip`,
  2018: `${D}/2018/2018_individual_unit_files.zip`,
  2019: `${D}/2019/2019_individual_unit_files.zip`,
  2020: `${D}/2020/2020_individual_unit_files.zip`,
  2021: `${D}/2021/2021_individual_unit_files.zip`,
  2022: `${D}/2022/2022%20COG-E%20Individual%20Unit%20Files.zip`,
  2023: `${D}/2023/2023_individual_unit_files.zip`,
  2024: `${D}/2024/2024_individual_unit_files.zip`,
  2025: `${D}/2025/2025_individual_unit_files.zip`,
};

export const UNIT_YEARS: readonly UnitYear[] = YEARS.map((year) => {
  const yy = String(year).slice(2);
  // 2012 is a Census of Governments year whose files carry a "c": 12cempid.dat, 12cempst.dat.
  const c = year === 2012 ? "c" : "";
  return {
    year,
    url: must(unitZipUrls[year], `unitZipUrls[${year}]`),
    idFile: new RegExp(`^${yy}${c}empid\\.(txt|dat)$`),
    dataFile: new RegExp(`^${yy}${c}empst\\.(txt|dat)$`),
    censusOfGovernments: year % 5 === 2,
  };
});

export function unitYear(year: number): UnitYear {
  const y = UNIT_YEARS.find((u) => u.year === year);
  if (!y) throw new Error(`No ASPEP Individual Unit File is configured for ${year}`);
  return y;
}

export type PublishedScope = "state_government" | "state_and_local";

/** Census's per-year published state tables that the records are reconciled against. */
export type PublishedTable =
  | { kind: "estimates"; year: number; url: string; file: RegExp }
  | { kind: "workbook"; year: number; scope: PublishedScope; url: string };

export const PUBLISHED_TABLES: readonly PublishedTable[] = [
  // "Total - Estimates": every level of government by state, in one fixed-width file.
  {
    kind: "estimates",
    year: 2012,
    url: must(unitZipUrls[2012], "unitZipUrls[2012]"),
    file: /^12emptot\.dat$/,
  },
  {
    kind: "estimates",
    year: 2013,
    url: must(unitZipUrls[2013], "unitZipUrls[2013]"),
    file: /^13empest\.dat$/,
  },
  {
    kind: "workbook",
    year: 2020,
    scope: "state_government",
    url: `${D}/2020/2020_state.xlsx`,
  },
  {
    kind: "workbook",
    year: 2020,
    scope: "state_and_local",
    url: `${D}/2020/2020_state_and_local.xlsx`,
  },
  {
    kind: "workbook",
    year: 2021,
    scope: "state_government",
    url: `${D}/2021/2021_state.xlsx`,
  },
  {
    kind: "workbook",
    year: 2021,
    scope: "state_and_local",
    url: `${D}/2021/2021_state_and_local.xlsx`,
  },
];

/** Population estimates: the same files as the cities pipeline, cached separately. */
export const POPULATION_FILES = [
  { url: POPEST_2010S.url, firstYear: 2010, lastYear: 2019, vintage: "2020 intercensal" },
  { url: POPEST.url, firstYear: 2020, lastYear: POPEST.vintage, vintage: `${POPEST.vintage}` },
] as const;

export const SOURCE_IDS = {
  bulk: (scope: PublishedScope) =>
    scope === "state_and_local" ? "workforce-aspep-gs00emp01" : "workforce-aspep-gs00emp02",
  units: (year: number) => `workforce-aspep-units-${year}`,
  workbook: (year: number, scope: PublishedScope) =>
    `workforce-aspep-table-${year}-${scope === "state_and_local" ? "state-local" : "state"}`,
  methodology: "workforce-aspep-methodology-2025",
  popest2010s: "workforce-census-popest-sub-est2020int",
  popest: "workforce-census-popest-sub-est2025",
} as const;

export const popestSourceId = (year: number): string =>
  year <= 2019 ? SOURCE_IDS.popest2010s : SOURCE_IDS.popest;

/** The cached copy of a URL: data/raw/workforce/<sub>/<file name>. */
export function rawPath(url: string, sub: string): string {
  const name = decodeURIComponent(lastOf(url.split("/"))).replace(/\s+/g, "_");
  return `${RAW_DIR}/${sub}/${name}`;
}
