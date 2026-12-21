// Boston's downloads. Each fiscal year's CSV is streamed to data/raw/checkbooks/2507000/ through
// cacheFile (sha256 in the manifest), and the portal's own total for the year comes from a separate
// query of the same resource in the CKAN datastore (datastore_search_sql), cached as JSON. The FY2025
// ACFR (for the audited totals) is cached the same way. Everything is read back from the cache, so
// --offline reproduces a run.
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { csvRecords } from "../lib/csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import { BOS, BOS_ACFR, BOS_RESOURCES, type BosResource, resourceUrl } from "./config.ts";
import { z } from "zod";
import { readCkanRecords } from "../../lib/ckan.ts";
import { parseCents } from "../../lib/money.ts";
import { capture, must } from "../../../shared/must.ts";

/** One distribution line of a voucher, with the three header styles mapped to one. */
export interface BosLine {
  /** Date entered, "YYYY-MM-DD". */
  entered: string;
  vendor: string;
  account: string;
  accountDescr: string;
  deptName: string;
  cents: number;
  /** The amount was published in scientific notation (see bosAmount). */
  scientific: boolean;
  halfStepCents: number;
}

/** Header key: lowercase letters and digits only ("Month(Number)" and "month_number" agree). */
export const headerKey = (h: string): string =>
  h
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/^c6digit/, "6digit");

/** Text chunks of a file in the given encoding; a UTF-8 file with a bad byte throws. */
async function* decoded(path: string, encoding: BosResource["encoding"]): AsyncGenerator<string> {
  const decoder = new TextDecoder(encoding, { fatal: encoding === "utf-8" });
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 20 }))
    yield decoder.decode(chunk as Buffer, { stream: true });
  const rest = decoder.decode();
  if (rest !== "") yield rest;
}

/**
 * Whole cents of a Monetary Amount. FY2012-FY2020 files write amounts of $10 million or more as
 * spreadsheets show them, in scientific notation with three significant digits ("1.53E+07"); such
 * a value is read exactly as written ($15,300,000), and `halfStepCents` is the most the true amount
 * can differ from it (half of the last digit's place: $50,000 for "1.53E+07").
 */
export function bosAmount(text: string): {
  cents: number;
  scientific: boolean;
  halfStepCents: number;
} {
  const t = text.trim();
  const m = /^(-)?(\d)(?:\.(\d+))?E\+(\d+)$/i.exec(t);
  if (!m) return { cents: parseCents(t), scientific: false, halfStepCents: 0 };
  const digits = `${m[2]}${m[3] ?? ""}`;
  const places = Number(m[4]) - (m[3] ?? "").length; // power of ten of the last digit
  if (places < 0)
    throw new Error(`Amount with digits below a dollar in scientific notation: "${text}"`);
  const cents = Number(digits) * 10 ** places * 100;
  if (!Number.isSafeInteger(cents)) throw new Error(`Amount out of range: "${text}"`);
  return {
    cents: m[1] ? -cents : cents,
    scientific: true,
    halfStepCents: (10 ** places * 100) / 2,
  };
}

/** "7/2/2024" → "2024-07-02". */
export function enteredDate(text: string): string {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) throw new Error(`Entered date not M/D/YYYY: "${text}"`);
  return `${m[3]}-${capture(m, 1).padStart(2, "0")}-${capture(m, 2).padStart(2, "0")}`;
}

/** Every line of a cached year file, streamed one record at a time. */
export async function* bosLines(path: string, resource: BosResource): AsyncGenerator<BosLine> {
  let keys: Map<string, string> | null = null;
  const field = (r: Record<string, string>, key: string): string => {
    const header = must(keys, "keys").get(key);
    if (header === undefined) throw new Error(`${path}: no ${key} column`);
    return r[header] ?? "";
  };
  for await (const r of csvRecords(decoded(path, resource.encoding))) {
    keys ??= new Map(Object.keys(r).map((h) => [headerKey(h), h]));
    yield {
      entered: enteredDate(field(r, "entered")),
      vendor: field(r, "vendorname"),
      account: field(r, "account").trim(),
      accountDescr: field(r, "accountdescr").trim(),
      deptName: field(r, "deptname").trim(),
      ...bosAmount(field(r, "monetaryamount")),
    };
  }
}

const COLUMNS: Record<BosResource["columns"], { year: string; amount: string }> = {
  snake: { year: "fiscal_year", amount: "monetary_amount" },
  title: { year: "Fiscal_Year", amount: "Monetary_Amount" },
  label: { year: "Fiscal Year", amount: "Monetary Amount" },
};

/** The datastore query that totals a resource on the portal: the independent total. */
export function totalSql(fy: number): string {
  const r = BOS_RESOURCES[fy];
  if (!r) throw new Error(`No resource for FY${fy}`);
  const c = COLUMNS[r.columns];
  // A table holding the file twice is grouped by copy, so each copy's total can be compared.
  const copy = r.datastore === "twice" ? `(_id <= ${r.lines}) AS first_copy, ` : "";
  const group = r.datastore === "twice" ? `"${c.year}", first_copy` : `"${c.year}"`;
  return `SELECT "${c.year}" AS fiscal_year, ${copy}count(*) AS lines, sum("${c.amount}"::numeric) AS total FROM "${r.id}" GROUP BY ${group} ORDER BY ${group}`;
}

export const totalUrl = (fy: number) =>
  `https://${BOS.domain}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(totalSql(fy))}`;

export interface PortalTotalRow {
  /** The Fiscal Year column's value. */
  fiscalYear: number;
  /** For a table holding the file twice: which copy (true for _id 1..n). */
  firstCopy?: boolean;
  lines: number;
  cents: number;
}

export interface BosYearFiles {
  fiscalYear: number;
  resource: BosResource;
  csvPath: string;
  csvUrl: string;
  portalTotal: PortalTotalRow[];
  totalUrl: string;
}

export async function fetchBosYear(options: FetchContext, fy: number): Promise<BosYearFiles> {
  const r = BOS_RESOURCES[fy];
  if (!r) throw new Error(`No resource for FY${fy}`);
  const csvRel = `${BOS.rawDir}/fy${fy}/${r.file}`;
  await cacheFile(options, resourceUrl(fy), csvRel, `Boston Checkbook Explorer FY${fy} CSV`);
  const totalRel = `${BOS.rawDir}/fy${fy}/datastore-total.json`;
  await cacheFile(
    options,
    totalUrl(fy),
    totalRel,
    `Boston Checkbook Explorer FY${fy} portal total`,
  );
  const records = readCkanRecords(
    join(options.repoRoot, totalRel),
    z.object({
      fiscal_year: z.string(),
      first_copy: z.boolean().optional(),
      lines: z.union([z.number(), z.string()]),
      total: z.string(),
    }),
  );
  return {
    fiscalYear: fy,
    resource: r,
    csvPath: join(options.repoRoot, csvRel),
    csvUrl: resourceUrl(fy),
    portalTotal: records.map((x) => ({
      fiscalYear: Number.parseInt(x.fiscal_year, 10),
      ...(x.first_copy === undefined ? {} : { firstCopy: x.first_copy }),
      lines: Number(x.lines),
      cents: parseCents(x.total),
    })),
    totalUrl: totalUrl(fy),
  };
}

export const acfrRelPath = () => `${BOS.rawDir}/acfr/${BOS_ACFR.file}`;

/** Cache the FY2025 ACFR (its statistical section holds ten years of governmental-fund totals). */
export async function fetchAcfr(options: FetchContext): Promise<string> {
  await cacheFile(options, BOS_ACFR.url, acfrRelPath(), "City of Boston FY2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}
