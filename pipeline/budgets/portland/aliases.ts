// Stage-label aliases for the City of Portland, Oregon (4159000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Added under the worker prompt's rule for a new edition
// name, for the budgets lead's review (docs/budgets-requests.md, "Portland (4159000)"); not yet
// approved.
//
// Table 2 of every Portland budget book is the Appropriation Schedule, Oregon Local Budget Law's
// summary of requirements by fund and bureau, and its last column is headed "Total
// Appropriation" in the Mayor's Proposed Budget as in the Adopted Budget. The general stage words
// read "Appropriation" as the adopted stage, so in a proposed book the column would name the wrong
// stage. The place file records the column with the book's edition and the schedule's year,
// "Proposed Budget Appropriation Schedule, FY <yyyy-yy>: Total Appropriation", and this alias
// reads that whole label as proposed. It matches nothing with "Adopted" in it, and nothing but
// Portland's schedule label.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: /^Proposed Budget Appropriation Schedule, FY 20\d\d-\d\d: Total Appropriation$/,
    stage: "proposed",
    publisher: "City of Portland, Oregon, City Budget Office (Mayor's Proposed Budget, Table 2)",
    meaning:
      'The Total Appropriation column of the Appropriation Schedule in the Mayor\'s Proposed Budget: the appropriations the Mayor proposes to the Budget Committee. "Appropriation" names the schedule, not the stage',
  },
];
