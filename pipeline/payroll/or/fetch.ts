// Cache Oregon's payroll (config.ts) under data/raw/payroll/or/: one grouped file per fiscal year
// of the State's salaries, the Lottery's salaries for the same years, and the portal's own sums by
// year, by agency and of officeholders. Every file is a SoQL GROUP BY, a few megabytes at most.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  agenciesUrl,
  lotteryTotalsUrl,
  lotteryUrl,
  officesUrl,
  OR,
  rowsUrl,
  totalsUrl,
} from "./config.ts";
import { isMain } from "../../lib/cli.ts";

interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface OrRaw {
  years: ({ fy: number } & Cached)[];
  lottery: Cached;
  totals: Cached;
  lotteryTotals: Cached;
  agencies: Cached;
  offices: Cached;
}

export const rowsPath = (fy: number) => `data/raw/payroll/or/fy${fy}.json`;

export async function fetchOr(o: PayrollFetchOptions): Promise<OrRaw> {
  const opts = { ...o, pauseMs: OR.pauseMs };
  const get = (url: string, name: string, label: string) =>
    cachePayrollFile(opts, url, `data/raw/payroll/or/${name}`, label);
  const totals = await get(
    totalsUrl,
    "totals.json",
    "DAS Salaries of State Agencies, rows and annual salaries summed by fiscal year (SoQL)",
  );
  const lotteryTotals = await get(
    lotteryTotalsUrl,
    "lottery-totals.json",
    "Oregon Lottery salaries, rows and salaries summed by fiscal year (SoQL)",
  );
  const agencies = await get(
    agenciesUrl,
    "agencies.json",
    "DAS Salaries of State Agencies, rows by fiscal year and agency number (SoQL)",
  );
  const offices = await get(
    officesUrl,
    "offices.json",
    "DAS Salaries of State Agencies, rows for statewide offices and legislative seats by fiscal year (SoQL)",
  );
  const lottery = await get(
    lotteryUrl,
    "lottery.json",
    `Oregon Lottery salaries, fiscal years ${OR.firstYear} to ${OR.lastYear}, grouped (SoQL)`,
  );
  const years: OrRaw["years"] = [];
  for (let fy = OR.firstYear; fy <= OR.lastYear; fy++) {
    const { entry, path } = await cachePayrollFile(
      opts,
      rowsUrl(fy),
      rowsPath(fy),
      `DAS Salaries of State Agencies, fiscal year ${fy}, grouped (SoQL)`,
    );
    years.push({ fy, path, entry });
  }
  return { years, lottery, totals, lotteryTotals, agencies, offices };
}

// npx tsx pipeline/payroll/or/fetch.ts: download (or verify) every file, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(OR);
  await fetchOr(o);
  writeManifest(o, OR);
}
