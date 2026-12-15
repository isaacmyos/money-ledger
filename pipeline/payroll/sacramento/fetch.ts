// Cache Sacramento's payroll (config.ts) under data/raw/payroll/sacramento/: the item's and the
// layer's metadata, the table's row count, the server's sums by year and earning code, by year and
// department and by pay period, each year's count of distinct employees (and of those paid in the
// pay period that includes March 12), and every 2,000-row page of each year's pay summed on the
// server by employee identifier, department, division, title and earning code. No name is in the
// file, and no single earnings line is downloaded. Two seconds between requests.
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  codesUrl,
  countUrl,
  departmentsUrl,
  layerUrl,
  marchUrl,
  peopleUrl,
  periodsUrl,
  rowsUrl,
  SAC,
  SAC_YEARS,
} from "./config.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface SacRaw {
  item: Cached;
  layer: Cached;
  count: Cached;
  codes: Cached;
  departments: Cached;
  periods: Cached;
  people: ({ year: number } & Cached)[];
  march: ({ year: number } & Cached)[];
  pages: ({ year: number } & Cached)[];
}

export const pagePath = (year: number, page: number) =>
  `${SAC.rawDir}/rows-${year}-${String(page).padStart(3, "0")}.json`;

/** The count a returnCountOnly query reports. */
export function readCount(path: string): number {
  const d = JSON.parse(readFileSync(path, "utf8")) as { count?: number; error?: unknown };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (typeof d.count !== "number") throw new Error(`${path}: no count`);
  return d.count;
}

/** Whether a cached page says more rows follow. */
function pageContinues(path: string): boolean {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    features?: unknown[];
    exceededTransferLimit?: boolean;
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  return d.exceededTransferLimit === true;
}

/** cachePayrollFile, tried again after a minute when the server answers with a gateway error. */
async function cache(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<Cached> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await cachePayrollFile(o, url, relPath, label);
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || attempt === 3 || o.offline) throw error;
      o.log(`${(error as Error).message.slice(0, 12)}; trying again in a minute`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}

export async function fetchSacramento(o: PayrollFetchOptions): Promise<SacRaw> {
  const opts = { ...o, pauseMs: SAC.pauseMs };
  const NAME = "HR Payroll Dataset";
  const item = await cache(
    opts,
    SAC.itemUrl,
    `${SAC.rawDir}/item.json`,
    `${NAME}, ArcGIS item metadata (description, license)`,
  );
  const layer = await cache(
    opts,
    layerUrl,
    `${SAC.rawDir}/layer.json`,
    `${NAME}, the table's fields and last edit`,
  );
  const count = await cache(opts, countUrl, `${SAC.rawDir}/count.json`, `${NAME}, row count`);
  const codes = await cache(
    opts,
    codesUrl,
    `${SAC.rawDir}/totals-codes.json`,
    `${NAME}, lines and amount by year and earning code, summed on the server (outStatistics)`,
  );
  const departments = await cache(
    opts,
    departmentsUrl,
    `${SAC.rawDir}/totals-departments.json`,
    `${NAME}, lines and amount by year and department, summed on the server (outStatistics)`,
  );
  const periods = await cache(
    opts,
    periodsUrl(),
    `${SAC.rawDir}/totals-periods.json`,
    `${NAME}, employees' lines and pay by pay period end date, summed on the server (outStatistics)`,
  );
  const people: SacRaw["people"] = [];
  const march: SacRaw["march"] = [];
  for (const year of SAC_YEARS) {
    people.push({
      year,
      ...(await cache(
        opts,
        peopleUrl(year),
        `${SAC.rawDir}/people-${year}.json`,
        `${NAME}, ${year}, the number of distinct employee identifiers (a count only)`,
      )),
    });
    march.push({
      year,
      ...(await cache(
        opts,
        marchUrl(year),
        `${SAC.rawDir}/people-march-${year}.json`,
        `${NAME}, ${year}, the number of distinct employees paid in the pay period that includes March 12 (a count only)`,
      )),
    });
  }
  const pages: SacRaw["pages"] = [];
  for (const year of SAC_YEARS) {
    for (let p = 0; ; p++) {
      const c = await cache(
        opts,
        rowsUrl(year, p),
        pagePath(year, p),
        `${NAME}, ${year}, pay summed on the server by employee identifier, department, division, title and earning code, groups ${p * SAC.pageSize + 1} to ${(p + 1) * SAC.pageSize}`,
      );
      pages.push({ year, ...c });
      if (!pageContinues(c.path)) break;
    }
  }
  return { item, layer, count, codes, departments, periods, people, march, pages };
}

// npx tsx pipeline/payroll/sacramento/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(SAC.code);
  try {
    await fetchSacramento(o);
  } finally {
    // Record what was downloaded even if a later file fails, so a rerun resumes.
    writeManifest(o, SAC.code);
  }
}
