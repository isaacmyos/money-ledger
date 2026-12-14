// Stage aliases for the City of Jackson, Mississippi (for the budgets lead's review; see
// docs/budgets-requests.md, "Jackson, Mississippi (2836000)").
//
// The FY 2024-25 Proposed Budget book prints its revenue report from the City's financial system
// (Tyler Munis, "NEXT YEAR / CURRENT YEAR BUDGET ANALYSIS"). Every page of that report names its
// projection "Fiscal Year 2024-2025 Proposed Budget", but the report heads the budget-year column
// "2025 ADOPTED", Munis's fixed name for the next-year column (the adopted books' reports use the
// same header). The stage comes from the edition (the book's title, its Budget Overview column
// "Proposed Budget 2024-25", the projection's name and the City's own listing, "FY 2024-25 Proposed
// Budget Proposed version"), never from that header: the place file records the column with the
// projection's name in front ("Fiscal Year 2024-2025 Proposed Budget: 2025 ADOPTED"), and this
// alias reads exactly that label as proposed. A bare "2025 ADOPTED" (the adopted books' header) is
// not matched and stays adopted.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Fiscal Year 2024-2025 Proposed Budget: 2025 ADOPTED$/,
    stage: "proposed",
    publisher: "City of Jackson, Mississippi (Department of Finance and Administration)",
    meaning:
      "The budget-year column of the Munis revenue report printed in the FY 2024-25 Proposed Budget book, whose projection is named 'Fiscal Year 2024-2025 Proposed Budget'; 'ADOPTED' is the report's fixed column name",
  },
];
