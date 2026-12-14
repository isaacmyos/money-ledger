// Stage-label alias for the City of Charleston, South Carolina (4513330), loaded by
// pipeline/budgets/lib/stage-aliases.ts. For review by the budgets lead (docs/budgets-requests.md,
// "Charleston, South Carolina (4513330)").
//
// The Mayor presents the General Fund and Enterprise Funds budget to City Council before the
// budget ordinances' first reading as a document whose cover reads "<year> DRAFT BUDGET". Until
// FY 2023 its one summary page, "Annual General Fund and Enterprise Funds Budgets Summary for
// Fiscal Year Ending 12/31/<year>", prints a single column of figures with no header, so the place
// file records the column as "<document title>: <summary title>". "Draft" is not one of the general
// stage words. The year in the title must be the year in the summary title. From FY 2025 the same
// page heads its column "FY <year> Proposed", which needs no alias; the City Council's adopted
// edition ("<year> Approved Budget") names its stage itself.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^City of Charleston ((?:19|20)\d{2}) Draft Budget: Annual General Fund and Enterprise Funds Budgets Summary for Fiscal Year Ending 12\/31\/\1$/,
    stage: "proposed",
    publisher:
      "City of Charleston, South Carolina (Mayor's draft General Fund and Enterprise Funds budget)",
    meaning:
      "The one column of the summary page of the Mayor's draft budget, presented to City Council two weeks before the first reading of the budget ordinances",
  },
];
