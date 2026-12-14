// Austin's queries. Each fiscal year of the eCheckbook dataset (data.austintexas.gov 8c6z-qnmj) is
// summed on the portal by department, object and payee (agencies, categories), by payee, by
// accounting period (months), and by check status (the portal's own total for the year). The two
// Annual Comprehensive Financial Reports used for the audited governmental-funds totals are cached
// the same way. Everything is cached under data/raw/checkbooks/4805000/ and streamed back, so
// --offline reproduces a run. Every request is spaced by more than the portal's robots.txt crawl
// delay (one second).
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { AUSTIN, AUSTIN_ACFR } from "./config.ts";

export const yearWhere = (fy: number) => `fy_dc = '${fy}'`;

export type QueryName = "ledger" | "payees" | "monthly" | "total";

export function austinQueries(fy: number): Record<QueryName, SoqlQuery> {
  const base = { domain: AUSTIN.domain, dataset: AUSTIN.dataset, where: yearWhere(fy) };
  return {
    ledger: {
      ...base,
      select: [
        "dept_nm AS dept",
        "obj_cd AS object_no",
        "obj_nm AS object_label",
        "lgl_nm AS payee",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["dept_nm", "obj_cd", "obj_nm", "lgl_nm"],
      order: ["dept_nm", "obj_cd", "obj_nm", "lgl_nm"],
    },
    payees: {
      ...base,
      select: ["lgl_nm AS payee", "sum(amount) AS total_amount", "count(*) AS records"],
      group: ["lgl_nm"],
      order: ["lgl_nm"],
    },
    monthly: {
      ...base,
      select: [
        "per_cd AS period",
        "cal_year AS period_year",
        "cal_month AS period_month",
        "sum(amount) AS total_amount",
        "count(*) AS records",
        "min(chk_eft_iss_dt) AS first_paid",
        "max(chk_eft_iss_dt) AS last_paid",
      ],
      group: ["per_cd", "cal_year", "cal_month"],
      order: ["per_cd", "cal_year", "cal_month"],
    },
    total: {
      ...base,
      select: [
        "fy_dc AS fy_label",
        "cvl_chk_sta_dv AS check_status",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["fy_dc", "cvl_chk_sta_dv"],
      order: ["fy_dc", "cvl_chk_sta_dv"],
    },
  };
}

export interface AustinLedgerRow {
  /** dept_nm as published, "" when blank. */
  dept: string;
  code: string;
  codeName: string;
  /** lgl_nm as published. */
  payee: string;
  cents: number;
  records: number;
}

export interface AustinYearData {
  fiscalYear: number;
  ledger: AustinLedgerRow[];
  payees: { payee: string; cents: number; records: number }[];
  /** By accounting period: 1 = October ... 12 = September. */
  monthly: {
    period: number;
    year: number;
    month: number;
    cents: number;
    records: number;
    firstPaid: string;
    lastPaid: string;
  }[];
  /** The portal's own total for the year, by check status. */
  total: { label: string; status: string; cents: number; records: number }[];
  receipts: Record<QueryName, string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);

export const yearDir = (fy: number) => `${AUSTIN.rawDir}/fy${fy}`;

export async function fetchAustinYear(options: CacheOptions, fy: number): Promise<AustinYearData> {
  const q = austinQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: AustinLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      dept: (r.dept ?? "").replace(/\s+/g, " ").trim(),
      code: (r.object_no ?? "").trim(),
      codeName: (r.object_label ?? "").replace(/\s+/g, " ").trim(),
      payee: r.payee ?? "",
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const payees: AustinYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ payee: r.payee ?? "", cents: cents(r.total_amount), records: int(r.records) });
  const monthly: AustinYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      period: int(r.period),
      year: int(r.period_year),
      month: int(r.period_month),
      cents: cents(r.total_amount),
      records: int(r.records),
      firstPaid: (r.first_paid ?? "").slice(0, 10),
      lastPaid: (r.last_paid ?? "").slice(0, 10),
    });
  const total: AustinYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      label: (r.fy_label ?? "").trim(),
      status: (r.check_status ?? "").trim(),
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

export const acfrRelPath = (file: string) => `${AUSTIN.rawDir}/acfr/${file}`;

/** Cache the two financial reports whose statistical sections hold the governmental-fund totals. */
export async function fetchAcfrs(options: CacheOptions): Promise<void> {
  for (const r of AUSTIN_ACFR.reports)
    await cacheFile(options, r.url, acfrRelPath(r.file), `City of Austin ${r.title}`);
}

/**
 * A fetch that waits more than the crawl delay before every request it sends. Requests run one at
 * a time and each response is read to the end before the next call, so this keeps at least
 * `delayMs` between the end of one request and the start of the next.
 */
export function politeFetch(delayMs: number, inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return inner(input, init);
  };
}

/** Pages are read whole into the cache; this joins a cached path to the repository root. */
export const absolute = (options: CacheOptions, rel: string) => join(options.repoRoot, rel);
