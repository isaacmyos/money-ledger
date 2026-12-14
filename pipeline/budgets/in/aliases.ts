// Stage-label aliases for Indiana (18), loaded by pipeline/budgets/lib/stage-aliases.ts. Each
// pattern matches a whole column header as pipeline/budgets/in/18.ts records it: the edition of
// the budget the column is read from, then the statement and its column as printed.
//
// The State Budget Agency's General Fund Surplus Statement heads every budget year "Estimated FY
// <yyyy>", in both editions: the Governor's recommended budget (As Submitted) and the list of
// appropriations made by the General Assembly (As Passed). Its "Current Year Revenues" are the
// General Fund revenue each edition's budget is built on, recorded as "Budgeted revenue estimate
// (...)" under the lead's revenue ruling (docs/budgets-requests.md, Ohio, 2026-12-12). The edition
// names the stage; "Estimated" is refused by the general "not a budget" words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Revenue backfill, December 14, 2026).
// Tests: tests/budgets/in-summary.test.ts, including headers they must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Governor's budget report, As Submitted: General Fund Surplus Statement, Estimated FY (19|20)\d{2}$/,
    stage: "proposed",
    publisher:
      "Indiana State Budget Agency (General Fund Surplus Statement of the Governor's recommended budget, As Submitted)",
    meaning:
      "A budget year's column of the General Fund Surplus Statement printed with the Governor's recommended budget: the revenue the Governor's proposal is built on (the budgeted revenue estimate of the proposal)",
  },
  {
    pattern:
      /^List of Appropriations, As Passed: General Fund Surplus Statement, Estimated FY (19|20)\d{2}$/,
    stage: "adopted",
    publisher:
      "Indiana State Budget Agency (General Fund Surplus Statement of the list of appropriations, As Passed)",
    meaning:
      "A budget year's column of the General Fund Surplus Statement printed with the appropriations as passed by the General Assembly: the revenue the enacted budget is built on (the budgeted revenue estimate of the adopted budget)",
  },
];
