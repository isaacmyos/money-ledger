// Stage-label aliases for Wisconsin (55), loaded by pipeline/budgets/lib/stage-aliases.ts. The
// pattern matches a whole column header as pipeline/budgets/wi/55.ts records it: the edition (the
// biennium's Executive Budget, its Budget in Brief), then the table and its column as printed.
//
// The Department of Administration's Budget in Brief prints "General Purpose Revenue Estimates
// Under Governor's Recommendations", general purpose revenue taxes for the budget years as the
// Governor's budget would leave them, under columns headed "Estimate FY26". They are the budgeted
// revenue estimate of the Governor's proposal, recorded as "Budgeted revenue estimate (...)" under
// the lead's revenue ruling (docs/budgets-requests.md, Ohio, 2026-12-12). The edition names the
// stage; "Estimate" is refused by the general "not a budget" words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Revenue backfill, December 14, 2026).
// Tests: tests/budgets/wi-act.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^20\d\d-\d\d Executive Budget \(Budget in Brief\), Table \d{1,2}: General Purpose Revenue Estimates Under Governor's Recommendations: Estimate FY\d\d$/,
    stage: "proposed",
    publisher: "Wisconsin Department of Administration, State Budget Office (Budget in Brief)",
    meaning:
      "A budget year's column of the Budget in Brief's general purpose revenue estimates under the Governor's recommendations: the revenue the Governor's proposal is built on (the budgeted revenue estimate of the proposal)",
  },
];
