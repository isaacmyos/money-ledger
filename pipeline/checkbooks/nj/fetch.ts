// New Jersey's queries: each budget fiscal year of YourMoney Agency Expenditures (data.nj.gov
// apet-rp2i) is summed on the server by agency, organization, statewide program, funding category,
// expenditure category and expenditure description (for agencies and categories), by payee (for
// payees), and over the whole year (the independent total). Only EXPENDED_AMT is summed:
// OBLIGATION_AMT is money promised and not yet paid. Results are cached as CSV pages in
// data/raw/checkbooks/34/fy<year>/ and streamed back. Aliases never reuse a column name: SoQL
// resolves GROUP BY and ORDER BY names to aliases first.
import {
  fetchSoqlPages,
  pagedRecords,
  soqlString,
  soqlUrl,
  type SoqlQuery,
} from "../lib/socrata.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { NJ } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { firstOf } from "../../../shared/must.ts";

const LEDGER_GROUP = [
  "ibno_agency",
  "organization_name",
  "statewide_program",
  "funding_category",
  "expenditure_category",
  "expenditure_desc",
];

export function njQueries(fy: number): Record<"ledger" | "payees" | "total", SoqlQuery> {
  const base = { domain: NJ.domain, dataset: NJ.dataset };
  const where = `budget_fiscal_year = ${fy}`;
  return {
    ledger: {
      ...base,
      select: [...LEDGER_GROUP, "sum(expended_amt) AS expended_sum", "count(*) AS row_count"],
      where,
      group: LEDGER_GROUP,
      order: LEDGER_GROUP,
    },
    payees: {
      ...base,
      select: ["payee_name", "sum(expended_amt) AS expended_sum", "count(*) AS row_count"],
      where,
      group: ["payee_name"],
      order: ["payee_name"],
    },
    total: {
      ...base,
      select: [
        "budget_fiscal_year AS year_number",
        "fy_through_date AS through_date",
        "sum(expended_amt) AS expended_sum",
        "sum(obligation_amt) AS obligation_sum",
        "count(*) AS row_count",
      ],
      where,
      group: ["budget_fiscal_year", "fy_through_date"],
      order: ["budget_fiscal_year", "fy_through_date"],
    },
  };
}

export interface NjLedgerRow {
  agency: string;
  organization: string;
  program: string;
  funding: string;
  expenditureCategory: string;
  expenditureDesc: string;
  cents: number;
  /** Published rows (payee totals within the other columns), not payments. */
  rows: number;
}
export interface NjPayeeRow {
  payee: string;
  cents: number;
  rows: number;
}
export interface NjYearData {
  fiscalYear: number;
  ledger: NjLedgerRow[];
  payees: NjPayeeRow[];
  total: { cents: number; obligationCents: number; rows: number; throughDate: string };
  receipts: Record<"ledger" | "payees" | "total", string>;
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export const njYearDir = (fy: number) => `${NJ.rawDir}/fy${fy}`;

export async function fetchNjYear(options: FetchContext, fy: number): Promise<NjYearData> {
  const q = njQueries(fy);
  const dir = njYearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: NjLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      agency: r.ibno_agency ?? "",
      organization: r.organization_name ?? "",
      program: r.statewide_program ?? "",
      funding: r.funding_category ?? "",
      expenditureCategory: r.expenditure_category ?? "",
      expenditureDesc: r.expenditure_desc ?? "",
      cents: parseCents(r.expended_sum || "0"),
      rows: count(r.row_count),
    });
  const payees: NjPayeeRow[] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      payee: r.payee_name ?? "",
      cents: parseCents(r.expended_sum || "0"),
      rows: count(r.row_count),
    });
  const totals: NjYearData["total"][] = [];
  for await (const r of pagedRecords(pages.total))
    if (count(r.year_number) === fy)
      totals.push({
        cents: parseCents(r.expended_sum || "0"),
        obligationCents: parseCents(r.obligation_sum || "0"),
        rows: count(r.row_count),
        throughDate: (r.through_date ?? "").slice(0, 10),
      });
  if (totals.length !== 1)
    throw new Error(`FY${fy}: expected one snapshot (FY_THROUGH_DATE), found ${totals.length}`);
  return {
    fiscalYear: fy,
    ledger,
    payees,
    total: firstOf(totals),
    receipts: {
      ledger: soqlUrl(q.ledger),
      payees: soqlUrl(q.payees),
      total: soqlUrl(q.total),
    },
  };
}

export type NjGrantPayeeRow = Omit<NjLedgerRow, "rows"> & { payee: string };

/** The ledger's groups by payee as well, for the expenditure descriptions mapped to grants. */
export function njGrantPayeesQuery(fy: number, descs: readonly string[]): SoqlQuery {
  const group = [...LEDGER_GROUP, "payee_name"];
  return {
    domain: NJ.domain,
    dataset: NJ.dataset,
    select: [...group, "sum(expended_amt) AS expended_sum"],
    where: `budget_fiscal_year = ${fy} AND expenditure_desc IN (${descs.map(soqlString).join(", ")})`,
    group,
    order: group,
  };
}

/**
 * The grant rows by agency, object and payee (data/checkbooks/grants/), cached apart from the
 * year's checkbook queries so the checkbook's own receipts stay as they were.
 */
export async function fetchNjGrantPayees(
  options: FetchContext,
  fy: number,
  descs: readonly string[],
): Promise<NjGrantPayeeRow[]> {
  if (descs.length === 0) return [];
  const q = njGrantPayeesQuery(fy, [...descs].sort());
  const pages = await fetchSoqlPages(
    options,
    q,
    `${NJ.rawDir}/grant-payees/fy${fy}`,
    "grant-payees",
  );
  const out: NjGrantPayeeRow[] = [];
  for await (const r of pagedRecords(pages))
    out.push({
      agency: r.ibno_agency ?? "",
      organization: r.organization_name ?? "",
      program: r.statewide_program ?? "",
      funding: r.funding_category ?? "",
      expenditureCategory: r.expenditure_category ?? "",
      expenditureDesc: r.expenditure_desc ?? "",
      payee: r.payee_name ?? "",
      cents: parseCents(r.expended_sum || "0"),
    });
  return out;
}
