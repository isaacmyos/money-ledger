// Dallas's queries. Each fiscal year of the Vendor Payments dataset (www.dallasopendata.com
// x5ih-idh7) is summed on the portal by department, object and payee (agencies, categories), by
// payee and vendor code (payees), by fiscal month (months), and by payment document type (the
// portal's own total for the year). The Annual Comprehensive Financial Report used for the audited
// governmental-funds totals is cached the same way. Everything is cached under
// data/raw/checkbooks/4819000/ and streamed back, so --offline reproduces a run. Every request is
// spaced by more than the portal's robots.txt crawl delay (one second).
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { DALLAS, DALLAS_ACFR } from "./config.ts";

export const yearWhere = (fy: number) => `fy = ${fy}`;

export type QueryName = "ledger" | "payees" | "monthly" | "total";

export function dallasQueries(fy: number): Record<QueryName, SoqlQuery> {
  const base = { domain: DALLAS.domain, dataset: DALLAS.dataset, where: yearWhere(fy) };
  return {
    ledger: {
      ...base,
      select: [
        "dpt AS dept_code",
        "department AS dept_name",
        "ogrp AS group_code",
        "obj AS object_no",
        "object AS object_label",
        "vendor AS payee",
        "vcode AS payee_code",
        "sum(chksubtot) AS total_amount",
        "count(*) AS records",
      ],
      group: ["dpt", "department", "ogrp", "obj", "object", "vendor", "vcode"],
      order: ["dpt", "department", "ogrp", "obj", "object", "vendor", "vcode"],
    },
    payees: {
      ...base,
      select: [
        "vendor AS payee",
        "vcode AS payee_code",
        "sum(chksubtot) AS total_amount",
        "count(*) AS records",
      ],
      group: ["vendor", "vcode"],
      order: ["vendor", "vcode"],
    },
    monthly: {
      ...base,
      select: [
        "fm AS period",
        "sum(chksubtot) AS total_amount",
        "count(*) AS records",
        "min(rundate) AS first_run",
        "max(rundate) AS last_run",
      ],
      group: ["fm"],
      order: ["fm"],
    },
    total: {
      ...base,
      select: [
        "fy AS fy_label",
        "substring(docid, 1, 2) AS doc_type",
        "sum(chksubtot) AS total_amount",
        "count(*) AS records",
      ],
      group: ["fy", "doc_type"],
      order: ["fy", "doc_type"],
    },
  };
}

export interface DallasLedgerRow {
  /** dpt as published, "" when blank. */
  deptCode: string;
  /** department as published, "" when blank. */
  dept: string;
  /** ogrp: QM supplies, QV services, RC capital outlay, PS personnel, WA/WB debt, TR transfers. */
  group: string;
  code: string;
  codeName: string;
  /** vendor as published. */
  payee: string;
  payeeCode: string;
  cents: number;
  records: number;
}

export interface DallasYearData {
  fiscalYear: number;
  ledger: DallasLedgerRow[];
  payees: { payee: string; payeeCode: string; cents: number; records: number }[];
  /** By fiscal month: 1 = October ... 12 = September, 13 = year-end adjustments. */
  monthly: { period: number; cents: number; records: number; firstRun: string; lastRun: string }[];
  /** The portal's own total for the year, by payment document type (AD, EF, MD, or blank). */
  total: { label: string; docType: string; cents: number; records: number }[];
  receipts: Record<QueryName, string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);
const tidy = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export const yearDir = (fy: number) => `${DALLAS.rawDir}/fy${fy}`;

export async function fetchDallasYear(options: CacheOptions, fy: number): Promise<DallasYearData> {
  const q = dallasQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: DallasLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      deptCode: tidy(r.dept_code),
      dept: tidy(r.dept_name),
      group: tidy(r.group_code),
      code: tidy(r.object_no),
      codeName: tidy(r.object_label),
      payee: r.payee ?? "",
      payeeCode: tidy(r.payee_code),
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const payees: DallasYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      payee: r.payee ?? "",
      payeeCode: tidy(r.payee_code),
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const monthly: DallasYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      period: int(r.period),
      cents: cents(r.total_amount),
      records: int(r.records),
      firstRun: (r.first_run ?? "").slice(0, 10),
      lastRun: (r.last_run ?? "").slice(0, 10),
    });
  const total: DallasYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      label: tidy(r.fy_label),
      docType: tidy(r.doc_type),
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

export const acfrRelPath = (file: string) => `${DALLAS.rawDir}/acfr/${file}`;

/** Cache the financial report whose statistical section holds the governmental-fund totals. */
export async function fetchAcfrs(options: CacheOptions): Promise<void> {
  for (const r of DALLAS_ACFR.reports)
    await cacheFile(options, r.url, acfrRelPath(r.file), `City of Dallas ${r.title}`);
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

/** Joins a cached path to the repository root. */
export const absolute = (options: CacheOptions, rel: string) => join(options.repoRoot, rel);
