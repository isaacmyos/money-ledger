// Sacramento's queries, all summed on the feature service (ArcGIS statistics queries) and cached as
// JSON under data/raw/checkbooks/0664000/ through cacheFile (sha256 in the manifest), so --offline
// reproduces a run. For each fiscal year:
// - total: the year's own count and sum of Check_Amount, with its first and last check date (the
//   independent total);
// - monthly: count and sum by year and month of Check_Date;
// - times: count by hour and minute of Check_Date (all must be local midnight, 07:00 or 08:00 UTC,
//   so a UTC month is the local month);
// - payeeCount: the number of distinct Payee_Name values;
// - zero: the number of checks with a zero amount;
// - payees: count and sum by Payee_Name, ordered by name, in pages of 1,000 groups.
// Also the item's metadata from ArcGIS Online (description and license), and the FY2025 ACFR.
//
// Requests to the feature service are spaced a second apart. A 403 from any host stops the run:
// we never route around a block. ArcGIS answers a bad query with HTTP 200 and an "error" object;
// such an answer is removed from the cache and the run stops.
import { rmSync } from "node:fs";
import { join } from "node:path";
import { writeJsonIfChanged } from "../../lib/json.ts";
import { sortedManifest } from "../../lib/manifest.ts";
import { parseCents } from "../lib/normalize.ts";
import { REPO_ROOT, runOptions } from "../lib/output.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { SAC, SAC_ACFR, yearWhere } from "./config.ts";
import { arcgisQueryUrl } from "../../lib/arcgis.ts";
import { z } from "zod";
import { readJson } from "../../lib/read-json.ts";

const COUNT = {
  statisticType: "count",
  onStatisticField: "OBJECTID",
  outStatisticFieldName: "checks",
};
const SUM = {
  statisticType: "sum",
  onStatisticField: "Check_Amount",
  outStatisticFieldName: "total",
};
const MONTH_GROUP = "EXTRACT(YEAR FROM Check_Date),EXTRACT(MONTH FROM Check_Date)";
const TIME_GROUP = "EXTRACT(HOUR FROM Check_Date),EXTRACT(MINUTE FROM Check_Date)";

/** A query URL of the layer, its parameters in a fixed order (the URL is the cache key). */
export function queryUrl(params: Record<string, string>): string {
  return arcgisQueryUrl(SAC.layerUrl, params);
}

export type QueryName = "total" | "monthly" | "times" | "payeeCount" | "zero";

export function sacQueries(fy: number): Record<QueryName, string> & {
  payees: (page: number) => string;
} {
  const where = yearWhere(fy);
  return {
    total: queryUrl({
      where,
      outStatistics: JSON.stringify([
        COUNT,
        SUM,
        { statisticType: "min", onStatisticField: "Check_Date", outStatisticFieldName: "first" },
        { statisticType: "max", onStatisticField: "Check_Date", outStatisticFieldName: "last" },
      ]),
    }),
    monthly: queryUrl({
      where,
      outStatistics: JSON.stringify([COUNT, SUM]),
      groupByFieldsForStatistics: MONTH_GROUP,
      orderByFields: MONTH_GROUP,
    }),
    times: queryUrl({
      where,
      outStatistics: JSON.stringify([COUNT]),
      groupByFieldsForStatistics: TIME_GROUP,
      orderByFields: TIME_GROUP,
    }),
    payeeCount: queryUrl({
      where,
      returnDistinctValues: "true",
      outFields: "Payee_Name",
      returnGeometry: "false",
      returnCountOnly: "true",
    }),
    zero: queryUrl({
      where: `(${where}) AND Check_Amount = 0`,
      returnGeometry: "false",
      returnCountOnly: "true",
    }),
    payees: (page: number) =>
      queryUrl({
        where,
        outStatistics: JSON.stringify([COUNT, SUM]),
        groupByFieldsForStatistics: "Payee_Name",
        orderByFields: "Payee_Name",
        resultOffset: String(page * SAC.pageSize),
        resultRecordCount: String(SAC.pageSize),
      }),
  };
}

