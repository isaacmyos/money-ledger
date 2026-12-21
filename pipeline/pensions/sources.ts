// Where every pensions file comes from, and the years each one covers. All of them are on
// www2.census.gov, so all are public domain (US government work).
import { lastOf } from "../../shared/must.ts";

export const TERMS = "Public domain (US government work)";
export const SURVEY_NAME =
  "US Census Bureau, Annual Survey of Public Pensions: State- and Locally-Administered Defined Benefit Data";

const ASPP = "https://www2.census.gov/programs-surveys/aspp";

/** First and last survey years of the state series (Census's time series starts in 2012 for us). */
export const FIRST_YEAR = 2012;
export const LATEST_YEAR = 2025;
export const SURVEY_YEARS: readonly number[] = Array.from(
  { length: LATEST_YEAR - FIRST_YEAR + 1 },
  (_, i) => FIRST_YEAR + i,
);
/** Census of Governments years: every system is counted. Other years are a sample. */
export const CENSUS_OF_GOVERNMENTS_YEARS: readonly number[] = [2012, 2017, 2022];

/** State and local totals for every state, level and year (data.census.gov table GS00PENSION). */
export const BULK_URL = `${ASPP}/data/GS00PENSION.zip`;

/**
 * The individual system ("unit") files with names and sampling weights start in 2017; the
 * 2012-2016 files carry neither, so systems are listed from 2017 only. Every year uses the
 * pipe-delimited file except 2020: Census's ASPP_Unit_File_2020.dsv holds the 2019 rows (its
 * SAMPLE_YEAR column says 2019 and its sums equal the 2019 totals), so 2020 is read from the
 * .xlsx, which holds the 2020 rows.
 */
export const UNIT_YEARS: readonly number[] = [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025];
export function unitFileUrl(year: number): string {
  const dir = `${ASPP}/datasets/${year}/aspp-historical-datasets`;
  return year === 2020 ? `${dir}/ASPP_UnitFile_2020.xlsx` : `${dir}/ASPP_Unit_File_${year}.dsv`;
}

/** The only year with an id file: it ties each system to the Census code of its parent government. */
export const IDS_URL = `${ASPP}/datasets/2019/aspp-historical-datasets/2019asppidsfile.txt`;

/** Census's 2016 government directory (Fin_GID_2016.txt), in the same code system as the id file. */
export const GOVERNMENT_DIRECTORY_URL =
  "https://www2.census.gov/programs-surveys/gov-finances/datasets/2016/public-use-datasets/2016_Individual_Unit_file.zip";

export const METHODOLOGY_URL = `${ASPP}/technical-documentation/methodology/2025/2025surveymethodology.pdf`;
export const LAYOUT_URL = `${ASPP}/technical-documentation/file-layouts/2022-2025/2022-2025_File_Layout.pdf`;

/**
 * Census's summary tables, as first published. 2012, 2017 and 2021 equal the time series to the
 * thousand and are the reconciliation years. 2022-2024 were revised after their first release;
 * they are read only to note which figures changed.
 */
export const RECONCILIATION_YEARS: readonly number[] = [2012, 2017, 2021];
export const REVISED_YEARS: readonly number[] = [2022, 2023, 2024];
export const SUMMARY_URLS: Readonly<Record<number, string>> = {
  2012: `${ASPP}/tables/2012/aspp-historical-tables/2012asppsummary.xlsx`,
  2017: `${ASPP}/datasets/2017/aspp-historical-datasets/ASPP_2017_Summary.xlsx`,
  2021: `${ASPP}/datasets/2021/aspp-historical-datasets/ASPP_2021_Summary.xlsx`,
  2022: `${ASPP}/datasets/2022/aspp-historical-datasets/ASPP_2022_Summary.xlsx`,
  2023: `${ASPP}/tables/2023/aspp-historical-tables/2023ASPPsummary.xlsx`,
  2024: `${ASPP}/datasets/2024/ASPP_2024_Summary.xlsx`,
};

/** Repo-relative cache path for a downloaded file. */
export function rawPath(url: string): string {
  const name = decodeURIComponent(lastOf(url.split("/"))).replace(/[^A-Za-z0-9._-]/g, "_");
  return `data/raw/pensions/${name}`;
}

/** The fiscal years a survey year covers (2025 methodology, "Population of Interest"). */
export function periodLabel(year: number): string {
  return `Census pension survey ${year}: fiscal years ending July 1, ${year - 1} to June 30, ${year}; a system whose year ends later is counted with its previous fiscal year. State systems in Alabama and Michigan (years ending September 30) and Texas (August 31) are counted through that date in ${year}.`;
}
