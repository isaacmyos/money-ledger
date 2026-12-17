// Connecticut's queries: each fiscal year is summed on data.ct.gov by agency, program and account
// (for agencies and categories), by payee, by month, and by payment status (the independent total).
// Results are cached as CSV pages in data/raw/checkbooks/ct/ and streamed back. Aliases never
// reuse a column name: SoQL resolves GROUP BY and ORDER BY names to aliases first.
import { AGENCY_PAYEE_YEARS } from "../../../schema/checkbook-payees.ts";
import { parseCents } from "../lib/normalize.ts";
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import type { CacheOptions } from "../lib/stream-download.ts";
import { GRANT_ACCOUNTS } from "./categories.ts";
import { CT } from "./config.ts";

const where = (fy: number, paidOnly = true) =>
  paidOnly ? `fiscal_year = ${fy} AND ${CT.paidFilter}` : `fiscal_year = ${fy}`;

export function ctQueries(
  fy: number,
): Record<"ledger" | "payees" | "agencyPayees" | "grantPayees" | "monthly" | "status", SoqlQuery> {
  const base = { domain: CT.domain, dataset: CT.dataset };
  return {
    ledger: {
      ...base,
      select: [
        `${CT.agencyField} AS agency_name`,
        `${CT.programField} AS program_name`,
        "account",
        "expense_category",
        "vendor_type AS payee_type",
        "sum(amount) AS amount",
        "count(*) AS payments",
      ],
      where: where(fy),
      group: [CT.agencyField, CT.programField, "account", "expense_category", "vendor_type"],
      order: [CT.agencyField, CT.programField, "account", "expense_category", "vendor_type"],
    },
    payees: {
      ...base,
      select: ["vendor", "vendor_type", "sum(amount) AS amount", "count(*) AS payments"],
      where: where(fy),
      group: ["vendor", "vendor_type"],
      order: ["vendor", "vendor_type"],
    },
    agencyPayees: {
      ...base,
      select: [
        `${CT.agencyField} AS agency_name`,
        "vendor",
        "vendor_type",
        "sum(amount) AS amount",
      ],
      where: where(fy),
      group: [CT.agencyField, "vendor", "vendor_type"],
      order: [CT.agencyField, "vendor", "vendor_type"],
    },
    // The ledger's own groups, by payee as well, for the grant accounts only: the rows the run maps
    // to Grants to organizations, by agency, account and payee (data/checkbooks/grants/).
    grantPayees: {
      ...base,
      select: [
        `${CT.agencyField} AS agency_name`,
        `${CT.programField} AS program_name`,
        "account",
        "expense_category",
        "vendor_type AS payee_type",
        "vendor",
        "sum(amount) AS amount",
      ],
      where: `${where(fy)} AND account IN (${GRANT_ACCOUNTS.map((a) => `'${a}'`).join(", ")})`,
      group: [
        CT.agencyField,
        CT.programField,
        "account",
        "expense_category",
        "vendor_type",
        "vendor",
      ],
      order: [
        CT.agencyField,
        CT.programField,
        "account",
        "expense_category",
        "vendor_type",
        "vendor",
      ],
    },
    monthly: {
      ...base,
      select: ["fiscal_year_period AS fy_period", "sum(amount) AS amount", "count(*) AS payments"],
      where: where(fy),
      group: ["fiscal_year_period"],
      order: ["fiscal_year_period"],
    },
    status: {
      ...base,
      select: [
        "payment_description AS payment_status_text",
        "sum(amount) AS amount",
        "count(*) AS payments",
      ],
      where: where(fy, false),
      group: ["payment_description"],
      order: ["payment_description"],
    },
  };
}

