// Cache MMB's yearly payroll workbooks (config.ts) under data/raw/payroll/mn/.
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { MN } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface MnRawYear {
  fy: number;
  path: string;
  entry: RawFileEntry;
}

export async function fetchMn(o: PayrollFetchOptions): Promise<MnRawYear[]> {
  const out: MnRawYear[] = [];
  const opts = { ...o, visitHoursUtc: MN.visitHoursUtc, pauseMs: MN.pauseMs };
  for (let fy = MN.firstYear; fy <= MN.lastYear; fy++) {
    const { entry, path } = await cachePayrollFile(
      opts,
      MN.fileUrl(fy),
      `data/raw/payroll/mn/fiscal-year-${fy}.xlsx`,
      `MMB state employee payroll data, fiscal year ${fy}`,
    );
    out.push({ fy, path, entry });
  }
  return out;
}

// npx tsx pipeline/payroll/mn/fetch.ts: download (or verify) every year, and record the manifest.
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MN);
  await fetchMn(o);
  writeManifest(o, MN);
}
