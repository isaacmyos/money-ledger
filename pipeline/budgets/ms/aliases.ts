// Stage-label aliases for Mississippi (28), approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, Mississippi, points 2 and 3) and loaded by
// pipeline/budgets/lib/stage-aliases.ts. Both read a budgeted revenue estimate (the lead's revenue
// ruling) in a proposal: the place file records each column as "<edition>: <header>" (or
// "<edition>: <table>: <header>"), and the stage comes from the edition, the Joint Legislative
// Budget Committee's Budget Recommendation or the Governor's Executive Budget Recommendation. The
// words "Est." and "Projected" decide nothing. Spending columns and the enacted Budget Bulletin's
// columns never match (tests/budgets/ms-readers.test.ts).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^Joint Legislative Budget Committee, Fiscal Year (20\d\d) Budget Recommendation: State General Fund Revenue Estimate: FY\d\d Nov\. Est(imate)?\.?$/,
    stage: "proposed",
    publisher:
      "Mississippi Joint Legislative Budget Committee (Budget Recommendation memorandum, Legislative Budget Office)",
    meaning:
      "The budget year's column of the State General Fund revenue estimate the Committee adopted in November and built its December Budget Recommendation on",
    approved: "2026-12-12",
  },
  {
    // Widened on 2026-12-12 (lead's approval): the FY 2028 book heads the column "FY 2028 Projected".
    pattern: /^FY (20\d\d) Executive Budget Recommendation: FY \1 Projected( Funds Available)?$/,
    stage: "proposed",
    publisher: "Office of the Governor of Mississippi",
    meaning:
      "The budget year's funds available in the Governor's Executive Budget Recommendation, whose General Fund Revenue Estimate row is the revenue estimate the recommendation is built on",
    approved: "2026-12-12",
  },
];
