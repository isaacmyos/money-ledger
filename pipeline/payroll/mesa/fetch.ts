// Cache Mesa's payroll (config.ts) under data/raw/payroll/mesa/: the roster view's metadata, its
// totals, employees by department and job title and by department and sworn status (all counted
// on the City's server), the City's own count of current employees, and the turnover file's
// metadata and monthly employee counts. The roster has no name column; no query returns one.
// 1.5 seconds between requests (robots.txt: Crawl-delay 1).
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  countUrl,
  departmentsUrl,
  groupsUrl,
  MESA,
  metaUrl,
  totalsUrl,
  turnoverUrl,
} from "./config.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface MesaRaw {
  meta: Cached;
  totals: Cached;
  groups: Cached;
  departments: Cached;
  count: Cached;
  turnoverMeta: Cached;
  turnover: Cached;
}

/** A SODA JSON answer: an array of rows of strings, or an error object. */
export function readSoda(path: string): Record<string, string>[] {
  const d = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (!Array.isArray(d))
    throw new Error(`${path}: not a SODA answer: ${JSON.stringify(d).slice(0, 200)}`);
  return d as Record<string, string>[];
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

export async function fetchMesa(o: PayrollFetchOptions): Promise<MesaRaw> {
  const opts = { ...o, pauseMs: MESA.pauseMs };
  const R = "Employee Demographics: Job Title (Public)";
  const T = "Employee Turnover";
  const dir = MESA.rawDir;
  return {
    meta: await cache(
      opts,
      metaUrl(MESA.dataset),
      `${dir}/meta.json`,
      `${R}, view metadata (description, license, last update)`,
    ),
    totals: await cache(
      opts,
      totalsUrl,
      `${dir}/totals.json`,
      `${R}, rows, filled cells, departments, job titles and municipalities, counted on the server`,
    ),
    groups: await cache(
      opts,
      groupsUrl,
      `${dir}/groups.json`,
      `${R}, employees by department and job title, counted on the server (SoQL GROUP BY)`,
    ),
    departments: await cache(
      opts,
      departmentsUrl,
      `${dir}/departments.json`,
      `${R}, employees by department and sworn status, counted on the server (SoQL GROUP BY)`,
    ),
    count: await cache(
      opts,
      countUrl,
      `${dir}/count.json`,
      "Current Employee Count, the City's own count of current employees (one number)",
    ),
    turnoverMeta: await cache(
      opts,
      metaUrl(MESA.turnover),
      `${dir}/turnover-meta.json`,
      `${T}, dataset metadata (description, refresh frequency, last update)`,
    ),
    turnover: await cache(
      opts,
      turnoverUrl,
      `${dir}/turnover.json`,
      `${T}, monthly counts of City, police and fire employees`,
    ),
  };
}

// npx tsx pipeline/payroll/mesa/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(MESA.code);
  try {
    await fetchMesa(o);
  } finally {
    writeManifest(o, MESA.code);
  }
}
