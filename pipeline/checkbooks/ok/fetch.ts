// Oklahoma's files: each fiscal year's CKAN dataset on data.ok.gov holds four quarterly CSV files of
// vendor payments. `cacheFile` streams each to data/raw/checkbooks/40/fy<year>/ with its sha256
// (the download URL redirects to a signed S3 link, which fetch follows; the manifest records the
// stable data.ok.gov URL). The portal also loads every file into its CKAN DataStore; one
// datastore_search_sql query per file sums it on the server, the independent total for each year.
import { createReadStream, readFileSync } from "node:fs";
import { join } from "node:path";
import { csvFileRecords, csvRows } from "../lib/csv-stream.ts";
import { cacheFile, type FetchContext } from "../../lib/fetch/index.ts";
import {
  OK,
  OK_LEDGER,
  resourceUrl,
  type OkLayout,
  type OkResource,
  type OkYearSource,
} from "./config.ts";
import { z } from "zod";
import { parseJson, readJson } from "../../../shared/read-json.ts";
import { parseCents } from "../../lib/money.ts";

export const filePath = (y: OkYearSource, r: OkResource) =>
  `${OK.rawDir}/fy${y.fiscalYear}/${r.file}`;

/** The DataStore query that counts and sums one file's lines on the server. */
export function datastoreSql(resourceId: string): string {
  return `SELECT count(*) AS lines, sum("PYMNT_AMT"::numeric) AS amount FROM "${resourceId}"`;
}
export const datastoreUrl = (resourceId: string) =>
  `${OK.portal}/api/3/action/datastore_search_sql?sql=${encodeURIComponent(datastoreSql(resourceId))}`;
export const datastorePath = (y: OkYearSource, r: OkResource) =>
  `${OK.rawDir}/fy${y.fiscalYear}/datastore-q${r.quarter}.json`;

export async function cacheOkYear(options: FetchContext, y: OkYearSource): Promise<void> {
  for (const r of y.resources) {
    await cacheFile(
      options,
      resourceUrl(y, r),
      filePath(y, r),
      `Vendor payments FY${y.fiscalYear} Q${r.quarter} (${r.file})`,
    );
    await cacheFile(
      options,
      datastoreUrl(r.id),
      datastorePath(y, r),
      `DataStore count and sum, FY${y.fiscalYear} Q${r.quarter}`,
    );
  }
}

/** One payment line, in the fields both layouts share. */
export interface OkRow {
  agencyCode: string;
  agency: string;
  vendor: string;
  /** "YYYY-MM-DD" of PYMNT_DT; "" when the line has none (journal and cancellation lines). */
  paymentDate: string;
  /** "YYYY-MM" from CALENDAR_YEAR/CALENDAR_MONTH (new layout) or OCP_MONTH with the payment
   *  year (old layout): the month the state files the line under. */
  month: string;
  transactionType: string;
  account: string;
  accountName: string;
  fund: string;
  fundName: string;
  cents: number;
}

const MONTHS: Record<string, string> = {
  JAN: "01",
  FEB: "02",
  MAR: "03",
  APR: "04",
  MAY: "05",
  JUN: "06",
  JUL: "07",
  AUG: "08",
  SEP: "09",
  OCT: "10",
  NOV: "11",
  DEC: "12",
};

/** "10-Jul-2014" or "07/23/2020" (with or without a time) as "YYYY-MM-DD"; "" when empty. */
export function okDate(text: string): string {
  const t = text.trim();
  if (t === "" || t === "0:00") return "";
  let m = /^(\d{2})-([A-Za-z]{3})-(\d{4})$/.exec(t);
  if (m) {
    const mm = MONTHS[m[2]!.toUpperCase()];
    if (!mm) throw new Error(`Unreadable date ${text}`);
    return `${m[3]}-${mm}-${m[1]}`;
  }
  m = /^(\d{2})\/(\d{2})\/(\d{4})(?: \d{1,2}:\d{2})?$/.exec(t);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  throw new Error(`Unreadable date ${text}`);
}

