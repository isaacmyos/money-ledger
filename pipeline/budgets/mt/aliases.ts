// Stage-label aliases for Montana (30), loaded by pipeline/budgets/lib/stage-aliases.ts. Both map
// an edition of the Legislative Fiscal Division's (LFD) Legislative Fiscal Report, which the LFD
// publishes after each session as "the ... biennium budget for the State of Montana adopted by the
// ... Legislature", to the adopted stage. The place file (30.ts) records the column as
// "Legislative Fiscal Report, <yyyy> Biennium: <header>", so the edition, printed first, decides
// the stage: the report's own header words ("Legislative Fiscal 2026", "Estimated FY 2026") name
// none, or name an estimate, which is what a budget's revenue is (the lead's revenue ruling, labeled
// "Budgeted revenue estimate (<table>)"). Added under the worker prompt's rule for a new edition
// name (docs/agents/budget-place.md, "Stages"); listed for the lead in docs/budgets-requests.md
// (Montana, 2026-12-12). Neither pattern matches the Budget Analysis (the Governor's request) or
// any other publisher's column (tests/budgets/mt-readers.test.ts).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Legislative Fiscal Report, 20\d\d Biennium: Legislative Fiscal 20\d\d$/,
    stage: "adopted",
    publisher: "Montana Legislative Fiscal Division (Legislative Fiscal Report)",
    meaning:
      "A fiscal year's column of an agency's Agency Actuals and Budget Comparison in the Legislative Fiscal Report: HB 2 as the Legislature adopted it, after the Governor's line-item vetoes",
  },
  {
    pattern:
      /^Legislative Fiscal Report, 20\d\d Biennium: (General|General Fund\/School Equalization) Revenue: HJ 2 Estimate Plus Legislation Impacts: Estimated FY 20\d\d$/,
    stage: "adopted",
    publisher: "Montana Legislative Fiscal Division (Legislative Fiscal Report)",
    meaning:
      "A fiscal year's column of the general revenue the adopted budget rests on: the Legislature's HJ 2 revenue estimate plus the session's revenue legislation, as the Legislative Fiscal Report prints it",
  },
];
