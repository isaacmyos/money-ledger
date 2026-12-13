// Stage aliases for the City of Las Vegas, Nevada (3240000), loaded by lib/stage-aliases.ts.
//
// Approved by the budgets lead on 2026-12-13 (docs/budgets-requests.md, "Las Vegas (3240000)"),
// as a labeled restatement under the restated-figures ruling: each proposed snapshot is labeled
// "Tentative budget, as restated in the Final Budget's 'Tentative Approved' column".
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // Nevada's local-government budget form (Nevada Department of Taxation; NRS 354.596 and
    // 354.598) prints each fund's Schedule B with two budget-year columns under "BUDGET YEAR ENDING
    // 6/30/<year>": "TENTATIVE APPROVED" (the tentative budget the City Manager files with the state
    // by April 15, Nevada's proposed stage) and "FINAL APPROVED" (the final budget the City Council
    // adopts at the May hearing). The general stage words read "TENTATIVE APPROVED" as naming both
    // stages ("tentative" and "approved"), so the header needs an alias. The place file records the
    // column with the City's name and the schedule, so the alias matches no other government's
    // form and never the "FINAL APPROVED" column, an actual or an estimated column.
    pattern: /^City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6\/30\/20\d\d TENTATIVE APPROVED$/,
    stage: "proposed",
    publisher:
      "City of Las Vegas, Nevada, Department of Finance (Nevada local-government budget form)",
    approved: "2026-12-13",
    meaning:
      "The tentative budget column of a Schedule B page in the City's Final Budget: the budget the City Manager filed with the Nevada Department of Taxation in April, before the City Council's final budget hearing",
  },
];
