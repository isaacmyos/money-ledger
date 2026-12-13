// The City of Portland's budget documents, as the City Budget Office's pages on portland.gov link
// them (https://www.portland.gov/budget/<yyyy>-<yyyy>-budget/development/proposed and .../adopted),
// and the Council pages the place file quotes for dates. Kept apart from the place file so
// ./prefetch.ts can download them one at a time.
//
// www.portland.gov's robots.txt (read 2026-12-13) has one group, for every agent: it disallows
// Drupal's /core/ and /profiles/ (except their CSS, JS and images), README files, admin, comment,
// node/add, search, user and media/oembed paths, and search-facet query strings; it has no rule
// on file types and sets "Crawl-delay: 2". No URL here is under a disallowed path, and
// ./prefetch.ts spaces downloads three seconds apart.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Portland, Oregon (City Budget Office)";
export const COUNCIL = "City of Portland, Oregon (Council Clerk)";
export const TERMS =
  "Public record published by the City of Portland on portland.gov; no license stated, reused as a public record with attribution";

const SITE = "https://www.portland.gov";

/** A budget book: the Mayor's Proposed Budget, or Volume One of the Adopted Budget. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
  /** The book's own name for its edition. */
  edition: string;
  /** FrameMaker books (FY 2022 to FY 2026) or books printed from the web budget book (FY 2027). */
  layout: "frame" | "web";
}

function book(
  fiscalYear: number,
  stage: BudgetStage,
  path: string,
  title: string,
  edition: string,
  layout: Book["layout"],
): Book {
  const id = `fy${fiscalYear}-${stage}`;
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
    stage,
    edition,
    layout,
  };
}

export const BOOKS: Book[] = [
  book(
    2027,
    "adopted",
    "/budget/2026-2027-budget/documents/fy-26-27-adopted-budget-book-volume-1-0/download",
    "City of Portland, Oregon, Fiscal Year 2026-27 Adopted Budget, Volume 1: Citywide Overviews, Fund & Capital Summaries",
    "Adopted Budget",
    "web",
  ),
  book(
    2027,
    "proposed",
    "/budget/2026-2027-budget/documents/fy-2026-27-proposed-budget/download",
    "City of Portland, Oregon, Fiscal Year 2026-27 Proposed Budget",
    "Mayor's Proposed Budget",
    "web",
  ),
  book(
    2026,
    "adopted",
    "/budget/documents/fy-2025-26-city-portland-adopted-budget-vol-1-city-summaries-and-bureau-budgets/download",
    "City of Portland, Oregon, Adopted Budget, Fiscal Year 2025-26, Volume One: Citywide Summaries and Bureau Budgets",
    "Adopted Budget",
    "frame",
  ),
  book(
    2026,
    "proposed",
    "/budget/2025-2026-budget/documents/fy-2025-26-proposed-budget/download",
    "City of Portland, Oregon, FY 2025-26 Proposed Budget",
    "Mayor's Proposed Budget",
    "frame",
  ),
  book(
    2025,
    "adopted",
    "/budget/2024-2025-budget/documents/fy-2024-25-volume-1-city-portland-city-summaries-and-bureau/download",
    "City of Portland, Oregon, Adopted Budget, Fiscal Year 2024-25, Volume One: Citywide Summaries and Bureau Budgets",
    "Adopted Budget",
    "frame",
  ),
  book(
    2025,
    "proposed",
    "/budget/2024-2025-budget/documents/fy-2024-25-proposed-budget/download",
    "City of Portland, Oregon, Mayor's Proposed Budget, Fiscal Year 2024-25: Citywide Summaries and Bureau Budgets",
    "Mayor's Proposed Budget",
    "frame",
  ),
  book(
    2024,
    "adopted",
    "/budget/2023-2024-budget/documents/fy-2023-24-adopted-budget-volume-1-citywide-summaries-and-bureau/download",
    "City of Portland, Oregon, Adopted Budget, Fiscal Year 2023-24, Volume One: Citywide Summaries and Bureau Budgets",
    "Adopted Budget",
    "frame",
  ),
  book(
    2024,
    "proposed",
    "/budget/documents/fy-2023-24-mayors-proposed-budget-1/download",
    "City of Portland, Oregon, FY 2023-24 Proposed Budget",
    "Mayor's Proposed Budget",
    "frame",
  ),
  book(
    2023,
    "adopted",
    "/budget/2022-2023-budget/documents/fy-2022-23-adopted-budget-volume-1-citywide-summaries-and-bureau/download",
    "City of Portland, Oregon, Adopted Budget, Fiscal Year 2022-23, Volume One: Citywide Summaries and Bureau Budgets",
    "Adopted Budget",
    "frame",
  ),
  book(
    2023,
    "proposed",
    "/budget/documents/fy-2022-23-proposed-budget/download",
    "City of Portland, Oregon, Proposed Budget, Fiscal Year 2022-23: Citywide Summaries and Bureau Budgets",
    "Mayor's Proposed Budget",
    "frame",
  ),
  book(
    2022,
    "adopted",
    "/budget/2021-2022-budget/documents/fy-2021-22-adopted-budget-volume-i-citywide-summaries-and-bureau/download",
    "City of Portland, Oregon, Adopted Budget, Fiscal Year 2021-22, Volume One: Citywide Summaries and Bureau Budgets",
    "Adopted Budget",
    "frame",
  ),
  book(
    2022,
    "proposed",
    "/budget/2021-2022-budget/documents/2021-2022-mayors-proposed-budget/download",
    "City of Portland, Oregon, Proposed Budget, Fiscal Year 2021-22: Citywide Summaries and Bureau Budgets",
    "Mayor's Proposed Budget",
    "frame",
  ),
];

