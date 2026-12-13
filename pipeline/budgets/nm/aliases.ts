// Stage-label aliases for New Mexico (35), loaded by pipeline/budgets/lib/stage-aliases.ts. The
// place file (35.ts) records each column with the edition it is printed in, so the edition decides
// the stage, never the header's own words:
//
// - The Legislative Finance Committee's Post-Session Review prints, as its Appendix A, the "General
//   Fund Financial Summary, <year> Session - Post-Veto": the budget year's recurring General Fund
//   revenue (the Consensus Revenue Estimating Group's estimate plus the session's revenue changes)
//   that the enacted General Appropriation Act, after the Governor's vetoes, rests on. LFC heads
//   every year's column "Estimate". It is the adopted budget's revenue, a budgeted revenue estimate
//   under the lead's revenue ruling (docs/budgets-requests.md, "revenue that a budget prints only as
//   estimates").
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (New Mexico, 2026-12-13). Tests:
// tests/budgets/nm-readers.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^LFC Post-Session Review \((20\d\d)\), Appendix A: General Fund Financial Summary, \1 Session - Post-Veto: Estimate FY20\d\d$/,
    stage: "adopted",
    publisher: "New Mexico Legislative Finance Committee (Post-Session Review)",
    meaning:
      "The budget year's recurring General Fund revenue in LFC's post-veto General Fund Financial Summary of the session's enacted budget: the Consensus Revenue Estimating Group's estimate plus the session's revenue legislation (a budgeted revenue estimate)",
  },
];
