// Cache Kansas City's employee counts (config.ts) under data/raw/payroll/kansascity/: the whole
// "KCMO Employee Count Over Time" table (it is already a count by department, with no names), and
// the dataset's column descriptions, which state the day of each count. 1.5 seconds between
// requests (robots.txt Crawl-delay 1).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { KC, columnsUrl, countsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface KcRaw {
  counts: { path: string; entry: RawFileEntry };
  columns: { path: string; entry: RawFileEntry };
}

export const countsPath = "data/raw/payroll/kansascity/counts.csv";
export const columnsPath = "data/raw/payroll/kansascity/columns.json";

export async function fetchKansasCity(o: PayrollFetchOptions): Promise<KcRaw> {
  const opts = { ...o, pauseMs: KC.pauseMs };
  const columns = await cachePayrollFile(
    opts,
    columnsUrl,
    columnsPath,
    "KCMO Employee Count Over Time: the dataset's columns and their descriptions (data.kcmo.org)",
  );
  const counts = await cachePayrollFile(
    opts,
    countsUrl,
    countsPath,
    "KCMO Employee Count Over Time: filled positions by department on each count date (data.kcmo.org, SoQL)",
  );
  return { counts, columns };
}

// npx tsx pipeline/payroll/mo-kansas-city/fetch.ts: download (or verify) the files, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(KC);
  await fetchKansasCity(o);
  writeManifest(o, KC);
}
