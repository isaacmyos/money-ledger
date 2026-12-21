// Cache Austin's workforce counts (config.ts) under data/raw/payroll/austin/: one CSV of every
// fiscal year's employees summed on data.austintexas.gov by department, title, staffing level and
// employee class (`rowsQuery`), and the portal's own totals per year (`totalsQuery`). 1.5 seconds
// between requests (robots.txt Crawl-delay 1). The file has no names; ethnicity, gender and age are
// never requested.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { AUS, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface AusRaw {
  rows: { path: string; entry: RawFileEntry };
  totals: { path: string; entry: RawFileEntry };
}

export const rowsPath = "data/raw/payroll/austin/counts.csv";
export const totalsPath = "data/raw/payroll/austin/totals.json";

export async function fetchAustin(o: PayrollFetchOptions): Promise<AusRaw> {
  const opts = { ...o, pauseMs: AUS.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    totalsPath,
    "City of Austin Workforce Demographics: rows, employees, departments and titles per fiscal year, counted on data.austintexas.gov (SoQL)",
  );
  const rows = await cachePayrollFile(
    opts,
    rowsUrl,
    rowsPath,
    "City of Austin Workforce Demographics: employees per fiscal year by department, position title, staffing level and employee class, summed on data.austintexas.gov (SoQL)",
  );
  return { rows, totals };
}

// npx tsx pipeline/payroll/tx-austin/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(AUS);
  await fetchAustin(o);
  writeManifest(o, AUS);
}
