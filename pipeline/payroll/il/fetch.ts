// Cache Illinois's payroll (config.ts) under data/raw/payroll/il/: the roster's rows without names
// (CSV), the portal's own totals and its sums by agency, the count of rows that repeat a name in
// the same agency, division and title (counts only), and the post-2011 hires dataset's rows by year
// (counts only). 1.5 seconds between requests (robots.txt Crawl-delay 1). No name is ever
// downloaded, so the cache holds none.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { agenciesUrl, hiresUrl, IL, repeatsUrl, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface IlRaw {
  rows: Cached;
  totals: Cached;
  agencies: Cached;
  repeats: Cached;
  hires: Cached;
}

export async function fetchIllinois(o: PayrollFetchOptions): Promise<IlRaw> {
  const opts = { ...o, pauseMs: IL.pauseMs };
  const NAME = "State Employee Pay (iu6r-a89d)";
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    `${IL.rawDir}/totals.json`,
    `${NAME}: rows, gross and rates summed, distinct names counted, and the rows' load time, on data.illinois.gov (SoQL)`,
  );
  const agencies = await cachePayrollFile(
    opts,
    agenciesUrl,
    `${IL.rawDir}/agencies.json`,
    `${NAME}: rows, gross and rates by agency, summed on data.illinois.gov (SoQL)`,
  );
  const repeats = await cachePayrollFile(
    opts,
    repeatsUrl,
    `${IL.rawDir}/repeats.json`,
    `${NAME}: rows sharing a name, agency, division and title with another row, counted by agency on data.illinois.gov (SoQL; counts only)`,
  );
  const rows = await cachePayrollFile(
    opts,
    rowsUrl,
    `${IL.rawDir}/rows.csv`,
    `${NAME}: every row without the name (SoQL)`,
  );
  const hires = await cachePayrollFile(
    opts,
    hiresUrl,
    `${IL.rawDir}/hires-by-year.json`,
    "State Employee Pay hired after 1.1.2011 (2ke2-x724): rows by year, counted on data.illinois.gov (SoQL; counts only)",
  );
  return { rows, totals, agencies, repeats, hires };
}

// npx tsx pipeline/payroll/il/fetch.ts: download (or verify) every file, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(IL);
  try {
    await fetchIllinois(o);
  } finally {
    writeManifest(o, IL);
  }
}
