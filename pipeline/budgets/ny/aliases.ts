// Stage-label aliases for New York (36): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Appropriations Recommended (19|20)\d{2}-\d{2}$/,
    stage: "proposed",
    publisher: "New York State Division of the Budget",
    meaning:
      'Appropriations recommended in the Governor\'s Executive Budget for the fiscal year (the general stage words read the noun "Appropriations" as the adopted stage)',
  },
];
