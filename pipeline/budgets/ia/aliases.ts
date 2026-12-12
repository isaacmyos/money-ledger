// Stage-label aliases for Iowa (19), approved by the budgets lead (docs/budgets-requests.md, Iowa,
// 2026-12-12, point 2, under the standing ruling on revenue printed as estimates) and loaded by
// pipeline/budgets/lib/stage-aliases.ts. Each pattern matches a whole column header as the Iowa
// place file records it: "<document title>: <table title>: <column header>". The stage comes from
// the document's edition: the Legislative Services Agency's analysis of the Governor's budget is
// the proposal's, its end-of-session Fiscal Report the enacted budget's. Only the Revenue
// Estimating Conference tables match; no spending or FTE column does.
import type { StageAlias } from "../lib/stage-aliases.ts";

const PUBLISHER =
  "Iowa Revenue Estimating Conference, as printed by the Iowa Legislative Services Agency";

export const ALIASES: readonly StageAlias[] = [
  // The Governor's budget is built on the December REC estimate; LSA's analysis of it prints the
  // REC projection with the budget year's column headed "Estimated" over "FY <year>".
  {
    pattern:
      /^Analysis of the Governor's Budget and Recommendations — FY \d{4}(?: and FY \d{4})?: (?:Figure 8 — )?Revenue Estimating Conference Projections?: Estimated FY \d{4}$/,
    stage: "proposed",
    publisher: PUBLISHER,
    meaning:
      "The Revenue Estimating Conference's December estimate of General Fund receipts for the budget year, as printed in LSA's analysis of the Governor's budget: the revenue the Governor's recommendation is built on",
    approved: "2026-12-12",
  },
  // The enacted budget is built on the March REC estimate; the Fiscal Report prints the REC table
  // with its March column headed "REC" over "FY <yy>" over "Estimate" over the meeting's date.
  {
    pattern:
      /^\d{4} Fiscal Information \(Fiscal Report \d{4}\): REVENUE ESTIMATING CONFERENCE: REC FY \d{2} Estimate \d{1,2}-Mar-\d{2}$/,
    stage: "adopted",
    publisher: PUBLISHER,
    meaning:
      "The Revenue Estimating Conference's March estimate of General Fund receipts for the budget year, as printed in LSA's end-of-session Fiscal Report: the revenue the enacted budget is built on",
    approved: "2026-12-12",
  },
];
