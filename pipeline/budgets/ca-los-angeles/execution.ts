// Los Angeles: the General Fund's budget and spending by department, from the City Controller's
// "City Budget and Expenditures" dataset on data.lacity.org (uyzw-yi8n), budget fiscal years 2022
// to 2027 (July 1 to June 30, named for the year it ends).
//
// Only the General Fund (fund 100) is read. In the other funds the dataset records spending that
// has no budget in it (the Departments of Water and Power, Airports and Harbor, and the pension
// funds: FY 2025's Power Revenue Fund shows $8.6 billion spent against no budget), so an all-funds
// percent would mean nothing. The dataset counts by budget fiscal year: an appropriation's spending
// "to date" includes what was spent from it after the year ended.
//
// Second figure: the FY 2025 ACFR's General Fund budget-and-actual statement (budgetary basis),
// whose actual expenditures include the encumbrances open at year end.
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
  host: "https://data.lacity.org",
  id: "uyzw-yi8n",
  name: "City Budget and Expenditures",
};

const YEARS = [2022, 2023, 2024, 2025, 2026, 2027];

const TERMS =
  "Creative Commons Attribution 4.0 International (http://creativecommons.org/licenses/by/4.0/legalcode), the license attached to the dataset on data.lacity.org; attribution: Controller (City of Los Angeles, Office of the Controller)";

const table = (fy: number): SodaTableSpec => ({
  id: `fy${fy}-general-fund-department`,
  fiscalYear: fy,
  scope: "general_fund",
  basisKey: "la-general-fund-total-budget",
  basis:
    'The General Fund (fund 100, "General Fund (General Budget)") only: each account\'s total budget and its spending to date, by the budget fiscal year the appropriation belongs to.',
  dimension: "department",
  title: "General Fund budget and spending by department",
  budgetKind: "revised",
  where: `budget_fiscal_year='${fy}' AND fund='100'`,
  group: "department_name",
  columns: {
    budget: {
      field: "total_budget",
      label: "Total Budget",
      definition:
        "Appropriation account amount net of changes and transfers to/from the original budgeted amount",
    },
    spent: {
      field: "total_expenditures",
      label: "Total Expenditures",
      definition: "Total Budget Fiscal Year amount expended from account to date",
    },
    encumbered: {
      field: "encumbrance_amount",
      label: "Encumbrance Amount",
      definition: "Obligation or commitment to pay for a good or service",
    },
  },
});

const ACFR: ExecutionDocSpec = {
  id: "acfr-fy2025",
  title:
    "City of Los Angeles, Annual Comprehensive Financial Report, fiscal year ended June 30, 2025",
  url: "https://pafr25.lacontroller.app/documents/City_of_LA_-_FY25_ACFR_Final.pdf",
  format: "pdf",
  file: "acfr-fy2025.pdf",
  coversYear: 2025,
  publisher: "City of Los Angeles, Office of the Controller",
  terms:
    "Public record (City of Los Angeles Controller, linked from https://controller.lacity.gov/reports)",
  seedFrom: "checkbooks/0644000",
};

/** The FY 2025 statement's page and the two rows the comparison adds. */
const ACFR_PAGE = 68;
const ACFR_TITLE = [
  "Budget and Actual (Non-GAAP Budgetary Basis)",
  "General Fund",
  "For the Fiscal Year Ended June 30, 2025",
  "(amounts expressed in thousands)",
];

export const losAngelesExecution: ExecutionPlaceSpec = {
  placeId: "0644000",
  placeName: "Los Angeles",
  fiscalYearStartMonth: 7,
  publisher: "City of Los Angeles, Office of the Controller",
  dataset: {
    title: "City Budget and Expenditures (data.lacity.org)",
    url: "https://data.lacity.org/d/uyzw-yi8n",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2027),
    ...YEARS.flatMap((fy) => sodaDocuments(DATASET, table(fy))),
    ACFR,
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date data.lacity.org last updated the dataset's rows",
      startMonth: 7,
    };
    const tables = YEARS.map((fy) => sodaTable(ctx, table(fy), asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const missing = YEARS.filter((fy) => !tables.some((t) => t.fiscalYear === fy)).map((fy) => ({
      fiscalYear: fy,
      scope: "general_fund" as const,
      what: "year",
      reason: `The dataset has no General Fund rows for budget fiscal year ${fy} in its latest update.`,
    }));
    const fy2025 = tables.find((t) => t.fiscalYear === 2025);
    if (fy2025 === undefined) throw new Error("no FY 2025 table to compare with the ACFR");
    const cell = (row: RegExp, label: string) =>
      acfrFigure(ctx, {
        doc: ACFR.id,
        page: ACFR_PAGE,
        mustContain: ACFR_TITLE,
        row,
        column: 2,
        columnLabel: `Actual Amounts (Budgetary Basis)${label}`,
        scale: 1000,
      });
    const expenditures = cell(/^TOTAL EXPENDITURES\s/, "");
    const transfers = cell(/^Transfers to Other Funds\s/, "");
    const actual = expenditures.amount - transfers.amount;
    return {
      tables,
      missing,
      reconciliations: [
        reconciliation(fy2025, {
          id: "fy2025-acfr-general-fund",
          measure: "spent",
          withEncumbered: true,
          other: {
            amount: actual,
            label:
              "FY 2025 ACFR, General Fund budget and actual (budgetary basis): total expenditures plus transfers to other funds",
            sourceId: `budget-execution-0644000-${ACFR.id}`,
            where: `${expenditures.where}; plus ${transfers.where} (printed as a negative)`,
          },
          explanation: [
            "The ACFR counts a year's budgetary expenditures as its cash disbursements plus the appropriations still encumbered at June 30, 2025 (Notes to the Basic Financial Statements, budgetary data). The comparison therefore adds the dataset's open encumbrances to its spending.",
            "The dataset counts each appropriation's spending to the date it was last updated, including payments made after June 30, 2025 from FY 2025 appropriations, and its encumbrances as they stand now; the ACFR closes the year at June 30, 2025, and lapsed FY 2025 encumbrances of $57.3 million.",
            "The ACFR leaves out interfund loan repayments made without an appropriation (they are not budgetary transactions), and groups expenditures by function, not department.",
          ],
        }),
      ],
      notes: [
        "General Fund only: the dataset records spending without any budget in the funds of the Departments of Water and Power, Airports and Harbor, the pension funds and others, so the City's all-funds spending is not set against a budget here.",
        "By budget fiscal year: an appropriation's spending to date includes what was spent from it after its year ended, and the budget fiscal year of a continuing appropriation is the year it was made.",
      ],
    };
  },
};
