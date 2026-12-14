// Stage-label aliases for Colorado (08), loaded by pipeline/budgets/lib/stage-aliases.ts. The
// pattern matches a whole column header as pipeline/budgets/co/08.ts records it: the edition (JBC
// staff's Appropriations Report for the fiscal year), then the chart and its title as printed.
//
// From FY 2022-23 the Appropriations Report prints the chart "Sources of General Fund Revenue",
// titled "Projected General Fund Revenue FY <yyyy-yy> (in Millions)": the General Fund revenue of
// the March forecast that, as its footnote says, "was used as the basis for the FY <yyyy-yy>
// budget". It is the budgeted revenue estimate of the adopted budget, recorded as "Budgeted revenue
// estimate (...)" under the lead's revenue ruling (docs/budgets-requests.md, Ohio, 2026-12-12).
// The report is the adopted edition; "Projected" is refused by the general "not a budget" words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Revenue backfill, December 14, 2026).
// Tests: tests/budgets/co-readers.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Appropriations Report FY (20\d\d-\d\d), Sources of General Fund Revenue: Projected General Fund Revenue FY \1 \(in Millions\)$/,
    stage: "adopted",
    publisher: "Colorado Joint Budget Committee staff (Appropriations Report)",
    meaning:
      "The Appropriations Report's chart of General Fund revenue by source for the fiscal year it reports: the March forecast the adopted budget was based on (the budgeted revenue estimate of the adopted budget)",
  },
];
