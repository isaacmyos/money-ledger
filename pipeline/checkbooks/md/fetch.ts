// Maryland's queries: each fiscal year of the payments data (opendata.maryland.gov 7syw-q4cy) is
// summed on the server by agency, agency code and payee (for agencies and categories), by payee
// (for payees), and over the whole year (the independent total). Results are cached as CSV pages
// in data/raw/checkbooks/md/fy<year>/ and streamed back. Aliases never reuse a column name: SoQL
// resolves GROUP BY and ORDER BY names to aliases first.
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { MD } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { firstOf } from "../../../shared/must.ts";

export function mdQueries(fy: number): Record<"ledger" | "payees" | "total", SoqlQuery> {
  const base = { domain: MD.domain, dataset: MD.dataset };
  const where = `fiscal_year = ${fy}`;
  return {
    ledger: {
      ...base,
      select: [
        "agency_name",
        "category AS agency_code",
        "vendor_name",
        "sum(amount) AS amount_sum",
        "count(*) AS row_count",
      ],
      where,
      group: ["agency_name", "category", "vendor_name"],
      order: ["agency_name", "category", "vendor_name"],
    },
    payees: {
      ...base,
      select: ["vendor_name", "sum(amount) AS amount_sum", "count(*) AS row_count"],
      where,
      group: ["vendor_name"],
      order: ["vendor_name"],
    },
    total: {
      ...base,
      select: ["fiscal_year AS year_number", "sum(amount) AS amount_sum", "count(*) AS row_count"],
      where,
      group: ["fiscal_year"],
      order: ["fiscal_year"],
    },
  };
}

export interface MdLedgerRow {
  agency: string;
  /** The agency's budget code from FY2020 ("M00"); "Vendor Payment" in earlier years. */
  agencyCode: string;
  vendor: string;
  cents: number;
  /** Published rows (payee totals by agency and ZIP code), not payments. */
  rows: number;
}
export interface MdPayeeRow {
  vendor: string;
  cents: number;
}
export interface MdYearData {
  fiscalYear: number;
  ledger: MdLedgerRow[];
  payees: MdPayeeRow[];
  total: { cents: number; rows: number };
  receipts: Record<"ledger" | "payees" | "total", string>;
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export const mdYearDir = (fy: number) => `data/raw/checkbooks/md/fy${fy}`;

export async function fetchMdYear(options: FetchContext, fy: number): Promise<MdYearData> {
  const q = mdQueries(fy);
  const dir = mdYearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    total: await fetchSoqlPages(options, q.total, dir, "total"),
  };
  const ledger: MdLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      agency: r.agency_name ?? "",
      agencyCode: r.agency_code ?? "",
      vendor: r.vendor_name ?? "",
      cents: parseCents(r.amount_sum ?? ""),
      rows: count(r.row_count),
    });
  const payees: MdPayeeRow[] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({ vendor: r.vendor_name ?? "", cents: parseCents(r.amount_sum ?? "") });
  const totals: { year: number; cents: number; rows: number }[] = [];
  for await (const r of pagedRecords(pages.total))
    totals.push({
      year: count(r.year_number),
      cents: parseCents(r.amount_sum ?? ""),
      rows: count(r.row_count),
    });
  if (totals.length !== 1 || firstOf(totals).year !== fy)
    throw new Error(`FY${fy}: the total query returned ${totals.length} rows`);
  return {
    fiscalYear: fy,
    ledger,
    payees,
    total: { cents: firstOf(totals).cents, rows: firstOf(totals).rows },
    receipts: {
      ledger: soqlUrl(q.ledger),
      payees: soqlUrl(q.payees),
      total: soqlUrl(q.total),
    },
  };
}