export const itemMetadataUrl = `https://www.arcgis.com/sharing/rest/content/items/${SAC.item}?f=json`;

export const yearDir = (fy: number) => `${SAC.rawDir}/fy${fy}`;
export const payeePagePath = (fy: number, page: number) =>
  `${yearDir(fy)}/payees-${String(page).padStart(3, "0")}.json`;
export const itemRelPath = `${SAC.rawDir}/item-metadata.json`;
export const acfrRelPath = `${SAC.rawDir}/acfr/${SAC_ACFR.file}`;

let lastServiceRequest = 0;
let blocked: string | null = null;

/** fetch for cacheFile: spaces requests to the feature service and stops after any 403. */
const pacedFetch: typeof fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (blocked) throw new Error(`Stopped after a 403 from ${blocked}`);
  if (new URL(url).hostname === new URL(SAC.layerUrl).hostname) {
    const wait = lastServiceRequest + SAC.serviceIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastServiceRequest = Date.now();
  }
  const response = await fetch(input, init);
  if (response.status === 403) {
    blocked = url;
    throw new Error(`HTTP 403 from ${url}: treated as a block; the run stops`);
  }
  return response;
};

const attributes = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
const queryAnswer = z.object({
  error: z.unknown().optional(),
  features: z.array(z.object({ attributes })).optional(),
  count: z.number().optional(),
  exceededTransferLimit: z.boolean().optional(),
});

/** Cache one query and return its parsed JSON; an ArcGIS error answer is dropped from the cache. */
async function cachedQuery(
  options: CacheOptions,
  url: string,
  relPath: string,
  label: string,
): Promise<z.infer<typeof queryAnswer>> {
  await cacheFile({ ...options, fetchImpl: pacedFetch }, url, relPath, label);
  const abs = join(options.repoRoot, relPath);
  const json = readJson(abs, queryAnswer);
  if (json.error !== undefined) {
    const entries = options.manifest.entries;
    const i = entries.findIndex((e) => e.url === url);
    if (i >= 0) entries.splice(i, 1);
    rmSync(abs);
    throw new Error(`${label}: the service answered ${JSON.stringify(json.error)}`);
  }
  return json;
}

/** The service sums in floating point; each sum is rounded to the cent here. */
export const sumCents = (value: string | number | null | undefined): number =>
  value === null || value === undefined ? 0 : parseCents(Number(value).toFixed(2));

/** Local calendar date of a Check_Date value (stored as local midnight, so the UTC date). */
export const isoDate = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export interface SacYearData {
  fiscalYear: number;
  total: { checks: number; cents: number; first: string; last: string };
  monthly: { year: number; month: number; checks: number; cents: number }[];
  times: { hour: number; minute: number; checks: number }[];
  payeeCount: number;
  /** Checks with a zero amount. */
  zeroChecks: number;
  payees: { payee: string; checks: number; cents: number }[];
  payeePages: number;
  receipts: Record<QueryName, string> & { payees: string };
}

const num = (v: string | number | null | undefined) => Number(v ?? Number.NaN);

