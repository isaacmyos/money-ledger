// Anchorage downloads, all cached under data/raw/checkbooks/0203000/ through cacheFile (sha256 in
// the manifest), so --offline reproduces a run. Every request goes to the Open Checkbook's
// expenditure table on services2.arcgis.com (statistics queries, summed on the server) or to ArcGIS
// Online (the service item's metadata), at least ANC.minIntervalMs apart. No row of the table is
// downloaded: only sums. Cached:
// - item-metadata.json, layer-info.json: the service item and the table's description;
// - years.json: count and sum by Fiscal_Year, Duplicate and SourceFile over the whole table (the
//   copies check and the independent yearly totals);
// - scope/gl.json: count and sum by Fiscal_Year and G_L_Account (Duplicate = 'No'), every year the
//   table holds, for the scope checks;
// - scope/vendor-funds.json: the same by Fiscal_Year and Fund, for rows with a vendor name;
// - fy<year>/total.json: the year's own count and sum (Duplicate = 'No'), with no grouping;
// - fy<year>/months.json: count and sum by Month_Fiscal_Period;
// - fy<year>/ledger-NNN.json: count and sum by Business_Area, Fund and G_L_Account, in pages of
//   ANC.maxRecordCount groups (resultOffset);
// - fy<year>/payees-NNN.json: count and sum by Vendor_Name, in pages the same way.
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { ANC, itemMetadataUrl, layerInfoUrl } from "./config.ts";
import { z } from "zod";
import {
  arcgisItemSummary,
  arcgisLayerSummary,
  arcgisStatsAnswer,
  readArcgis,
} from "../../lib/arcgis.ts";
import { readJson } from "../../lib/read-json.ts";

let lastRequest = 0;

/** fetch, spaced ANC.minIntervalMs apart (cacheFile's retries go through it too). */
const pacedFetch: typeof fetch = async (input, init) => {
  const wait = lastRequest + ANC.minIntervalMs - Date.now();
  if (lastRequest > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  return fetch(input, init);
};

const STATS = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: "Amount", outStatisticFieldName: "total" },
]);

export const LEDGER_FIELDS = ["Business_Area", "Fund", "G_L_Account"] as const;
export const PAYEE_FIELDS = ["Vendor_Name"] as const;
const GROUP_FIELDS = new Set<string>([
  ...LEDGER_FIELDS,
  ...PAYEE_FIELDS,
  "Fiscal_Year",
  "Month_Fiscal_Period",
  "Duplicate",
  "SourceFile",
]);

export const NOT_DUPLICATE = "Duplicate='No'";
export const yearWhere = (fy: number) => `${NOT_DUPLICATE} AND Fiscal_Year='${fy}'`;
export const VENDOR_NAMED = "Vendor_Name IS NOT NULL AND Vendor_Name<>''";

/** A statistics query of the table. */
export function statsUrl(
  where: string,
  groupBy: readonly string[] = [],
  offset: number | null = null,
): string {
  const group = groupBy.join(",");
  return (
    `${ANC.layerUrl}/query?where=${encodeURIComponent(where)}` +
    `&outStatistics=${encodeURIComponent(STATS)}` +
    (group ? `&groupByFieldsForStatistics=${group}&orderByFields=${group}` : "") +
    (offset === null ? "" : `&resultOffset=${offset}&resultRecordCount=${ANC.maxRecordCount}`) +
    "&f=json"
  );
}

export const yearsUrl = statsUrl("1=1", ["Fiscal_Year", "Duplicate", "SourceFile"]);
export const scopeGlUrl = (page: number) =>
  statsUrl(NOT_DUPLICATE, ["Fiscal_Year", "G_L_Account"], (page - 1) * ANC.maxRecordCount);
export const scopeVendorFundsUrl = (page: number) =>
  statsUrl(
    `${NOT_DUPLICATE} AND ${VENDOR_NAMED}`,
    ["Fiscal_Year", "Fund"],
    (page - 1) * ANC.maxRecordCount,
  );
export const totalUrl = (fy: number) => statsUrl(yearWhere(fy));
export const monthsUrl = (fy: number) => statsUrl(yearWhere(fy), ["Month_Fiscal_Period"]);
export const ledgerPageUrl = (fy: number, page: number) =>
  statsUrl(yearWhere(fy), LEDGER_FIELDS, (page - 1) * ANC.maxRecordCount);
