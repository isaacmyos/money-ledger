// Stage-label aliases for the City of San Diego (0666000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Each pattern matches a whole column header as the place
// file records it: the book's edition, as its page footer prints it, then the budget year's column
// header ("Fiscal Year 2027 Draft Budget: FY 2027 Draft Budget").
//
// The stage comes from the edition (the Connecticut ruling, docs/budgets-requests.md). From
// FY 2026 the Department of Finance calls the Mayor's proposed budget the "Draft Budget": the
// budget the Mayor releases by April 15 under Charter Article VII, Section 69, before the City
// Council acts (to FY 2025 the same book was the "Proposed Budget"). "Draft" is not one of the
// general stage words, so these headers name no stage without this alias. The year in the edition
// must be the year in the column.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Fiscal Year ((?:19|20)\d{2}) Draft Budget: FY \1 Draft Budget$/,
    stage: "proposed",
    publisher: "City of San Diego Department of Finance",
    meaning:
      "The budget year's column of the Mayor's Draft Budget (the Charter's proposed budget, released by April 15), before the City Council acts",
  },
];
