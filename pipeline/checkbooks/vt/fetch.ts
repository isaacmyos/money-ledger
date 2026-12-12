// Vermont's queries: each fiscal year (four quarters) is summed on data.vermont.gov by department,
// account and fund (agencies and categories), by department, account and payee for the grant and
// agency fund accounts (categories split by who was paid), by payee (payees and privacy), and by
// quarter (the independent total). Results are cached as CSV pages in data/raw/checkbooks/vt/ and
// streamed back. Aliases never reuse a column name: SoQL resolves GROUP BY and ORDER BY names to
// aliases first.
import { parseCents } from "../lib/normalize.ts";
import {
  fetchSoqlPages,
  pagedRecords,
  soqlString,
  soqlUrl,
  type SoqlQuery,
} from "../lib/socrata.ts";
import type { CacheOptions } from "../lib/stream-download.ts";
import { VT, VT_PAYEE_ACCOUNTS, vtQuarters } from "./config.ts";

export type VtQueryName = "ledger" | "grants" | "payees" | "quarters";

const inList = (values: readonly string[]) => values.map(soqlString).join(", ");

export const vtYearWhere = (fy: number) => `qtrending IN (${inList(vtQuarters(fy))})`;

export function vtQueries(fy: number): Record<VtQueryName, SoqlQuery> {
  const base = { domain: VT.domain, dataset: VT.dataset };
  const where = vtYearWhere(fy);
  const ledgerGroup = ["unitno", "govtunit", "acctno", "account", "fund", "fund_description"];
  return {
    ledger: {
      ...base,
      select: [
        "unitno",
        "govtunit AS unit_name",
        "acctno",
        "account AS account_name",
        "fund",
        "fund_description AS fund_name",
        "sum(amt) AS amount",
        "count(*) AS payments",
      ],
      where,
      group: ledgerGroup,
      order: ledgerGroup,
    },
    grants: {
      ...base,
      select: [
        "unitno",
        "govtunit AS unit_name",
        "acctno",
        "account AS account_name",
        "fund_description AS fund_name",
        "vendor AS payee",
        "sum(amt) AS amount",
        "count(*) AS payments",
      ],
      where: `${where} AND acctno IN (${inList(VT_PAYEE_ACCOUNTS)})`,
      group: ["unitno", "govtunit", "acctno", "account", "fund_description", "vendor"],
      order: ["unitno", "govtunit", "acctno", "account", "fund_description", "vendor"],
    },
    payees: {
      ...base,
      select: [
        "vendor AS payee",
        "vno AS vendor_number",
        "sum(amt) AS amount",
        "count(*) AS payments",
      ],
      where,
      group: ["vendor", "vno"],
      order: ["vendor", "vno"],
    },
    quarters: {
      ...base,
      select: ["qtrending AS quarter_end", "sum(amt) AS amount", "count(*) AS payments"],
      where,
      group: ["qtrending"],
      order: ["qtrending"],
    },
  };
}

export interface VtLedgerRow {
  unit: string;
  unitName: string;
  account: string;
  accountName: string;
  fund: string;
  fundName: string;
  cents: number;
  payments: number;
}
export interface VtGrantRow {
  unit: string;
  unitName: string;
  account: string;
  accountName: string;
  fundName: string;
  payee: string;
  cents: number;
}
export interface VtPayeeRow {
  payee: string;
  vendorNumber: string;
  cents: number;
}
export interface VtYearData {
  fiscalYear: number;
  ledger: VtLedgerRow[];
  grants: VtGrantRow[];
  payees: VtPayeeRow[];
  quarters: { quarterEnd: string; cents: number; payments: number }[];
  receipts: Record<VtQueryName, string>;
}

export const vtYearDir = (fy: number) => `data/raw/checkbooks/${VT.st}/fy${fy}`;

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export async function fetchVtYear(options: CacheOptions, fy: number): Promise<VtYearData> {
  const q = vtQueries(fy);
  const dir = vtYearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    grants: await fetchSoqlPages(options, q.grants, dir, "grants"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    quarters: await fetchSoqlPages(options, q.quarters, dir, "quarters"),
  };
  const ledger: VtLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      unit: r.unitno ?? "",
      unitName: r.unit_name ?? "",
      account: r.acctno ?? "",
      accountName: r.account_name ?? "",
      fund: r.fund ?? "",
      fundName: r.fund_name ?? "",
      cents: parseCents(r.amount ?? ""),
      payments: count(r.payments),
    });
  const grants: VtGrantRow[] = [];
  for await (const r of pagedRecords(pages.grants))
    grants.push({
      unit: r.unitno ?? "",
      unitName: r.unit_name ?? "",
      account: r.acctno ?? "",
      accountName: r.account_name ?? "",
      fundName: r.fund_name ?? "",
      payee: r.payee ?? "",
      cents: parseCents(r.amount ?? ""),
    });
  const payees: VtPayeeRow[] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      payee: r.payee ?? "",
      vendorNumber: r.vendor_number ?? "",
      cents: parseCents(r.amount ?? ""),
    });
  const quarters: VtYearData["quarters"] = [];
  for await (const r of pagedRecords(pages.quarters))
    quarters.push({
      quarterEnd: (r.quarter_end ?? "").slice(0, 10),
      cents: parseCents(r.amount ?? ""),
      payments: count(r.payments),
    });
  return {
    fiscalYear: fy,
    ledger,
    grants,
    payees,
    quarters,
    receipts: {
      ledger: soqlUrl(q.ledger),
      grants: soqlUrl(q.grants),
      payees: soqlUrl(q.payees),
      quarters: soqlUrl(q.quarters),
    },
  };
}
