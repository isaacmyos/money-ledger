// Stage-label aliases for the City of Charleston, West Virginia (5414600), loaded by
// pipeline/budgets/lib/stage-aliases.ts. For review by the budgets lead (docs/budgets-requests.md,
// "Charleston, West Virginia (5414600)").
//
// The City posts one municipal budget book a year. Its cover names the edition: "Presented March 2,
// 2026" (the Mayor's budget as presented to City Council; FY 2027) or "Approved March 17, 2025",
// "Approved by City Council March 16, 2020" (as City Council approved it; FY 2021 to 2026). The
// tables inside print the same column headers in either edition, and those headers do not say which
// edition they are: the approved books head the budget year's spending column "Proposed FY <yyyy>"
// (FY 2026), "Requested FY <yyyy>" (FY 2025) or "Approved FY <yyyy>" (FY 2021 to 2024), and its
// revenue column "Estimated FY <yyyy>" in every book. So the place file records each column as
// "Municipal Budget FY <yyyy>, <edition as on the cover>: <table title>: <header as printed>", and
// the stage comes from the edition, never from the header. Each approved book's budget-year
// spending total is checked against the "Original FY <yyyy>" column of the next year's book (the
// budget as originally adopted) before it is recorded as adopted. The year in the header must be
// the year in the edition's title.
import type { StageAlias } from "../lib/stage-aliases.ts";

const MONTH =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December)";

export const ALIASES: readonly StageAlias[] = [
  {
    pattern: new RegExp(
      `^Municipal Budget FY (20\\d\\d), Approved (?:by (?:City )?Council )?${MONTH} \\d{1,2}, 20\\d\\d: General Fund (?:Revenue Summary: Estimated|Expenditure Summary: (?:Proposed|Requested|Approved)|Expenditure Summary by Department: Proposed) FY \\1$`,
    ),
    stage: "adopted",
    publisher:
      "City of Charleston, West Virginia (municipal budget book, edition approved by City Council)",
    meaning:
      "The budget year's column of the General Fund summaries in the budget book as City Council approved it (cover 'Approved <date>'), whose headers still read 'Proposed', 'Requested', 'Approved' or 'Estimated': the adopted budget and its budgeted revenue estimate",
  },
  {
    pattern: new RegExp(
      `^Municipal Budget FY (20\\d\\d), Presented ${MONTH} \\d{1,2}, 20\\d\\d: General Fund Revenue Summary: Estimated FY \\1$`,
    ),
    stage: "proposed",
    publisher:
      "City of Charleston, West Virginia (municipal budget book, edition presented by the Mayor)",
    meaning:
      "The budget year's revenue column ('Estimated FY <yyyy>') of the General Fund Revenue Summary in the Mayor's budget as presented to City Council (cover 'Presented <date>'): the proposal's budgeted revenue estimate",
  },
];
