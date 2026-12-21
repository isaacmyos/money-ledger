// Cache Houston's payroll (config.ts) under data/raw/payroll/houston/: the dataset's metadata (CKAN
// package_show), each calendar year's CSV (the portal's download link, which redirects to its file
// store), and the portal's own sums of each year's resource (CKAN datastore_search_sql, a few hundred
// bytes each), all with 10 seconds between downloads (robots.txt Crawl-delay).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { HOU, HOU_RESOURCES, packageUrl, resourceUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

/** The portal's own sums of one year's resource: rows, gross, base, overtime and other pay. */
export function totalSql(y: number): string {
  const id = HOU_RESOURCES[y];
  if (id === undefined) throw new Error(`No resource for ${y}`);
  return `SELECT count(*) AS rows, sum("Gross Pay"::numeric) AS gross, sum("Base Pay"::numeric) AS base, sum("Overtime Pay"::numeric) AS overtime, sum("Other Pay"::numeric) AS other FROM "${id}"`;
}

export const totalUrl = (y: number) =>
  `https://${HOU.domain}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(totalSql(y))}`;

export interface HouRaw {
  pkg: { path: string; entry: RawFileEntry };
  years: {
    year: number;
    csv: { path: string; entry: RawFileEntry };
    total: { path: string; entry: RawFileEntry };
  }[];
}

export const csvPath = (y: number) => `${HOU.rawDir}/payroll-${y}.csv`;
export const totalPath = (y: number) => `${HOU.rawDir}/portal-total-${y}.json`;

export async function fetchHouston(
  o: PayrollFetchOptions,
  years: readonly number[],
): Promise<HouRaw> {
  const opts = { ...o, pauseMs: HOU.pauseMs };
  const pkg = await cachePayrollFile(
    opts,
    packageUrl,
    `${HOU.rawDir}/package.json`,
    "Payroll dataset metadata (CKAN package_show)",
  );
  const out: HouRaw["years"] = [];
  for (const y of years) {
    const csv = await cachePayrollFile(opts, resourceUrl(y), csvPath(y), `Payroll ${y} CSV`);
    const total = await cachePayrollFile(
      opts,
      totalUrl(y),
      totalPath(y),
      `Payroll ${y}, rows and pay summed on the portal (CKAN datastore_search_sql)`,
    );
    out.push({ year: y, csv, total });
  }
  return { pkg, years: out };
}

// npx tsx pipeline/payroll/tx-houston/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(HOU);
  await fetchHouston(
    o,
    Object.keys(HOU_RESOURCES).map((y) => Number(y)),
  );
  writeManifest(o, HOU);
}
