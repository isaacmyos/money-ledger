// Stage-label aliases for the City of Philadelphia (4260000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Added under the worker prompt's rule for a new edition
// name, for the budgets lead's review (docs/budgets-requests.md, "Philadelphia (4260000)"); not
// yet approved.
//
// Each March, the Mayor's Operating Budget in Brief prints a "Summary of Operating Budget" for
// every fund and for all funds (Tables I and IA to IP), headed "FISCAL YEARS <y-2>, <y-1>, AND
// <y>", with the columns FY <y-2> ACTUAL, FISCAL <y-1> ORIGINAL BUDGET, FISCAL <y-1> CURRENT
// ESTIMATE and FY <y> BUDGET. The ORIGINAL BUDGET is the current year's budget as City Council
// adopted it the June before: where the same book also prints the General Fund's "Fiscal Year
// <y-1> Adopted Obligations" by department (the FY 2026 and FY 2027 books), the two totals are
// equal to the dollar, and the place file requires that. No adopted edition of the books is
// reachable from the workspace, so the adopted budget is read from this column (role
// prior_year_restated).
//
// The place file records the column as "Summary of Operating Budget, Fiscal Years <y-2>, <y-1>,
// and <y>: Fiscal <y-1> Original Budget": the table's own heading and the column's, so the alias
// is anchored to Philadelphia's table, and the year of the original budget must be the middle
// year of the heading. The current-estimate and budget-year columns do not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Summary of Operating Budget, Fiscal Years (20\d{2}), (20\d{2}),? and (20\d{2}): Fiscal \2 Original Budget$/,
    stage: "adopted",
    publisher:
      "City of Philadelphia, Office of Budget and Program Evaluation (Mayor's Operating Budget in Brief)",
    meaning:
      "The current fiscal year's original budget, as City Council adopted it, restated in the next year's Summary of Operating Budget",
  },
];
