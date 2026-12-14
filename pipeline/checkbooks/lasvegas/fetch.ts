// Las Vegas downloads, all cached under data/raw/checkbooks/3240000/ through cacheFile (sha256 in
// the manifest), so --offline reproduces a run. Every request goes to the checkbook table on
// services1.arcgis.com (statistics queries, summed on the server), ArcGIS Online (the item's
// metadata) or files.lasvegasnevada.gov (the ACFR), at least LV.minIntervalMs apart. No row of
// the table is downloaded: only sums.
//
// The table holds many copies of the checkbook (config.ts), so every query is limited to one copy
// by an OBJECTID range (the only indexed field; a query without one times out). Cached:
// - item-metadata.json, layer-info.json: the item and the table's description;
// - table-extent.json: the table's row count and first and last OBJECTID;
// - load-boundary.json: the OBJECTIDs of rows dated December 10, 2026 or later around the start
//   of LATEST_LOAD (the end of the copy before it);
// - loads/<first>-<last>.json: count and sum by FISCAL_YEAR for LATEST_LOAD and the two copies
//   before it;
// - fy<year>/total.json: the copy's own count and sum for the year, with no grouping (the
//   independent total);
// - fy<year>/months.json: count and sum by FISCAL_MONTH;
// - fy<year>/ledger-NNN.json: count and sum by DEPARTMENT, EXPENDITURE_ACTIVITY_TYPE and
//   FUND_TYPE, in pages of LV.maxRecordCount groups (resultOffset);
// - fy<year>/payees-NNN.json: count and sum by VENDOR, in pages the same way;
// - acfr/clv-fy2025-acfr.pdf: the FY2025 ACFR.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import {
  LATEST_LOAD,
  LV,
  LV_ACFR,
  PREVIOUS_LOADS,
  itemMetadataUrl,
  layerInfoUrl,
} from "./config.ts";

let lastRequest = 0;

/** fetch, spaced LV.minIntervalMs apart (cacheFile's retries go through it too). */
const pacedFetch: typeof fetch = async (input, init) => {
  const wait = lastRequest + LV.minIntervalMs - Date.now();
  if (lastRequest > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  return fetch(input, init);
};

const STATS = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: "TRANSACTION_AMOUNT", outStatisticFieldName: "total" },
]);

const EXTENT_STATS = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
  { statisticType: "min", onStatisticField: "OBJECTID", outStatisticFieldName: "first" },
  { statisticType: "max", onStatisticField: "OBJECTID", outStatisticFieldName: "last" },
]);

export const LEDGER_FIELDS = ["DEPARTMENT", "EXPENDITURE_ACTIVITY_TYPE", "FUND_TYPE"] as const;
export const PAYEE_FIELDS = ["VENDOR"] as const;
const GROUP_FIELDS = new Set<string>([
  ...LEDGER_FIELDS,
  ...PAYEE_FIELDS,
  "FISCAL_YEAR",
  "FISCAL_MONTH",
]);

export interface ObjectIdRange {
  first: number;
  last: number;
}

export const rangeWhere = (r: ObjectIdRange) => `OBJECTID>=${r.first} AND OBJECTID<=${r.last}`;
export const yearWhere = (fy: number) => `${rangeWhere(LATEST_LOAD)} AND FISCAL_YEAR='${fy}'`;

/** A statistics query of the table. */
export function statsUrl(
  where: string,
  stats: string,
  groupBy: readonly string[] = [],
  offset: number | null = null,
): string {
  const group = groupBy.join(",");
  return (
    `${LV.layerUrl}/query?where=${encodeURIComponent(where)}` +
    `&outStatistics=${encodeURIComponent(stats)}` +
    (group ? `&groupByFieldsForStatistics=${group}&orderByFields=${group}` : "") +
    (offset === null ? "" : `&resultOffset=${offset}&resultRecordCount=${LV.maxRecordCount}`) +
    "&f=json"
  );
}

