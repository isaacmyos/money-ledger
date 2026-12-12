// Stage-label aliases for Minnesota (27): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^(Gov Rec|Governor's Rec) (19|20)\d{2}$/,
    stage: "proposed",
    publisher: "Minnesota Management and Budget",
    meaning: "The Governor's budget recommendation for the fiscal year",
  },
  {
    pattern: /^EOS \d{2} Fcst (19|20)\d{2}$/,
    stage: "adopted",
    publisher: "Minnesota Management and Budget",
    meaning:
      "End of Session forecast: Minnesota Management and Budget's end-of-session estimate of the enacted budget",
  },
];
