// Cache Las Vegas's payroll (config.ts) under data/raw/payroll/lasvegas/: the item's and the
// layer's metadata, the table's row count, every 2,000-row page of rows without names
// (queryAnalytic, with the person key computed on the server), the server's sums by year, and each
// year's count of distinct names (a count only). Three seconds between requests.
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import { countUrl, layerUrl, LV, LV_YEARS, peopleUrl, rowsUrl, totalsUrl } from "./config.ts";

type Cached = { path: string; entry: RawFileEntry };

export interface LvRaw {
  item: Cached;
  layer: Cached;
  count: Cached;
  pages: Cached[];
  totals: Cached;
  people: ({ year: number } & Cached)[];
}

export const pagePath = (page: number) => `${LV.rawDir}/rows-${String(page).padStart(3, "0")}.json`;

/** An ArcGIS answer, stopping on an error (they come back as HTTP 200 with an "error" member). */
export function readArcgis(path: string): Record<string, unknown> {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (json.error !== undefined) throw new Error(`${path}: ${JSON.stringify(json.error)}`);
  return json;
}

/** The row count the server reports (count.json and the people-*.json files). */
export function readCount(path: string): number {
  const d = readArcgis(path) as { count?: number };
  if (typeof d.count !== "number") throw new Error(`${path}: no count`);
  return d.count;
}

/** cachePayrollFile, tried again after a minute when the server answers with a gateway error. */
async function cacheWithRetry(
  o: PayrollFetchOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<Cached> {
  for (let attempt = 1; ; attempt++) {
    try {
      const c = await cachePayrollFile(o, url, relPath, label);
      if (relPath.endsWith(".json")) readArcgis(c.path);
      return c;
    } catch (error) {
      const gateway = error instanceof Error && /^HTTP 50[234] /.test(error.message);
      if (!gateway || attempt === 3 || o.offline) throw error;
      o.log(`${(error as Error).message.slice(0, 12)}; trying again in a minute`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}

export async function fetchLasVegas(o: PayrollFetchOptions): Promise<LvRaw> {
  const opts = { ...o, pauseMs: LV.pauseMs };
  const get = (url: string, rel: string, label: string) => cacheWithRetry(opts, url, rel, label);
  const NAME = "City of Las Vegas Employee Compensation";
  const item = await get(
    LV.itemUrl,
    `${LV.rawDir}/item.json`,
    `${NAME}, ArcGIS item metadata (description, disclaimer)`,
  );
  const layer = await get(
    layerUrl,
    `${LV.rawDir}/layer.json`,
    `${NAME}, the table's metadata and columns`,
  );
  const count = await get(countUrl, `${LV.rawDir}/count.json`, `${NAME}, the table's row count`);
  const n = readCount(count.path);
  const pages: Cached[] = [];
  for (let p = 0; p * LV.pageSize < n; p++)
    pages.push(
      await get(
        rowsUrl(p),
        pagePath(p),
        `${NAME}, rows ${p * LV.pageSize + 1} to ${Math.min(n, (p + 1) * LV.pageSize)} by ObjectId, without names, with a person key computed on the server (queryAnalytic)`,
      ),
    );
  const totals = await get(
    totalsUrl,
    `${LV.rawDir}/totals.json`,
    `${NAME}, rows, ObjectId span and pay columns summed by year on the server (outStatistics)`,
  );
  const people: LvRaw["people"] = [];
  for (const year of LV_YEARS)
    people.push({
      year,
      ...(await get(
        peopleUrl(year),
        `${LV.rawDir}/people-${year}.json`,
        `${NAME}, the year ending December 31, ${year}, the number of distinct employee names (a count only)`,
      )),
    });
  return { item, layer, count, pages, totals, people };
}

// npx tsx pipeline/payroll/lasvegas/fetch.ts: download (or verify) every file, and record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(LV.code);
  try {
    await fetchLasVegas(o);
  } finally {
    writeManifest(o, LV.code);
  }
}
