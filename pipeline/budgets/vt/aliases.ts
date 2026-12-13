// Stage-label aliases for Vermont (50), loaded by pipeline/budgets/lib/stage-aliases.ts. The place
// file (50.ts) records each column with the document it is printed in, so the edition decides the
// stage, never the header's own words:
//
// - The Department of Finance and Management's AFDETA of the Governor's Budget Adjustment prints
//   the appropriations act as passed in its first figure column, "Conference Committee As
//   Passed", beside the Governor's adjustment. The column is the enacted act (the worksheet of the
//   same adjustment names it, "2025 Act. 27"); neither "As Passed" nor the document's title
//   ("Governor's Recommended Budget Adjustment") names the adopted stage in the general words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Vermont, 2026-12-13). Tests:
// tests/budgets/vt-readers.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Fiscal Year (20\d\d) Budget Adjustment AFDETA: Conference Committee As Passed$/,
    stage: "adopted",
    publisher:
      "State of Vermont, Department of Finance and Management (AFDETA of the Governor's Budget Adjustment)",
    meaning:
      "The appropriations act as passed by the General Assembly, the first figure column of the Budget Adjustment's AFDETA, before the Governor's adjustment",
  },
];
