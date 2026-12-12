// Stage-label alias for Rhode Island (44), approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, Rhode Island) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// The pattern matches a whole column header as the place file records it: "<the edition's title
// from its cover>, <the table's title>: <header>", all printed in the book.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // The Senate Fiscal Office's Governor's Budget Analysis heads the Governor's recommendation for
    // the budget year "FY<year> Governor" in its summary tables and surplus statement. The Budget
    // as Enacted has no such column, and its edition title is not the Governor's.
    pattern:
      /^Governor's FY(20\d{2}) and FY20\d{2} Supplemental Budget, (ALL FUNDS? EXPENDITURES|GENERAL REVENUE EXPENDITURES|PERSONNEL|FTE POSITIONS|GENERAL REVENUE (BUDGET )?SURPLUS( STATEMENT)?): FY\1 Governor$/,
    stage: "proposed",
    publisher: "Rhode Island Senate Fiscal Office (Governor's Budget Analysis)",
    meaning:
      "The Governor's recommended budget for the fiscal year, in the Senate Fiscal Office's Governor's Budget Analysis summary tables",
    approved: "2026-12-12",
  },
];