export const extentUrl = statsUrl("1=1", EXTENT_STATS);
export const boundaryWhere = `OBJECTID>=${LATEST_LOAD.first - 12_000} AND OBJECTID<=${LATEST_LOAD.first + 12_000} AND TRANSACTION_DATE >= TIMESTAMP '2026-12-10 00:00:00'`;
export const boundaryUrl = `${LV.layerUrl}/query?where=${encodeURIComponent(boundaryWhere)}&returnIdsOnly=true&f=json`;
export const loadUrl = (r: ObjectIdRange) => statsUrl(rangeWhere(r), STATS, ["FISCAL_YEAR"]);
export const totalUrl = (fy: number) => statsUrl(yearWhere(fy), STATS);
export const monthsUrl = (fy: number) => statsUrl(yearWhere(fy), STATS, ["FISCAL_MONTH"]);
export const ledgerPageUrl = (fy: number, page: number) =>
  statsUrl(yearWhere(fy), STATS, LEDGER_FIELDS, (page - 1) * LV.maxRecordCount);
export const payeePageUrl = (fy: number, page: number) =>
  statsUrl(yearWhere(fy), STATS, PAYEE_FIELDS, (page - 1) * LV.maxRecordCount);

export const yearDir = (fy: number) => `${LV.rawDir}/fy${fy}/`;
const pagePath = (fy: number, kind: "ledger" | "payees", page: number) =>
  `${yearDir(fy)}${kind}-${String(page).padStart(3, "0")}.json`;
const loadPath = (r: ObjectIdRange) => `${LV.rawDir}/loads/${r.first}-${r.last}.json`;

type Row = Record<string, string | number | null>;

interface StatsAnswer {
  error?: unknown;
  exceededTransferLimit?: boolean;
  features?: { attributes: Row }[];
}

/** The rows of a cached statistics answer; statistic fields lower-cased, group fields as named. */
export function readStats(path: string): { rows: Row[]; exceeded: boolean } {
  const json = JSON.parse(readFileSync(path, "utf8")) as StatsAnswer;
  if (json.error || !Array.isArray(json.features)) throw new Error(`${path}: query failed`);
  const rows = json.features.map(
    (f) =>
      Object.fromEntries(
        Object.entries(f.attributes).map(([k, v]) => [
          GROUP_FIELDS.has(k) ? k : k.toLowerCase(),
          v,
        ]),
      ) as Row,
  );
  return { rows, exceeded: json.exceededTransferLimit === true };
}

/** A sum the service computed in floating point, to the cent. */
export const statCents = (v: string | number | null | undefined): number =>
  parseCents(Number(v ?? 0).toFixed(2));

const text = (v: string | number | null | undefined): string =>
  typeof v === "string" ? v : v === null || v === undefined ? "" : String(v);

export interface Sum {
  lines: number;
  cents: number;
}

export interface LedgerGroup extends Sum {
  department: string;
  activity: string;
  fund: string;
}

export interface PayeeGroup extends Sum {
  vendor: string;
}

export interface YearFiles {
  fiscalYear: number;
  /** The copy's own count and sum for the year (no grouping). */
  table: Sum;
  months: (Sum & { period: number })[];
  ledger: LedgerGroup[];
  payees: PayeeGroup[];
  ledgerPages: number;
  payeePages: number;
}

export interface LoadTotals {
  range: ObjectIdRange;
  byYear: Map<number, Sum>;
}

export interface LvFiles {
  years: YearFiles[];
  loads: LoadTotals[];
  extent: { lines: number; first: number; last: number };
  /** OBJECTIDs of rows dated December 10, 2026 or later around LATEST_LOAD.first. */
  boundaryIds: number[];
  item: {
    id?: string;
    title: string;
    modified: number;
    licenseInfo: string | null;
    accessInformation: string | null;
  };
  layer: { name: string; editingInfo?: { dataLastEditDate?: number } };
}

const sumOf = (r: Row): Sum => ({ lines: Number(r["lines"]), cents: statCents(r["total"]) });

/** Read every page of a grouped query; a page shorter than the maximum is the last. */
async function pages<T>(
  opts: CacheOptions,
  abs: (rel: string) => string,
  fy: number,
  kind: "ledger" | "payees",
  read: (r: Row) => T,
): Promise<{ groups: T[]; pages: number }> {
  const groups: T[] = [];
  for (let page = 1; ; page++) {
    const url = kind === "ledger" ? ledgerPageUrl(fy, page) : payeePageUrl(fy, page);
    const path = pagePath(fy, kind, page);
    await cacheFile(opts, url, path, `Las Vegas checkbook FY${fy} ${kind} page ${page}`);
    const { rows, exceeded } = readStats(abs(path));
    groups.push(...rows.map(read));
    if (rows.length < LV.maxRecordCount && !exceeded) return { groups, pages: page };
    if (page > 200) throw new Error(`FY${fy} ${kind}: more than 200 pages`);
  }
}

