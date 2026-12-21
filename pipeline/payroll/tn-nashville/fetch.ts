// Cache Nashville's payroll (config.ts) under data/raw/payroll/nashville/: the item's metadata and
// the Department of Finance's metadata document, the table's row count, every 2,000-row page of
// rows without names (queryAnalytic, with the person key computed on the server), the server's
// sums by fiscal year, and each year's count of distinct names.
// Three seconds between requests.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFileWithRetry, type PayrollFetchOptions } from "../lib/fetch.ts";
import { countUrl, NSH, NSH_ALL_YEARS, peopleUrl, rowsUrl, totalsUrl } from "./config.ts";
import { arcgisCount, readArcgis } from "../../lib/arcgis.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface NshRaw {
  item: Cached;
  metadata: Cached;
  count: Cached;
  pages: Cached[];
  totals: Cached;
  people: ({ year: number } & Cached)[];
}

export const pagePath = (page: number) =>
  `${NSH.rawDir}/rows-${String(page).padStart(3, "0")}.json`;

/** The row count the server reports (count.json). */
export function readCount(path: string): number {
  return readArcgis(path, arcgisCount).count;
}

export async function fetchNashville(o: PayrollFetchOptions): Promise<NshRaw> {
  const opts = { ...o, pauseMs: NSH.pauseMs };
  const cachePayrollFile = cachePayrollFileWithRetry;
  const NAME = "Metro Government Employee Earnings";
  const item = await cachePayrollFile(
    opts,
    NSH.itemUrl,
    `${NSH.rawDir}/item.json`,
    `${NAME}, ArcGIS item metadata (description, license)`,
  );
  const metadata = await cachePayrollFile(
    opts,
    NSH.metadataPdf,
    `${NSH.rawDir}/metadata.pdf`,
    `${NAME} Metadata (Department of Finance, PDF)`,
  );
  const count = await cachePayrollFile(
    opts,
    countUrl,
    `${NSH.rawDir}/count.json`,
    `${NAME}, the table's row count`,
  );
  const n = readCount(count.path);
  const pages: Cached[] = [];
  for (let p = 0; p * NSH.pageSize < n; p++)
    pages.push(
      await cachePayrollFile(
        opts,
        rowsUrl(p),
        pagePath(p),
        `${NAME}, rows ${p * NSH.pageSize + 1} to ${Math.min(n, (p + 1) * NSH.pageSize)} by OBJECTID, without names, with a person key computed on the server (queryAnalytic)`,
      ),
    );
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    `${NSH.rawDir}/totals.json`,
    `${NAME}, rows and pay columns summed by fiscal year on the server (outStatistics)`,
  );
  const people: NshRaw["people"] = [];
  for (const year of NSH_ALL_YEARS)
    people.push({
      year,
      ...(await cachePayrollFile(
        opts,
        peopleUrl(year),
        `${NSH.rawDir}/people-fy${year}.json`,
        `${NAME}, fiscal ${year}, the number of distinct employee names (a count only)`,
      )),
    });
  return { item, metadata, count, pages, totals, people };
}

// npx tsx pipeline/payroll/tn-nashville/fetch.ts: download (or verify) every file, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NSH);
  try {
    await fetchNashville(o);
  } finally {
    // Record what was downloaded even if a later file fails, so a rerun resumes.
    writeManifest(o, NSH);
  }
}
