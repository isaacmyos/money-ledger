// Stage-label aliases for Missouri (29), loaded by pipeline/budgets/lib/stage-aliases.ts. The place
// file (29.ts) takes each snapshot's stage from the document's edition (the Governor's Budget
// Summary is the proposal; OA's Totals by Department after the Governor signs the bills is the
// enacted budget), never from a header's words. Two headers need an alias for the stage check:
//
// - The Office of Administration's "Totals by Department" heads its enacted column "FY <yyyy>
//   After Veto Recommendation Budget": the bills as truly agreed and finally passed, less the
//   Governor's line-item vetoes (its other columns are the prior year's final budget, the "General
//   Assembly Passed Budget" and the change). "Recommendation" reads as proposed in the general
//   words, but the column is the budget in force after the Governor's action on the bills.
// - The Governor's Budget Summary heads the budget year's revenue "Revenue Estimate FY <yyyy>" in
//   its table "General Revenue Collections and Estimates": the revenue estimate the Governor's
//   recommendation rests on, recorded as "Budgeted revenue estimate (...)" under the lead's ruling
//   on revenue printed only as estimates. The place file records that column with the table's
//   title, so the alias cannot match another publisher's "Revenue Estimate" column.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Missouri, 2026-12-13). Tests:
// tests/budgets/mo-readers.test.ts, including headers they must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^FY (20\d\d) After Veto Recommendation Budget$/,
    stage: "adopted",
    publisher:
      "State of Missouri, Office of Administration, Division of Budget and Planning (Totals by Department)",
    meaning:
      "The appropriation bills as truly agreed and finally passed, less the Governor's line-item vetoes: the budget in force after the Governor's action",
  },
  {
    pattern: /^General Revenue Collections and Estimates: Revenue Estimate FY (20\d\d)$/,
    stage: "proposed",
    publisher:
      "State of Missouri, Office of Administration, Division of Budget and Planning (the Governor's Budget Summary)",
    meaning:
      "General Revenue collections by source that the Governor's recommended budget for the fiscal year rests on (the budgeted revenue estimate)",
  },
];
