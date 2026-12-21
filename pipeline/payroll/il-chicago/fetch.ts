// Cache Chicago's payroll (config.ts) under data/raw/payroll/chicago/: one name-free CSV per payroll
// year (pay summed on the portal by employee dataset ID, department, title and pay element), the
// portal's own sums by year and pay element, the department and title names, and the current
// roster's counts by job title and schedule (all SoQL GROUP BY queries).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  CHI,
  CHI_YEARS,
  departmentsUrl,
  rosterUrl,
  rowsUrl,
  titlesUrl,
  totalsUrl,
} from "./config.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface ChiRaw {
  years: ({ year: number } & Cached)[];
  totals: Cached;
  departments: Cached;
  titles: Cached;
  roster: Cached;
}

const DIR = "data/raw/payroll/chicago";
export const rowsPath = (year: number) => `${DIR}/py${year}.csv`;

export async function fetchChicago(o: PayrollFetchOptions): Promise<ChiRaw> {
  const opts = { ...o, pauseMs: CHI.pauseMs };
  const NAME = "Employee Payroll Data (FMPS Payroll Costing)";
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    `${DIR}/totals.json`,
    `${NAME}, rows, people and amount by payroll year and pay element (SoQL)`,
  );
  const departments = await cachePayrollFile(
    opts,
    departmentsUrl,
    `${DIR}/departments.json`,
    `${NAME}, department codes and names (SoQL)`,
  );
  const titles = await cachePayrollFile(
    opts,
    titlesUrl,
    `${DIR}/titles.json`,
    `${NAME}, title codes and names (SoQL)`,
  );
  const roster = await cachePayrollFile(
    opts,
    rosterUrl,
    `${DIR}/roster-schedules.json`,
    "Current Employee Names, Salaries, and Position Titles, people by job title and schedule (SoQL, counts only)",
  );
  const years: ChiRaw["years"] = [];
  for (const year of CHI_YEARS) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(year),
      rowsPath(year),
      `${NAME}, payroll year ${year}, pay by employee dataset ID, department, title and pay element, without names (SoQL)`,
    );
    years.push({ year, path, entry });
  }
  return { years, totals, departments, titles, roster };
}

// npx tsx pipeline/payroll/il-chicago/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(CHI);
  await fetchChicago(o);
  writeManifest(o, CHI);
}
