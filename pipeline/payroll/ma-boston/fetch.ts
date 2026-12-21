// Cache Boston's payroll (config.ts) under data/raw/payroll/boston/: one name-free JSON per calendar
// year (the datastore_search_sql answer for `rowsQuery`, computed on Analyze Boston), the portal's
// own row counts for every year (one query) and the City's Payroll Categories file. Ten seconds
// between requests (robots.txt Crawl-delay). No name is ever downloaded, so the cache holds none.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { BOS, BOS_YEARS, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface BosRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
  categories: { path: string; entry: RawFileEntry };
}

export const rowsPath = (y: number) => `data/raw/payroll/boston/${y}.json`;

export async function fetchBoston(o: PayrollFetchOptions): Promise<BosRaw> {
  const opts = { ...o, pauseMs: BOS.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/boston/totals.json",
    "Employee Earnings Report, rows, rows with a name and distinct names counted by year on Analyze Boston (datastore_search_sql)",
  );
  const categories = await cachePayrollFile(
    opts,
    BOS.categoriesUrl,
    "data/raw/payroll/boston/payroll_categories.xlsx",
    "Employee Earnings Report, Payroll Categories (what each pay column holds)",
  );
  const years: BosRaw["years"] = [];
  for (const y of BOS_YEARS) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `Employee Earnings Report, calendar ${y}, rows without names (datastore_search_sql)`,
    );
    years.push({ year: y, path, entry });
  }
  return { years, totals, categories };
}

// npx tsx pipeline/payroll/ma-boston/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(BOS);
  await fetchBoston(o);
  writeManifest(o, BOS);
}
