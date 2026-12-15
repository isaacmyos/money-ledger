// Cache Baltimore's payroll (config.ts) under data/raw/payroll/baltimore/: each fiscal year's rows
// grouped by every column but Name and ID (ArcGIS statistics queries, paged 2,000 groups at a time),
// the service's own counts and gross-pay sums by year (all rows, and the June 30 roster), a count
// of distinct name and hire-date pairs a year (a count only), the youth-program rows by year, and
// the layer's and item's metadata. No query returns a name.
import { readFileSync } from "node:fs";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { cachePayrollFile, type PayrollFetchOptions } from "../lib/fetch.ts";
import {
  BAL,
  BAL_YEARS,
  distinctUrl,
  layerUrl,
  rosterTotalsUrl,
  rowsUrl,
  totalsUrl,
  youthUrl,
} from "./config.ts";

type Cached = { path: string; entry: RawFileEntry };

export interface BalRaw {
  years: { year: number; pages: Cached[]; distinct: Cached }[];
  totals: Cached;
  rosterTotals: Cached;
  youth: Cached;
  layer: Cached;
  item: Cached;
}

const DIR = "data/raw/payroll/baltimore";
const pad = (n: number) => String(n).padStart(2, "0");
export const pagePath = (year: number, page: number) => `${DIR}/fy${year}-p${pad(page)}.json`;

/** Stop on an ArcGIS error answer (they come back as HTTP 200 with an "error" member). */
export function readArcgis(path: string): Record<string, unknown> {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (json.error !== undefined) throw new Error(`${path}: ${JSON.stringify(json.error)}`);
  return json;
}

const NAME = "Baltimore City Employee Salaries";

export async function fetchBaltimore(o: PayrollFetchOptions): Promise<BalRaw> {
  const opts = { ...o, pauseMs: BAL.pauseMs };
  const get = async (url: string, rel: string, label: string) => {
    const c = await cachePayrollFile(opts, url, rel, label);
    readArcgis(c.path);
    return c;
  };
  const layer = await get(
    layerUrl,
    `${DIR}/layer.json`,
    `${NAME}, the table's metadata and columns`,
  );
  const item = await get(
    BAL.item,
    `${DIR}/item.json`,
    `${NAME}, the ArcGIS item's description, license and change log`,
  );
  const totals = await get(
    totalsUrl,
    `${DIR}/totals.json`,
    `${NAME}, rows and gross pay by fiscal year, all rows (statistics query)`,
  );
  const rosterTotals = await get(
    rosterTotalsUrl,
    `${DIR}/roster-totals.json`,
    `${NAME}, rows and gross pay by fiscal year, rows with an agency code, a job title and a pay rate (statistics query)`,
  );
  const youth = await get(
    youthUrl,
    `${DIR}/youth.json`,
    `${NAME}, rows titled Aide Blue Chip by fiscal year (statistics query)`,
  );
  const years: BalRaw["years"] = [];
  for (const year of BAL_YEARS) {
    const pages: Cached[] = [];
    for (let page = 0; ; page++) {
      if (page > 50) throw new Error(`FY${year}: more than 50 pages`);
      const c = await get(
        rowsUrl(year, page),
        pagePath(year, page),
        `${NAME}, fiscal ${year}, employees counted by agency, job title, hire date, annual salary and gross pay, page ${page + 1} (statistics query, no names)`,
      );
      pages.push(c);
      if (readArcgis(c.path).exceededTransferLimit !== true) break;
    }
    const distinct = await get(
      distinctUrl(year),
      `${DIR}/fy${year}-distinct.json`,
      `${NAME}, fiscal ${year}, the number of distinct name and hire-date pairs (count only)`,
    );
    years.push({ year, pages, distinct });
  }
  return { years, totals, rosterTotals, youth, layer, item };
}

// npx tsx pipeline/payroll/baltimore/fetch.ts: download (or verify) everything; record the manifest.
if (process.argv[1]?.endsWith("fetch.ts")) {
  const { payrollRunOptions, writeManifest } = await import("../lib/fetch.ts");
  const o = payrollRunOptions(BAL.code);
  await fetchBaltimore(o);
  writeManifest(o, BAL.code);
}
