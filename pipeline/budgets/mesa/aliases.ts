// Stage aliases for the City of Mesa (0446000), loaded by lib/stage-aliases.ts.
//
// NOT YET APPROVED: added at the place's assignment ("record Arizona's tentative budget as its own
// proposed-side snapshot labeled 'Tentative budget', with an alias for review, never as adopted")
// and awaiting the budgets lead's review (docs/budgets-requests.md, "Mesa (0446000)"). It carries
// no `approved` date. The general stage words already read these headers as proposed ("Tentative",
// "Proposed"); the alias states it explicitly for the tentative edition and nothing else.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // Every page of the Auditor General schedules the City files with its tentative budget prints
    // "Fiscal Year <yyyy/yy> - Tentative"; the place file records each column with that edition
    // line: the budget year's "FY <yyyy/yy> Proposed Budget" column (Schedules C, E and F), Schedule
    // A's "Total All Funds" column (its budget year's Budget Expenditures row) and Schedule G's
    // "Full-Time Equivalent (FTE)" column. Arizona's tentative budget is adopted by the Council in
    // May as a ceiling for the final budget; it is a proposed-side stage, never the adopted budget.
    pattern:
      /^City of Mesa, Fiscal Year 20\d\d\/\d\d - Tentative: (FY 20\d\d\/\d\d Proposed Budget|Total All Funds|Full-Time Equivalent \(FTE\))$/,
    stage: "proposed",
    publisher: "City of Mesa, Arizona, Office of Management and Budget",
    meaning:
      "The budget year's column of the tentative budget's Auditor General schedules: Arizona's tentative budget, adopted by the City Council in May as the legal ceiling for the final budget (a proposed-side stage)",
  },
];
