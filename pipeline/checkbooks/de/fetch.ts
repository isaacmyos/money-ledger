// Delaware's queries: each fiscal year of the State of Delaware Checkbook (data.delaware.gov
// 5s6n-7hpx) is summed on the server by department, division, account name and fund type (agencies
// and categories), by payee (payees), by payee within the grant accounts (to split grants by who
// received them), by fiscal period (months), and with no grouping at all (the independent total).
// Results are cached as CSV pages in data/raw/checkbooks/10/ and streamed back. Aliases never
// reuse a column name: SoQL resolves GROUP BY and ORDER BY names to aliases first.
import {
  fetchSoqlPages,
  pagedRecords,
  soqlString,
  soqlUrl,
  type SoqlQuery,
} from "../lib/socrata.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { DE, DE_GRANT_CATEGORIES } from "./config.ts";
import { firstOf } from "../../../shared/must.ts";

type QueryName = "ledger" | "grants" | "payees" | "monthly" | "total";

const inList = (values: readonly string[]) => values.map(soqlString).join(", ");

export function deQueries(fy: number): Record<QueryName, SoqlQuery> {
  const base = { domain: DE.domain, dataset: DE.dataset };
  const where = `fiscal_year = ${fy}`;
  return {
    ledger: {
      ...base,
      select: [
        "department AS dept_name",
        "division AS division_name",
        "category AS account_name",
        "fund_type AS fund_kind",
        "sum(amount) AS amount",
        "count(*) AS payments",
      ],
      where,
      group: ["department", "division", "category", "fund_type"],
      order: ["department", "division", "category", "fund_type"],
    },
    grants: {
      ...base,
      select: [
        "department AS dept_name",
        "division AS division_name",
        "category AS account_name",
        "vendor AS payee_name",
        "sum(amount) AS amount",
      ],
      where: `${where} AND category IN (${inList(DE_GRANT_CATEGORIES)})`,
      group: ["department", "division", "category", "vendor"],
      order: ["department", "division", "category", "vendor"],
    },
    payees: {
      ...base,
      select: ["vendor AS payee_name", "sum(amount) AS amount", "count(*) AS payments"],
      where,
      group: ["vendor"],
      order: ["vendor"],
    },
    monthly: {
      ...base,
      select: ["fiscal_period AS fy_period", "sum(amount) AS amount", "count(*) AS payments"],
      where,
      group: ["fiscal_period"],
      order: ["fiscal_period"],
    },
    total: {
      ...base,
      select: ["sum(amount) AS amount", "count(*) AS payments"],
      where,
      order: [],
    },
  };
}

export interface DeLedgerRow {
  department: string;
  division: string;
  category: string;
  fundType: string;
  mills: number;
  payments: number;
}
export interface DeGrantRow {
  department: string;
  division: string;
  category: string;
  vendor: string;
  mills: number;
}
export interface DeYearData {
  fiscalYear: number;
  ledger: DeLedgerRow[];
  grants: DeGrantRow[];
  payees: { vendor: string; mills: number }[];
  monthly: { period: number; mills: number }[];
  total: { mills: number; payments: number };
  receipts: Record<QueryName, string>;
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

/**
 * Exact thousandths of a dollar from an amount. Some payroll lines carry a third decimal
 * ("451.247"), so sums of groups rounded to cents can differ from the year's total by a few cents;
 * comparing sums in thousandths keeps the checks exact. Throws on a fourth decimal.
 */
export function parseMills(text: string): number {
  const m = /^(-)?(\d*)(?:\.(\d{0,3}))?$/.exec(text.trim());
  if (!m || (m[2] === "" && (m[3] ?? "") === "")) throw new Error(`Not an amount: "${text}"`);
  const mills = Number(m[2] || "0") * 1000 + Number((m[3] ?? "").padEnd(3, "0"));
  if (!Number.isSafeInteger(mills)) throw new Error(`Amount out of range: "${text}"`);
  return m[1] ? -mills : mills;
}

/** Whole cents (half away from zero) from thousandths. */
export const millsToCents = (mills: number) => Math.sign(mills) * Math.round(Math.abs(mills) / 10);

const mills = (text: string | undefined) => (text ? parseMills(text) : 0);

export const deYearDir = (fy: number) => `${DE.rawDir}/fy${fy}`;

export async function fetchDeYear(options: FetchContext, fy: number): Promise<DeYearData> {
  const q = deQueries(fy);
  const dir = deYearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    grants: await fetchSoqlPages(options, q.grants, dir, "grants"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: DeLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      department: r.dept_name ?? "",
      division: r.division_name ?? "",
      category: r.account_name ?? "",
      fundType: r.fund_kind ?? "",
      mills: mills(r.amount),
      payments: count(r.payments),
    });
  const grants: DeGrantRow[] = [];
  for await (const r of pagedRecords(pages.grants))
    grants.push({
      department: r.dept_name ?? "",
      division: r.division_name ?? "",
      category: r.account_name ?? "",
      vendor: r.payee_name ?? "",
      mills: mills(r.amount),
    });
  const payees: DeYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ vendor: r.payee_name ?? "", mills: mills(r.amount) });
  const monthly: DeYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({ period: count(r.fy_period), mills: mills(r.amount) });
  const totals: DeYearData["total"][] = [];
  for await (const r of pagedRecords(pages.total))
    totals.push({ mills: mills(r.amount), payments: count(r.payments) });
  if (totals.length !== 1)
    throw new Error(`FY${fy}: the total query returned ${totals.length} rows`);
  return {
    fiscalYear: fy,
    ledger,
    grants,
    payees,
    monthly,
    total: firstOf(totals),
    receipts: {
      ledger: soqlUrl(q.ledger),
      grants: soqlUrl(q.grants),
      payees: soqlUrl(q.payees),
      monthly: soqlUrl(q.monthly),
      total: soqlUrl(q.total),
    },
  };
}

/** Yearly totals of the Expenditure Details dataset (7bip-nb4g), whose amount column is text. */
export function deDetailTotalsQuery(): SoqlQuery {
  return {
    domain: DE.domain,
    dataset: DE.detailDataset,
    select: ["fiscal_year AS fy", "sum(amount::number) AS amount", "count(*) AS payments"],
    group: ["fiscal_year"],
    order: ["fiscal_year"],
  };
}

export async function fetchDeDetailTotals(
  options: FetchContext,
): Promise<{ byYear: Map<number, number>; receipt: string }> {
  const q = deDetailTotalsQuery();
  const pages = await fetchSoqlPages(options, q, `${DE.rawDir}/details`, "totals");
  const byYear = new Map<number, number>();
  for await (const r of pagedRecords(pages)) byYear.set(count(r.fy), mills(r.amount));
  return { byYear, receipt: soqlUrl(q) };
}
