// The City of Cheyenne, Wyoming's budget books, as the City Treasurer's "Resources, Documents &
// Forms" page (https://www.cheyennecity.org/Your-Government/Departments/City-Treasurer/City-Treasurer-Resources-Documents-Forms,
// also reached as www.cheyennecity.org/financialreports) links them, each as "FY<yyyy>-Adopted
// Budget". Kept apart from the place file so ./prefetch.ts can download them one at a time.
//
// robots.txt on www.cheyennecity.org, read on December 14, 2026 before any download: one group,
// "User-agent: *" (no group names EveryTaxDollarBot or any AI crawler), with no Crawl-delay and no
// file-type rule. It disallows only named pages (old announcements, intranet, style-guide,
// purchasing and permit pages, "/sustainability/*" and the like); the Treasurer's page and
// /files/sharedassets/... are allowed. The host (Akamai) answered every request with 200; no bot
// block was met. Requests were spaced at least 5 seconds apart (./prefetch.ts).
//
// The City Council's agendas and packets (where the budget ordinance and the Mayor's May 1 budget
// are filed) are on cheyenne.granicus.com, whose robots.txt disallows "/" for every agent but a few
// search engines, so they were not fetched.
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Cheyenne, Wyoming (City Treasurer)";
export const TERMS =
  "Public record published by the City of Cheyenne on cheyennecity.org; no license stated, reused as a public record with attribution";

const SITE =
  "https://www.cheyennecity.org/files/sharedassets/public/v/1/departments/city-treasurer/";

/** PDF page indexes (the books' printed page numbers are the same). */
export interface BookPages {
  /** "EXPENDITURE BY FUND SUMMARY" / "BUDGET BY FUND": every fund and the all-funds total. */
  byFund: number;
  /** "GENERAL FUND DEPARTMENT SUMMARY" / "BUDGET BY DEPARTMENT": revenue and departments. */
  generalFund: number;
  /** The budget calendar ("May 1 Budget to City Council" ...). */
  calendar: number;
  /** General Fund and other funds staffing (FTE) summaries, where read. */
  generalPositions?: number;
  otherPositions?: number;
  /**
   * Page titles printed as images (no text layer), read from the page: the FY 2024 book's
   * "EXPENDITURE BY FUND SUMMARY" (printed page 36) and "GENERAL FUND DIVISION SUMMARY" (52).
   */
  imageTitles?: { byFund?: string; generalFund?: string };
}

export interface CheyenneBook extends DocumentSpec {
  /** The fiscal year the book budgets (the year it ends). */
  fiscalYear: number;
  /** The City's link text on the Treasurer's page. */
  linkText: string;
  pages: BookPages;
  /**
   * How the book heads its budget-year column. The FY 2021 to 2023 books head it "<yyyy> Adopted
   * Budget"; the FY 2024 to 2027 books, though their covers and the City's links say "Adopted",
   * head it "<yyyy> Proposed Budget" (see the place file).
   */
  budgetYearHeader: "Adopted" | "Proposed";
}

function book(
  fiscalYear: number,
  path: string,
  title: string,
  budgetYearHeader: CheyenneBook["budgetYearHeader"],
  pages: BookPages,
): CheyenneBook {
  const id = `fy${fiscalYear}-book`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${SITE}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    linkText: `FY${fiscalYear}-Adopted${fiscalYear === 2027 ? " " : "-"}Budget.pdf`,
    pages,
    budgetYearHeader,
  };
}

/** Newest first. Titles are the covers' (and the page footers'). */
export const BOOKS: CheyenneBook[] = [
  book(
    2027,
    "adopted-budgets/2027-adopted-budget.pdf",
    "City of Cheyenne 2027 Adopted Budget",
    "Proposed",
    { byFund: 48, generalFund: 62, calendar: 19, generalPositions: 30, otherPositions: 32 },
  ),
  book(
    2026,
    "adopted-budgets/fy2026-adopted-budget_1.pdf",
    "City of Cheyenne 2026 Adopted Budget",
    "Proposed",
    { byFund: 48, generalFund: 62, calendar: 20 },
  ),
  book(
    2025,
    "adopted-budgets/fy2025-adopted-budget.pdf",
    "City of Cheyenne's Adopted Fiscal Year 2025 Budget",
    "Proposed",
    { byFund: 48, generalFund: 62, calendar: 20 },
  ),
  book(
    2024,
    "adopted-budgets/fy2024-adopted-budget.pdf",
    "City of Cheyenne's Adopted Fiscal Year 2024 Budget",
    "Proposed",
    {
      byFund: 36,
      generalFund: 52,
      calendar: 19,
      imageTitles: {
        byFund: "EXPENDITURE BY FUND SUMMARY",
        generalFund: "GENERAL FUND DIVISION SUMMARY",
      },
    },
  ),
  book(
    2023,
    "adopted-budgets/city-of-cheyenne-fiscal-year-2023-approved-budget.pdf",
    "City of Cheyenne's Adopted Fiscal Year 2023 Budget",
    "Adopted",
    { byFund: 32, generalFund: 48, calendar: 18, generalPositions: 24, otherPositions: 26 },
  ),
  book(
    2022,
    "adopted-budgets/fy2022-adopted-budget.pdf",
    "City of Cheyenne's Adopted Fiscal Year 2022 Budget",
    "Adopted",
    { byFund: 34, generalFund: 50, calendar: 18, generalPositions: 27, otherPositions: 29 },
  ),
  book(
    2021,
    "adopted-budgets/2021-budget.pdf",
    "City of Cheyenne's Adopted FY 2021 Budget",
    "Adopted",
    { byFund: 23, generalFund: 25, calendar: 13, generalPositions: 16, otherPositions: 19 },
  ),
];

export function bookFor(fiscalYear: number): CheyenneBook {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear);
  if (!found) throw new Error(`No Cheyenne book for FY ${fiscalYear}`);
  return found;
}

/**
 * The documents the place cites. The FY 2021, 2022 and 2027 books are listed in BOOKS for their
 * page maps only: no figure or date of them is recorded yet (the place file's notes).
 */
export const DOCUMENTS: DocumentSpec[] = BOOKS.filter(
  (b) => b.fiscalYear >= 2023 && b.fiscalYear <= 2026,
).map(({ fiscalYear: _f, linkText: _l, pages: _p, budgetYearHeader: _h, ...d }) => d);
