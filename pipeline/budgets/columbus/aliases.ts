// Stage-label aliases for the City of Columbus, Ohio (3918000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Added under the worker prompt's rule for a new edition
// name, for the budgets lead's review (docs/budgets-requests.md, "Columbus (3918000)"); not yet
// approved.
//
// The Department of Finance and Management's "City of Columbus <yyyy> Adopted Budget" summary
// prints each appropriation twice, as the Mayor proposed it and as City Council amended it when it
// adopted the budget; the amended columns are headed "AMENDED TOTAL" (all funds), "Amended Totals"
// (General Fund) and "<yyyy> Amended" (personnel). The summary's narrative says the amended
// General Fund budget "was adopted by City Council" on the date and by the ordinance it names, and
// the place file requires that figure to equal the column's total. The shared words read
// "Amended" as a later amendment and refuse it, so the place records each column as
// "<the summary's cover title>: <header>" and this alias reads exactly those three headers, under
// that edition and with the edition's year, as adopted. It matches no proposed book's column, the
// summary's proposed columns ("TOTAL", "Totals", "<yyyy> Proposed"), or a header without the
// edition (tests/budgets/columbus-books.test.ts).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^City of Columbus (20\d\d) Adopted Budget: (AMENDED TOTAL|Amended Totals|\1 Amended)$/,
    stage: "adopted",
    publisher:
      'City of Columbus, Ohio, Department of Finance and Management, "Adopted Budget" summaries',
    meaning:
      "The budget as City Council amended and adopted it: the amended columns of the Department of Finance and Management's Adopted Budget summary, which prints the Mayor's proposal and Council's amended appropriation side by side",
  },
];