export async function fetchSacYear(options: CacheOptions, fy: number): Promise<SacYearData> {
  const q = sacQueries(fy);
  const dir = yearDir(fy);
  const t = await cachedQuery(options, q.total, `${dir}/total.json`, `Checks Issued FY${fy} total`);
  const a = t.features?.[0]?.attributes;
  if (!a || t.features!.length !== 1) throw new Error(`FY${fy}: the total query returned no row`);
  const total = {
    checks: num(a.checks),
    cents: sumCents(a.total),
    first: isoDate(num(a.first)),
    last: isoDate(num(a.last)),
  };
  const m = await cachedQuery(
    options,
    q.monthly,
    `${dir}/monthly.json`,
    `Checks Issued FY${fy} by month`,
  );
  const monthly = (m.features ?? []).map(({ attributes: r }) => ({
    year: num(r.EXPR_1),
    month: num(r.EXPR_2),
    checks: num(r.checks),
    cents: sumCents(r.total),
  }));
  const h = await cachedQuery(
    options,
    q.times,
    `${dir}/times.json`,
    `Checks Issued FY${fy} by time`,
  );
  const times = (h.features ?? []).map(({ attributes: r }) => ({
    hour: num(r.EXPR_1),
    minute: num(r.EXPR_2),
    checks: num(r.checks),
  }));
  const c = await cachedQuery(
    options,
    q.payeeCount,
    `${dir}/payee-count.json`,
    `Checks Issued FY${fy} distinct payees`,
  );
  if (typeof c.count !== "number") throw new Error(`FY${fy}: no distinct payee count`);
  const z = await cachedQuery(
    options,
    q.zero,
    `${dir}/zero.json`,
    `Checks Issued FY${fy} zero checks`,
  );
  if (typeof z.count !== "number") throw new Error(`FY${fy}: no zero-amount count`);
  const payees: SacYearData["payees"] = [];
  let page = 0;
  for (; ; page++) {
    const p = await cachedQuery(
      options,
      q.payees(page),
      payeePagePath(fy, page),
      `Checks Issued FY${fy} by payee, page ${page + 1}`,
    );
    const rows = p.features ?? [];
    for (const { attributes: r } of rows)
      payees.push({
        payee: String(r.Payee_Name ?? ""),
        checks: num(r.checks),
        cents: sumCents(r.total),
      });
    if (rows.length < SAC.pageSize) break;
  }
  return {
    fiscalYear: fy,
    total,
    monthly,
    times,
    payeeCount: c.count,
    zeroChecks: z.count,
    payees,
    payeePages: page + 1,
    receipts: { ...q, payees: q.payees(0) },
  };
}

const itemMetadata = z.object({
  id: z.string(),
  title: z.string(),
  snippet: z.string(),
  description: z.string(),
  licenseInfo: z.string().nullable(),
  modified: z.number(),
});
export type ItemMetadata = z.infer<typeof itemMetadata>;

export async function fetchItem(options: CacheOptions): Promise<ItemMetadata> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    itemMetadataUrl,
    itemRelPath,
    "Checks Issued item metadata (ArcGIS Online)",
  );
  const item = readJson(join(options.repoRoot, itemRelPath), itemMetadata);
  if (item.id !== SAC.item) throw new Error(`${itemRelPath}: not item ${SAC.item}`);
  return item;
}

export async function fetchAcfr(options: CacheOptions): Promise<void> {
  await cacheFile(
    { ...options, fetchImpl: pacedFetch },
    SAC_ACFR.url,
    acfrRelPath,
    "City of Sacramento FY2025 ACFR",
  );
}

export const saveManifest = (manifest: CacheOptions["manifest"]) =>
  writeJsonIfChanged(
    join(REPO_ROOT, "data", "raw-manifests", `checkbooks-${SAC.code}.json`),
    sortedManifest(manifest),
  );

/** Fetch everything without building: npx tsx pipeline/checkbooks/sacramento/fetch.ts */
async function main(): Promise<void> {
  const options = runOptions(SAC.code);
  await fetchItem(options);
  for (let fy = SAC.firstYear; fy <= SAC.lastYear; fy++) {
    const d = await fetchSacYear(options, fy);
    if (!options.offline) await saveManifest(options.manifest);
    console.log(
      `FY${fy}: ${d.total.checks} checks, $${(d.total.cents / 100).toFixed(2)}, ${d.payeeCount} payees in ${d.payeePages} pages`,
    );
  }
  await fetchAcfr(options);
  if (!options.offline) await saveManifest(options.manifest);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
