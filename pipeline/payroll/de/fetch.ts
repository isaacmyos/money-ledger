// Cache Delaware's positions (config.ts) under data/raw/payroll/de/: every position row of "Annual
// Appropriated Expense and Positions Budgets" (already a count by program unit and fund, with no
// names), the server's own sums by year, the higher-education appropriations of fiscal 2025, the
// dataset's metadata, and the operating budget acts for fiscal 2022 to 2026, read for Section 1's
// authorized positions. 1.5 seconds between requests (robots.txt Crawl-delay 1).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  DE,
  DE_ACTS,
  actPath,
  actUrl,
  higherEdUrl,
  metaUrl,
  rowsUrl,
  totalsUrl,
} from "./config.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface DeRaw {
  rows: Cached;
  totals: Cached;
  higherEd: Cached;
  meta: Cached;
  acts: Map<number, Cached>;
}

export const rowsPath = "data/raw/payroll/de/positions.csv";
export const totalsPath = "data/raw/payroll/de/totals.json";
export const higherEdPath = "data/raw/payroll/de/higher-education-2025.json";
export const metaPath = "data/raw/payroll/de/metadata.json";

export async function fetchDelaware(o: PayrollFetchOptions): Promise<DeRaw> {
  const opts = { ...o, pauseMs: DE.pauseMs };
  const label = "Annual Appropriated Expense and Positions Budgets";
  const meta = await cachePayrollFile(
    opts,
    metaUrl,
    metaPath,
    `${label}: the dataset's metadata (data.delaware.gov)`,
  );
  const rows = await cachePayrollFile(
    opts,
    rowsUrl,
    rowsPath,
    `${label}: every position row, fiscal 2016 to 2026 (data.delaware.gov, SoQL)`,
  );
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    totalsPath,
    `${label}: position rows and full-time equivalents by fiscal year, summed on the State's server (SoQL)`,
  );
  const higherEd = await cachePayrollFile(
    opts,
    higherEdUrl,
    higherEdPath,
    `${label}: Higher Education's appropriations and positions by unit, fiscal 2025, summed on the State's server (SoQL)`,
  );
  const acts = new Map<number, Cached>();
  for (const a of DE_ACTS)
    acts.set(
      a.fy,
      await cachePayrollFile(
        opts,
        actUrl(a.attachment),
        actPath(a.fy),
        `Laws of Delaware, Volume ${a.volume}, Chapter ${a.chapter}: the Fiscal Year ${a.fy} Operating Budget Act`,
      ),
    );
  return { rows, totals, higherEd, meta, acts };
}

// npx tsx pipeline/payroll/de/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(DE);
  await fetchDelaware(o);
  writeManifest(o, DE);
}
