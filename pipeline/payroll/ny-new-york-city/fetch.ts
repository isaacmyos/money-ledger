// Cache New York City's payroll (config.ts) under data/raw/payroll/nyc/: one name-free CSV per
// fiscal year, plus the portal's own yearly sums and its list of payroll agencies (both SoQL
// GROUP BY queries, a few kilobytes each).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { agenciesUrl, NYC, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface NycRaw {
  years: { fy: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
  agencies: { path: string; entry: RawFileEntry };
}

export const rowsPath = (fy: number) => `data/raw/payroll/nyc/fy${fy}.csv`;

export async function fetchNyc(o: PayrollFetchOptions): Promise<NycRaw> {
  const opts = { ...o, pauseMs: NYC.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/nyc/totals.json",
    "OPA Citywide Payroll Data, rows and pay summed by fiscal year (SoQL)",
  );
  const agencies = await cachePayrollFile(
    opts,
    agenciesUrl,
    "data/raw/payroll/nyc/agencies.json",
    "OPA Citywide Payroll Data, payroll numbers and agency names (SoQL)",
  );
  const years: NycRaw["years"] = [];
  for (let fy = NYC.firstYear; fy <= NYC.lastYear; fy++) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(fy),
      rowsPath(fy),
      `OPA Citywide Payroll Data, fiscal year ${fy}, rows without names (SoQL)`,
    );
    years.push({ fy, path, entry });
  }
  return { years, totals, agencies };
}

// npx tsx pipeline/payroll/ny-new-york-city/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NYC);
  await fetchNyc(o);
  writeManifest(o, NYC);
}
