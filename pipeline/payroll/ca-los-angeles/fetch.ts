// Cache Los Angeles's payroll (config.ts) under data/raw/payroll/la/: one name-free CSV per pay
// year (and the year after the last, read only to see who was still paid), plus the portal's own
// yearly sums, its sums by year and department and its list of department numbers (SoQL GROUP BY
// queries, a few kilobytes each).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { byDepartmentUrl, departmentsUrl, LA, rowsUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface LaRaw {
  years: { year: number; path: string; entry: RawFileEntry }[];
  totals: { path: string; entry: RawFileEntry };
  departments: { path: string; entry: RawFileEntry };
  byDepartment: { path: string; entry: RawFileEntry };
}

export const rowsPath = (y: number) => `data/raw/payroll/la/${y}.csv`;

export async function fetchLa(o: PayrollFetchOptions): Promise<LaRaw> {
  const opts = { ...o, pauseMs: LA.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/la/totals.json",
    "City Employee Payroll (Current), rows and pay summed by pay year (SoQL)",
  );
  const departments = await cachePayrollFile(
    opts,
    departmentsUrl,
    "data/raw/payroll/la/departments.json",
    "City Employee Payroll (Current), department numbers and titles (SoQL)",
  );
  const byDepartment = await cachePayrollFile(
    opts,
    byDepartmentUrl,
    "data/raw/payroll/la/by-department.json",
    "City Employee Payroll (Current), rows, people and pay by pay year and department (SoQL)",
  );
  const years: LaRaw["years"] = [];
  for (let y: number = LA.firstYear; y <= LA.linkYear; y++) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(y),
      rowsPath(y),
      `City Employee Payroll (Current), pay year ${y}, rows without names (SoQL)`,
    );
    years.push({ year: y, path, entry });
  }
  return { years, totals, departments, byDepartment };
}

// npx tsx pipeline/payroll/ca-los-angeles/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(LA);
  await fetchLa(o);
  writeManifest(o, LA);
}
