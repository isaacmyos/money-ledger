// Boston: the adopted General Fund budget by program within each department, from the City's
// "Operating Budget" dataset on Analyze Boston (CKAN), fiscal year 2027 (July 1, 2026 to June 30,
// 2027). Budget only: the dataset's actual expense columns are for earlier years (fiscal 2024 and
// 2025) and its fiscal 2026 column is the appropriation, so no year has budget and spending side by
// side. Rows whose fiscal 2027 figure is "#Missing", and the dataset's own total row, are left
// out; the definitions quoted are the dataset's description.
//
// Second figure: the adopted budget book's General Fund total expenditures (Volume I, Table 1),
// read by the budget pipeline (the Budget tab).
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
import { reconciliation, type ExecutionPlaceSpec } from "../lib/execution.ts";
import {
  ckanDocuments,
  ckanPackage,
  ckanPackageDocument,
  ckanTable,
  type CkanResource,
  type CkanTableSpec,
} from "../lib/execution-ckan.ts";

const RESOURCE: CkanResource = {
  api: "https://data.boston.gov/api/3/action",
  pkg: "operating-budget",
  id: "8f2971f0-7a0d-401d-8376-0289e3b810ba",
  name: "Operating Budget (Analyze Boston)",
};

const TERMS =
  "Open Data Commons Public Domain Dedication and License (PDDL), the dataset's license on Analyze Boston; a public record of the City of Boston, Office of Budget Management. The City of Boston's Terms of Use (https://www.boston.gov/government/cabinets/innovation-and-technology/terms-use-and-privacy-policy-city-boston-digital) bind by use with an indemnity; accepted by the site owner on December 15, 2026 (docs/data-terms.md, class B). Nothing was clicked or submitted on the portal.";

const FY = 2027;

const TABLE: CkanTableSpec = {
  id: `fy${FY}-general-fund-program`,
  fiscalYear: FY,
  scope: "general_fund",
  basisKey: "boston-operating-budget-general-fund",
  basis:
    "Every row of the dataset with a fiscal 2027 figure: the expense categories of the City's General Fund appropriations to each department and program.",
  dimension: "program",
  title: "Adopted budget by program, General Fund",
  budgetKind: "adopted",
  where: `"FY27 Budget" ~ '^-?[0-9.]+$'`,
  group: "Program",
  parent: "Dept",
  columns: {
    budget: {
      field: "FY27 Budget",
      label: "FY27 Budget",
      definition:
        "The adopted version reflects the finalized budget accepted by the City Council. The City's budget is planned and built on the program level for each department. This dataset contains expense categories of appropriations to each department and program from the City's General Fund for the year starting July 1, 2026 and ending June 30, 2027.",
    },
    spent: null,
    encumbered: null,
  },
  notes: [
    'Rows whose fiscal 2027 figure is "#Missing" (programs and categories with no fiscal 2027 budget) and the dataset\'s own total row are left out.',
  ],
};

export const bostonExecution: ExecutionPlaceSpec = {
  placeId: "2507000",
  placeName: "Boston",
  fiscalYearStartMonth: 7,
  publisher: "City of Boston, Office of Budget Management",
  dataset: {
    title: "Operating Budget (Analyze Boston)",
    url: `https://data.boston.gov/dataset/${RESOURCE.pkg}`,
    terms: TERMS,
  },
  documents: [ckanPackageDocument(RESOURCE, FY), ...ckanDocuments(RESOURCE, TABLE)],
  build(ctx) {
    const asOf = {
      date: ckanPackage(ctx, RESOURCE).asOf,
      basis: "the date Analyze Boston last changed the dataset's resource",
      startMonth: 7,
    };
    const tables = [ckanTable(ctx, RESOURCE, TABLE, asOf)].filter(
      (t): t is ExecutionTable => t !== null,
    );
    return {
      tables,
      missing: [],
      reconciliations: tables.map((t) => {
        const book = adoptedBookTotal(
          "2507000",
          `fy${FY}`,
          FY,
          "general-fund-operating-budget",
          "general_fund",
        );
        return reconciliation(t, {
          id: `fy${FY}-adopted-general-fund`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: `The adopted budget book's General Fund total expenditures, fiscal ${FY} (the Budget tab's figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: [
            "The book's Table 1 prints the total to a tenth of a million dollars ($4,942.4 million); the dataset's lines are in dollars and cents.",
          ],
        });
      }),
      notes: [
        "Budget only: the dataset's actual expenses are for fiscal 2024 and 2025 and its fiscal 2026 column is that year's appropriation, so no year has its budget and its spending side by side.",
      ],
    };
  },
};
