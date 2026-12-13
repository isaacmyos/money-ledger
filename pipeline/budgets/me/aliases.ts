// Stage-label aliases for Maine (23), loaded by pipeline/budgets/lib/stage-aliases.ts. The place
// file (23.ts) records each column with the document it is printed in, so the edition decides the
// stage, never the header's own words:
//
// - The Office of Fiscal and Program Review's "General Fund Status - Fund Balance Summary" as of
//   the end of the session that enacted a biennial budget ("Through the 132nd Legislature, 1st
//   Special Session") prints, in its "FY 26" columns, the General Fund as the session's enacted
//   laws leave it: the revenue forecast plus the enacted revenue changes, and the enacted
//   appropriations (its TOTAL APPROPRIATIONS equal OFPR's compilation of the enacted
//   appropriations, which the place file requires). Neither "Through ... Session" nor "FY 26"
//   names the adopted stage in the general words.
//
// Added under the worker prompt's rule for a new edition name (docs/agents/budget-place.md,
// "Stages"); listed for the lead in docs/budgets-requests.md (Maine, 2026-12-13). Tests:
// tests/budgets/me-readers.test.ts, including headers it must not match.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^General Fund Status - Fund Balance Summary, Through (?:the end of )?(?:the )?1\d\d(?:st|nd|rd|th) (?:Legislature, )?(?:1st|First) (?:Regular|Special) Session: FY \d\d$/,
    stage: "adopted",
    publisher:
      "Maine State Legislature, Office of Fiscal and Program Review (General Fund Status - Fund Balance Summary)",
    meaning:
      "A fiscal year's column of the General Fund status as of the end of the session that enacted the biennial budget: the revenue forecast and appropriations as the session's enacted laws leave them",
  },
];
