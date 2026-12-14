// The District's downloads, all cached under data/raw/checkbooks/11/ through cacheFile (sha256 in
// the manifest), so --offline reproduces a run. Every request goes to the "PASS Payments" table on
// maps2.dcgis.dc.gov (statistics queries, summed on the server), ArcGIS Online (the item's
// metadata) or cfo.dc.gov (the ACFR), at least DC.minIntervalMs apart.
//
// Per fiscal year, under data/raw/checkbooks/11/fy<year>/:
// - total.json: the table's own count and sums for the year (the independent total);
// - months.json: count and sum by PAYMENTDATE;
// - payees-NNN.json: count and sum by SUPPLIERNAME, AGENCYCODE, AGENCY_NAME, TRANSACTION_CODE and
//   PAYMENTTYPE, in keyset pages ordered by those fields. The service ignores resultOffset on
//   statistics queries, so each page after the first asks for SUPPLIERNAME at or after the last
//   name of the page before, and the rows of that last name are taken from the next page.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { DC, DC_ACFR, itemMetadataUrl, layerInfoUrl } from "./config.ts";

let lastRequest = 0;

/** fetch, spaced DC.minIntervalMs apart (cacheFile's retries go through it too). */
const pacedFetch: typeof fetch = async (input, init) => {
  const wait = lastRequest + DC.minIntervalMs - Date.now();
  if (lastRequest > 0 && wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastRequest = Date.now();
  return fetch(input, init);
};

const STATS = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: "PAYMENTAMOUNT", outStatisticFieldName: "total" },
]);

const TOTAL_STATS = JSON.stringify([
  { statisticType: "count", onStatisticField: "OBJECTID", outStatisticFieldName: "lines" },
  { statisticType: "sum", onStatisticField: "PAYMENTAMOUNT", outStatisticFieldName: "total" },
  { statisticType: "sum", onStatisticField: "VOUCHERAMOUNT", outStatisticFieldName: "vouchers" },
]);

export const PAYEE_FIELDS = [
  "SUPPLIERNAME",
  "AGENCYCODE",
  "AGENCY_NAME",
  "TRANSACTION_CODE",
  "PAYMENTTYPE",
] as const;

/** A SQL string literal for the table's where clause. */
export const sqlString = (s: string): string => `'${s.replace(/'/g, "''")}'`;

/** A statistics query of the table. */
export function statsUrl(where: string, stats: string, groupBy: readonly string[] = []): string {
  const group = groupBy.join(",");
  return (
    `${DC.layerUrl}/query?where=${encodeURIComponent(where)}` +
    `&outStatistics=${encodeURIComponent(stats)}` +
    (group ? `&groupByFieldsForStatistics=${group}&orderByFields=${group}` : "") +
    "&f=json"
  );
}

export const yearWhere = (fy: number) => `FISCALYEAR='${fy}'`;
export const totalUrl = (fy: number) => statsUrl(yearWhere(fy), TOTAL_STATS);
export const monthsUrl = (fy: number) => statsUrl(yearWhere(fy), STATS, ["PAYMENTDATE"]);
export const payeePageUrl = (fy: number, after: string | null) =>
  statsUrl(
    after === null ? yearWhere(fy) : `${yearWhere(fy)} AND SUPPLIERNAME >= ${sqlString(after)}`,
    STATS,
    PAYEE_FIELDS,
  );
/** Every year in the table, by transaction code: to check what the table holds after DC.lastYear. */
export const byYearAndCodeUrl = statsUrl("1=1", TOTAL_STATS, ["FISCALYEAR", "TRANSACTION_CODE"]);

export const yearDir = (fy: number) => `${DC.rawDir}/fy${fy}/`;
const pagePath = (fy: number, page: number) =>
  `${yearDir(fy)}payees-${String(page).padStart(3, "0")}.json`;

interface StatsAnswer {
  error?: unknown;
  exceededTransferLimit?: boolean;
  features?: { attributes: Record<string, string | number | null> }[];
}

/** The rows of a cached statistics answer, with field names as the table spells them. */
export function readStats(path: string): {
  rows: Record<string, string | number | null>[];
  exceeded: boolean;
} {
  const json = JSON.parse(readFileSync(path, "utf8")) as StatsAnswer;
  if (json.error || !Array.isArray(json.features)) throw new Error(`${path}: query failed`);
  // The service upper-cases the names of statistic fields.
  const rows = json.features.map(
    (f) =>
      Object.fromEntries(
        Object.entries(f.attributes).map(([k, v]) => [
          (PAYEE_FIELDS as readonly string[]).includes(k) ||
          k === "PAYMENTDATE" ||
          k === "FISCALYEAR"
            ? k
            : k.toLowerCase(),
          v,
        ]),
      ) as Record<string, string | number | null>,
  );
  return { rows, exceeded: json.exceededTransferLimit === true };
}

/** A sum the service computed in floating point, to the cent. */
export const statCents = (v: string | number | null): number =>
  parseCents(Number(v ?? 0).toFixed(2));

export interface PayeeGroup {
  supplier: string;
  agencyCode: string;
  agencyName: string | null;
  transactionCode: string;
  paymentType: string;
  lines: number;
  cents: number;
}

export interface YearFiles {
  fiscalYear: number;
  /** The table's own count and sums for the year. */
  table: { lines: number; cents: number; voucherCents: number };
  /** By payment date (ISO date, UTC). */
  days: { date: string; lines: number; cents: number }[];
  groups: PayeeGroup[];
  pages: number;
  firstPageUrl: string;
}

