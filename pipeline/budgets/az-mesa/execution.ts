// Mesa: the amended budget and actual expenditures by department, for all funds and the General
// Fund, from the City's "Open Budget Expenses" dataset on data.mesaaz.gov (29q3-4ewh), fiscal years
// 2022 to 2027 (July 1 to June 30, named for the year it ends).
//
// Second figure: the FY 2025 ACFR's citywide budgetary comparison schedule (governmental and
// enterprise funds, the level at which Mesa's budget is legally adopted): its final budget and its
// actual expenditures on the budgetary basis.
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { acfrFigure } from "../lib/execution-acfr.ts";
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
  type SodaDataset,
  type SodaTableSpec,
} from "../lib/execution-soda.ts";

const DATASET: SodaDataset = {
  host: "https://data.mesaaz.gov",
  id: "29q3-4ewh",
  name: "Open Budget Expenses",
};

const TERMS =
  "Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States (https://creativecommons.org/licenses/by-nc-sa/3.0/us/): the dataset's license is 'See Terms of Use', and the portal's terms link (https://www.mesaaz.gov/Government/ADA-Policies-Disclaimer, 'Copyright') says content on City of Mesa websites is governed by this license. The dataset describes the data as unaudited, for informational purposes only, and possibly with omissions. Attribution: City of Mesa open data portal (data.mesaaz.gov), Office of Management and Budget.";

const YEARS = [2022, 2023, 2024, 2025, 2026, 2027];

const table = (fy: number, scope: "all_funds" | "general_fund"): SodaTableSpec => ({
  id: `fy${fy}-${scope === "all_funds" ? "all-funds" : "general-fund"}-department`,
  fiscalYear: fy,
  scope,
  basisKey: scope === "all_funds" ? "mesa-open-budget-all" : "mesa-open-budget-general-fund",
  basis:
    scope === "all_funds"
      ? "Every row of the dataset for the fiscal year: the operating budget and the capital improvement program, in every fund the City budgets. Internal transfers and accounting adjustments are not included (the dataset's description)."
      : 'The rows whose fund category is "General Fund": operating budget and capital improvement program. Internal transfers and accounting adjustments are not included (the dataset\'s description).',
  dimension: "department",
  title:
    scope === "all_funds"
      ? "Amended budget and spending by department, all funds"
      : "Amended budget and spending by department, General Fund",
  budgetKind: "revised",
  where: `fiscal_year=${fy}${scope === "general_fund" ? " AND fund_category='General Fund'" : ""}`,
  group: "department_name",
  columns: {
    budget: {
      field: "amended_budget",
      label: "Amended Budget",
      definition:
        "Represents amendments to the adopted budget to realign resources within the departments to achieve the desired results per the department's operational plan.",
    },
    spent: {
      field: "actual_expenditures",
      label: "Actual Expenditures",
      definition: "The transactions amount",
    },
    encumbered: null,
  },
});

const TABLES = YEARS.flatMap((fy) => [table(fy, "all_funds"), table(fy, "general_fund")]);

const ACFR: ExecutionDocSpec = {
  id: "acfr-fy2025",
  title: "City of Mesa, Annual Comprehensive Financial Report, fiscal year ended June 30, 2025",
  url: "https://www.mesaaz.gov/files/assets/public/v/1/government/accounting/fy2025-city-of-mesa-acfr-final.pdf",
  format: "pdf",
  file: "acfr-fy2025.pdf",
  coversYear: 2025,
  publisher: "City of Mesa, Financial Services",
  terms:
    "Public record (City of Mesa, Financial Services, https://www.mesaaz.gov/Government/Finance/Accounting); City of Mesa web content is under Creative Commons Attribution-NonCommercial-ShareAlike 3.0 United States",
  seedFrom: "checkbooks/0446000",
};

const SCHEDULE = {
  doc: ACFR.id,
  page: 126,
  mustContain: [
    "Budgetary Comparison Schedule (Non-GAAP Basis)",
    "Combined Governmental & Enterprise Funds",
    "For the Fiscal year Ended June 30, 2025",
    "(In thousands)",
  ],
  row: /^City Total Expenditures\s/,
  scale: 1000,
};

const DIFFERENCES = [
  "The dataset leaves out internal transfers and accounting adjustments and calls itself unaudited and possibly incomplete (its description); the ACFR's schedule is audited and on the City's budgetary (modified cash) basis.",
  "The dataset is updated monthly and shows activity under each department's current assignment; the ACFR closes the year at June 30, 2025.",
];

export const mesaExecution: ExecutionPlaceSpec = {
  placeId: "0446000",
  placeName: "Mesa",
  fiscalYearStartMonth: 7,
  publisher: "City of Mesa, Office of Management and Budget",
  dataset: {
    title: "Open Budget Expenses (data.mesaaz.gov)",
    url: "https://data.mesaaz.gov/d/29q3-4ewh",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2027),
    ...TABLES.flatMap((t) => sodaDocuments(DATASET, t)),
    ACFR,
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date data.mesaaz.gov last updated the dataset's rows",
      startMonth: 7,
    };
    const tables = TABLES.map((t) => sodaTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const missing = TABLES.filter((s) => !tables.some((t) => t.id === s.id)).map((s) => ({
      fiscalYear: s.fiscalYear,
      scope: s.scope,
      what: "year",
      reason: `The dataset has no rows for fiscal year ${s.fiscalYear} in its latest update.`,
    }));
    const all2025 = tables.find((t) => t.id === "fy2025-all-funds-department");
    if (all2025 === undefined) throw new Error("no FY 2025 all-funds table");
    const final = acfrFigure(ctx, {
      ...SCHEDULE,
      column: 1,
      columnLabel: "Budgeted Amounts, Final",
    });
    const actual = acfrFigure(ctx, {
      ...SCHEDULE,
      column: 2,
      columnLabel: "Actual-Budgetary Basis",
    });
    const sourceId = `budget-execution-0446000-${ACFR.id}`;
    return {
      tables,
      missing,
      reconciliations: [
        reconciliation(all2025, {
          id: "fy2025-acfr-budget",
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: final.amount,
            label:
              "FY 2025 ACFR, citywide budgetary comparison schedule: final budgeted expenditures",
            sourceId,
            where: final.where,
          },
          explanation: [
            "Mesa adopts its budget at the citywide level, for all governmental and enterprise funds together (the schedule's note); the dataset's amended budget for the year adds to the same total.",
          ],
        }),
        reconciliation(all2025, {
          id: "fy2025-acfr-spent",
          measure: "spent",
          withEncumbered: false,
          other: {
            amount: actual.amount,
            label:
              "FY 2025 ACFR, citywide budgetary comparison schedule: actual expenditures, budgetary basis",
            sourceId,
            where: actual.where,
          },
          explanation: DIFFERENCES,
        }),
      ],
      notes: [
        "Mesa's budget is adopted for the City as a whole, and the amended budget realigns it among departments; the all-funds total includes the capital improvement program and contingency, which are budgeted in full and spent as projects proceed.",
      ],
    };
  },
};
