// Delaware: the appropriated expense budget by appropriation unit within each department, for all
// appropriated funds and for the General Fund, from the Office of Management and Budget's "Annual
// Appropriated Expense and Positions Budgets" dataset on data.delaware.gov (2fby-ie7g), fiscal
// years 2025 and 2026 (July 1 to June 30, named for the year it ends). Budget only: the dataset
// holds what the operating budget acts appropriate, not what was spent.
//
// The dataset states its amounts in thousands, rounded to one decimal place, so each line is
// exact to $100.
//
// Second figure: Section 1 of each year's Budget Act, read by the budget pipeline (the Budget tab):
// its General Fund total and its total of appropriated funds.
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
import { reconciliation, type ExecutionPlaceSpec } from "../lib/execution.ts";
import {
  sodaAsOf,
  sodaDocuments,
  sodaMetadataDocument,
  sodaTable,
  type SodaDataset,
  type SodaTableSpec,
} from "../lib/execution-soda.ts";

const DATASET: SodaDataset = {
  host: "https://data.delaware.gov",
  id: "2fby-ie7g",
  name: "Annual Appropriated Expense and Positions Budgets",
};

const TERMS =
  "No license is marked on the dataset; a public record of the State of Delaware (attribution: Office of Management and Budget, Budget Development and Planning). The Delaware Open Data Portal's terms are a plain disclaimer that puts no obligation on the user (docs/data-terms.md, class A). The Socrata platform's terms (Tyler Technologies, class B) were accepted by the site owner on December 15, 2026, with every class-B term. Nothing was clicked or submitted on the portal.";

const YEARS = [2025, 2026];

const table = (fy: number, scope: "all_funds" | "general_fund"): SodaTableSpec => ({
  id: `fy${fy}-${scope === "all_funds" ? "all-funds" : "general-fund"}-program`,
  fiscalYear: fy,
  scope,
  basisKey: scope === "all_funds" ? "de-appropriated-funds" : "de-general-fund",
  basis:
    scope === "all_funds"
      ? "Every expense row of the dataset for the year: the General Fund, Appropriated Special Funds and Transportation Trust Fund operating funds the Budget Act appropriates. Non-appropriated special funds (federal funds among them) are not in it."
      : 'The expense rows whose fund is "GF", the General Fund: in the dataset\'s words, the primary fund of the State.',
  dimension: "program",
  title:
    scope === "all_funds"
      ? "Appropriated budget by appropriation unit, all funds appropriated"
      : "Appropriated budget by appropriation unit, General Fund",
  budgetKind: "adopted",
  where: `fiscalyear=${fy} AND budgettype='EXP'${scope === "general_fund" ? " AND fund='GF'" : ""}`,
  group: "apu",
  parent: "department",
  columns: {
    budget: {
      field: "amount",
      label: "Amount",
      definition: "EXP - Dollar Amount Appropriated POS - FTEs authorized",
    },
    spent: null,
    encumbered: null,
  },
  scale: 1000,
  notes: [
    "The rows are expense budgets (EXP) only; the same column holds positions (FTEs) on the dataset's position rows, which are left out.",
  ],
});

const TABLES = YEARS.flatMap((fy) => [table(fy, "all_funds"), table(fy, "general_fund")]);

export const delawareExecution: ExecutionPlaceSpec = {
  placeId: "10",
  placeName: "Delaware",
  fiscalYearStartMonth: 7,
  publisher: "State of Delaware, Office of Management and Budget",
  dataset: {
    title: "Annual Appropriated Expense and Positions Budgets (data.delaware.gov)",
    url: "https://data.delaware.gov/d/2fby-ie7g",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2026),
    ...TABLES.flatMap((t) => sodaDocuments(DATASET, t)),
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date data.delaware.gov last updated the dataset's rows",
      startMonth: 7,
    };
    const tables = TABLES.map((t) => sodaTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    return {
      tables,
      missing: [],
      reconciliations: tables.map((t) => {
        const gf = t.scope === "general_fund";
        const book = adoptedBookTotal(
          "10",
          `fy${t.fiscalYear}`,
          t.fiscalYear,
          gf ? "budget-act-general-fund" : "budget-act-appropriated-funds",
          gf ? "general_fund" : "all_funds",
        );
        return reconciliation(t, {
          id: `fy${t.fiscalYear}-${gf ? "general-fund" : "appropriated-funds"}-budget-act`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: `The Budget Act's Section 1 ${gf ? "General Fund" : "appropriated funds"} total, fiscal ${t.fiscalYear} (the Budget tab's figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: [
            "The dataset reflects funding as enacted in the final operating budget act; it says it differs from Section 1 where a later appropriation act (a Grant-in-Aid Act, for example) amended the year's operating budget.",
          ],
        });
      }),
      notes: [
        "Budget only: the dataset holds what the operating budget acts appropriate, not what was spent.",
        "The dataset states amounts in thousands of dollars, rounded to one decimal place, so each line is exact to $100.",
      ],
    };
  },
};
