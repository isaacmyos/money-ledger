// The City of Memphis's operating budget books, as the Division of Finance (Budget Office) posts
// them on memphistn.gov. Kept apart from the place file so ./prefetch.ts can download them one at a
// time, Crawl-delay apart.
//
// Where the URLs come from (read 2026-12-14):
// - FY 2027 Adopted Budget Book: the link on https://memphistn.gov/finance/ (the 12/9/2026 file;
//   the site's document library entry "FY27 Adopted Budget Book" still points to an 11/30/2026
//   file, which is not used).
// - The other books: the site's document library (WordPress REST API, post type dlp_document,
//   each entry's download_url): "FY27 Proposed Operating and CIP" (9160), "FY25 Adopted Operating
//   Budget Book" (3206), "FY25 Proposed Operating and CIP Book" (3210), "FY24 Adopted Budget Book"
//   (7273), "FY24 Proposed Operating and CIP Book" (3214), "FY23 Adopted Budget Book Final 1"
//   (3354), "FY22 Adopted Budget Book" (7275), "FY22 Proposed Operating Budget" (7271).
//
// robots.txt (read 2026-12-14): memphistn.gov and www.memphistn.gov serve the same Yoast rules:
// "User-agent: *" disallows calendar-export query strings (?ical=, &ical=, tribe-bar-date=) and
// /wp-admin/ only, and sets "Crawl-delay: 10". No agent is named (no Claude agent, no AI-crawler
// group) and there is no file-type rule, so /wp-content/uploads/ PDFs are allowed. Requests to the
// host are spaced more than ten seconds apart (./prefetch.ts). The host answered every request
// from the workspace with HTTP 200 (no bot block).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Memphis, Tennessee (Division of Finance, Budget Office)";
export const TERMS =
  "Public record published by the City of Memphis; no license stated, reused as a public record with attribution";

const UPLOADS = "https://memphistn.gov/wp-content/uploads";

/** "FY 2026-27" for fiscal 2027. */
export const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** An operating budget book: the Mayor's Proposed (recommended) or the Council's Adopted. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
  /** The book's own name for its edition, as on its cover or running foot. */
  edition: string;
}

function book(fiscalYear: number, stage: BudgetStage, path: string, edition: string): Book {
  const id = `fy${fiscalYear}-${stage}`;
  return {
    id,
    title: `City of Memphis, Tennessee, ${edition} (Fiscal Year ${fiscalYear - 1}-${String(fiscalYear).slice(2)})`,
    publisher: PUBLISHER,
    url: `${UPLOADS}/${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition,
  };
}

export const BOOKS: Book[] = [
  book(
    2027,
    "adopted",
    "2026/12/FY27-Adopted-Budget-Book_PDF_12.9.2026-1.pdf",
    "FY27 Adopted Budget Book",
  ),
  book(
    2027,
    "proposed",
    "2026/04/FY27-Proposed-Operating-and-CIP.pdf",
    "FY27 Proposed Operating and CIP Budget",
  ),
  book(
    2025,
    "adopted",
    "2025/01/FY25-Adopted-Operating-Budget-Book.pdf",
    "FY25 Adopted Operating Budget Book",
  ),
  book(
    2025,
    "proposed",
    "2025/01/FY25-Final-Proposed-Budget-Book.pdf",
    "FY25 Proposed Operating and CIP Budget",
  ),
  book(2024, "adopted", "2025/09/FY24-Adopted-Budget-Book.pdf", "FY24 Adopted Budget Book"),
  book(
    2024,
    "proposed",
    "2025/01/FY24-Proposed-Operating-and-CIP-Book.pdf",
    "FY24 Proposed Operating and CIP Budget",
  ),
  book(2023, "adopted", "2025/01/FY23-Adopted-Budget-Book-FINAL-1.pdf", "FY23 Adopted Budget Book"),
  book(
    2022,
    "proposed",
    "2025/09/FY2022-Operating-Proposed-Budget-04212021-Final.pdf",
    "FY2022 Proposed Operating Budget",
  ),
];

export function bookFor(fy: number, stage: BudgetStage): Book {
  const b = BOOKS.find((x) => x.fiscalYear === fy && x.stage === stage);
  if (!b) throw new Error(`No ${stage} book for FY ${fy}`);
  return b;
}

/** The City Council's FY 2027 budget hearing schedule, linked from https://memphistn.gov/fy27-budget/. */
export const HEARING_SCHEDULE_2027: DocumentSpec = {
  id: "fy2027-hearing-schedule",
  title: "Memphis City Council, FY27 Budget Hearing Schedule (v5)",
  publisher: "City of Memphis, Tennessee (Memphis City Council)",
  url: `${UPLOADS}/2026/06/FY27-Budget-Hearing-Schedule.v5.pdf`,
  format: "pdf",
  file: "fy2027-hearing-schedule.pdf",
  coversYear: 2027,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map(({ id, title, publisher, url, format, file, coversYear, terms }) => ({
    id,
    title,
    publisher,
    url,
    format,
    file,
    coversYear,
    terms,
  })),
  HEARING_SCHEDULE_2027,
];
