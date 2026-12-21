// Houston's downloads. Each fiscal year's CSV is streamed to data/raw/checkbooks/4835000/ through
// cacheFile (sha256 in the manifest; the portal answers the download URL with a redirect to its file
// store, which fetch follows), and the portal's own total for the year comes from a separate query
// of the same resource in the CKAN datastore (datastore_search_sql), cached as JSON. The FY2025 ACFR
// (for the audited totals) is cached the same way. Everything is read back from the cache, so
// --offline reproduces a run.
import { join } from "node:path";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { HOU, HOU_ACFR, HOU_RESOURCES, csvFileName, resourceUrl } from "./config.ts";
import { z } from "zod";
import { readCkanRecords } from "../../lib/ckan.ts";
import { parseCents } from "../../lib/money.ts";
import { must } from "../../../shared/must.ts";

/** One line of a payment document, with the fields the pipeline uses. */
export interface HouLine {
  document: string;
  deptId: string;
  deptName: string;
  gl: string;
  glName: string;
  vendor: string;
  invoice: string;
  /** Fiscal Year column. */
  fiscalYear: number;
  /** Clearing Date, "YYYY-MM-DD". */
  cleared: string;
  cents: number;
}

/** "07/02/2024" → "2024-07-02". */
export function clearingDate(text: string): string {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) throw new Error(`Clearing Date not MM/DD/YYYY: "${text}"`);
  return `${m[3]}-${m[1]}-${m[2]}`;
}

const HEADER = [
  "Payment Document Number",
  "Fund ID",
  "Fund Name",
  "Department ID",
  "Department Name",
  "WBS ID",
  "WBS Description",
  "GL Account Number",
  "GL Account Description",
  "Vendor Name",
  "Vendor Invoice",
  "Fiscal Year",
  "Clearing Date",
  "Amount",
  "Type of procurement",
  "Purchase Order Number",
  "Purchase Order Item",
  "Contract Number",
];

/** Every line of a cached year file, streamed one record at a time. */
export async function* houLines(path: string): AsyncGenerator<HouLine> {
  let checked = false;
  for await (const r of csvFileRecords(path)) {
    if (!checked) {
      const header = Object.keys(r);
      if (header.join("|") !== HEADER.join("|"))
        throw new Error(`${path}: unexpected header ${header.join(", ")}`);
      checked = true;
    }
    const amount = must(r.Amount, "r.Amount").trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(amount)) throw new Error(`${path}: amount "${amount}"`);
    yield {
      document: must(r["Payment Document Number"], 'r["Payment Document Number"]').trim(),
      deptId: must(r["Department ID"], 'r["Department ID"]').trim(),
      deptName: must(r["Department Name"], 'r["Department Name"]').trim(),
      gl: must(r["GL Account Number"], 'r["GL Account Number"]').trim(),
      glName: must(r["GL Account Description"], 'r["GL Account Description"]').trim(),
      vendor: must(r["Vendor Name"], 'r["Vendor Name"]'),
      invoice: must(r["Vendor Invoice"], 'r["Vendor Invoice"]').trim(),
      fiscalYear: Number.parseInt(must(r["Fiscal Year"], 'r["Fiscal Year"]'), 10),
      cleared: clearingDate(must(r["Clearing Date"], 'r["Clearing Date"]')),
      cents: parseCents(amount),
    };
  }
}

/** The datastore query that totals a resource on the portal: the independent total. */
export function totalSql(fy: number): string {
  const id = HOU_RESOURCES[fy];
  if (!id) throw new Error(`No resource for FY${fy}`);
  return `SELECT "Fiscal Year" AS fiscal_year, count(*) AS lines, sum("Amount"::numeric) AS total FROM "${id}" GROUP BY "Fiscal Year" ORDER BY "Fiscal Year"`;
}

export const totalUrl = (fy: number) =>
  `https://${HOU.domain}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(totalSql(fy))}`;

export interface PortalTotal {
  fiscalYear: number;
  lines: number;
  cents: number;
}

export interface HouYearFiles {
  fiscalYear: number;
  resourceId: string;
  csvPath: string;
  csvUrl: string;
  portalTotal: PortalTotal[];
  totalUrl: string;
}

export const yearDir = (fy: number) => `${HOU.rawDir}/fy${fy}/`;

export async function fetchHouYear(options: FetchContext, fy: number): Promise<HouYearFiles> {
  const id = HOU_RESOURCES[fy];
  if (!id) throw new Error(`No resource for FY${fy}`);
  const csvRel = `${yearDir(fy)}${csvFileName(fy)}`;
  await cacheFile(options, resourceUrl(fy), csvRel, `Houston Checkbook ${fy} CSV`);
  const totalRel = `${yearDir(fy)}datastore-total.json`;
  await cacheFile(options, totalUrl(fy), totalRel, `Houston Checkbook ${fy} portal total`);
  const records = readCkanRecords(
    join(options.repoRoot, totalRel),
    z.object({
      fiscal_year: z.union([z.string(), z.number()]),
      lines: z.union([z.number(), z.string()]),
      total: z.string(),
    }),
  );
  return {
    fiscalYear: fy,
    resourceId: id,
    csvPath: join(options.repoRoot, csvRel),
    csvUrl: resourceUrl(fy),
    portalTotal: records.map((x) => ({
      fiscalYear: Number(x.fiscal_year),
      lines: Number(x.lines),
      cents: parseCents(x.total),
    })),
    totalUrl: totalUrl(fy),
  };
}

export const acfrRelPath = () => `${HOU.rawDir}/acfr/${HOU_ACFR.file}`;

/** Cache the FY2025 ACFR (its statistical section holds ten years of governmental-fund totals). */
export async function fetchAcfr(options: FetchContext): Promise<string> {
  await cacheFile(options, HOU_ACFR.url, acfrRelPath(), "City of Houston FY2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}
