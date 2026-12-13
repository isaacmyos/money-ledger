// Stage-label aliases for North Dakota (38), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as pipeline/budgets/nd/38.ts records it.
//
// The Office of Management and Budget's executive budget book prints the general fund revenue the
// Governor's recommendation rests on in "Comparison of General Fund Revenue(s) by Major Source",
// whose last column is headed "Executive Forecast" over the biennium proposed ("2027-29"); the
// columns before it are "Actual(s)" and "Revised Forecast" for earlier bienniums. The place file
// records the column with the table's title, "<table>: Executive Forecast <biennium>", so the
// pattern cannot match another publisher's column. "Executive Forecast" is the executive budget's
// revenue estimate for the biennium the book proposes, recorded as "Budgeted revenue estimate
// (...)" under the lead's revenue ruling (docs/budgets-requests.md, "revenue that a budget prints
// only as estimates"); the "Revised Forecast" of the current biennium does not match.
//
// FOR REVIEW by the budgets lead (docs/budgets-requests.md, North Dakota), added under the worker
// brief's rule for a new edition name.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Comparison of General Fund Revenues? by Major Source: Executive Forecast (19|20)\d{2}-\d{2}$/,
    stage: "proposed",
    publisher: "North Dakota Office of Management and Budget (executive budget)",
    meaning:
      "The executive revenue forecast for the biennium the Governor's executive budget recommends, on which the recommendation rests",
  },
];
