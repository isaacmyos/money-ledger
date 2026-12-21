// Cache Washington's payroll (config.ts) under data/raw/payroll/wa/: the dataset's metadata (a few
// kilobytes: description, columns, license, attribution, notes), the portal's own figures
// (`totalsQuery`, a few hundred bytes) and one name-free CSV of every row (`rowsQuery`, the person
// key computed on data.wa.gov). 1.5 seconds between requests (robots.txt Crawl-delay 1). No name is
// ever downloaded, so the cache holds none.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { metadataUrl, rowsUrl, totalsUrl, WA } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface WaRaw {
  metadata: Cached;
  totals: Cached;
  rows: Cached;
}

export const metadataPath = "data/raw/payroll/wa/metadata.json";
export const totalsPath = "data/raw/payroll/wa/totals.json";
export const rowsPath = "data/raw/payroll/wa/rows.csv";

export async function fetchWashington(o: PayrollFetchOptions): Promise<WaRaw> {
  const opts = { ...o, pauseMs: WA.pauseMs };
  const metadata = await cachePayrollFile(
    opts,
    metadataUrl,
    metadataPath,
    "Annual Salary 2010 thru 2013, the dataset's metadata (description, columns, license, notes)",
  );
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    totalsPath,
    "Annual Salary 2010 thru 2013, rows, earnings and distinct names counted on data.wa.gov (SoQL)",
  );
  const rows = await cachePayrollFile(
    opts,
    rowsUrl,
    rowsPath,
    "Annual Salary 2010 thru 2013, every row without names (SoQL)",
  );
  return { metadata, totals, rows };
}

// npx tsx pipeline/payroll/wa/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(WA);
  await fetchWashington(o);
  writeManifest(o, WA);
}
