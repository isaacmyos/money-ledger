// Cache New York's workforce file (config.ts) under data/raw/payroll/ny/: the Title and Salary
// Listing's metadata, its filled positions by agency and title, by agency and in total (all summed
// on the State's server), and SUNY's employees by fall and campus sector (summed on the server).
// The listing has no names, and no query returns a row of it as written. 1.5 seconds between
// requests (robots.txt: Crawl-delay 1).
import type { RawFileEntry } from "../../lib/manifest.ts";
import { type PayrollFetchOptions, cachePayrollFileWithRetry as cache } from "../lib/fetch.ts";
import { agenciesUrl, groupsUrl, metaUrl, NY, sunyUrl, totalsUrl } from "./config.ts";
import { isMain } from "../../lib/cli.ts";

export interface Cached {
  path: string;
  entry: RawFileEntry;
}

export interface NyRaw {
  meta: Cached;
  totals: Cached;
  groups: Cached;
  agencies: Cached;
  sunyMeta: Cached;
  suny: Cached;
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
if (isMain(import.meta)) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(NY);
  try {
    await fetchNewYork(o);
  } finally {
    writeManifest(o, NY);
  }
}