export interface CtLedgerRow {
  agency: string;
  program: string;
  account: string;
  expenseCategory: string;
  /** The state's entity type of the payees in this row ("Governmental", "Corporation", ...). */
  payeeType: string;
  cents: number;
  payments: number;
}
export interface CtPayeeRow {
  vendor: string;
  vendorType: string;
  cents: number;
}
export interface CtYearData {
  fiscalYear: number;
  ledger: CtLedgerRow[];
  /** The grant accounts' ledger groups by payee as well. */
  grantPayees: (Omit<CtLedgerRow, "payments"> & { vendor: string })[];
  payees: CtPayeeRow[];
  /** Who each agency paid, for the payee ledger's latest years; null for earlier years. */
  agencyPayees: (CtPayeeRow & { agency: string })[] | null;
  monthly: { period: number; cents: number }[];
  status: { status: string; cents: number; payments: number }[];
  receipts: Record<"ledger" | "payees" | "monthly" | "status", string>;
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export async function fetchCtYear(options: CacheOptions, fy: number): Promise<CtYearData> {
  const q = ctQueries(fy);
  const dir = `data/raw/checkbooks/ct/fy${fy}`;
  // Kept apart, so the checkbook's own receipts (every file under fy<year>/) stay as they were.
  const grantDir = `data/raw/checkbooks/ct/grant-payees/fy${fy}`;
  const pages = {
    ledger: await fetchSoqlPages(options, q.ledger, dir, "ledger"),
    payees: await fetchSoqlPages(options, q.payees, dir, "payees"),
    monthly: await fetchSoqlPages(options, q.monthly, dir, "monthly"),
    status: await fetchSoqlPages(options, q.status, dir, "status"),
    grantPayees: await fetchSoqlPages(options, q.grantPayees, grantDir, "grant-payees"),
    // Agency × payee only for the years the payee ledger keeps it (AGENCY_PAYEE_YEARS).
    agencyPayees:
      fy > CT.lastYear - AGENCY_PAYEE_YEARS
        ? await fetchSoqlPages(options, q.agencyPayees, dir, "agency-payees")
        : null,
  };
  const ledger: CtLedgerRow[] = [];
  for await (const r of pagedRecords(pages.ledger))
    ledger.push({
      agency: r.agency_name ?? "",
      program: r.program_name ?? "",
      account: r.account ?? "",
      expenseCategory: r.expense_category ?? "",
      payeeType: r.payee_type ?? "",
      cents: parseCents(r.amount ?? ""),
      payments: count(r.payments),
    });
  const grantPayees: CtYearData["grantPayees"] = [];
  for await (const r of pagedRecords(pages.grantPayees))
    grantPayees.push({
      agency: r.agency_name ?? "",
      program: r.program_name ?? "",
      account: r.account ?? "",
      expenseCategory: r.expense_category ?? "",
      payeeType: r.payee_type ?? "",
      vendor: r.vendor ?? "",
      cents: parseCents(r.amount ?? ""),
    });
  const payees: CtPayeeRow[] = [];
  for await (const r of pagedRecords(pages.payees))
    payees.push({
      vendor: r.vendor ?? "",
      vendorType: r.vendor_type ?? "",
      cents: parseCents(r.amount ?? ""),
    });
  let agencyPayees: CtYearData["agencyPayees"] = null;
  if (pages.agencyPayees !== null) {
    agencyPayees = [];
    for await (const r of pagedRecords(pages.agencyPayees))
      agencyPayees.push({
        agency: r.agency_name ?? "",
        vendor: r.vendor ?? "",
        vendorType: r.vendor_type ?? "",
        cents: parseCents(r.amount ?? ""),
      });
  }
  const monthly: CtYearData["monthly"] = [];
  for await (const r of pagedRecords(pages.monthly))
    monthly.push({ period: count(r.fy_period), cents: parseCents(r.amount ?? "") });
  const status: CtYearData["status"] = [];
  for await (const r of pagedRecords(pages.status))
    status.push({
      status: r.payment_status_text ?? "",
      cents: parseCents(r.amount ?? ""),
      payments: count(r.payments),
    });
  return {
    fiscalYear: fy,
    ledger,
    grantPayees,
    payees,
    agencyPayees,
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

/** The Comptroller's expense ledger (43fc-9893): actual expenses by fiscal year, all funds. */
export function ctExpenseLedgerQuery(): SoqlQuery {
  return {
    domain: CT.domain,
    dataset: CT.ledgerDataset,
    select: ["fiscal_year", "sum(actual_amount) AS amount", "count(*) AS lines"],
    where: "ledger_type = 'Expense'",
    group: ["fiscal_year"],
    order: ["fiscal_year"],
  };
}

export async function fetchCtExpenseLedger(
  options: CacheOptions,
): Promise<{ byYear: Map<number, number>; receipt: string; sha256: string }> {
  const q = ctExpenseLedgerQuery();
  const pages = await fetchSoqlPages(options, q, "data/raw/checkbooks/ct", "expense-ledger");
  const byYear = new Map<number, number>();
  for await (const r of pagedRecords(pages))
    byYear.set(count(r.fiscal_year), parseCents(r.amount ?? ""));
  const entry = options.manifest.entries.find((e) => e.path.endsWith("expense-ledger-p0.csv"));
  return { byYear, receipt: soqlUrl(q), sha256: entry?.sha256 ?? "" };
}
