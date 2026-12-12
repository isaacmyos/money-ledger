// Stage-label aliases for Illinois (17): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // Illinois's Governor's Operating Budget book heads the budget year's column of Table I-A
  // "FY 2027 Recommended Appropriation": the Governor's recommendation, before the General
  // Assembly acts. The general words read "Appropriation" as the adopted stage, so the header
  // names both. The prior years' columns in the same table read "FY 2026 Enacted Appropriation".
  {
    pattern: /^FY (19|20)\d{2} Recommended Appropriation$/,
    stage: "proposed",
    publisher: "Illinois Governor's Office of Management and Budget",
    meaning:
      "The Governor's recommended appropriation for the fiscal year, in Table I-A of the proposed Operating Budget book",
  },
];
