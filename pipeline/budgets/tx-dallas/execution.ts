// Dallas: the current budget against expenses and encumbrances by department (appropriation), for
// the General Fund, from the City's "Operating Budget" dataset on dallasopendata.com (e2fs-y4nb),
// budget years 2026 and 2027 (October 1 to September 30, named for the year it ends; the dataset
// holds no others). The dataset's own columns describe only the budget ("Current Budget"); the
// encumbrance and expense columns are defined in the data dictionary attached to it, which the
// tables quote word for word.
//
// General Fund only: the other fund types include internal service funds, whose charges to the
// departments are also those departments' expenses, and bond programs that carry expenses with no
// budget in the dataset.
//
// Second figure: the adopted budget book's General Fund expenses by department total (the Budget
// tab), for both years.
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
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
  host: "https://www.dallasopendata.com",
  id: "e2fs-y4nb",
  name: "Operating Budget",
};

const TERMS =
  "Open Data Commons Attribution License 1.0 (http://opendatacommons.org/licenses/by/1.0/), the dataset's license on Dallas OpenData; attribution: City of Dallas. The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.";

const DICTIONARY: ExecutionDocSpec = {
  id: "data-dictionary",
  title: "Open Budget Data Dictionary Expense (PDF), the data dictionary attached to the dataset",
  url: "https://www.dallasopendata.com/api/views/e2fs-y4nb/files/75c005b3-9bdb-46eb-8053-9a0b1cef9781?download=true&filename=open-budget-data-dictionary%20-%20Expense.pdf",
  format: "pdf",
  file: "data-dictionary.pdf",
  coversYear: 2027,
};

const YEARS = [2026, 2027];

const table = (fy: number): SodaTableSpec => ({
  id: `fy${fy}-general-fund-department`,
  fiscalYear: fy,
  scope: "general_fund",
  basisKey: "dallas-operating-budget-general-fund",
  basis:
    'The rows whose fund type is "General Fund" (GNFD): the data dictionary\'s "general operating fund of the City".',
  dimension: "department",
  title: "Current budget and spending by department, General Fund",
  budgetKind: "revised",
  where: `bfy='${fy}' AND ftyp='GNFD'`,
  group: "appropriation",
  columns: {
    budget: { field: "budcurr", label: "Current Budget", definition: "Current Budget" },
    spent: {
      field: "expbfy",
      label: "Expense",
      definition: "Total amount expensed to date",
    },
    encumbered: {
      field: "encbfy",
      label: "Encumbrance",
      definition: "Commitment of appropriated funds to purchase an item or service",
    },
  },
  dictionary: { doc: DICTIONARY.id, page: 1 },
});

const TABLES = YEARS.map(table);

export const dallasExecution: ExecutionPlaceSpec = {
  placeId: "4819000",
  placeName: "Dallas",
  fiscalYearStartMonth: 10,
  publisher: "City of Dallas",
  dataset: {
    title: "Operating Budget (dallasopendata.com)",
    url: "https://www.dallasopendata.com/d/e2fs-y4nb",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2027),
    DICTIONARY,
    ...TABLES.flatMap((t) => sodaDocuments(DATASET, t)),
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date dallasopendata.com last updated the dataset's rows",
      startMonth: 10,
    };
    const tables = TABLES.map((t) => sodaTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const firstLatest = tables.find((t) => t.fiscalYear === 2027);
    return {
      tables,
      missing: [],
      reconciliations: tables.map((t) => {
        const book = adoptedBookTotal(
          "4819000",
          `fy${t.fiscalYear}`,
          t.fiscalYear,
          "general-fund",
          "general_fund",
        );
        return reconciliation(t, {
          id: `fy${t.fiscalYear}-adopted-general-fund`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: `The adopted budget's General Fund expenses by department, fiscal ${t.fiscalYear} (the Budget tab's figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: [
            t.total.budget === book.amount
              ? "The current budget at the data's date equals the adopted budget: no amendment had changed the General Fund's total."
              : "The dataset's current budget is the budget as amended during the year (the dictionary's \"Current Budget\"); the book's figure is the budget as adopted.",
          ],
        });
      }),
      notes: [
        "The column definitions are the data dictionary's, attached to the dataset: the expense column is the total amount expensed to date, and the encumbrance column commitments of appropriated funds to buy an item or service.",
        ...(firstLatest !== undefined && firstLatest.total.spent === 0
          ? [
              "At the data's date the dataset recorded no fiscal 2027 General Fund expenses yet, only encumbrances.",
            ]
          : []),
        'A few lines are not departments: "Non-Departmental" and "Reserves & Transfers" are the budget\'s own lines.',
      ],
    };
  },
};