export const payeePageUrl = (fy: number, page: number) =>
  statsUrl(yearWhere(fy), PAYEE_FIELDS, (page - 1) * ANC.maxRecordCount);

export const yearDir = (fy: number) => `${ANC.rawDir}/fy${fy}/`;
export const scopeDir = `${ANC.rawDir}/scope/`;
export const yearsPath = `${ANC.rawDir}/years.json`;
const pagePath = (fy: number, kind: "ledger" | "payees", page: number) =>
  `${yearDir(fy)}${kind}-${String(page).padStart(3, "0")}.json`;

type Row = Record<string, string | number | null>;

/** The rows of a cached statistics answer; statistic fields lower-cased, group fields as named. */
export function readStats(path: string): { rows: Row[]; exceeded: boolean } {
  const json = readArcgis(path, arcgisStatsAnswer);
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
  businessArea: string;
  fund: string;
  account: string;
}

export interface PayeeGroup extends Sum {
  /** The vendor name as published; "" when the row has none (null or empty). */
  vendor: string;
}

export interface YearFiles {
  fiscalYear: number;
  /** The year's own count and sum (no grouping). */
  table: Sum;
  months: (Sum & { period: number })[];
  ledger: LedgerGroup[];
  payees: PayeeGroup[];
  ledgerPages: number;
  payeePages: number;
}

export interface FileTotals extends Sum {
  fiscalYear: number;
  duplicate: string;
  sourceFile: string;
}

export interface ScopeRow extends Sum {
  fiscalYear: number;
  key: string;
}

export interface AncFiles {
  years: YearFiles[];
  /** Count and sum by year, Duplicate flag and source file, over the whole table. */
  files: FileTotals[];
  /** By year and G/L account (Duplicate = 'No'), every year the table holds. */
  scopeGl: ScopeRow[];
  /** By year and fund, rows with a vendor name (Duplicate = 'No'). */
  scopeVendorFunds: ScopeRow[];
  item: z.infer<typeof arcgisItemSummary>;
  layer: z.infer<typeof arcgisLayerSummary>;
}

const sumOf = (r: Row): Sum => ({ lines: Number(r["lines"]), cents: statCents(r["total"]) });

/** Read every page of a grouped query; a page shorter than the maximum is the last. */
async function pages<T>(
  opts: CacheOptions,
  abs: (rel: string) => string,
  urlOf: (page: number) => string,
  pathOf: (page: number) => string,
  label: string,
  read: (r: Row) => T,
): Promise<{ groups: T[]; pages: number }> {
  const groups: T[] = [];
  for (let page = 1; ; page++) {
    const path = pathOf(page);
    await cacheFile(opts, urlOf(page), path, `${label} page ${page}`);
    const { rows, exceeded } = readStats(abs(path));
    groups.push(...rows.map(read));
    if (rows.length < ANC.maxRecordCount && !exceeded) return { groups, pages: page };
    if (page > 100) throw new Error(`${label}: more than 100 pages`);
  }
}

async function fetchYear(options: CacheOptions, fy: number): Promise<YearFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const totalPath = `${yearDir(fy)}total.json`;
  await cacheFile(opts, totalUrl(fy), totalPath, `Anchorage checkbook ${fy} total`);
  const t = readStats(abs(totalPath)).rows;
  if (t.length !== 1) throw new Error(`${totalPath}: expected one row`);
  const monthsPath = `${yearDir(fy)}months.json`;
  await cacheFile(opts, monthsUrl(fy), monthsPath, `Anchorage checkbook ${fy} by fiscal period`);
  const m = readStats(abs(monthsPath));
  if (m.exceeded || m.rows.length > 16) throw new Error(`${monthsPath}: more than 16 periods`);
  const ledger = await pages(
    opts,
    abs,
    (p) => ledgerPageUrl(fy, p),
    (p) => pagePath(fy, "ledger", p),
    `Anchorage checkbook ${fy} ledger`,
    (r) => ({
      businessArea: text(r["Business_Area"]),
      fund: text(r["Fund"]),
      account: text(r["G_L_Account"]),
      ...sumOf(r),
    }),
  );
  const payees = await pages(
    opts,
    abs,
    (p) => payeePageUrl(fy, p),
    (p) => pagePath(fy, "payees", p),
    `Anchorage checkbook ${fy} payees`,
    (r) => ({ vendor: text(r["Vendor_Name"]), ...sumOf(r) }),
  );
  return {
    fiscalYear: fy,
    table: sumOf(t[0]!),
    months: m.rows.map((r) => ({ period: Number(r["Month_Fiscal_Period"]), ...sumOf(r) })),
    ledger: ledger.groups,
    payees: payees.groups,
    ledgerPages: ledger.pages,
    payeePages: payees.pages,
  };
}

