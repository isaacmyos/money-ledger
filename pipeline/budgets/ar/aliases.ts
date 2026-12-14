// Stage-label aliases for Arkansas (05), for the budgets lead's review (docs/budgets-requests.md,
// Arkansas), loaded by pipeline/budgets/lib/stage-aliases.ts. DFA's Official General Revenue
// Forecast, printed in the Governor's balanced budget packet, heads each budget year "<date> FY <yy>"
// over "Estimate"; under the lead's revenue ruling a budget's revenue is a budgeted revenue estimate
// and is recorded. The place file records the column as "<packet edition> (the Governor's executive
// recommendation): <forecast table as printed>: <date> FY <yy> Estimate", and the stage comes from
// the edition named first, the Governor's balanced budget. The word "Estimate" decides nothing, and
// no spending column ends in "Estimate".
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^20\d\d(?: - 20\d\d)? Balanced Budget \(the Governor's executive recommendation\): (?:Official )?General Revenue Forecast FY 20\d\d - 20\d\d: \d\d\/\d\d\/\d\d FY \d\d Estimate$/,
    stage: "proposed",
    publisher:
      "Arkansas Department of Finance and Administration (Office of Budget's balanced budget packet; Economic Analysis and Tax Research's forecast)",
    meaning:
      "A budget year's column of DFA's Official General Revenue Forecast as printed in the Governor's balanced budget packet: the revenue the Governor's recommendation is built on",
  },
];
