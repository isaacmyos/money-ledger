// Stage-label aliases for Pennsylvania (42): this publisher's shorthand for a budget stage, approved by
// the budgets lead (docs/budgets-requests.md) and loaded by pipeline/budgets/lib/stage-aliases.ts.
// Each pattern matches a whole column header as the place file records it.
import type { StageAlias } from "../lib/stage-aliases.ts";

export const ALIASES: readonly StageAlias[] = [
  // Pennsylvania's Governor's Executive Budget (the book, with its General Fund tracking run) heads
  // the budget year's column "2026-27 Budget" (the Department Funding Summary heads its columns
  // with fund names only), and the Office of the Budget's enacted General Fund run of 2026-27
  // heads it the same way. The Pennsylvania place file records each proposed column as
  // "Governor's Executive Budget <edition>, <table>: <column header>", so the stage comes from
  // the edition; the "Budget" header must be the edition's own year.
  {
    pattern:
      /^Governor's Executive Budget ((19|20)\d{2})-(\d{2}), (Summary of Revenues and Expenditures for the Operating Program|General Fund Revenue Summary|Authorized Salaried Complement by Agency|General Fund Tracking Run|Department Funding Summary): (\1-\3 Budget|General Fund|Motor License Fund|Lottery Fund|Federal Funds|Augmentations|Restricted|Other Funds)$/,
    stage: "proposed",
    publisher: "Pennsylvania Office of the Budget",
    meaning:
      "The budget year's column of a table in the Governor's Executive Budget (the Governor's proposal to the General Assembly), or a fund column of its Department Funding Summary",
  },
];
