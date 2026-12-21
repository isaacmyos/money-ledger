// Cache Missouri's payroll (config.ts) under data/raw/payroll/mo/: for each calendar year, one
// name-free CSV (the SoQL answer for `rowsQuery`, the person key computed on data.mo.gov) and the
// portal's own figures for the year (`totalsQuery`, a few hundred bytes). 1.5 seconds between
// requests (robots.txt Crawl-delay 1). No name is ever downloaded, so the cache holds none.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { MO, MO_YEARS, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface MoRaw {
  years: {
    year: number;
    rows: { path: string; entry: RawFileEntry };
    totals: { path: string; entry: RawFileEntry };
  }[];
}

export const rowsPath = (y: number) => `data/raw/payroll/mo/${y}.csv`;
export const totalsPath = (y: number) => `data/raw/payroll/mo/totals-${y}.json`;

export async function fetchMissouri(o: PayrollFetchOptions): Promise<MoRaw> {
  const opts = { ...o, pauseMs: MO.pauseMs };
  const years: MoRaw["years"] = [];
  for (const y of MO_YEARS) {
    const totals = await cachePayrollFile(
      opts,
      totalsUrl(y),
      totalsPath(y),
      `${y} State Employee Pay, rows, gross pay and distinct names counted on data.mo.gov (SoQL)`,
    );
    const rows = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `${y} State Employee Pay, rows without names (SoQL)`,
    );
    years.push({ year: y, rows, totals });
  }
  return { years };
}

// npx tsx pipeline/payroll/mo/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MO);
  await fetchMissouri(o);
  writeManifest(o, MO);
}
