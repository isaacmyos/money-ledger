// Cache Massachusetts's payroll (config.ts) under data/raw/payroll/ma/: one name-free CSV per
// calendar year, plus the portal's own yearly sums and its list of department codes and names (both
// SoQL GROUP BY queries, a few kilobytes each).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { departmentsUrl, MA, MA_YEARS, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface MaRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
  departments: { path: string; entry: RawFileEntry };
}

export const rowsPath = (year: number) => `data/raw/payroll/ma/cy${year}.csv`;

export async function fetchMa(o: PayrollFetchOptions): Promise<MaRaw> {
  const opts = { ...o, pauseMs: MA.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/ma/totals.json",
    "CTHRU Commonwealth of Massachusetts Payroll v4, rows and pay summed by calendar year (SoQL)",
  );
  const departments = await cachePayrollFile(
    opts,
    departmentsUrl,
    "data/raw/payroll/ma/departments.json",
    "CTHRU Commonwealth of Massachusetts Payroll v4, department codes and names (SoQL)",
  );
  const years: MaRaw["years"] = [];
  for (const year of MA_YEARS) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(year),
      rowsPath(year),
      `CTHRU Commonwealth of Massachusetts Payroll v4, calendar ${year}, rows without names (SoQL)`,
    );
    years.push({ year, path, entry });
  }
  return { years, totals, departments };
}

// npx tsx pipeline/payroll/ma/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MA);
  await fetchMa(o);
  writeManifest(o, MA);
}
