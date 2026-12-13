// The City of Providence's ordinance books, as the Controller's Office "Financial Reports" page
// links them (https://www.providenceri.gov/controllers-office/financial-reports/). Each book prints
// the Municipal Levy, Appropriation, Classification and Compensation Ordinances for one fiscal year:
// the Mayor's proposed edition in April (the "Proposed Ordinance Book") and the edition the City
// Council adopted, posted in the summer (the "Approved" or "Adopted Ordinance Book"). Kept apart
// from the place file so ./prefetch.ts can download them one at a time.
//
// www.providenceri.gov's robots.txt (read 2026-12-13) disallows WordPress admin, search, tag and
// query-string paths (`Disallow: /*?*`) and nothing under /wp-content/uploads/; its Crawl-delay
// line is commented out. Every URL here is a plain /wp-content/uploads/ path.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Providence, Rhode Island (Office of Management and Budget)";
export const TERMS =
  "Public record published by the City of Providence on providenceri.gov; no license stated, reused as a public record with attribution";

const UPLOADS = "https://www.providenceri.gov/wp-content/uploads/";

export interface OrdinanceBook extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
  /**
   * The book's name for its edition: its cover's words where the cover prints the edition, else the
   * City's own link text on the Financial Reports page.
   */
  edition: string;
  /** Where `edition` comes from. */
  editionFrom: "cover" | "link";
  /** The edition word the cover prints (checked on page 1), or null where the cover prints none. */
  coverWord: string | null;
  /** The appropriation ordinance's first page, with the receipts table. */
  receiptsPage: number;
  /** The pages of the summary of budgeted expenditures (from its heading to its last page). */
  summaryPages: [number, number];
  /** FY 2025 on: the summary's column header as printed, or null where it prints none. */
  columnHeader: string | null;
}

function book(
  fiscalYear: number,
  stage: BudgetStage,
  path: string,
  title: string,
  edition: string,
  editionFrom: OrdinanceBook["editionFrom"],
  coverWord: string | null,
  receiptsPage: number,
  summaryPages: [number, number],
  columnHeader: string | null = null,
): OrdinanceBook {
  const id = `fy${fiscalYear}-${stage}-ordinances`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${UPLOADS}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition,
    editionFrom,
    coverWord,
    receiptsPage,
    summaryPages,
    columnHeader,
  };
}

const coverTitle = (edition: string, fy: number) =>
  `City of Providence ${edition}, Fiscal Year Ending June 30, ${fy}`;
const linkTitle = (fy: number, link: string) =>
  `City of Providence, Rhode Island, Fiscal Year ${fy} Municipal Ordinances (${link})`;

export const BOOKS: OrdinanceBook[] = [
  book(
    2027,
    "adopted",
    "2026/06/FY27-Adopted-Ordinance-Book-Web.pdf",
    "City of Providence, Rhode Island, Fiscal Year 2027 Adopted Municipal Ordinances",
    "Adopted Municipal Ordinances, Fiscal Year 2027",
    "cover",
    "Adopted",
    10,
    [13, 21],
    "FY2026 Adopted Expenditures",
  ),
  book(
    2027,
    "proposed",
    "2026/04/FY27P-Ordinance-Book.pdf",
    "City of Providence, Rhode Island, Fiscal Year 2027 Proposed Municipal Ordinances",
    "Proposed Municipal Ordinances, Fiscal Year 2027",
    "cover",
    "Proposed",
    10,
    [13, 21],
    "FY2027 Proposed Expenditures",
  ),
  book(
    2026,
    "adopted",
    "2025/07/FY26-Approved-Ordinance-Book.pdf",
    "City of Providence, Rhode Island, Approved Fiscal Year 2026 Municipal Ordinances",
    "Approved Municipal Ordinances, Fiscal Year 2026",
    "cover",
    "Approved",
    10,
    [13, 21],
    "FY2026 Adopted Expenditures",
  ),
  book(
    2026,
    "proposed",
    "2025/04/FY26P-Ordinance-Book.pdf",
    linkTitle(2026, "FY26 – Proposed Ordinance Book"),
    "FY26 Proposed Ordinance Book",
    "link",
    null,
    10,
    [12, 22],
    "FY2026 Proposed Expenditures",
  ),
  book(
    2025,
    "adopted",
    "2024/07/FY25-Approved-Ordinance-Book.pdf",
    linkTitle(2025, "FY25 – Approved Ordinance Book"),
    "FY25 Approved Ordinance Book",
    "link",
    null,
    10,
    [12, 23],
    "FY2025 Adopted Expenditures",
  ),
  book(
    2025,
    "proposed",
    "2024/04/FY25P-Ordinance-Book.pdf",
    linkTitle(2025, "FY25 – Proposed Ordinance Book"),
    "FY25 Proposed Ordinance Book",
    "link",
    null,
    10,
    [12, 20],
  ),
  book(
    2024,
    "adopted",
    "2023/07/FY24-Approved-Ordinance-Book.pdf",
    linkTitle(2024, "FY24 – Approved Ordinance Book"),
    "FY24 Approved Ordinance Book",
    "link",
    null,
    10,
    [12, 23],
  ),
  book(
    2024,
    "proposed",
    "2023/04/001-FY24-Proposed-Ordinance-Book-WEB.pdf",
    coverTitle("Proposed Budget, Municipal Ordinances", 2024),
    "Proposed Budget, Municipal Ordinances",
    "cover",
    "PROPOSED BUDGET",
    10,
    [12, 24],
  ),
  book(
    2023,
    "adopted",
    "2022/09/WEB-FY23-Approved-Ordinance-Book.pdf",
    coverTitle("Approved Ordinances", 2023),
    "Approved Ordinances",
    "cover",
    "APPROVED ORDINANCES",
    10,
    [12, 28],
  ),
  book(
    2023,
    "proposed",
    "2022/04/FY23-Proposed-Ordinance-Book.pdf",
    coverTitle("Proposed Ordinances", 2023),
    "Proposed Ordinances",
    "cover",
    "PROPOSED ORDINANCES",
    10,
    [11, 20],
  ),
  book(
    2022,
    "adopted",
    "2021/08/FY22-Approved-Ordinance-Book-Web.pdf",
    coverTitle("Approved Ordinances", 2022),
    "Approved Ordinances",
    "cover",
    "APPROVED ORDINANCES",
    10,
    [11, 20],
  ),
  book(
    2022,
    "proposed",
    "2021/04/Proposed-FY22-Ordinance-Book-for-Web.pdf",
    coverTitle("Proposed Ordinances", 2022),
    "Proposed Ordinances",
    "cover",
    "PROPOSED ORDINANCES",
    10,
    [11, 21],
  ),
  book(
    2021,
    "adopted",
    "2022/09/FY21-Approved-Ordinance-Book-Electronic.pdf",
    coverTitle("Approved Ordinances", 2021),
    "Approved Ordinances",
    "cover",
    "APPROVED ORDINANCES",
    10,
    [11, 20],
  ),
  book(
    2021,
    "proposed",
    "2020/05/FY21-Proposed-Ordinance-Book-for-Web.pdf",
    coverTitle("Proposed Ordinances", 2021),
    "Proposed Ordinances",
    "cover",
    "PROPOSED ORDINANCES",
    10,
    [12, 25],
  ),
];

export function bookFor(fiscalYear: number, stage: BudgetStage): OrdinanceBook {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage);
  if (!found) throw new Error(`no ${stage} ordinance book for FY ${fiscalYear}`);
  return found;
}
