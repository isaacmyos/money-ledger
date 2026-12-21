// Cache Vermont's payroll (config.ts) under data/raw/payroll/vt/: for each fiscal year, one
// name-free CSV (the SoQL answer for `rowsQuery`, the person key computed on data.vermont.gov) and
// the portal's own figures for the year (`totalsQuery`, a few hundred bytes). 1.5 seconds between
// requests (robots.txt Crawl-delay 1). No name is ever downloaded, so the cache holds none.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { datasetOf, rowsUrl, totalsUrl, VT, VT_YEARS } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface VtRaw {
  years: {
    year: number;
    rows: { path: string; entry: RawFileEntry };
    totals: { path: string; entry: RawFileEntry };
  }[];
}

export const rowsPath = (y: number) => `data/raw/payroll/vt/fy${y}.csv`;
export const totalsPath = (y: number) => `data/raw/payroll/vt/totals-fy${y}.json`;

export async function fetchVermont(o: PayrollFetchOptions): Promise<VtRaw> {
  const opts = { ...o, pauseMs: VT.pauseMs };
  const years: VtRaw["years"] = [];
  for (const y of VT_YEARS) {
    const set = datasetOf(y).name;
    const totals = await cachePayrollFile(
      opts,
      totalsUrl(y),
      totalsPath(y),
      `${set}, fiscal ${y}: rows, pay sums and the count of names with several records, counted on data.vermont.gov (SoQL)`,
    );
    const rows = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `${set}, fiscal ${y}: rows without names (SoQL)`,
    );
    years.push({ year: y, rows, totals });
  }
  return { years };
}

// npx tsx pipeline/payroll/vt/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(VT);
  await fetchVermont(o);
  writeManifest(o, VT);
}
