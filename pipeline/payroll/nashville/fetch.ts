// Cache Nashville's payroll (config.ts) under data/raw/payroll/nashville/: the item's metadata and
// the Department of Finance's metadata document, the table's row count, every 2,000-row page of
// rows without names (queryAnalytic, with the person key computed on the server), the server's
// sums by fiscal year, and each year's count of distinct names.
// Three seconds between requests.
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { countUrl, NSH, NSH_ALL_YEARS, peopleUrl, rowsUrl, totalsUrl } from "./config.ts";

type Cached = { path: string; entry: RawFileEntry };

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
  const d = JSON.parse(readFileSync(path, "utf8")) as { count?: number };
  if (typeof d.count !== "number") throw new Error(`${path}: no count`);
  return d.count;
}

/**
 * cachePayrollFile, tried again after a minute when the server answers with a gateway error (the
 * window queries are slow, and ArcGIS Online sometimes gives up on one).
 */
async function cacheWithRetry(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<Cached> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await cachePayrollFile(o, url, relPath, label);
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || attempt === 3 || o.offline) throw error;
      o.log(`${(error as Error).message.slice(0, 12)}; trying again in a minute`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}

export async function fetchNashville(o: PayrollFetchOptions): Promise<NshRaw> {
  const opts = { ...o, pauseMs: NSH.pauseMs };
  const cachePayrollFile = cacheWithRetry;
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

// npx tsx pipeline/payroll/nashville/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NSH.code);
  try {
    await fetchNashville(o);
  } finally {
    // Record what was downloaded even if a later file fails, so a rerun resumes.
    writeManifest(o, NSH.code);
  }
}
