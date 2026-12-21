// Oregon's queries. The source rows are already sums (each row is one vendor's payments for a
// fiscal year within an agency, budget class and expenditure class), so every row of a year is
// cached as CSV pages under data/raw/checkbooks/or/fy<year>/ and summed here: agencies, categories
// and payees come from the same rows. A separate server-side sum per year is the independent
// total. Aliases never reuse a column name: SoQL resolves GROUP BY and ORDER BY names to aliases.
import { fetchSoqlPages, pagedRecords, soqlUrl, type SoqlQuery } from "../lib/socrata.ts";
import type { FetchContext } from "../../lib/fetch/index.ts";
import { OR, orSfmaDataset } from "./config.ts";
import { parseCents } from "../../lib/money.ts";
import { capture } from "../../../shared/must.ts";

export const orYearDir = (fy: number) => `data/raw/checkbooks/or/fy${fy}`;

/** Every row of one fiscal year of the state agencies' dataset, in the portal's row order. */
export function orSfmaRowsQuery(fy: number): SoqlQuery {
  const historical = fy < OR.currentFirstYear;
  return {
    domain: OR.domain,
    dataset: orSfmaDataset(fy),
    select: [
      "fiscal_year",
      "agency",
      "agency_1",
      // The historical dataset (FY2014-FY2018) has no budget class.
      ...(historical ? [] : ["budget_class", "budget_class_1"]),
      "expend_class",
      "expend_class_1",
      "vendor",
      "vendor_st",
      "expense",
    ],
    where: `fiscal_year = ${fy}`,
    order: [":id"],
  };
}

/** The dataset's own total for the year, summed on the server (the independent total). */
export function orSfmaTotalQuery(fy: number): SoqlQuery {
  return {
    domain: OR.domain,
    dataset: orSfmaDataset(fy),
    select: ["sum(expense) AS total_expense", "count(*) AS row_count"],
    where: `fiscal_year = ${fy}`,
    order: [],
  };
}

/** Every row of one fiscal year of the Lottery's dataset (FY2019 onward). */
export function orLotteryRowsQuery(fy: number): SoqlQuery {
  return {
    domain: OR.domain,
    dataset: OR.lotteryDataset,
    select: ["fiscal_year", "department", "gl_acct", "acct_name", "vendor_name", "state", "amount"],
    where: `fiscal_year = ${fy}`,
    order: [":id"],
  };
}

export function orLotteryTotalQuery(fy: number): SoqlQuery {
  return {
    domain: OR.domain,
    dataset: OR.lotteryDataset,
    select: ["sum(amount) AS total_amount", "count(*) AS row_count"],
    where: `fiscal_year = ${fy}`,
    order: [],
  };
}

/** One source row, in either dataset's terms. */
export interface OrRow {
  /** "sfma" (state agencies' accounting system) or "lottery" (the Lottery's own system). */
  system: "sfma" | "lottery";
  agencyCode: string;
  agency: string;
  budgetClass: string;
  budgetClassName: string;
  expendClass: string;
  expendClassName: string;
  vendor: string;
  /** Vendor's mailing state as recorded; blank marks a state employee in the SFMA datasets. */
  vendorState: string;
  cents: number;
}

export interface OrYearData {
  fiscalYear: number;
  rows: OrRow[];
  /** Rows the source publishes with no amount (FY2014, FY2016): counted, never summed. */
  emptyRows: number;
  /** The server-side totals: SFMA, and the Lottery when its dataset covers the year. */
  totals: { system: "sfma" | "lottery"; cents: number; rows: number }[];
  receipts: { sfmaRows: string; sfmaTotal: string; lotteryRows?: string; lotteryTotal?: string };
}

const count = (text: string | undefined) => Number.parseInt(text ?? "0", 10);

export async function fetchOrYear(options: FetchContext, fy: number): Promise<OrYearData> {
  const dir = orYearDir(fy);
  const rowsQ = orSfmaRowsQuery(fy);
  const totalQ = orSfmaTotalQuery(fy);
  const sfmaPages = await fetchSoqlPages(options, rowsQ, dir, "sfma");
  const totalPages = await fetchSoqlPages(options, totalQ, dir, "sfma-total");
  const rows: OrRow[] = [];
  let emptyRows = 0;
  for await (const r of pagedRecords(sfmaPages)) {
    const amount = (r.expense ?? "").trim();
    if (amount === "") {
      emptyRows++;
      continue;
    }
    rows.push({
      system: "sfma",
      agencyCode: (r.agency ?? "").trim(),
      agency: (r.agency_1 ?? "").trim(),
      budgetClass: (r.budget_class ?? "").trim(),
      budgetClassName: (r.budget_class_1 ?? "").trim(),
      expendClass: (r.expend_class ?? "").trim(),
      expendClassName: (r.expend_class_1 ?? "").trim(),
      vendor: r.vendor ?? "",
      vendorState: (r.vendor_st ?? "").trim(),
      cents: parseCents(amount),
    });
  }
  const totals: OrYearData["totals"] = [];
  for await (const r of pagedRecords(totalPages))
    totals.push({
      system: "sfma",
      cents: parseCents(r.total_expense ?? ""),
      rows: count(r.row_count),
    });
  const receipts: OrYearData["receipts"] = {
    sfmaRows: soqlUrl(rowsQ),
    sfmaTotal: soqlUrl(totalQ),
  };

  if (fy >= OR.lotteryFirstYear) {
    const lotQ = orLotteryRowsQuery(fy);
    const lotTotalQ = orLotteryTotalQuery(fy);
    const lotPages = await fetchSoqlPages(options, lotQ, dir, "lottery");
    const lotTotalPages = await fetchSoqlPages(options, lotTotalQ, dir, "lottery-total");
    for await (const r of pagedRecords(lotPages)) {
      const amount = (r.amount ?? "").trim();
      if (amount === "") {
        emptyRows++;
        continue;
      }
      const department = (r.department ?? "").trim();
      const m = /^(\d+)-(.*)$/.exec(department);
      rows.push({
        system: "lottery",
        agencyCode: m ? capture(m, 1) : "",
        agency: m ? capture(m, 2).trim() : department,
        budgetClass: "",
        budgetClassName: "",
        expendClass: (r.gl_acct ?? "").trim(),
        expendClassName: (r.acct_name ?? "").trim(),
        vendor: r.vendor_name ?? "",
        vendorState: (r.state ?? "").trim(),
        cents: parseCents(amount),
      });
    }
    for await (const r of pagedRecords(lotTotalPages))
      totals.push({
        system: "lottery",
        cents: parseCents(r.total_amount ?? ""),
        rows: count(r.row_count),
      });
    receipts.lotteryRows = soqlUrl(lotQ);
    receipts.lotteryTotal = soqlUrl(lotTotalQ);
  }
  return { fiscalYear: fy, rows, emptyRows, totals, receipts };
}