async function fetchYear(options: CacheOptions, fy: number): Promise<YearFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const totalPath = `${yearDir(fy)}total.json`;
  await cacheFile(opts, totalUrl(fy), totalPath, `Las Vegas checkbook FY${fy} total`);
  const t = readStats(abs(totalPath)).rows;
  if (t.length !== 1) throw new Error(`${totalPath}: expected one row`);
  const monthsPath = `${yearDir(fy)}months.json`;
  await cacheFile(opts, monthsUrl(fy), monthsPath, `Las Vegas checkbook FY${fy} by fiscal month`);
  const m = readStats(abs(monthsPath));
  if (m.exceeded || m.rows.length > 12) throw new Error(`${monthsPath}: more than 12 periods`);
  const ledger = await pages(opts, abs, fy, "ledger", (r) => ({
    department: text(r["DEPARTMENT"]),
    activity: text(r["EXPENDITURE_ACTIVITY_TYPE"]),
    fund: text(r["FUND_TYPE"]),
    ...sumOf(r),
  }));
  const payees = await pages(opts, abs, fy, "payees", (r) => ({
    vendor: text(r["VENDOR"]),
    ...sumOf(r),
  }));
  return {
    fiscalYear: fy,
    table: sumOf(t[0]!),
    months: m.rows.map((r) => ({ period: Number(r["FISCAL_MONTH"]), ...sumOf(r) })),
    ledger: ledger.groups,
    payees: payees.groups,
    ledgerPages: ledger.pages,
    payeePages: payees.pages,
  };
}

export async function fetchLv(options: CacheOptions): Promise<LvFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const itemPath = `${LV.rawDir}/item-metadata.json`;
  const layerPath = `${LV.rawDir}/layer-info.json`;
  const extentPath = `${LV.rawDir}/table-extent.json`;
  const boundaryPath = `${LV.rawDir}/load-boundary.json`;
  await cacheFile(opts, itemMetadataUrl, itemPath, "Las Vegas Open Checkbook item metadata");
  await cacheFile(opts, layerInfoUrl, layerPath, "Las Vegas checkbook table description");
  await cacheFile(opts, extentUrl, extentPath, "Las Vegas checkbook table rows and OBJECTIDs");
  await cacheFile(opts, boundaryUrl, boundaryPath, "Las Vegas checkbook copy boundary");
  const item = JSON.parse(readFileSync(abs(itemPath), "utf8")) as LvFiles["item"];
  if (item.id !== LV.item) throw new Error(`${itemPath}: not item ${LV.item}`);
  const layer = JSON.parse(readFileSync(abs(layerPath), "utf8")) as LvFiles["layer"];
  const e = readStats(abs(extentPath)).rows;
  if (e.length !== 1) throw new Error(`${extentPath}: expected one row`);
  const extent = {
    lines: Number(e[0]!["lines"]),
    first: Number(e[0]!["first"]),
    last: Number(e[0]!["last"]),
  };
  const boundary = JSON.parse(readFileSync(abs(boundaryPath), "utf8")) as { objectIds?: number[] };
  if (!Array.isArray(boundary.objectIds)) throw new Error(`${boundaryPath}: query failed`);
  const loads: LoadTotals[] = [];
  for (const range of [LATEST_LOAD, ...PREVIOUS_LOADS]) {
    const path = loadPath(range);
    await cacheFile(
      opts,
      loadUrl(range),
      path,
      `Las Vegas checkbook copy ${range.first}-${range.last} by year`,
    );
    loads.push({
      range,
      byYear: new Map(readStats(abs(path)).rows.map((r) => [Number(r["FISCAL_YEAR"]), sumOf(r)])),
    });
  }
  const years: YearFiles[] = [];
  for (let fy = LV.firstYear; fy <= LV.lastYear; fy++) {
    years.push(await fetchYear(options, fy));
    options.log?.(`FY${fy}: cached`);
  }
  await cacheFile(opts, LV_ACFR.url, LV_ACFR.path, "Las Vegas FY2025 ACFR");
  return {
    years,
    loads,
    extent,
    boundaryIds: [...boundary.objectIds].sort((a, b) => a - b),
    item,
    layer,
  };
}
