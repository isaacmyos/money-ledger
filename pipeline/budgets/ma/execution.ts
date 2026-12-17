// Massachusetts: each appropriation account's spending authority and spending, by department, for
// all funds and for the General Fund, from the Comptroller's CTHRU Budgets dataset ("Budget Actual
// With Other Spending Authorization", cthru.data.socrata.com kv7m-35wn), fiscal years 2022 to 2027
// (July 1 to June 30, named for the year it ends).
//
// The budget figure is "Total Available for Spending": the enacted appropriation and supplemental
// budgets, plus retained revenue collected and other statutory spending authority, minus planned
// savings. It is the figure spending is held to; the enacted appropriation alone is in the Budget
// tab's adopted figures, from the same dataset. Spending is "Total Expenses".
//
// Second figure: the Comptroller's own CTHRU Statewide Spending dataset (pegc-naaa, the checkbook
// behind the Payees tab), the General Fund's payments for budget fiscal year 2025, queried here.
import { z } from "zod";
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { checkJson } from "../../../shared/read-json.ts";
import { soqlCents, sodaQueryUrl } from "../../lib/soda.ts";
import {
  reconciliation,
  type ExecutionDocSpec,
  type ExecutionPlaceSpec,
} from "../lib/execution.ts";
import {
  sodaAsOf,
  sodaDocuments,
  sodaMetadataDocument,
  sodaTable,
  type SodaColumn,
  type SodaDataset,
  type SodaTableSpec,
} from "../lib/execution-soda.ts";

const HOST = "https://cthru.data.socrata.com";
const DATASET: SodaDataset = {
  host: HOST,
  id: "kv7m-35wn",
  name: "CTHRU Budgets, Budget Actual With Other Spending Authorization",
};
const PUBLISHER = "Office of the Comptroller of the Commonwealth of Massachusetts";
const TERMS =
  "Public Domain U.S. Government, the license marked on the dataset (cthru.data.socrata.com); attribution: Commonwealth of Massachusetts, Office of the Comptroller";

const YEARS = [2022, 2023, 2024, 2025, 2026, 2027];
const GENERAL_FUND = "0010";

const BUDGET: SodaColumn = {
  field: "total_available_for_spending",
  label: "Total Available for Spending",
  definition:
    "The amount available in an account for expenditure in the fiscal year. Equal to Total Enacted Budget Appropriation + Retained Revenue Collected + Other Spending Authorization minus Planned Savings (9C Spending Cuts).",
};
const SPENT: SodaColumn = {
  field: "total_expenses",
  label: "Total Expenses",
  definition:
    "The total amount expended in the fiscal year; for the current active fiscal year (but not for closed fiscal years), this includes the amount of expenses accrued but not yet paid out as cash to vendors. This gap may occur because there is often a grace period (of up to 45 days) between when an expense is incurred (e.g., when it is billed) and when the payment is made to the vendor.",
};

const table = (fy: number, scope: "all_funds" | "general_fund"): SodaTableSpec => ({
  id: `fy${fy}-${scope === "all_funds" ? "all-funds" : "general-fund"}-department`,
  fiscalYear: fy,
  scope,
  basisKey: scope === "all_funds" ? "ma-cthru-all-accounts" : "ma-cthru-general-fund",
  basis:
    scope === "all_funds"
      ? "Every appropriation account in CTHRU Budgets, in every fund: each account's total available for spending and its total expenses for the fiscal year."
      : "The appropriation accounts of the General Fund (fund 0010) in CTHRU Budgets: each account's total available for spending and its total expenses for the fiscal year.",
  dimension: "department",
  title:
    scope === "all_funds"
      ? "Spending authority and spending by department, all funds"
      : "Spending authority and spending by department, General Fund",
  budgetKind: "available",
  where: `fiscal_year=${fy}${scope === "general_fund" ? ` AND fund_number='${GENERAL_FUND}'` : ""}`,
  group: "department_name",
  columns: { budget: BUDGET, spent: SPENT, encumbered: null },
  aliases: ALIASES,
});

/** The one department the dataset writes in mixed capitals, which the tidying keeps as written. */
const ALIASES: Readonly<Record<string, string>> = {
  "EXECUTIVE OFFICE OF HEALTH and HUMAN SERVICES": "Executive Office of Health and Human Services",
};

const TABLES = YEARS.flatMap((fy) => [table(fy, "all_funds"), table(fy, "general_fund")]);

