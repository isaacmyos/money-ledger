// San Francisco: the adopted budget by program within each department, from the Controller's
// "Budget" dataset on data.sfgov.org (xdgd-c79v), the data behind each Annual Appropriation
// Ordinance (AAO): fiscal years 2026 and 2027 (July 1 to June 30, named for the year it ends).
//
// Budget only. The Controller's "Spending and Revenue" dataset (bpnb-jwfb) records actual
// spending from the City's financial system, but its fiscal 2025 spending outside the related
// government units ($18.2 billion) is more than the whole AAO ($15.9 billion), and neither
// dataset's description says how the two relate, so they are not set against each other here.
//
// The program lines add up to the AAO's net total uses, which the budget pipeline read from the
// ordinance itself (the comparison below). A few lines are negative, as the dataset has them.
import type { ExecutionTable } from "../../../schema/budgets.ts";
import { adoptedBookTotal } from "../lib/execution-book.ts";
import { sodaQueryUrl } from "../../lib/soda.ts";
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

const DATASET: SodaDataset = { host: "https://data.sfgov.org", id: "xdgd-c79v", name: "Budget" };

const TERMS =
  "Open Data Commons Public Domain Dedication and License (PDDL) 1.0 (http://opendatacommons.org/licenses/pddl/1.0/), as the dataset's license field says. Attribution given by the publisher: SF Controller's Office (http://openbook.sfgov.org).";

const YEARS = [2026, 2027];

const table = (fy: number): SodaTableSpec => ({
  id: `fy${fy}-all-funds-program`,
  fiscalYear: fy,
  scope: "all_funds",
  basisKey: "sf-aao-net",
  basis:
    "Every spending row of the Annual Appropriation Ordinance's data for the year, in every fund; the rows add up to the ordinance's net total uses.",
  dimension: "program",
  title: "Adopted budget by program, all funds",
  budgetKind: "adopted",
  where: `fiscal_year='${fy}' AND revenue_or_spending='Spending'`,
  group: "program",
  parent: "department",
  columns: {
    budget: {
      field: "budget",
      label: "Budget",
      definition:
        "The amount published in the City and County of San Francisco's Annual Appropriation Ordinance.",
    },
    spent: null,
    encumbered: null,
  },
});

/** The receipt for the spending figure the notes cite: fiscal 2025 spending, related units left out. */
const SPENDING_2025: ExecutionDocSpec = {
  id: "spending-fy2025-total",
  title:
    "Spending and Revenue (data.sfgov.org bpnb-jwfb): spending in fiscal year 2025, rows not marked as related government units, summed (SoQL query)",
  url: sodaQueryUrl(
    "https://data.sfgov.org",
    "bpnb-jwfb",
    "json",
    "SELECT sum(amount) AS amount, count(*) AS rows WHERE fiscal_year='2025' AND revenue_or_spending='Spending' AND related_govt_units='NO'",
  ),
  format: "json",
  file: "spending-fy2025-total.json",
  coversYear: 2025,
};

const CYCLES: Record<number, string> = { 2026: "fy2026", 2027: "fy2027" };

export const sanFranciscoExecution: ExecutionPlaceSpec = {
  placeId: "0667000",
  placeName: "San Francisco",
  fiscalYearStartMonth: 7,
  publisher: "City and County of San Francisco, Office of the Controller",
  dataset: {
    title: "Budget (data.sfgov.org)",
    url: "https://data.sfgov.org/d/xdgd-c79v",
    terms: TERMS,
  },
  documents: [
    sodaMetadataDocument(DATASET, 2027),
    ...YEARS.flatMap((fy) => sodaDocuments(DATASET, table(fy))),
    SPENDING_2025,
  ],
  build(ctx) {
    const asOf = {
      date: sodaAsOf(ctx),
      basis: "the date data.sfgov.org last updated the dataset's rows",
      startMonth: 7,
    };
    const tables = YEARS.map((fy) => sodaTable(ctx, table(fy), asOf)).filter(
      (t): t is ExecutionTable => t !== null,
    );
    return {
      tables,
      missing: [],
      reconciliations: tables.map((t) => {
        const book = adoptedBookTotal(
          "0667000",
          CYCLES[t.fiscalYear] ?? "",
          t.fiscalYear,
          "net-total-sources-uses",
        );
        return reconciliation(t, {
          id: `fy${t.fiscalYear}-aao-total`,
          measure: "budget",
          withEncumbered: false,
          other: {
            amount: book.amount,
            label: `The adopted Annual Appropriation Ordinance's net total uses, fiscal ${t.fiscalYear} (the Budget tab's adopted all-funds figure)`,
            sourceId: book.sourceId,
            where: book.where,
          },
          explanation: [
            "Both are the Annual Appropriation Ordinance: the dataset is its data, by department, program, fund and object, and the Budget tab's figure is read from the ordinance's consolidated schedule of sources and uses.",
          ],
        });
      }),
      notes: [
        "Budget only: the Controller's Spending and Revenue dataset records more spending in fiscal 2025 ($18.2 billion outside the related government units; its query is among this file's documents) than the whole Appropriation Ordinance ($15.9 billion), and neither dataset says how the two relate, so actual spending is not set against these figures.",
      ],
    };
  },
};
