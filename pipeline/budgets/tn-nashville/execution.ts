// Nashville: budgeted and actual expenses by department, for the six funds the dataset holds (the
// funds Metro appropriates in its operating budget) and for the General Services District General
// Fund, from Metro's "Metro Budget to Actual Expenses (FY2010 - Present)" layer on data.nashville.gov,
// fiscal years 2021 to 2025 (July 1 to June 30, named for the year it ends). The layer is updated
// once a year, after a fiscal year ends; its metadata document says the data agrees with Metro's
// audited financial statements.
//
// Second figure: the adopted budget ordinance's "Summary Of Appropriations In Appropriated Funds",
// read by the budget pipeline (the Budget tab), for the same funds and for the GSD General Fund.
import type { ExecutionReconciliation, ExecutionTable } from "../../../schema/budgets.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
import {
  reconciliation,
  type ExecutionDocSpec,
  type ExecutionPlaceSpec,
} from "../lib/execution.ts";
import {
  arcgisAsOf,
  arcgisDocuments,
  arcgisLayerDocument,
  arcgisTable,
  type ArcgisLayer,
  type ArcgisTableSpec,
} from "../lib/execution-arcgis.ts";

const LAYER: ArcgisLayer = {
  url: "https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Metro_Budget_to_Actual_Expenses_(FY2010_-_Present)_/FeatureServer/0",
  name: "Metro Budget to Actual Expenses (FY2010 - Present)",
};

const TERMS =
  "Published under Metro Nashville's Open Data Executive Order, as the item's license field says (https://www.nashville.gov/departments/metro-clerk/legal-resources/executive-orders/mayor-freddie-oconnell/fo018); Metro's website Terms of Service (https://www.nashville.gov/departments/government/terms-service) set Tennessee law, exclusive venue in the Davidson County courts and a time limit on claims, accepted by the site owner on December 15, 2026. Data provided by the Department of Finance. Nothing was clicked or submitted.";

/** The layer's metadata document (the item description links it), which defines the columns too. */
const METADATA: ExecutionDocSpec = {
  id: "metadata-pdf",
  title:
    "Metro Budget to Actual Expenses (FY2010-Present) Metadata, version 2.0 (Metro Nashville open data, PDF)",
  url: "https://www.arcgis.com/sharing/rest/content/items/d3760982e1034a2a8bf64b26d7f27ba9/data",
  format: "pdf",
  file: "metadata.pdf",
  coversYear: 2025,
};

const YEARS = [2021, 2022, 2023, 2024, 2025];
const GSD_GENERAL = 10101;

const table = (fy: number, scope: "all_funds" | "general_fund"): ArcgisTableSpec => ({
  id: `fy${fy}-${scope === "all_funds" ? "all-funds" : "general-fund"}-department`,
  fiscalYear: fy,
  scope,
  basisKey: scope === "all_funds" ? "nashville-budget-to-actual-all" : "nashville-gsd-general-fund",
  basis:
    scope === "all_funds"
      ? "Every row of the dataset for the fiscal year: the six funds it holds, the funds Metro appropriates in its operating budget (the General Services District and Urban Services District general funds, Metro Nashville Public Schools' general purpose fund, and their three debt service funds)."
      : `The rows of fund ${GSD_GENERAL}, the General Services District General Fund. The Urban Services District General Fund is counted in all funds only.`,
  dimension: "department",
  title:
    scope === "all_funds"
      ? "Budget and spending by department, all funds in the dataset"
      : "Budget and spending by department, GSD General Fund",
  budgetKind: "unstated",
  where: scope === "all_funds" ? "1=1" : `Fund=${GSD_GENERAL}`,
  group: "Department_Description",
  aliases: { Mnps: "MNPS" },
  columns: {
    budget: {
      field: `FY${fy}_Budgeted_Expenses`,
      label: `FY${fy} Budgeted Expenses`,
      definition: `Budgeted expenses for fiscal year ${fy}, in dollars.`,
    },
    spent: {
      field: `FY${fy}_Actual_Expenses`,
      label: `FY${fy} Actual Expenses`,
      definition: `Actual expenses for fiscal year ${fy}, in dollars.`,
    },
    encumbered: null,
  },
});

