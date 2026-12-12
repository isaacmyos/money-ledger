// Mesa's queries. Each fiscal year of the Vendor Payments dataset (data.mesaaz.gov j7s9-qiuq) is
// summed on the portal by department, expense account and payee (agencies, categories), by payee,
// by accounting period (months), and by fiscal year alone (the portal's own total for the year).
// The FY2025 ACFR, for the audited governmental-funds totals, is cached the same way. Everything is
// cached under data/raw/checkbooks/0446000/ and streamed back, so --offline reproduces a run.
// Requests are spaced by the portal's robots.txt crawl delay (one a second).
import { join } from "node:path";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { MESA, MESA_ACFR, fiscalYearText } from "./config.ts";

export const yearWhere = (fy: number) => `fiscal_year = '${fiscalYearText(fy)}'`;

export function mesaQueries(
  fy: number,
): Record<"ledger" | "payees" | "monthly" | "total", SoqlQuery> {
  const base = { domain: MESA.domain, dataset: MESA.dataset, where: yearWhere(fy) };
  return {
    ledger: {
      ...base,
      select: [
        "department_code AS dept_no",
        "department_name AS dept",
        "expense_code AS code_no",
        "expense_name AS code_label",
        "vendor_name AS payee",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["department_code", "department_name", "expense_code", "expense_name", "vendor_name"],
      order: ["department_code", "department_name", "expense_code", "expense_name", "vendor_name"],
    },
    payees: {
      ...base,
      select: ["vendor_name AS payee", "sum(amount) AS total_amount", "count(*) AS records"],
      group: ["vendor_name"],
      order: ["vendor_name"],
    },
    monthly: {
      ...base,
      select: [
        "accounting_period AS period",
        "sum(amount) AS total_amount",
        "count(*) AS records",
        "min(payment_date) AS first_paid",
        "max(payment_date) AS last_paid",
      ],
      group: ["accounting_period"],
      order: ["accounting_period"],
    },
    total: {
      ...base,
      select: [
        "fiscal_year AS fy_label",
        "accounting_fiscal_year AS accounting_year",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["fiscal_year", "accounting_fiscal_year"],
      order: ["fiscal_year", "accounting_fiscal_year"],
    },
  };
}

export interface MesaLedgerRow {
  deptNo: string;
  /** Department Name as published, "" when blank. */
  dept: string;
  code: string;
  codeName: string;
  /** Vendor Name as published (with its stray spaces). */
  payee: string;
  cents: number;
  records: number;
}

export interface MesaYearData {
  fiscalYear: number;
  ledger: MesaLedgerRow[];
  payees: { payee: string; cents: number; records: number }[];
  /** By Accounting Period: 1 = July ... 12 = June, 13 = year-end. */
  monthly: {
    period: number;
    cents: number;
    records: number;
    firstPaid: string;
    lastPaid: string;
  }[];
  /** The portal's own total for the year, by Fiscal Year and Accounting Fiscal Year. */
  total: { label: string; accountingYear: string; cents: number; records: number }[];
  receipts: Record<"ledger" | "payees" | "monthly" | "total", string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);

export const yearDir = (fy: number) => `${MESA.rawDir}/fy${fy}`;

export async function fetchMesaYear(options: CacheOptions, fy: number): Promise<MesaYearData> {
  const q = mesaQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: MesaLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      deptNo: (r.dept_no ?? "").trim(),
      dept: (r.dept ?? "").trim(),
      code: (r.code_no ?? "").trim(),
      codeName: (r.code_label ?? "").replace(/\s+/g, " ").trim(),
      payee: r.payee ?? "",
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const payees: MesaYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ payee: r.payee ?? "", cents: cents(r.total_amount), records: int(r.records) });
  const monthly: MesaYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      period: int(r.period),
      cents: cents(r.total_amount),
      records: int(r.records),
      firstPaid: (r.first_paid ?? "").slice(0, 10),
      lastPaid: (r.last_paid ?? "").slice(0, 10),
    });
  const total: MesaYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      label: (r.fy_label ?? "").trim(),
      accountingYear: (r.accounting_year ?? "").trim(),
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

export const acfrRelPath = () => `${MESA.rawDir}/acfr/${MESA_ACFR.file}`;

/** Cache the FY2025 ACFR (its statistical section holds ten years of governmental-fund totals). */
export async function fetchAcfr(options: CacheOptions): Promise<string> {
  await cacheFile(options, MESA_ACFR.url, acfrRelPath(), "City of Mesa FY2025 ACFR");
  return join(options.repoRoot, acfrRelPath());
}

/** A fetch that waits the portal's crawl delay before every request it sends. */
export function politeFetch(delayMs: number, inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    return inner(input, init);
  };
}
