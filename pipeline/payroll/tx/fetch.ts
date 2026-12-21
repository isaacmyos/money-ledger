// Cache the State Auditor's Office's FTE reports (config.ts) under data/raw/payroll/tx/: one PDF a
// fiscal year, fiscal 2015 to 2025, from sao.texas.gov/Reports/Main/. 1.5 seconds between requests
// (robots.txt Crawl-delay 1).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { TX, TX_REPORTS, reportPath, reportUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface Cached {
  path: string;
  entry: RawFileEntry;
}

/** Each fiscal year's report, keyed by the year. */
export async function fetchTexas(o: PayrollFetchOptions): Promise<Map<number, Cached>> {
  const opts = { ...o, pauseMs: TX.pauseMs };
  const out = new Map<number, Cached>();
  for (const r of TX_REPORTS)
    out.set(
      r.year,
      await cachePayrollFile(
        opts,
        reportUrl(r.report),
        reportPath(r.report),
        `Texas State Auditor's Office, report ${r.report}: ${r.title} (PDF)`,
      ),
    );
  return out;
}

// npx tsx pipeline/payroll/tx/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(TX);
  await fetchTexas(o);
  writeManifest(o, TX);
}