const TABLES = YEARS.flatMap((fy) => [table(fy, "all_funds"), table(fy, "general_fund")]);

/** The budget pipeline's cycle files hold the adopted ordinance from fiscal 2022 on. */
const BOOK_YEARS = new Set([2022, 2023, 2024, 2025]);

const BOOK_DIFFERENCE = [
  "The dataset doesn't say whether its budgeted expenses are the budget as adopted or as amended during the year; the ordinance's figure is the budget as adopted.",
];

export const nashvilleExecution: ExecutionPlaceSpec = {
  placeId: "4752004",
  placeName: "Nashville",
  fiscalYearStartMonth: 7,
  publisher: "Metropolitan Government of Nashville and Davidson County, Department of Finance",
  dataset: {
    title: "Metro Budget to Actual Expenses (FY2010 - Present) (data.nashville.gov)",
    url: "https://data.nashville.gov/datasets/eed2428238124a05afd72bfa047fdcfa",
    terms: TERMS,
  },
  documents: [
    arcgisLayerDocument(LAYER, 2025),
    METADATA,
    ...TABLES.flatMap((t) => arcgisDocuments(LAYER, t)),
  ],
  build(ctx) {
    // The metadata document must still print the definition the tables quote.
    const meta = ctx.pageText(METADATA.id, 2).replace(/\s+/g, " ");
    if (
      !meta.includes("FY25 Budgeted Expenses Number Total budgeted expenses for this fiscal year")
    )
      throw new Error("Nashville's metadata document no longer defines the budgeted expenses");
    const asOf = {
      date: arcgisAsOf(ctx),
      basis: "the date the layer's data was last edited",
      startMonth: 7,
    };
    const tables = TABLES.map((t) => arcgisTable(ctx, t, asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    const reconciliations: ExecutionReconciliation[] = tables
      .filter((t) => BOOK_YEARS.has(t.fiscalYear))
      .map((t) => {
        const gf = t.scope === "general_fund";
        const book = adoptedBookTotal(
          "4752004",
          `fy${t.fiscalYear}`,
          t.fiscalYear,
          gf ? "gsd-general-fund-expenditures" : "budgetary-funds",
          gf ? "general_fund" : "all_funds",
        );
        return reconciliation(t, {
          id: `fy${t.fiscalYear}-${gf ? "gsd-general-fund" : "operating-funds"}-ordinance`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: gf
              ? `The adopted budget ordinance's GSD General Fund appropriations, fiscal ${t.fiscalYear} (the Budget tab's figure)`
              : `The adopted budget ordinance's appropriations in appropriated funds, fiscal ${t.fiscalYear} (the Budget tab's figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: BOOK_DIFFERENCE,
        });
      });
    return {
      tables,
      reconciliations,
      missing: [2026].flatMap((fy) =>
        (["all_funds", "general_fund"] as const).map((scope) => ({
          fiscalYear: fy,
          scope,
          what: "year",
          reason: `The dataset is updated once a year, after a fiscal year ends; at its latest update it had no column for fiscal year ${fy}.`,
        })),
      ),
      notes: [
        "Metro's metadata document says the data comes from its financial system (Oracle R12), is checked by the data owners and agrees with Metro's audited financial statements, and is updated once a year at the end of a fiscal year.",
        "Spending can be larger than the budgeted expenses, as the dataset records them: in fiscal 2021, for example, debt service shows $681 million of actual expenses against a $227 million budget, and the schools (MNPS) $1.22 billion against $1.05 billion; the dataset doesn't say why.",
      ],
    };
  },
};
