// Cache Seattle's payroll (config.ts) under data/raw/payroll/seattle/: the wage file's metadata, its
// totals, employees by department and job title and by department (all counted on the City's
// server), two counts of repeated name pairs, and the companion demographics file's metadata and
// counts. No query returns a name. 1.5 seconds between requests (robots.txt: Crawl-delay 1).
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  demographicsUrl,
  departmentsUrl,
  groupsUrl,
  metaUrl,
  namesUrl,
  repeatsUrl,
  SEA,
  totalsUrl,
} from "./config.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface SeaRaw {
  meta: Cached;
  totals: Cached;
  groups: Cached;
  departments: Cached;
  names: Cached;
  repeats: Cached;
  demographicsMeta: Cached;
  demographics: Cached;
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

export async function fetchSeattle(o: PayrollFetchOptions): Promise<SeaRaw> {
  const opts = { ...o, pauseMs: SEA.pauseMs };
  const W = "City of Seattle Wage Data";
  const D = "City of Seattle Staff Demographics";
  const dir = SEA.rawDir;
  return {
    meta: await cache(
      opts,
      metaUrl(SEA.dataset),
      `${dir}/meta.json`,
      `${W}, dataset metadata (license, refresh frequency, last update)`,
    ),
    totals: await cache(
      opts,
      totalsUrl,
      `${dir}/totals.json`,
      `${W}, rows, rows with an hourly rate, departments and job titles, counted on the server`,
    ),
    groups: await cache(
      opts,
      groupsUrl,
      `${dir}/groups.json`,
      `${W}, employees by department and job title, counted on the server (SoQL GROUP BY)`,
    ),
    departments: await cache(
      opts,
      departmentsUrl,
      `${dir}/departments.json`,
      `${W}, employees by department, counted on the server (SoQL GROUP BY)`,
    ),
    names: await cache(
      opts,
      namesUrl,
      `${dir}/names.json`,
      `${W}, the number of distinct name pairs (a count only; no name is returned)`,
    ),
    repeats: await cache(
      opts,
      repeatsUrl,
      `${dir}/repeats.json`,
      `${W}, name pairs on more than one row, by rows, departments and titles (counts only; no name is returned)`,
    ),
    demographicsMeta: await cache(
      opts,
      metaUrl(SEA.demographics),
      `${dir}/demographics-meta.json`,
      `${D}, dataset metadata (description, last update)`,
    ),
    demographics: await cache(
      opts,
      demographicsUrl,
      `${dir}/demographics.json`,
      `${D}, employees by department, regular or temporary appointment and status, counted on the server`,
    ),
  };
}

// npx tsx pipeline/payroll/seattle/fetch.ts: download (or verify) every file, and record the
// manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(SEA.code);
  try {
    await fetchSeattle(o);
  } finally {
    writeManifest(o, SEA.code);
  }
}
