// Massachusetts' queries: each fiscal year of CTHRU spending (cthru.data.socrata.com pegc-naaa) is
// summed on the server by department, appropriation and object (agencies and categories), by
// vendor (payees), by month of payment date (months), and by payment method (the independent
// total). Results are cached as CSV pages in data/raw/checkbooks/ma/ and streamed back. Aliases
// never reuse a column name: SoQL resolves GROUP BY and ORDER BY names to aliases first.
import { parseCents } from "../lib/normalize.ts";
import {
  fetchSoqlPages,
  pagedRecords,
  soqlString,
  soqlUrl,
  type SoqlQuery,
} from "../lib/socrata.ts";
import type { CacheOptions } from "../lib/stream-download.ts";
import { MA } from "./config.ts";

export type MaQueryName = "ledger" | "payees" | "monthly" | "status";

export function maQueries(fy: number): Record<MaQueryName, SoqlQuery> {
  const base = { domain: MA.domain, dataset: MA.dataset };
  const where = `budget_fiscal_year = ${fy}`;
  const ledgerGroup = [
    "department",
    "appropriation_type",
    "appropriation_name",
    "object_class",
    "object_code",
  ];
  return {
    ledger: {
      ...base,
      select: [
        "department AS agency_name",
        "appropriation_type AS approp_type",
        "appropriation_name AS program_name",
        "object_class AS obj_class",
        "object_code AS obj_label",
        "sum(amount) AS total_amount",
        "count(*) AS payments",
      ],
      where,
      group: ledgerGroup,
      order: ledgerGroup,
    },
    payees: {
      ...base,
      select: ["vendor AS payee_name", "sum(amount) AS total_amount", "count(*) AS payments"],
      where,
      group: ["vendor"],
      order: ["vendor"],
    },
    monthly: {
      ...base,
      select: [
        "date_trunc_ym(date) AS pay_month",
        "fiscal_period AS period_num",
        "sum(amount) AS total_amount",
        "count(*) AS payments",
      ],
      where,
      group: ["date_trunc_ym(date)", "fiscal_period"],
      order: ["date_trunc_ym(date)", "fiscal_period"],
    },
    status: {
      ...base,
      select: [
        "payment_method AS method_text",
        "sum(amount) AS total_amount",
        "count(*) AS payments",
      ],
      where,
      group: ["payment_method"],
      order: ["payment_method"],
    },
  };
}

export interface MaLedgerRow {
  agency: string;
  appropriationType: string;
  program: string;
  objectClass: string;
  /** "(R10) MEDICAID" */
  objectLabel: string;
  cents: number;
  payments: number;
}
export interface MaYearData {
  fiscalYear: number;
  ledger: MaLedgerRow[];
  payees: { vendor: string; cents: number; payments: number }[];
  /** Calendar month of the payment date, "2024-07" ("" when a row has no date), and fiscal period. */
  monthly: { month: string; period: number; cents: number; payments: number }[];
  status: { method: string; cents: number; payments: number }[];
  receipts: Record<MaQueryName, string>;
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export const maYearDir = (fy: number) => `data/raw/checkbooks/ma/fy${fy}`;

export async function fetchMaYear(options: CacheOptions, fy: number): Promise<MaYearData> {
  const q = maQueries(fy);
  const dir = maYearDir(fy);
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    status: await fetchSoqlPages(options, q.status, dir, "status"),
  };
  const ledger: MaLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      agency: r.agency_name ?? "",
      appropriationType: r.approp_type ?? "",
      program: r.program_name ?? "",
      objectClass: r.obj_class ?? "",
      objectLabel: r.obj_label ?? "",
      cents: parseCents(r.total_amount ?? ""),
      payments: count(r.payments),
    });
  const payees: MaYearData["payees"] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      vendor: r.payee_name ?? "",
      cents: parseCents(r.total_amount ?? ""),
      payments: count(r.payments),
    });
  const monthly: MaYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({
      month: (r.pay_month ?? "").slice(0, 7),
      period: count(r.period_num),
      cents: parseCents(r.total_amount ?? ""),
      payments: count(r.payments),
    });
  const status: MaYearData["status"] = [];
  for await (const r of pagedRecords(pages.status))
    status.push({
      method: r.method_text ?? "",
      cents: parseCents(r.total_amount ?? ""),
      payments: count(r.payments),
    });
  return {
    fiscalYear: fy,
    ledger,
    payees,
    monthly,
    status,
    receipts: {
      ledger: soqlUrl(q.ledger),
      payees: soqlUrl(q.payees),
      monthly: soqlUrl(q.monthly),
      status: soqlUrl(q.status),
    },
  };
}

export type MaGrantPayeeRow = Omit<MaLedgerRow, "payments"> & { vendor: string };

/** The ledger's groups by payee as well, for the objects the run maps to Grants to organizations:
 *  the grant rows by agency, object and payee (data/checkbooks/grants/). Cached apart from the
 *  year's checkbook queries, so the checkbook's own receipts stay as they were. */
export function maGrantPayeesQuery(fy: number, objects: readonly string[]): SoqlQuery {
  const group = [
    "department",
    "appropriation_type",
    "appropriation_name",
    "object_class",
    "object_code",
    "vendor",
  ];
  return {
    domain: MA.domain,
    dataset: MA.dataset,
    select: [
      "department AS agency_name",
      "appropriation_type AS approp_type",
      "appropriation_name AS program_name",
      "object_class AS obj_class",
      "object_code AS obj_label",
      "vendor AS payee_name",
      "sum(amount) AS total_amount",
    ],
    where: `budget_fiscal_year = ${fy} AND object_code IN (${objects.map(soqlString).join(", ")})`,
    group,
    order: group,
  };
}

export async function fetchMaGrantPayees(
  options: CacheOptions,
  fy: number,
  objects: readonly string[],
): Promise<MaGrantPayeeRow[]> {
  if (objects.length === 0) return [];
  const q = maGrantPayeesQuery(fy, [...objects].sort());
  const pages = await fetchSoqlPages(
    options,
    q,
    `data/raw/checkbooks/ma/grant-payees/fy${fy}`,
    "grant-payees",
  );
  const out: MaGrantPayeeRow[] = [];
  for await (const r of pagedRecords(pages))
    out.push({
      agency: r.agency_name ?? "",
      appropriationType: r.approp_type ?? "",
      program: r.program_name ?? "",
      objectClass: r.obj_class ?? "",
      objectLabel: r.obj_label ?? "",
      vendor: r.payee_name ?? "",
      cents: parseCents(r.total_amount ?? ""),
    });
  return out;
}
