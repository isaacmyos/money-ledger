// Stage-label aliases for the City of Columbus, Ohio (3918000), loaded by
// pipeline/budgets/lib/stage-aliases.ts. Both approved by the budgets lead on 2026-12-14
// (docs/budgets-requests.md, "Columbus (3918000)").
//
// 1. Adopted, the "Amended" columns. The Department of Finance and Management's "City of Columbus
//    <yyyy> Adopted Budget" summary prints each appropriation twice, as the Mayor proposed it and
//    as City Council amended it when it adopted the budget; the amended columns are headed
//    "AMENDED TOTAL" (all funds), "Amended Totals" (General Fund) and "<yyyy> Amended"
//    (personnel). The summary defines them on its page 2: "the 2025 amended general fund budget of
//    $1,226,353,408 was adopted by City Council on February 10, 2025 (Ordinance 3035-2024)" and
//    "the 2024 amended general fund budget of $1,211,579,657 was adopted by City Council on March 4,
//    2024 (ordinance 3011-2023)", followed by the amendments Council made at adoption and the
//    "Other Funds" ordinance "amended upward" at the same time; these are not amendments during
//    the year. The lead approved the alias only on that definition; the place file requires page 2
//    to print it and its figure to equal the column's General Fund total. The place records each
//    column as "<the summary's cover title>: <header>", and the alias reads exactly those three
//    headers, under that edition and with the edition's year.
//
// 2. Proposed, budgeted revenue estimates (the standing revenue ruling). The Mayor's proposal
//    heads the budget year of its all-funds revenue summary "<yyyy> Projected", and the City
//    Auditor's statement in the 2022 and 2023 proposals heads its one column "Original Estimate".
//    The place records them as "City of Columbus Proposed <yyyy> Budget: <table>: <header>" (the
//    edition as the title page prints it), and the alias reads only those two tables' budget-year
//    headers, the projected year equal to the edition's year, as proposed. It matches no spending
//    column and no prior year's revenue column (tests/budgets/oh-columbus-books.test.ts).
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern:
      /^City of Columbus (20\d\d) Adopted Budget: (AMENDED TOTAL|Amended Totals|\1 Amended)$/,
    stage: "adopted",
    publisher:
      'City of Columbus, Ohio, Department of Finance and Management, "Adopted Budget" summaries',
    meaning:
      'The budget as City Council amended and adopted it: the amended columns of the Adopted Budget summary, which its page 2 defines as the "amended general fund budget ... adopted by City Council" on the adoption date',
    approved: "2026-12-14",
  },
  {
    pattern:
      /^City of Columbus Proposed (20\d\d) Budget: (REVENUE SUMMARY ALL FUNDS: \1 Projected|Statement of Estimated Available Resources: Original Estimate)$/,
    stage: "proposed",
    publisher:
      "City of Columbus, Ohio, Department of Finance and Management, Mayor's Proposed Operating Budget",
    meaning:
      "The budgeted revenue estimate of the Mayor's proposal: the budget year's column of the all-funds revenue summary, and the City Auditor's original estimate of General Fund revenue printed with the proposal",
    approved: "2026-12-14",
  },
];
