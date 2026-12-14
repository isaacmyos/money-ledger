// Los Angeles queries. Each fiscal year of Checkbook L.A. Data (controllerdata.lacity.org
// pggv-e4fn) is summed on the portal by payment system, department, expenditure class, account and
// payee (agencies, categories), by payee, by fiscal month, and by payment system and payment status
// (the portal's own total for the year). The FY2025 ACFR, for the audited governmental-funds
// totals, is cached the same way. Everything is cached under data/raw/checkbooks/0644000/ and
// streamed back, so --offline reproduces a run. The portal's robots.txt allows /resource/ and asks
// for one request a second; every request waits LA.crawlDelayMs first.
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { LA, LA_ACFR } from "./config.ts";

export const yearWhere = (fy: number) => `fiscal_year = ${fy}`;

export function laQueries(
  fy: number,
): Record<"ledger" | "payees" | "monthly" | "total", SoqlQuery> {
  const base = { domain: LA.domain, dataset: LA.dataset, where: yearWhere(fy) };
  return {
    ledger: {
      ...base,
      select: [
        "data_source AS system",
        "department_name AS dept",
        "expenditure_type AS etype",
        "account_name AS account",
        "vendor_name AS payee",
        "sum(dollar_amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["data_source", "department_name", "expenditure_type", "account_name", "vendor_name"],
      order: ["data_source", "department_name", "expenditure_type", "account_name", "vendor_name"],
    },
    payees: {
      ...base,
      select: ["vendor_name AS payee", "sum(dollar_amount) AS total_amount", "count(*) AS records"],
      group: ["vendor_name"],
      order: ["vendor_name"],
    },
    monthly: {
      ...base,
      select: [
        "fiscal_month_number AS period",
        "sum(dollar_amount) AS total_amount",
        "count(*) AS records",
        "min(transaction_date) AS first_paid",
        "max(transaction_date) AS last_paid",
      ],
      group: ["fiscal_month_number"],
      order: ["fiscal_month_number"],
    },
    total: {
      ...base,
      select: [
        "data_source AS system",
        "payment_status AS status",
        "sum(dollar_amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["data_source", "payment_status"],
      order: ["data_source", "payment_status"],
    },
  };
}

export interface LaLedgerRow {
  /** data_source: FMS, LADWP, HARBOR-ERP, LAWA-SAP ("" when blank). */
  system: string;
  dept: string;
  /** expenditure_type, "" when blank. */
  etype: string;
  account: string;
  payee: string;
  cents: number;
  records: number;
}

export interface LaYearData {
  fiscalYear: number;
  ledger: LaLedgerRow[];
  payees: { payee: string; cents: number; records: number }[];
  /** By fiscal_month_number: 1 = July ... 12 = June; 0 when blank. */
  monthly: {
    period: number;
    cents: number;
    records: number;
    firstPaid: string;
    lastPaid: string;
  }[];
  /** The portal's own total, by payment system and payment status. */
  total: { system: string; status: string; cents: number; records: number }[];
  receipts: Record<"ledger" | "payees" | "monthly" | "total", string>;
}

const int = (text: string | undefined) => Number.parseInt(text || "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);
const text = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

export const yearDir = (fy: number) => `${LA.rawDir}/fy${fy}`;

export async function fetchLaYear(options: CacheOptions, fy: number): Promise<LaYearData> {
  const q = laQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: LaLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      system: text(r.system),
      dept: text(r.dept),
      etype: text(r.etype),
      account: text(r.account),
      payee: r.payee ?? "",
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const payees: LaYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ payee: r.payee ?? "", cents: cents(r.total_amount), records: int(r.records) });
  const monthly: LaYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      period: int(r.period),
      cents: cents(r.total_amount),
      records: int(r.records),
      firstPaid: (r.first_paid ?? "").slice(0, 10),
      lastPaid: (r.last_paid ?? "").slice(0, 10),
    });
  const total: LaYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      system: text(r.system),
      status: text(r.status),
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  return {
    fiscalYear: fy,
    ledger,
    payees,
    monthly,
    total,
    receipts: {
      ledger: soqlUrl(q.ledger),
      payees: soqlUrl(q.payees),
      monthly: soqlUrl(q.monthly),
      total: soqlUrl(q.total),
    },
  };
}

export const acfrRelPath = () => `${LA.rawDir}/acfr/${LA_ACFR.file}`;

/** Cache the FY2025 ACFR (its statistical section holds ten years of governmental-fund totals). */
export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(options, LA_ACFR.url, acfrRelPath(), "City of Los Angeles FY2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}

/** A fetch that waits the crawl delay before every request it sends (the robots.txt read that
 *  precedes a host's first request included, since that read comes before the wait). */
export function politeFetch(delayMs: number, inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return inner(input, init);
  };
}
