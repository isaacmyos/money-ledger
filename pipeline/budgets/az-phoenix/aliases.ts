// Stage aliases for the City of Phoenix (0455000), loaded by lib/stage-aliases.ts.
//
// NOT YET APPROVED: this alias was added at the place's assignment ("record the Trial Budget as a
// proposed snapshot, with an alias in pipeline/budgets/az-phoenix/aliases.ts") and awaits the budgets
// lead's approval (docs/budgets-requests.md, "Phoenix (0455000)"). It carries no `approved` date.
// If the lead declines it, remove it and the Trial Budget snapshots in 0455000.ts go with it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // The City Manager's Trial Budget report (a City Council policy report each February or March)
    // summarizes the General Fund revenue estimates in a table headed "GF Revenue Category
    // (millions)", with a "<year> Estimate" column for the current year and one for the budget
    // year. The Trial Budget is the City Manager's first proposal of the budget year's General
    // Fund budget, so its budget-year revenue estimate is a proposed budgeted revenue estimate
    // (the lead's ruling on revenue printed only as estimates). The place file records the column
    // with its document and table, so the alias cannot match any other "Estimate" column (Phoenix's
    // own Schedule 2 prints a current-year "2025-26 Estimate" column, which this never matches).
    pattern:
      /^City Manager's Trial Budget, GF Revenue Category \(millions\): (19|20)\d{2}-\d{2} Estimate$/,
    stage: "proposed",
    publisher: "City of Phoenix, Budget and Research Department",
    meaning:
      "The budget year's General Fund revenue estimate in the City Manager's Trial Budget (the first proposal of the budget, before the City Manager's Proposed Budget)",
  },
];