export const OLD_HEADER = [
  "BUSINESS_UNIT",
  "OCP_AGNCY_NAME",
  "NAME1",
  "STATE",
  "POSTAL",
  "TO_CHAR(A.EFFDT,'DD-MON-YYYY')",
  "VOUCHER_ID",
  "VOUCHER_STYLE",
  "DESCR1",
  "VOUCHER_ID_RELATED",
  "TO_CHAR(A.INVOICE_DT,'DD-MON-YYYY')",
  "TRANSACTION_TYPE",
  "TO_CHAR(A.PYMNT_DT,'DD-MON-YYYY')",
  "TO_CHAR(A.CANCEL_DT,'DD-MON-YYYY')",
  "OCP_MONTH",
  "FISCAL_YR_TAS",
  "TO_CHAR(A.OCP_DS_DATE,'DD-MON-YYYY')",
  "DEPTID",
  "DEPTID_DESCR",
  "ACCOUNT",
  "ACCOUNT_DESCR",
  "PYMNT_AMT",
  "CITY",
  "FUND_CODE",
  "FUND_DESCR",
  "CLASS_FLD",
  "CLASS_DESCR",
  "PO_ID",
  "ITEM_DESCRIPTION",
];

/** The newer layout's columns this pipeline reads (the files carry 50 or 51 columns). */
export const NEW_FIELDS = [
  "AGENCYNBR",
  "AGENCYNAME",
  "CALENDAR_YEAR",
  "CALENDAR_MONTH",
  "VENDOR_NAME",
  "TRANSACTION_TYPE",
  "PYMNT_AMT",
  "PYMNT_DT",
  "FUND_CODE",
  "FUNDDESCR",
  "ACCOUNT",
  "ACCTDESCR",
];

function toRow(rec: Record<string, string>, layout: OkLayout): OkRow {
  if (layout === "old") {
    const paymentDate = okDate(rec["TO_CHAR(A.PYMNT_DT,'DD-MON-YYYY')"] ?? "");
    const month = (rec["OCP_MONTH"] ?? "").trim().padStart(2, "0");
    return {
      agencyCode: (rec["BUSINESS_UNIT"] ?? "").trim(),
      agency: (rec["OCP_AGNCY_NAME"] ?? "").trim(),
      vendor: rec["NAME1"] ?? "",
      paymentDate,
      month: `${(rec["FISCAL_YR_TAS"] ?? "").trim()}-${month}`,
      transactionType: (rec["TRANSACTION_TYPE"] ?? "").trim(),
      account: (rec["ACCOUNT"] ?? "").trim(),
      accountName: (rec["ACCOUNT_DESCR"] ?? "").trim(),
      fund: (rec["FUND_CODE"] ?? "").trim(),
      fundName: (rec["FUND_DESCR"] ?? "").trim(),
      cents: parseCents((rec["PYMNT_AMT"] ?? "").trim() || "0"),
    };
  }
  return {
    agencyCode: (rec["AGENCYNBR"] ?? "").trim(),
    agency: (rec["AGENCYNAME"] ?? "").trim(),
    vendor: rec["VENDOR_NAME"] ?? "",
    paymentDate: okDate(rec["PYMNT_DT"] ?? ""),
    month: `${(rec["CALENDAR_YEAR"] ?? "").trim()}-${(rec["CALENDAR_MONTH"] ?? "").trim().padStart(2, "0")}`,
    transactionType: (rec["TRANSACTION_TYPE"] ?? "").trim(),
    account: (rec["ACCOUNT"] ?? "").trim(),
    accountName: (rec["ACCTDESCR"] ?? "").trim(),
    fund: (rec["FUND_CODE"] ?? "").trim(),
    fundName: (rec["FUNDDESCR"] ?? "").trim(),
    cents: parseCents((rec["PYMNT_AMT"] ?? "").trim() || "0"),
  };
}

/** Stream the lines of one cached quarterly file, checking its header against its layout. */
export async function* okRows(
  repoRoot: string,
  y: OkYearSource,
  r: OkResource,
): AsyncGenerator<OkRow> {
  let checked = false;
  for await (const rec of csvFileRecords(join(repoRoot, filePath(y, r)))) {
    if (!checked) {
      const fields = y.layout === "old" ? OLD_HEADER : NEW_FIELDS;
      const missing = fields.filter((f) => !(f in rec));
      if (missing.length > 0)
        throw new Error(`FY${y.fiscalYear} Q${r.quarter}: missing columns ${missing.join(", ")}`);
      checked = true;
    }
    yield toRow(rec, y.layout);
  }
}

export const ledgerPath = (fy: number, file: string) => `${OK.rawDir}/ledger/fy${fy}-${file}`;

