// Austin: the operating budget against expenditures by department and by program, for all funds
// and the General Fund, from the City's "Program Budget Operating Budget Vs Expense Raw Data" on
// data.austintexas.gov (g5k8-8sud). The dataset holds only the current budget year, through the
// quarter its thru_quarter column states: fiscal year 2026 (October 1, 2025 to September 30, 2026)
// through the fourth quarter. Earlier years are not published in this form.
//
// The dataset names its columns "budget" and "expenditures" without defining them, and its General
// Fund budget ($1,485,785,895) is neither of the adopted book's General Fund totals, so the budget
// figure is recorded as unstated. Certain Austin Energy items are left out of the dataset as
// competitive matters (its description).
//
// Second figure: the City's eCheckbook (8c6z-qnmj) for fiscal 2026, which the Payees tab shows; it
// counts payments, not expenditures, across all funds, so the comparison is of scale only.
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { reconciliation, type ExecutionPlaceSpec } from "../lib/execution.ts";
import {
  sodaAsOf,
  sodaDocuments,
  sodaMetadataDocument,
  sodaTable,
  type SodaColumn,
  type SodaDataset,
  type SodaTableSpec,
} from "../lib/execution-soda.ts";
import { checkbookYearTotal } from "../lib/execution-checkbook.ts";

const DATASET: SodaDataset = {
  host: "https://data.austintexas.gov",
  id: "g5k8-8sud",
  name: "Program Budget Operating Budget Vs Expense Raw Data",
};

const TERMS =
  "Public domain: the dataset's license is 'See Terms of Use', and the portal's City of Austin Open Data Terms of Use (https://data.austintexas.gov/stories/s/ranj-cccq) say that, unless noted in the metadata, datasets on the portal are in the public domain and offered free and without restriction; the terms ask that credit be given. Attribution: City of Austin Open Data Portal (data.austintexas.gov), Austin Budget and Organizational Excellence.";

const FY = 2026;
const QUARTER = "4";

const BUDGET: SodaColumn = { field: "budget", label: "budget", definition: null };
const SPENT: SodaColumn = { field: "expenditures", label: "expenditures", definition: null };

const spec = (
  scope: "all_funds" | "general_fund",
  dimension: "department" | "program",
): SodaTableSpec => ({
  id: `fy${FY}-${scope === "all_funds" ? "all-funds" : "general-fund"}-${dimension}`,
  fiscalYear: FY,
  scope,
  basisKey:
    scope === "all_funds" ? "austin-program-budget-all" : "austin-program-budget-general-fund",
  basis:
    scope === "all_funds"
      ? "Every fund in the dataset: the operating budget at the fund, department and unit level, with certain Austin Energy items left out as competitive matters."
      : "The General Fund (fund 1000) only; its reserve funds (1001, 1004) are separate funds and not included.",
  dimension,
  title: `Operating budget and expenditures by ${dimension}, ${scope === "all_funds" ? "all funds" : "General Fund"}`,
  budgetKind: "unstated",
  where: `budget_fiscal_year=${FY} AND thru_quarter='${QUARTER}'${scope === "general_fund" ? " AND fund_code='1000'" : ""}`,
  group: dimension === "program" ? "program_name" : "department_name",
  ...(dimension === "program" ? { parent: "department_name" } : {}),
  columns: { budget: BUDGET, spent: SPENT, encumbered: null },
  notes: [
    "The dataset's own note: base wages are budgeted in the regular-wage categories while leave is recorded in its own categories, and budgeted personnel savings show no expenditures, so a comparison by expense category can look uneven; department and program totals are not affected.",
  ],
});

const TABLES = [
  spec("all_funds", "department"),
  spec("general_fund", "department"),
  spec("all_funds", "program"),
];

export const austinExecution: ExecutionPlaceSpec = {
  placeId: "4805000",
  placeName: "Austin",
  fiscalYearStartMonth: 10,
  publisher: "City of Austin, Budget and Organizational Excellence",
  dataset: {
    title: "Program Budget Operating Budget Vs Expense Raw Data (data.austintexas.gov)",
    url: "https://data.austintexas.gov/d/g5k8-8sud",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, FY),
    ...TABLES.flatMap((t) => sodaDocuments(DATASET, t)),
  ],
  build(ctx) {
    const loaded = sodaAsOf(ctx);
    const asOf = {
      date: loaded,
      basis: `the dataset's thru_quarter column (quarter ${QUARTER}: fiscal months 10 to 12, through September 30, ${FY}), as loaded on data.austintexas.gov on the date shown`,
      startMonth: 10,
    };
    const tables = TABLES.map((t) => sodaTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const missing = TABLES.filter(
      (s) => !tables.some((t) => t.id === s.id) && s.dimension === "department",
    ).map((s) => ({
      fiscalYear: s.fiscalYear,
      scope: s.scope,
      what: "year",
      reason: `The dataset has no rows for fiscal year ${FY} through quarter ${QUARTER} as of ${loaded}.`,
    }));
    for (const fy of [2022, 2023, 2024, 2025, 2027])
      for (const scope of ["all_funds", "general_fund"] as const)
        missing.push({
          fiscalYear: fy,
          scope,
          what: "year",
          reason:
            fy < FY
              ? "The dataset holds only the current budget year; earlier years are not published in this form."
              : `Not yet in the dataset, which holds fiscal year ${FY} through its fourth quarter (as of ${loaded}).`,
        });
    const all = tables.find((t) => t.id === `fy${FY}-all-funds-department`);
    const paid = checkbookYearTotal("4805000", FY);
    return {
      tables,
      missing,
      reconciliations:
        all === undefined || paid === null
          ? []
          : [
              reconciliation(all, {
                id: `fy${FY}-checkbook-all-funds`,
                measure: "spent",
                withEncumbered: false,
                other: {
                  amount: paid.amount,
                  label: `Austin eCheckbook, payments in fiscal ${FY} (the Payees tab)`,
                  sourceId: paid.sourceId,
                  where: paid.where,
                },
                explanation: [
                  "Different measures and scopes: the checkbook lists payment lines from every fund, including debt service, land and capital payments, and leaves out wages and salaries (its notes); this dataset is the operating budget's expenditures, personnel included, without capital budgets.",
                  "Both leave out certain Austin Energy items as competitive matters under Texas Government Code section 552.133, so neither is the utility's whole spending.",
                ],
              }),
            ],
      notes: [
        "Only the current budget year is published, through the latest quarter; fiscal year 2026 is complete through its fourth quarter. The budget column is the dataset's own, which it does not define; it differs from the General Fund totals the adopted book prints.",
      ],
    };
  },
};
