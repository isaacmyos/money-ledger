// Stage-label aliases for West Virginia (54), approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, West Virginia, point 2, under the standing ruling on revenue printed as
// estimates) and loaded by pipeline/budgets/lib/stage-aliases.ts. The Executive Budget's Volume I
// prints the General Revenue Fund's revenue by source with the budget year's column headed
// "FY <year>" over "Estimate". The place file records the column as "<document title>: <table
// title>: <header>", and the stage comes from the document's edition (the Governor's Recommended
// budget), never from the word "Estimate": the pattern requires the header's year to be the
// edition's budget year, so the current year's "Estimate" column of the same table never matches,
// and no spending column or enrolled-bill column does.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Governor's Recommended FY (20\d\d) Budget: Executive Budget, Volume I Budget Report: General Revenue Fund Statement of Revenues by Source: FY \1 Estimate$/,
    stage: "proposed",
    publisher: "West Virginia State Budget Office (Executive Budget, Volume I)",
    meaning:
      "The budget year's General Revenue Fund revenue estimate by source in the Governor's Executive Budget: the revenue the recommended general revenue appropriations rest on",
    approved: "2026-12-12",
  },
];
