// Cache New Jersey's payroll (config.ts) under data/raw/payroll/nj/: for each calendar year, every
// MASTER row (named columns only, never the name columns) and the portal's own sums by record type.
// The year in progress (2026) is cached too, read only to tell who was still paid after 2025 and
// for the hire dates first published in it.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { masterUrl, NJ, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface NjRawYear {
  year: number;
  master: { path: string; entry: RawFileEntry };
  totals: { path: string; entry: RawFileEntry };
}

export async function fetchNj(o: PayrollFetchOptions): Promise<NjRawYear[]> {
  const out: NjRawYear[] = [];
  const opts = { ...o, pauseMs: NJ.pauseMs };
  for (let y: number = NJ.firstYear; y <= NJ.linkYear; y++) {
    const master = await cachePayrollFile(
      opts,
      masterUrl(y),
      `data/raw/payroll/nj/master-${y}.csv`,
      `YourMoney Agency Payroll, calendar ${y}: MASTER rows (no names)`,
    );
    const totals = await cachePayrollFile(
      opts,
      totalsUrl(y),
      `data/raw/payroll/nj/totals-${y}.csv`,
      `YourMoney Agency Payroll, calendar ${y}: the portal's sums by record type`,
    );
    out.push({ year: y, master, totals });
  }
  return out;
}

// npx tsx pipeline/payroll/nj/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NJ);
  await fetchNj(o);
  writeManifest(o, NJ);
}