export async function fetchAnc(options: CacheOptions): Promise<AncFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const itemPath = `${ANC.rawDir}/item-metadata.json`;
  const layerPath = `${ANC.rawDir}/layer-info.json`;
  await cacheFile(
    opts,
    itemMetadataUrl,
    itemPath,
    "Anchorage Open Checkbook service item metadata",
  );
  await cacheFile(opts, layerInfoUrl, layerPath, "Anchorage Open Checkbook expenditure table");
  await cacheFile(opts, yearsUrl, yearsPath, "Anchorage checkbook by year, flag and source file");
  const item = readJson(abs(itemPath), arcgisItemSummary);
  if (item.id !== ANC.serviceItem) throw new Error(`${itemPath}: not item ${ANC.serviceItem}`);
  const layer = readJson(abs(layerPath), arcgisLayerSummary);
  const y = readStats(abs(yearsPath));
  if (y.exceeded) throw new Error(`${yearsPath}: more groups than one page`);
  const files = y.rows.map((r) => ({
    fiscalYear: Number(r["Fiscal_Year"]),
    duplicate: text(r["Duplicate"]),
    sourceFile: text(r["SourceFile"]),
    ...sumOf(r),
  }));
  const scopeRows = async (
    url: (page: number) => string,
    name: string,
    field: string,
    label: string,
  ) =>
    (
      await pages(
        opts,
        abs,
        url,
        (p) => `${scopeDir}${name}-${String(p).padStart(3, "0")}.json`,
        label,
        (r) => ({ fiscalYear: Number(r["Fiscal_Year"]), key: text(r[field]), ...sumOf(r) }),
      )
    ).groups;
  const scopeGl = await scopeRows(
    scopeGlUrl,
    "gl",
    "G_L_Account",
    "Anchorage checkbook by year and account",
  );
  const scopeVendorFunds = await scopeRows(
    scopeVendorFundsUrl,
    "vendor-funds",
    "Fund",
    "Anchorage checkbook vendor-named rows by year and fund",
  );
  const years: YearFiles[] = [];
  for (let fy = ANC.firstYear; fy <= ANC.lastYear; fy++) {
    years.push(await fetchYear(options, fy));
    options.log?.(`${fy}: cached`);
  }
  return { years, files, scopeGl, scopeVendorFunds, item, layer };
}

export interface GrantPayeeGroup extends LedgerGroup {
  /** "" when the row has none. */
  vendor: string;
}

/** The year's ledger groups by payee as well, for the accounts the run maps to grants. */
export const grantPayeePageUrl = (fy: number, accounts: readonly string[], page: number) =>
  statsUrl(
    `${yearWhere(fy)} AND G_L_Account IN (${accounts.map((a) => `'${a.replace(/'/g, "''")}'`).join(",")})`,
    [...LEDGER_FIELDS, "Vendor_Name"],
    (page - 1) * ANC.maxRecordCount,
  );

/**
 * The grant rows by business area, fund, account and payee (data/checkbooks/grants/), cached apart
 * from the year's checkbook queries so the checkbook's own receipts stay as they were.
 */
export async function fetchGrantPayees(
  options: CacheOptions,
  fy: number,
  accounts: readonly string[],
): Promise<GrantPayeeGroup[]> {
  if (accounts.length === 0) return [];
  const sorted = [...accounts].sort();
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  return (
    await pages(
      opts,
      abs,
      (p) => grantPayeePageUrl(fy, sorted, p),
      (p) => `${ANC.rawDir}/grant-payees/fy${fy}/grant-payees-${String(p).padStart(3, "0")}.json`,
      `Anchorage checkbook ${fy} grant accounts by payee`,
      (r) => ({
        businessArea: text(r["Business_Area"]),
        fund: text(r["Fund"]),
        account: text(r["G_L_Account"]),
        vendor: text(r["Vendor_Name"]),
        ...sumOf(r),
      }),
    )
  ).groups;
}
