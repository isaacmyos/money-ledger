// Stage-label aliases for the City of Des Moines, Iowa (1921000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Added under the worker prompt's rule for a new edition
// name, for the budgets lead's review (docs/budgets-requests.md, "Des Moines (1921000)"); not yet
// approved.
//
// The City's operating budget books head the budget year's column "<yyyy-yy> RECOMM.", the City
// Manager's recommendation. The general stage words look for "recommend", so the abbreviation
// names no stage. The FY 2020-21 Recommended Operating Budget (the only recommended edition the
// City's page links) is recorded with its column "2020-21 RECOMM.", which this alias reads as
// proposed. It matches only a fiscal year followed by "RECOMM." and nothing else.
//
// The same heading appears in the City's Adopted Operating Budget books from FY 2023-24 on; those
// columns are not recorded at either stage (see the place file and the requests log).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^20\d\d-\d\d RECOMM\.$/,
    stage: "proposed",
    publisher:
      "City of Des Moines, Iowa, Finance Department (Research and Budget Office), operating budget books",
    meaning:
      'The budget year\'s column of the City\'s operating budget tables, headed with the fiscal year and "RECOMM.", the abbreviation of "Recommended": the City Manager\'s recommended budget',
  },
];
