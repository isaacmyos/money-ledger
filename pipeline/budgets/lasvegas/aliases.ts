// Stage aliases for the City of Las Vegas, Nevada (3240000), loaded by lib/stage-aliases.ts.
//
// NOT YET APPROVED: this alias was added at the place's assignment ("Nevada's Tentative Budget is
// the proposed stage; if an alias is needed, add it in pipeline/budgets/lasvegas/aliases.ts and
// list it for review") and awaits the budgets lead's review (docs/budgets-requests.md, "Las Vegas
// (3240000)"). It carries no `approved` date. If the lead declines it, remove it and the proposed
// snapshots in 3240000.ts go with it.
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
    meaning:
      "The tentative budget column of a Schedule B page in the City's Final Budget: the budget the City Manager filed with the Nevada Department of Taxation in April, before the City Council's final budget hearing",
  },
];
