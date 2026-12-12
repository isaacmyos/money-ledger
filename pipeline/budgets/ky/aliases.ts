// Stage-label aliases for Kentucky (21), approved by the budgets lead (docs/budgets-requests.md,
// Kentucky, 2026-12-12) and loaded by pipeline/budgets/lib/stage-aliases.ts. The Budget in Brief's
// official General Fund revenue estimate table heads each budget year "FY27" over "Estimate"; under
// the lead's ruling the budget's revenue is a budgeted revenue estimate and is recorded. The place
// file records the column as "<edition>: <table title as printed>: <year> Estimate", and the stage
// comes from the edition named first (read from the document's own title): the Executive Budget
// Recommendation is proposed, the Budget of the Commonwealth (the enacted budget) is adopted. The
// word "Estimate" decides nothing. Spending tables never match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^20\d\d-20\d\d Executive Budget Recommendation: General Fund Official Revenue Estimate FY20\d\d - FY20\d\d \(Millions of Dollars\): FY\d\d Estimate$/,
    stage: "proposed",
    publisher: "Kentucky Office of State Budget Director (Executive Budget, Budget in Brief)",
    meaning:
      "A budget year's column of the official General Fund revenue estimate (the Consensus Forecasting Group's) in the Governor's Executive Budget Recommendation",
    approved: "2026-12-12",
  },
  {
    pattern:
      /^20\d\d-20\d\d Budget of the Commonwealth: General Fund Official Revenue Estimate FY20\d\d - FY20\d\d: FY\d\d Estimate$/,
    stage: "adopted",
    publisher:
      "Kentucky Office of State Budget Director (Budget of the Commonwealth, Budget in Brief)",
    meaning:
      "A budget year's column of the official General Fund revenue estimate as the enacted Budget of the Commonwealth prints it, with the session's tax changes",
    approved: "2026-12-12",
  },
];
