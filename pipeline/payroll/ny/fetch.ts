// Cache New York's workforce file (config.ts) under data/raw/payroll/ny/: the Title and Salary
// Listing's metadata, its filled positions by agency and title, by agency and in total (all summed
// on the State's server), and SUNY's employees by fall and campus sector (summed on the server).
// The listing has no names, and no query returns a row of it as written. 1.5 seconds between
// requests (robots.txt: Crawl-delay 1).
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { agenciesUrl, groupsUrl, metaUrl, NY, sunyUrl, totalsUrl } from "./config.ts";

export type Cached = { path: string; entry: RawFileEntry };

export interface NyRaw {
  meta: Cached;
  totals: Cached;
  groups: Cached;
  agencies: Cached;
  sunyMeta: Cached;
  suny: Cached;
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

export async function fetchNewYork(o: PayrollFetchOptions): Promise<NyRaw> {
  const opts = { ...o, pauseMs: NY.pauseMs };
  const T = "Title and Salary Listing (t3vp-5tka)";
  const S = "SUNY Employees By Employment Status (r7v3-sp8n)";
  const dir = NY.rawDir;
  return {
    meta: await cache(
      opts,
      metaUrl(NY.dataset),
      `${dir}/meta.json`,
      `${T}, dataset metadata (description, notes, posting frequency, last update)`,
    ),
    totals: await cache(
      opts,
      totalsUrl,
      `${dir}/totals.json`,
      `${T}, titles, titles with a filled position, filled positions and agency codes, summed on the server (SoQL)`,
    ),
    groups: await cache(
      opts,
      groupsUrl,
      `${dir}/groups.json`,
      `${T}, filled positions by agency and title, summed on the server (SoQL GROUP BY)`,
    ),
    agencies: await cache(
      opts,
      agenciesUrl,
      `${dir}/agencies.json`,
      `${T}, titles and filled positions by agency, summed on the server (SoQL GROUP BY)`,
    ),
    sunyMeta: await cache(
      opts,
      metaUrl(NY.suny),
      `${dir}/suny-meta.json`,
      `${S}, dataset metadata (description, last update)`,
    ),
    suny: await cache(
      opts,
      sunyUrl,
      `${dir}/suny.json`,
      `${S}, employees by fall and campus sector, summed on the server (SoQL GROUP BY)`,
    ),
  };
}

// npx tsx pipeline/payroll/ny/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NY.code);
  try {
    await fetchNewYork(o);
  } finally {
    writeManifest(o, NY.code);
  }
}