export async function cacheLedger(options: FetchContext): Promise<void> {
  for (const f of OK_LEDGER.files)
    await cacheFile(
      options,
      resourceUrl(OK_LEDGER, f),
      ledgerPath(f.fiscalYear, f.file),
      `Expenditure Summary FY${f.fiscalYear} (${f.file})`,
    );
}

/**
 * The Expenditure Summary's total for a fiscal year, in cents, overall and without major class
 * 510000 (personal services: pay, the employer's share of benefits). The three layouts name the
 * columns differently; the amount is the 11th column and the major class the 3rd in all of them.
 */
export async function ledgerTotals(
  repoRoot: string,
  fy: number,
  file: string,
): Promise<{ cents: number; personalServicesCents: number; lines: number }> {
  let cents = 0;
  let personalServicesCents = 0;
  let lines = 0;
  let header = true;
  for await (const row of csvRows(
    createReadStream(join(repoRoot, ledgerPath(fy, file)), { encoding: "utf8" }),
  )) {
    if (header) {
      if (!/^(Amount|SUM\(A\.POSTED_TOTAL_AMT\))$/.test(row[10] ?? ""))
        throw new Error(`Ledger FY${fy}: unexpected header ${row.join(",")}`);
      header = false;
      continue;
    }
    const year = Number(row[8]);
    if (year !== fy) throw new Error(`Ledger FY${fy}: a line for fiscal year ${row[8]}`);
    const c = parseCents(row[10] ?? "");
    cents += c;
    if ((row[2] ?? "").trim() === "510000") personalServicesCents += c;
    lines += 1;
  }
  return { cents, personalServicesCents, lines };
}

/** Fiscal years whose published vendor-payment files hold only part of the year's payments. */
export const packageUrl = (dataset: string) =>
  `${OK.portal}/api/3/action/package_show?id=${encodeURIComponent(dataset)}`;
export const packagePath = (fy: number) => `${OK.rawDir}/incomplete/fy${fy}-package.json`;
export const incompleteDatastorePath = (fy: number, resourceId: string) =>
  `${OK.rawDir}/incomplete/fy${fy}-${resourceId}.json`;

export interface IncompleteYear {
  fiscalYear: number;
  files: number;
  /** Files the DataStore could not sum (not loaded). */
  unread: string[];
  lines: number;
  cents: number;
}

/**
 * Cache a year's package_show reply and each of its files' DataStore count and sum, and add them
 * up: the evidence that the year's published files are incomplete.
 */
export async function incompleteYear(
  options: FetchContext,
  fy: number,
  dataset: string,
): Promise<IncompleteYear> {
  await cacheFile(options, packageUrl(dataset), packagePath(fy), `CKAN package_show ${dataset}`);
  const pkg = readJson(
    join(options.repoRoot, packagePath(fy)),
    z.object({
      result: z.object({ resources: z.array(z.object({ id: z.string(), name: z.string() })) }),
    }),
  );
  const out: IncompleteYear = { fiscalYear: fy, files: 0, unread: [], lines: 0, cents: 0 };
  for (const r of [...pkg.result.resources].sort((a, b) => a.name.localeCompare(b.name))) {
    out.files += 1;
    try {
      await cacheFile(
        options,
        datastoreUrl(r.id),
        incompleteDatastorePath(fy, r.id),
        `DataStore count and sum, ${r.name}`,
      );
    } catch {
      out.unread.push(r.name);
      continue;
    }
    const d = parseDatastore(
      readFileSync(join(options.repoRoot, incompleteDatastorePath(fy, r.id)), "utf8"),
    );
    out.lines += d.lines;
    out.cents += d.cents;
  }
  return out;
}

/** The DataStore's line count and sum for one file, from its cached response. */
export function parseDatastore(json: string): { lines: number; cents: number } {
  const body = parseJson(
    json,
    z.object({
      success: z.boolean(),
      result: z
        .object({
          records: z
            .array(
              z.object({ lines: z.union([z.number(), z.string()]), amount: z.string().nullable() }),
            )
            .optional(),
        })
        .optional(),
    }),
    "DataStore reply",
  );
  const rec = body.result?.records?.[0];
  if (!body.success || !rec || rec.amount === null) throw new Error("Unexpected DataStore reply");
  return { lines: Number(rec.lines), cents: parseCents(String(rec.amount)) };
}