/** The checkbook's General Fund payments for one budget fiscal year: in total and by department. */
const spendingDoc = (fy: number, part: "total" | "department"): ExecutionDocSpec => ({
  id: `spending-fy${fy}-general-fund-${part}`,
  title: `CTHRU Statewide Spending (cthru.data.socrata.com pegc-naaa): General Fund (fund 0010) payments, budget fiscal year ${fy}, ${part === "total" ? "summed" : "summed by department"} (SoQL query)`,
  url: sodaQueryUrl(
    HOST,
    "pegc-naaa",
    "json",
    part === "total"
      ? `SELECT sum(amount) AS amount, count(*) AS rows WHERE budget_fiscal_year=${fy} AND fund_code='${GENERAL_FUND}'`
      : `SELECT department AS label, sum(amount) AS amount WHERE budget_fiscal_year=${fy} AND fund_code='${GENERAL_FUND}' GROUP BY department ORDER BY department LIMIT 50000`,
  ),
  format: "json",
  file: `spending-fy${fy}-general-fund-${part}.json`,
  coversYear: fy,
});

const COMPARED_YEAR = 2025;

/** "DEPARTMENT OF REVENUE (DOR)" and "DEPARTMENT OF REVENUE" are one department. */
const deptKey = (name: string) =>
  name
    .replace(/\s*\([A-Z0-9]+\)\s*$/, "")
    .replace(/&/g, " and ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const money = (n: number) => `$${(n / 1e9).toFixed(2)} billion`;

export const massachusettsExecution: ExecutionPlaceSpec = {
  placeId: "25",
  placeName: "Massachusetts",
  fiscalYearStartMonth: 7,
  publisher: PUBLISHER,
  dataset: {
    title:
      "CTHRU Budgets, Budget Actual With Other Spending Authorization (cthru.data.socrata.com)",
    url: "https://cthru.data.socrata.com/d/kv7m-35wn",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2027),
    ...TABLES.flatMap((t) => sodaDocuments(DATASET, t)),
    spendingDoc(COMPARED_YEAR, "total"),
    spendingDoc(COMPARED_YEAR, "department"),
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date cthru.data.socrata.com last updated the dataset's rows",
      startMonth: 7,
    };
    const tables = TABLES.map((t) => sodaTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const missing = TABLES.filter((s) => !tables.some((t) => t.id === s.id)).map((s) => ({
      fiscalYear: s.fiscalYear,
      scope: s.scope,
      what: "year",
      reason: `CTHRU Budgets has no rows for fiscal year ${s.fiscalYear} in its latest update.`,
    }));
    const gf = tables.find((t) => t.id === `fy${COMPARED_YEAR}-general-fund-department`);
    if (gf === undefined) throw new Error(`no FY ${COMPARED_YEAR} General Fund table`);
    const rows = z.array(z.record(z.string(), z.string()));
    const totalDoc = spendingDoc(COMPARED_YEAR, "total");
    const paid = checkJson(ctx.json(totalDoc.id), rows.length(1), totalDoc.id)[0] ?? {};
    const paidTotal = Math.round(soqlCents(paid.amount) / 100);
    // The departments that make most of the difference, from the two datasets' own sums.
    const byDept = checkJson(
      ctx.json(spendingDoc(COMPARED_YEAR, "department").id),
      rows,
      "spending by department",
    );
    const paidBy = new Map<string, number>();
    for (const r of byDept)
      paidBy.set(deptKey(r.label ?? ""), Math.round(soqlCents(r.amount) / 100));
    const gaps = gf.lines
      .map((l) => ({ name: l.name, gap: (l.spent ?? 0) - (paidBy.get(deptKey(l.original)) ?? 0) }))
      .sort((a, b) => b.gap - a.gap)
      .slice(0, 3);
    return {
      tables,
      missing,
      reconciliations: [
        reconciliation(gf, {
          id: `fy${COMPARED_YEAR}-checkbook-general-fund`,
          measure: "spent",
          withEncumbered: false,
          other: {
            amount: paidTotal,
            label: `CTHRU Statewide Spending (the checkbook): General Fund payments, budget fiscal year ${COMPARED_YEAR}`,
            sourceId: `budget-execution-25-${totalDoc.id}`,
            where: `${totalDoc.title}: ${totalDoc.url}`,
          },
          explanation: [
            "Both datasets are the Comptroller's, from the same accounting system, but count different things: CTHRU Budgets' Total Expenses is what was expended from the year's appropriation accounts (its definition is quoted with the table); CTHRU Statewide Spending lists payment lines, and the Comptroller publishes no definition of what it includes or leaves out. The difference is recorded here, not explained away.",
            `By department, the budget dataset is larger mostly in ${gaps.map((g) => `${g.name} (${money(g.gap)})`).join(", ")}.`,
            'Department names are matched between the two datasets after removing the spending dataset\'s department codes ("Department of Revenue (DOR)"); a name that does not match counts in full.',
          ],
        }),
      ],
      notes: [
        "The budget figure is each account's total available for spending (the enacted appropriation and supplemental budgets, plus retained revenue collected and other spending the law authorizes, less planned savings). The Budget tab's adopted figures are the enacted appropriation alone (Original Enacted Budget), from the same dataset; the two are not compared.",
        "For the fiscal year in progress, Total Expenses includes expenses accrued but not yet paid; for closed years it does not.",
      ],
    };
  },
};
