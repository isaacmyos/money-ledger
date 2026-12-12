// Stage-label alias for South Carolina (45), approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, South Carolina) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// The pattern matches a whole column header as the place file records it: "<edition>, <table
// title>: <header>", the edition being the Governor's proposed budget (his bill and its Statement
// of Revenues) and the header as printed.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // The Governor's Statement of Revenues prints the current year's act, the Board of Economic
    // Advisors' estimate and "Governor's Estimate FY <yyyy-yy>", the revenue his bill is balanced on.
    pattern:
      /^Governor McMaster's Proposed Budget, Statement of Revenues: Governor's Estimate FY \d{4}-\d{2}$/,
    stage: "proposed",
    publisher:
      "Office of the Governor of South Carolina, Executive Budget Office (Statement of Revenues in the Governor's proposed budget)",
    meaning:
      "The Governor's estimate of General Fund revenue for the budget year, on which his proposed bill is balanced; the stage is the edition",
    approved: "2026-12-12",
  },
];
