// Cache Philadelphia's payroll (config.ts) under data/raw/payroll/philadelphia/: one name-free CSV
// per calendar year from the Carto SQL API, plus the portal's own sums by year and quarter and its
// list of department numbers and names (both GROUP BY queries, a few kilobytes each).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { departmentsUrl, PHL, phlYears, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface PhlRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
  departments: { path: string; entry: RawFileEntry };
}

export const rowsPath = (y: number) => `${PHL.rawDir}/${y}.csv`;

export async function fetchPhiladelphia(o: PayrollFetchOptions): Promise<PhlRaw> {
  const opts = { ...o, pauseMs: PHL.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    `${PHL.rawDir}/totals.csv`,
    "City Employee Earnings, rows and pay summed by calendar year and quarter (Carto SQL)",
  );
  const departments = await cachePayrollFile(
    opts,
    departmentsUrl,
    `${PHL.rawDir}/departments.csv`,
    "City Employee Earnings, department numbers and names (Carto SQL)",
  );
  const years: PhlRaw["years"] = [];
  for (const y of phlYears()) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `City Employee Earnings, calendar ${y}, rows without names (Carto SQL)`,
    );
    years.push({ year: y, path, entry });
  }
  return { years, totals, departments };
}

// npx tsx pipeline/payroll/pa-philadelphia/fetch.ts: download (or verify) every year, and record the
// manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(PHL);
  await fetchPhiladelphia(o);
  writeManifest(o, PHL);
}
