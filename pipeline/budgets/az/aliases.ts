// Stage-label aliases for Arizona (04): this publisher's name for a budget stage, loaded by
// pipeline/budgets/lib/stage-aliases.ts. Each pattern matches a whole column header as the place
// file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // The Governor's Office of Strategic Planning and Budgeting calls the Governor's proposal the
  // "Executive Budget" and heads its columns "FY 2027 Executive Budget"; its books never say
  // "recommended" or "proposed". The Arizona place file records the summary table's columns as
  // "FY 2027 Executive Budget: <column>". "Other Appropriated" and "Non-Appropriated" name the
  // kind of fund (appropriated by the Legislature or not), not the adopted stage.
  {
    pattern:
      /^FY (19|20)\d{2} Executive Budget(: (General Fund|Other Appropriated|Non-Appropriated|All Funds Total))?$/,
    stage: "proposed",
    publisher: "Arizona Governor's Office of Strategic Planning and Budgeting",
    meaning:
      "A column of the Governor's Executive Budget for the fiscal year: the Governor's proposal, before the Legislature acts",
  },
];
