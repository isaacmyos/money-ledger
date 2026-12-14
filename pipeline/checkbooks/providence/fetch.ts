// Providence's queries. Each fiscal year of the City of Providence Expenditures dataset
// (data.providenceri.gov u4ks-kiwa) is summed on the portal by service, department, expense account
// and payee (agencies, categories), by payee (payees), by fiscal period (months), and by entry type,
// payment method and payment status (the portal's own total for the year). The invoice description
// is never selected: it can name people. The Annual Comprehensive Financial Report used for the
// audited governmental-funds totals is cached the same way. Everything is cached under
// data/raw/checkbooks/4459000/ and streamed back, so --offline reproduces a run. Every request is
// spaced by more than the portal's robots.txt crawl delay (one second).
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import { cacheFile, type CacheOptions } from "../lib/stream-download.ts";
import { PROVIDENCE, PROVIDENCE_ACFR } from "./config.ts";

export const yearWhere = (fy: number) => `fiscal_year = ${fy}`;

export type QueryName = "ledger" | "payees" | "monthly" | "total";

export function providenceQueries(fy: number): Record<QueryName, SoqlQuery> {
  const base = { domain: PROVIDENCE.domain, dataset: PROVIDENCE.dataset, where: yearWhere(fy) };
  return {
    ledger: {
      ...base,
      select: [
        "service AS service_name",
        "department AS dept_name",
        "expense_category AS expense_label",
        "vendor_name AS payee",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["service", "department", "expense_category", "vendor_name"],
      order: ["service", "department", "expense_category", "vendor_name"],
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
        "fiscal_period AS period",
        "sum(amount) AS total_amount",
        "count(*) AS records",
        "min(date) AS first_date",
        "max(date) AS last_date",
      ],
      group: ["fiscal_period"],
      order: ["fiscal_period"],
    },
    total: {
      ...base,
      select: [
        "fiscal_year AS fy_label",
        "entry_type AS entry",
        "payment_method AS method",
        "payment_status AS status",
        "sum(amount) AS total_amount",
        "count(*) AS records",
      ],
      group: ["fiscal_year", "entry_type", "payment_method", "payment_status"],
      order: ["fiscal_year", "entry_type", "payment_method", "payment_status"],
    },
  };
}

export interface ProvidenceLedgerRow {
  /** service as published, "" when blank. */
  service: string;
  /** department as published, "" when blank. */
  dept: string;
  /** expense_category as published: "name (number)". */
  expense: string;
  /** vendor_name as published. */
  payee: string;
  cents: number;
  records: number;
}

export interface ProvidenceYearData {
  fiscalYear: number;
  ledger: ProvidenceLedgerRow[];
  payees: { payee: string; cents: number; records: number }[];
  /** By fiscal period: 1 = July ... 12 = June. */
  monthly: {
    period: number;
    cents: number;
    records: number;
    firstDate: string;
    lastDate: string;
  }[];
  /** The portal's own total for the year, by entry type, payment method and payment status. */
  total: {
    label: string;
    entry: string;
    method: string;
    status: string;
    cents: number;
    records: number;
  }[];
  receipts: Record<QueryName, string>;
}

const int = (text: string | undefined) => Number.parseInt(text ?? "0", 10);
const cents = (text: string | undefined) =>
  text === undefined || text === "" ? 0 : parseCents(text);
const tidy = (text: string | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

export const yearDir = (fy: number) => `${PROVIDENCE.rawDir}/fy${fy}`;

export async function fetchProvidenceYear(
  options: CacheOptions,
  fy: number,
): Promise<ProvidenceYearData> {
  const q = providenceQueries(fy);
  const dir = yearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: ProvidenceLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      service: tidy(r.service_name),
      dept: tidy(r.dept_name),
      expense: tidy(r.expense_label),
      payee: r.payee ?? "",
      cents: cents(r.total_amount),
      records: int(r.records),
    });
  const payees: ProvidenceYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ payee: r.payee ?? "", cents: cents(r.total_amount), records: int(r.records) });
  const monthly: ProvidenceYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      period: int(r.period),
      cents: cents(r.total_amount),
      records: int(r.records),
      firstDate: (r.first_date ?? "").slice(0, 10),
      lastDate: (r.last_date ?? "").slice(0, 10),
    });
  const total: ProvidenceYearData["total"] = [];
  for await (const r of pagedRecords(pages.total))
    total.push({
      label: tidy(r.fy_label),
      entry: tidy(r.entry),
      method: tidy(r.method),
      status: tidy(r.status),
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

export const acfrRelPath = (file: string) => `${PROVIDENCE.rawDir}/acfr/${file}`;

/** Cache the financial report whose statistical section holds the governmental-fund totals. */
export async function fetchAcfrs(options: CacheOptions): Promise<void> {
  for (const r of PROVIDENCE_ACFR.reports)
    await cacheFile(options, r.url, acfrRelPath(r.file), `City of Providence ${r.title}`);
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
