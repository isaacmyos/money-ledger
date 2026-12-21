// Cache Connecticut's payroll (config.ts) under data/raw/payroll/ct/: for each calendar year, every
// employment record's pay summed on the portal with a name-free person key, and every record's
// December details; plus the portal's own sums by year. All are SoQL queries on the documented SODA
// endpoint; no name column is ever selected.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { CT, decemberUrl, payUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface CtRawYear {
  year: number;
  pay: { path: string; entry: RawFileEntry };
  december: { path: string; entry: RawFileEntry };
}

export interface CtRaw {
  years: CtRawYear[];
  totals: { path: string; entry: RawFileEntry };
}

export const payPath = (y: number) => `data/raw/payroll/ct/pay-${y}.csv`;
export const decemberPath = (y: number) => `data/raw/payroll/ct/december-${y}.csv`;

export async function fetchCt(o: PayrollFetchOptions): Promise<CtRaw> {
  const opts = { ...o, pauseMs: CT.pauseMs };
  const totals = await cachePayrollFile(
    opts,
    totalsUrl,
    "data/raw/payroll/ct/totals.json",
    "State Employee Payroll Data: rows and pay columns summed by calendar year (SoQL)",
  );
  const years: CtRawYear[] = [];
  for (let y: number = CT.firstYear; y <= CT.lastYear; y++) {
    const pay = await cachePayrollFile(
      opts,
      payUrl(y),
      payPath(y),
      `State Employee Payroll Data, calendar ${y}: pay by employment record with a person key, no names (SoQL)`,
    );
    const december = await cachePayrollFile(
      opts,
      decemberUrl(y),
      decemberPath(y),
      `State Employee Payroll Data, calendar ${y}: each employment record's December checks, no names (SoQL)`,
    );
    years.push({ year: y, pay, december });
  }
  return { years, totals };
}

// npx tsx pipeline/payroll/ct/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(CT);
  await fetchCt(o);
  writeManifest(o, CT);
}
