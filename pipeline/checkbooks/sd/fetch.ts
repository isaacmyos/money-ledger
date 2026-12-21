// South Dakota: cache BFM's checkbook-level detail file for a fiscal year and sum it, streaming one
// record at a time. Every file goes through cacheFile, so `--offline` rebuilds from
// data/raw/checkbooks/46/ with verified sha256s.
import { join } from "node:path";
import { csvFileRecords } from "../lib/csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import {
  SD,
  SD_DETAIL_FILES,
  SD_FIELDS,
  SD_HEADER,
  SD_OPEN_CHECKBOOK,
  sdFileUrl,
  sdYearDir,
} from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { parseCents } from "../../lib/money.ts";
import { must } from "../../../shared/must.ts";

export interface SdYearData {
  fiscalYear: number;
  /** Sum of `amt` over every row, in cents. */
  totalCents: number;
  /** Rows: invoices paid, one per paying agency. */
  rows: number;
  /** Distinct vouchers. */
  vouchers: number;
  negative: { rows: number; cents: number };
  /** By agency code. */
  agencies: Map<string, { cents: number; rows: number }>;
  /** By payee name as recorded. */
  vendors: Map<string, number>;
  /** Agency and payee, joined by "\u0000": who each agency paid, for the payee ledger. */
  pairs: Map<string, number>;
  /** By calendar month of the payment date, "YYYY-MM". */
  months: Map<string, number>;
  /** Earliest and latest payment and invoice dates (YYYYMMDD). */
  paymentDates: { first: string; last: string };
  firstDocumentDate: string;
  file: { url: string; path: string };
}

/** "20240701" (YYYYMMDD) → the July-June fiscal year it falls in. */
export function sdFiscalYearOfDate(text: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(text.trim());
  if (!m) throw new Error(`Not a payment date: "${text}"`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`Not a payment date: "${text}"`);
  return month >= SD.fiscalYearStartMonth ? year + 1 : year;
}

export async function fetchSdYear(options: FetchContext, fy: number): Promise<SdYearData> {
  const name = SD_DETAIL_FILES[fy];
  if (!name) throw new Error(`No BFM checkbook detail file listed for FY${fy}`);
  const url = sdFileUrl(name);
  const path = `${sdYearDir(fy)}/${name}`;
  await cacheFile(options, url, path, `BFM checkbook detail FY${fy} (${name})`);

  const data: SdYearData = {
    fiscalYear: fy,
    totalCents: 0,
    rows: 0,
    vouchers: 0,
    negative: { rows: 0, cents: 0 },
    agencies: new Map(),
    vendors: new Map(),
    pairs: new Map(),
    months: new Map(),
    paymentDates: { first: "99999999", last: "00000000" },
    firstDocumentDate: "99999999",
    file: { url, path },
  };
  const vouchers = new Set<string>();
  let headerChecked = false;
  for await (const r of csvFileRecords(join(options.repoRoot, path))) {
    if (!headerChecked) {
      const keys = Object.keys(r);
      if (keys.join(",") !== SD_HEADER.join(","))
        throw new Error(`${path}: unexpected columns ${keys.join(",")}`);
      headerChecked = true;
    }
    const cents = parseCents(must(r[SD_FIELDS.amount], `r[${SD_FIELDS.amount}]`));
    const agency = must(r[SD_FIELDS.agency], `r[${SD_FIELDS.agency}]`).trim();
    const paid = must(r[SD_FIELDS.paymentDate], `r[${SD_FIELDS.paymentDate}]`).trim();
    if (sdFiscalYearOfDate(paid) !== fy)
      throw new Error(`${path}: payment date ${paid} is outside FY${fy}; update SD_DETAIL_FILES`);
    data.totalCents += cents;
    data.rows += 1;
    if (cents < 0) {
      data.negative.rows += 1;
      data.negative.cents += cents;
    }
    vouchers.add(must(r[SD_FIELDS.voucher], `r[${SD_FIELDS.voucher}]`));
    const a = data.agencies.get(agency) ?? { cents: 0, rows: 0 };
    a.cents += cents;
    a.rows += 1;
    data.agencies.set(agency, a);
    const vendor = must(r[SD_FIELDS.vendorName], `r[${SD_FIELDS.vendorName}]`);
    data.vendors.set(vendor, (data.vendors.get(vendor) ?? 0) + cents);
    const pair = `${agency}\u0000${vendor}`;
    data.pairs.set(pair, (data.pairs.get(pair) ?? 0) + cents);
    const month = `${paid.slice(0, 4)}-${paid.slice(4, 6)}`;
    data.months.set(month, (data.months.get(month) ?? 0) + cents);
    if (paid < data.paymentDates.first) data.paymentDates.first = paid;
    if (paid > data.paymentDates.last) data.paymentDates.last = paid;
    const doc = must(r[SD_FIELDS.documentDate], `r[${SD_FIELDS.documentDate}]`).trim();
    if (doc < data.firstDocumentDate) data.firstDocumentDate = doc;
  }
  data.vouchers = vouchers.size;
  return data;
}

/** The Open Checkbook app's own total for a fiscal year, cached; amounts in cents. */
export async function fetchOpenCheckbookTotal(
  options: FetchContext,
  fy: number,
): Promise<{ cents: number; count: number; url: string }> {
  const url = SD_OPEN_CHECKBOOK.totalsUrl(fy);
  const path = SD_OPEN_CHECKBOOK.path(fy);
  await cacheFile(options, url, path, `Open Checkbook totals FY${fy}`);
  const body = readJson(
    join(options.repoRoot, path),
    z.object({ total: z.number(), count: z.string() }),
  );
  if (body.total <= 0) throw new Error(`${path}: no total for FY${fy}`);
  return { cents: parseCents(body.total.toFixed(2)), count: Number(body.count), url };
}
