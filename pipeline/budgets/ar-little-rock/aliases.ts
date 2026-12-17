// Stage-label aliases for the City of Little Rock (0541000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, "Little Rock (0541000)", point 1).
//
// The City Manager's proposed operating budget is presented to the Board of Directors as a deck
// titled "<year> Draft Operating Budget" (2024) or "<year> Draft Operating Budget Workshop" (2023).
// Its budget-year columns are headed "<year> DRAFT BUDGET" (the revenue forecast summary) and
// "<year> Budget" (General Fund expenditures by department), which name no stage. The place file
// records each such column as "<deck title>: <header>", so the alias is anchored to the deck's
// edition; the year in the title must be the year in the column. A bare "<year> Budget" header, or
// any column of the adopted books, does not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^((?:19|20)\d{2}) Draft Operating Budget(?: Workshop)?: \1 (?:DRAFT(?: BUDGET)?|Budget)$/,
    stage: "proposed",
    publisher: "City of Little Rock (City Manager's draft operating budget deck)",
    meaning:
      "The budget year's column of the City Manager's draft operating budget, presented to the Board of Directors before it adopts the budget ordinance",
    approved: "2026-12-12",
  },
];
