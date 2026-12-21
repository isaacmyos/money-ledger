// Which official Census files hold each fiscal year, as linked from each year's page at
// https://www.census.gov/data/datasets/<year>/econ/local/public-use-datasets.html
//
// Item-level detail comes from the "state by level of estimate" file (<yy>statetypepu.txt) inside
// each year's Individual Unit File zip. Published totals come from Census's summary table of the
// same vintage:
// - 2012-2021: "Table 1. State and Local Government Finances by Level of Government and by State"
//   (<yy>slsstab1*.xlsx). 2012-2016 split the states over two workbooks (US-MS and MO-WY).
// - 2022-2024: the same table as published on data.census.gov (GOVSLOCALFINTIMESERIES.GS00LOCALFIN),
//   from its bulk download GS00LOCALFIN.zip. Census no longer posts a per-year workbook.
// The bulk table also carries 2017-2021, but those years were revised after the item-level files
// were released, so they would not reconcile with their own detail (see docs/census-mapping.md).

const T = "https://www2.census.gov/programs-surveys/gov-finances/tables";
const D = "https://www2.census.gov/programs-surveys/gov-finances/datasets";

export const GS00_URL =
  "https://www2.census.gov/programs-surveys/gov-finances/data/GS00LOCALFIN.zip";
export const GS00_TABLE_PAGE = "https://data.census.gov/table/GOVSLOCALFINTIMESERIES.GS00LOCALFIN";

export type StateCodeScheme = "census_alpha" | "fips";

export interface SummaryWorkbook {
  url: string;
  /** Which states it holds, for the source label ("US-MS"). */
  part: string;
}

export interface CensusYear {
  year: number;
  unitZipUrl: string;
  /** The statetypepu file's name inside the zip. */
  stateTypeFile: RegExp;
  stateCodes: StateCodeScheme;
  summary: { kind: "workbook"; workbooks: SummaryWorkbook[] } | { kind: "gs00" };
  /** Census of Governments years (ending in 2 and 7) cover every local government; others sample. */
  censusOfGovernments: boolean;
}

const statetype = (yy: string) => new RegExp(`^${yy}statetypepu\\.txt$`, "i");

function splitWorkbooks(year: number): CensusYear["summary"] {
  const yy = String(year).slice(2);
  return {
    kind: "workbook",
    workbooks: [
      { url: `${T}/${year}/summary-tables/${yy}slsstab1a.xlsx`, part: "US-MS" },
      { url: `${T}/${year}/summary-tables/${yy}slsstab1b.xlsx`, part: "MO-WY" },
    ],
  };
}

function singleWorkbook(year: number): CensusYear["summary"] {
  const yy = String(year).slice(2);
  return {
    kind: "workbook",
    workbooks: [{ url: `${T}/${year}/${yy}slsstab1.xlsx`, part: "US-WY" }],
  };
}

const unitZips: Record<number, string> = {
  2012: `${T}/2012/summary-tables/2012_Individual_Unit_file.zip`,
  2013: `${T}/2013/summary-tables/2013_Individual_Unit_file.zip`,
  2014: `${D}/2014/public-use-datasets/2014-individual-unit-file.zip`,
  2015: `${D}/2015/public-use-datasets/2015-individual-unit-file.zip`,
  2016: `${D}/2016/public-use-datasets/2016_Individual_Unit_file.zip`,
  2017: `${T}/2017/2017_Individual_Unit_File.zip`,
  2018: `${T}/2018/2018_Individual_Unit_File.zip`,
  2019: `${T}/2019/2019_Individual_Unit_File.zip`,
  2020: `${T}/2020/2020_Individual_Unit_File.zip`,
  2021: `${T}/2021/2021_Individual_Unit_File.zip`,
  2022: `${T}/2022/2022_Individual_Unit_File.zip`,
  2023: `${T}/2023/2023_Individual_Unit_Files.zip`,
  2024: `${T}/2024/2024_Individual_Unit_Files.zip`,
};

export const CENSUS_YEARS: readonly CensusYear[] = Object.entries(unitZips).map(([y, url]) => {
  const year = Number(y);
  return {
    year,
    unitZipUrl: url,
    stateTypeFile: statetype(y.slice(2)),
    stateCodes: year <= 2016 ? "census_alpha" : "fips",
    summary:
      year <= 2016 ? splitWorkbooks(year) : year <= 2021 ? singleWorkbook(year) : { kind: "gs00" },
    censusOfGovernments: year % 5 === 2,
  };
});

export const LATEST_YEAR = Math.max(...CENSUS_YEARS.map((y) => y.year));

/** A survey year's files; an error for a year this list doesn't configure. */
export function censusYear(year: number): CensusYear {
  const y = CENSUS_YEARS.find((c) => c.year === year);
  if (y === undefined) throw new Error(`No Census survey year ${year} is configured`);
  return y;
}

/** Population estimates used for per-person figures (July 1 of each fiscal year's end year). */
export const POPULATION_FILES = {
  intercensal: {
    url: "https://www2.census.gov/programs-surveys/popest/datasets/2010-2020/intercensal/state/asrh/sc-est2020int-alldata6.csv",
    years: [2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019],
  },
  vintage2025: {
    url: "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/state/totals/NST-EST2025-ALLDATA.csv",
    years: [2020, 2021, 2022, 2023, 2024],
  },
} as const;