function page(
  id: string,
  url: string,
  title: string,
  coversYear: number,
  publisher = COUNCIL,
): DocumentSpec {
  return {
    id,
    title,
    publisher,
    url,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: TERMS,
  };
}

/** Pages quoted for the budget's dates. */
export const PAGES: DocumentSpec[] = [
  page(
    "fy2027-proposed-page",
    `${SITE}/budget/2026-2027-budget/development/proposed`,
    "FY 2026-27 Proposed Budget (City Budget Office web page)",
    2027,
    PUBLISHER,
  ),
  page(
    "fy2027-approval-report",
    `${SITE}/council/documents/report/placed-file/2026-157`,
    "Report 2026-157: Approval of the FY 2026-27 Budget for the City of Portland (Council convenes as Budget Committee)",
    2027,
  ),
  page(
    "fy2027-ordinance",
    `${SITE}/council/documents/ordinance/passed/192195`,
    "Ordinance 192195: Adopt the annual budget of the City and establish appropriations for the fiscal year beginning July 1, 2026 and ending June 30, 2027",
    2027,
  ),
  page(
    "fy2026-approval-report",
    `${SITE}/council/documents/report/placed-file/2025-208`,
    "Report 2025-208: Approval of the FY 2025-26 Budget for the City of Portland (Council convenes as Budget Committee)",
    2026,
  ),
  page(
    "fy2026-ordinance",
    `${SITE}/council/documents/ordinance/passed/192070`,
    "Ordinance 192070: Adopt the annual budget of the City and establish appropriations for the fiscal year beginning July 1, 2025 and ending June 30, 2026",
    2026,
  ),
  page(
    "fy2025-approval-report",
    `${SITE}/council/documents/report/placed-file/390-2024`,
    "Report 390-2024: Approval of the FY 2024-25 Budget for the City of Portland (Mayor convenes Council as Budget Committee)",
    2025,
  ),
  page(
    "fy2024-approval-report",
    `${SITE}/council/documents/report/placed-file/394-2023`,
    "Report 394-2023: Approval of the FY 2023-24 Budget for the City of Portland (Mayor convenes Council as Budget Committee)",
    2024,
  ),
];

export const DOCUMENTS: DocumentSpec[] = [...BOOKS, ...PAGES];

export function bookFor(fiscalYear: number, stage: BudgetStage): Book {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage);
  if (!found) throw new Error(`No FY ${fiscalYear} ${stage} book`);
  return found;
}
