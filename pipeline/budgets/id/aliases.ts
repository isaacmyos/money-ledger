// Stage-label aliases for Idaho (16), approved by the budgets lead on 2026-12-12
// (docs/budgets-requests.md, Idaho) and loaded by pipeline/budgets/lib/stage-aliases.ts. Each pattern
// matches a whole column header as the place file records it: "<table title>: <header>", both
// printed on the page.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // DFM's Executive Budget, Section C, heads the Governor's recommendation "FY <year> Gov Rec"
    // beside "Approp", "Actual", "Estimate" and "Request" columns.
    pattern: /^Agency Summary by Fund: FY (19|20)\d{2} Gov Rec$/,
    stage: "proposed",
    publisher: "Idaho Division of Financial Management (Executive Budget, Section C)",
    meaning:
      "The Governor's recommended appropriation for the fiscal year in the Executive Budget's Agency Summary by Fund",
    approved: "2026-12-12",
  },
  {
    // LSO's Legislative Fiscal Report prints the forecast JFAC set the budget on, after the session's
    // revenue legislation, under "Revenue Estimates" as "FY <year> With Law Changes".
    pattern: /^General Fund Revenue Collections and Estimates: FY (19|20)\d{2} With Law Changes$/,
    stage: "adopted",
    publisher: "Idaho Legislative Services Office (Legislative Fiscal Report)",
    meaning:
      "The General Fund revenue estimate the enacted budget was set on, after the session's law changes",
    approved: "2026-12-12",
  },
];
