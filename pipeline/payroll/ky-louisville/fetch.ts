// Cache Louisville's payroll (config.ts) under data/raw/payroll/louisville/: the item's metadata (its
// data dictionary and license link), the portal's Terms of Use and License page, the table's row
// count, every 1,000-row page of rows without names (queryAnalytic, with the person key computed on
// the server), the server's sums by calendar year, the rows whose name is blank (ObjectId and year
// only) and each year's count of distinct names.
// Three seconds between requests.
import type { RawFileEntry } from "../../lib/manifest.ts";
import {
  type PayrollFetchOptions,
  cachePayrollFileWithRetry as cacheWithRetry,
} from "../lib/fetch.ts";
import {
  blankNamesUrl,
  countUrl,
  LOU,
  LOU_ALL_YEARS,
  peopleUrl,
  rowsUrl,
  totalsUrl,
} from "./config.ts";
import { arcgisCount, readArcgis } from "../../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface LouRaw {
  item: Cached;
  terms: Cached;
  count: Cached;
  pages: Cached[];
  totals: Cached;
  blankNames: Cached;
  people: ({ year: number } & Cached)[];
}

export const pagePath = (page: number) =>
  `${LOU.rawDir}/rows-${String(page).padStart(3, "0")}.json`;

/** The count a count-only query reports. */
export function readCount(path: string): number {
  return readArcgis(path, arcgisCount).count;
}

export async function fetchLouisville(o: PayrollFetchOptions): Promise<LouRaw> {
  const opts = { ...o, pauseMs: LOU.pauseMs };
  const get = cacheWithRetry;
  const NAME = "Louisville Metro KY - Employee Salary Data";
  const item = await get(
    opts,
    LOU.itemUrl,
    `${LOU.rawDir}/item.json`,
    `${NAME}, ArcGIS item metadata (description with the data dictionary, license link)`,
  );
  const terms = await get(
    opts,
    LOU.termsUrl,
    `${LOU.rawDir}/terms.json`,
    "Louisville Metro Government Open Data Platform, Terms Of Use and License (ArcGIS Hub page item)",
  );
  const count = await get(opts, countUrl, `${LOU.rawDir}/count.json`, `${NAME}, the row count`);
  const n = readCount(count.path);
  const pages: Cached[] = [];
  for (let p = 0; p * LOU.pageSize < n; p++)
    pages.push(
      await get(
        opts,
        rowsUrl(p),
        pagePath(p),
        `${NAME}, rows ${p * LOU.pageSize + 1} to ${Math.min(n, (p + 1) * LOU.pageSize)} by ObjectId, without names, with a person key computed on the server (queryAnalytic)`,
      ),
    );
  const totals = await get(
    opts,
    totalsUrl,
    `${LOU.rawDir}/totals.json`,
    `${NAME}, rows and pay columns summed by calendar year on the server (outStatistics)`,
  );
  const blankNames = await get(
    opts,
    blankNamesUrl,
    `${LOU.rawDir}/blank-names.json`,
    `${NAME}, the ObjectId and year of each row whose name is blank (no name is returned)`,
  );
  const people: LouRaw["people"] = [];
  for (const year of LOU_ALL_YEARS)
    people.push({
      year,
      ...(await get(
        opts,
        peopleUrl(year),
        `${LOU.rawDir}/people-${year}.json`,
        `${NAME}, calendar ${year}, the number of distinct employee names (a count only)`,
      )),
    });
  return { item, terms, count, pages, totals, blankNames, people };
}

// npx tsx pipeline/payroll/ky-louisville/fetch.ts: download (or verify) every file, record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(LOU);
  try {
    await fetchLouisville(o);
  } finally {
    writeManifest(o, LOU);
  }
}