export interface DcFiles {
  years: YearFiles[];
  byYearAndCode: { fiscalYear: number; code: string; lines: number; cents: number }[];
  item: {
    title: string;
    modified: number;
    licenseInfo: string | null;
    accessInformation: string | null;
  };
  layer: { name: string; description: string };
}

async function fetchYear(options: CacheOptions, fy: number): Promise<YearFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const totalPath = `${yearDir(fy)}total.json`;
  await cacheFile(opts, totalUrl(fy), totalPath, `DC PASS payments FY${fy} table total`);
  const t = readStats(abs(totalPath)).rows;
  if (t.length !== 1) throw new Error(`${totalPath}: expected one row`);
  const table = {
    lines: Number(t[0]!["lines"]),
    cents: statCents(t[0]!["total"] ?? null),
    voucherCents: statCents(t[0]!["vouchers"] ?? null),
  };

  const monthsPath = `${yearDir(fy)}months.json`;
  await cacheFile(opts, monthsUrl(fy), monthsPath, `DC PASS payments FY${fy} by payment date`);
  const m = readStats(abs(monthsPath));
  if (m.exceeded || m.rows.length >= DC.maxRecordCount)
    throw new Error(`${monthsPath}: more payment dates than one query returns`);
  const days = m.rows.map((r) => {
    if (typeof r["PAYMENTDATE"] !== "number") throw new Error(`${monthsPath}: a row has no date`);
    return {
      date: new Date(r["PAYMENTDATE"]).toISOString().slice(0, 10),
      lines: Number(r["lines"]),
      cents: statCents(r["total"] ?? null),
    };
  });

  const groups: PayeeGroup[] = [];
  let after: string | null = null;
  let page = 1;
  for (;;) {
    const path = pagePath(fy, page);
    await cacheFile(opts, payeePageUrl(fy, after), path, `DC PASS payments FY${fy} payees ${page}`);
    const { rows, exceeded } = readStats(abs(path));
    const full = exceeded || rows.length >= DC.maxRecordCount;
    const read = (r: Record<string, string | number | null>): PayeeGroup => {
      if (typeof r["SUPPLIERNAME"] !== "string" || typeof r["AGENCYCODE"] !== "string")
        throw new Error(`${path}: a group has no supplier or agency code`);
      return {
        supplier: r["SUPPLIERNAME"],
        agencyCode: r["AGENCYCODE"],
        agencyName: typeof r["AGENCY_NAME"] === "string" ? r["AGENCY_NAME"] : null,
        transactionCode: String(r["TRANSACTION_CODE"] ?? ""),
        paymentType: String(r["PAYMENTTYPE"] ?? ""),
        lines: Number(r["lines"]),
        cents: statCents(r["total"] ?? null),
      };
    };
    if (!full) {
      groups.push(...rows.map(read));
      break;
    }
    const last = rows.at(-1)!["SUPPLIERNAME"];
    if (typeof last !== "string" || rows[0]!["SUPPLIERNAME"] === last)
      throw new Error(`${path}: a full page holds one supplier; keyset paging cannot advance`);
    // The last name's groups may go on past this page: they are read from the next page.
    groups.push(...rows.filter((r) => r["SUPPLIERNAME"] !== last).map(read));
    after = last;
    page += 1;
  }
  return { fiscalYear: fy, table, days, groups, pages: page, firstPageUrl: payeePageUrl(fy, null) };
}

export async function fetchDc(options: CacheOptions): Promise<DcFiles> {
  const opts = { ...options, fetchImpl: pacedFetch };
  const abs = (rel: string) => join(options.repoRoot, rel);
  const itemPath = `${DC.rawDir}/item-metadata.json`;
  const layerPath = `${DC.rawDir}/layer-info.json`;
  const codesPath = `${DC.rawDir}/table-by-year-and-code.json`;
  await cacheFile(opts, itemMetadataUrl, itemPath, "DC Payments from PASS item metadata");
  await cacheFile(opts, layerInfoUrl, layerPath, "DC PASS Payments table description");
  await cacheFile(opts, byYearAndCodeUrl, codesPath, "DC PASS payments by year and code");
  const item = JSON.parse(readFileSync(abs(itemPath), "utf8")) as DcFiles["item"] & {
    id?: string;
  };
  if (item.id !== DC.item) throw new Error(`${itemPath}: not item ${DC.item}`);
  const layer = JSON.parse(readFileSync(abs(layerPath), "utf8")) as DcFiles["layer"];
  const byYearAndCode = readStats(abs(codesPath)).rows.map((r) => ({
    fiscalYear: Number(r["FISCALYEAR"]),
    code: String(r["transaction_code"] ?? r["TRANSACTION_CODE"] ?? ""),
    lines: Number(r["lines"]),
    cents: statCents(r["total"] ?? null),
  }));
  const years: YearFiles[] = [];
  for (let fy = DC.firstYear; fy <= DC.lastYear; fy++) {
    years.push(await fetchYear(options, fy));
    options.log?.(`FY${fy}: cached`);
  }
  await cacheFile(opts, DC_ACFR.url, DC_ACFR.path, "DC FY2025 ACFR, Financial Trends section");
  return { years, byYearAndCode, item, layer };
}
