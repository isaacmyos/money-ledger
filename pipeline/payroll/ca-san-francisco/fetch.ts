// Cache San Francisco's payroll (config.ts) under data/raw/payroll/sf/: one name-free CSV per
// calendar year (each computed on the portal over that year and the next, see `rowsQuery`), plus
// the portal's own yearly sums (a SoQL GROUP BY query, a few kilobytes).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { rowsUrl, SF, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface SfRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
}

export const rowsPath = (y: number) => `data/raw/payroll/sf/${y}.csv`;

export async function fetchSf(o: PayrollFetchOptions): Promise<SfRaw> {
  const opts = { ...o, pauseMs: SF.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/sf/totals.json",
    "Controller's Employee Compensation, rows and pay summed by calendar year (SoQL)",
  );
  const years: SfRaw["years"] = [];
  for (let y: number = SF.firstYear; y <= SF.lastYear; y++) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `Controller's Employee Compensation, calendar ${y}, rows without names (SoQL)`,
    );
    years.push({ year: y, path, entry });
  }
  return { years, totals };
}

// npx tsx pipeline/payroll/ca-san-francisco/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(SF);
  await fetchSf(o);
  writeManifest(o, SF);
}
