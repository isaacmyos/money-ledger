// Stage aliases for the City of Tucson (0477000), loaded by lib/stage-aliases.ts.
//
// NOT YET APPROVED: these were added at the place's assignment and await the budgets lead's review
// (docs/budgets-requests.md, "Tucson (0477000)"). None carries an `approved` date. If the lead
// declines one, remove it; what it covers goes with it (see each entry).
//
// Each pattern matches a column label as the place file (./0477000.ts) records it: the edition's
// name, as ./documents.ts builds it from the document ("City of Tucson Tentative Budget, Fiscal
// Year 2027 (Resolution No. 24123)"), then the header the forms print. The `\1` back-reference
// ties the header's year to the edition's fiscal year, so a current-year column ("ESTIMATED
// REVENUES 2026" in the FY 2027 forms) never matches.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  {
    // Arizona's tentative budget (A.R.S. § 42-17101): the Mayor and Council adopt it by resolution
    // in May, after the City Manager's recommendation and before the hearing and the final budget
    // (A.R.S. § 42-17105), and it sets the most the final budget may spend. It is an intermediate
    // legal stage, recorded as its own proposed-side snapshot labeled "Tentative budget", never as
    // the adopted budget. Covers the tentative snapshots' column (Schedules A and E,
    // "BUDGETED EXPENDITURES/EXPENSES <year>") and their budgeted revenue estimates (Schedule C,
    // "ESTIMATED REVENUES <year>"). Declined: drop the tentative snapshots (EDITIONS in 0477000.ts).
    pattern:
      /^City of Tucson Tentative Budget, Fiscal Year (20\d\d) \(Resolution No\. \d{5}\)(: BUDGETED EXPENDITURES\/EXPENSES|, Schedule C: ESTIMATED REVENUES) \1$/,
    stage: "proposed",
    publisher: "City of Tucson, Arizona (Business Services Department, Budget Division)",
    meaning:
      "The budget year's column of the tentative budget the Mayor and Council adopt by resolution under A.R.S. § 42-17101: an intermediate stage before the final budget, recorded proposed-side",
  },
  {
    // Schedule C of the City Manager's Recommended Budget forms heads the budget year "ESTIMATED
    // REVENUES <year>": the budgeted revenue estimate of the proposal (the lead's ruling on revenue
    // printed only as estimates). Declined: drop the recommended snapshots' revenue tables.
    pattern:
      /^City of Tucson Recommended Budget, Fiscal Year (20\d\d), Schedule C: ESTIMATED REVENUES \1$/,
    stage: "proposed",
    publisher: "City of Tucson, Arizona (Business Services Department, Budget Division)",
    meaning:
      "The budget year's revenue estimate (Schedule C, revenues other than property taxes) in the City Manager's Recommended Budget forms",
  },
  {
    // Schedule C of the final budget (the resolution adopted at the special meeting A.R.S.
    // § 42-17105 requires) heads the budget year "ESTIMATED REVENUES <year>": the adopted budget's
    // revenue estimate. Declined: drop the final snapshots' revenue tables.
    pattern:
      /^City of Tucson Final Budget, Fiscal Year (20\d\d) \(Resolution No\. \d{5}\), Schedule C: ESTIMATED REVENUES \1$/,
    stage: "adopted",
    publisher: "City of Tucson, Arizona (Business Services Department, Budget Division)",
    meaning:
      "The budget year's revenue estimate (Schedule C, revenues other than property taxes) in the final budget the Mayor and Council adopt under A.R.S. § 42-17105",
  },
];
