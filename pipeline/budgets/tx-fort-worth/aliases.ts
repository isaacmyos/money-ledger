// Stage-label aliases for Fort Worth (4827000), loaded by pipeline/budgets/lib/stage-aliases.ts.
// The pattern matches a whole column header as pipeline/budgets/tx-fort-worth/4827000.ts records it:
// the year line and the stage line of the column, joined with a space.
//
// The City Manager's Recommended Budget books (FY2026, FY2027) and the FY2025 recommended
// presentation head the budget year's column "FY2027 / Rec." in every summary table (Expenditures
// by Fund, Total Revenue by Source, the General Fund's Revenue and Expenditures, the Personnel
// Summary). "Rec." is the FWLab's shorthand for the City Manager's recommendation, which the
// general stage words do not read; the same books spell it out in the City Manager's letter and
// the cover statement ("Recommended FY2027 tax rate", "the Fiscal Year 2027 (FY2027) Recommended
// Budget"). The adopted books head the same column "FY2027 / Adopted", which needs no alias. The
// stage is taken from the book's edition; the alias only lets the snapshot's column header,
// recorded as printed, name it.
//
// Requested from the budgets lead in docs/budgets-requests.md (Fort Worth, 2026-12-14); not yet
// approved.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^FY20\d{2} Rec\.$/,
    stage: "proposed",
    publisher: "City of Fort Worth (The FWLab), City Manager's Recommended Budget",
    meaning:
      "The budget year's column of the City Manager's Recommended Budget, in the books' summary tables",
  },
];
