// The City of Oklahoma City's operating budget books, as the Finance Department posts them on
// www.okc.gov. Kept apart from the place file so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from (read 2026-12-14):
// - Adopted books, FY 2022 to FY 2027: the "Budget Book" links on
//   https://www.okc.gov/Government/Budget-and-Finance/Budget-and-Tax-Reports (FY 2027 also on its
//   Budget-Book-Breakdown page and in the June 2, 2026 news release "Oklahoma City Council adopts
//   2027 budget").
// - FY 2027 City Manager's proposed book: the April 28, 2026 news release "Residents can weigh in on
//   OKC's proposed 2027 budget through May 19" ("Link to proposed budget book").
// - FY 2026 proposed book: the June 3, 2025 news release "Oklahoma City Council adopts 2026 budget"
//   links fy26-proposed-budget.pdf as its "2026 budget book"; the file name, size and title page say
//   it is the proposal, not the adopted book (which the Budget and Tax Reports page links as
//   fy26-adopted-budget.pdf). See the place file's notes.
//
// robots.txt (read 2026-12-14): www.okc.gov has one group, "User-agent: *", with no Crawl-delay; its
// Disallow lines name specific pages (Debt-Services, /debt, some showpublisheddocument ids, forms,
// sandbox pages). No agent is named (no Claude agent, no AI-crawler group), there is no file-type
// rule, and nothing under /files/assets/ or /Government/Budget-and-Finance/Budget-and-Tax-Reports is
// disallowed. okc.gov redirects to www.okc.gov. data.okc.gov (the ArcGIS Hub, Crawl-delay: 60) lists
// no budget dataset in its DCAT feed. Every request from the workspace got HTTP 200 or 206 (no bot
// block); downloads are still spaced several seconds apart (./prefetch.ts).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Oklahoma City, Oklahoma (Finance Department, Budget Office)";
export const TERMS =
  "Public record published by the City of Oklahoma City; no license stated, reused as a public record with attribution";

const ASSETS = "https://www.okc.gov/files/assets/city/v";

/** "FY 2026-27" for fiscal 2027. */
export const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** A budget book: the City Manager's Proposed or the City Council's Adopted. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
  /** The book's own name for its edition, as on its cover. */
  edition: string;
}

function book(fiscalYear: number, stage: BudgetStage, path: string, edition: string): Book {
  const id = `fy${fiscalYear}-${stage}`;
  return {
    id,
    title: `The City of Oklahoma City, ${edition} (Fiscal Year ${fiscalYear - 1}-${String(fiscalYear).slice(2)})`,
    publisher: PUBLISHER,
    url: `${ASSETS}/${path}`,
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
    "1/finance/documents/budget/fy27/fy27-adopted-budget_combined-linked-web-compressed.pdf",
    "Adopted Budget",
  ),
  book(
    2027,
    "proposed",
    "2/finance-and-pim/documents/fy27-proposed-budget-linked-updatedz.pdf",
    "Proposed Budget",
  ),
  book(
    2026,
    "adopted",
    "1/finance/documents/budget/fy26/fy26-adopted-budget.pdf",
    "Adopted Budget",
  ),
  book(
    2026,
    "proposed",
    "1/finance/documents/budget/fy26/fy26-proposed-budget.pdf",
    "Proposed Budget",
  ),
  book(
    2025,
    "adopted",
    "1/finance/documents/budget/fy25-adopted-budget-linked-toc.pdf",
    "Adopted Budget",
  ),
  book(2024, "adopted", "1/finance/documents/budget/fy24-adopted-budget.pdf", "Adopted Budget"),
  book(2023, "adopted", "1/finance/documents/budget/fy23-adopted-budget.pdf", "Adopted Budget"),
  book(2022, "adopted", "1/finance/documents/budget/fy22-adopted-budget.pdf", "Adopted Budget"),
];

export function bookFor(fy: number, stage: BudgetStage): Book {
  const b = BOOKS.find((x) => x.fiscalYear === fy && x.stage === stage);
  if (!b) throw new Error(`No ${stage} book for FY ${fy}`);
  return b;
}

export const DOCUMENTS: DocumentSpec[] = BOOKS.map(
  ({ id, title, publisher, url, format, file, coversYear, terms }) => ({
    id,
    title,
    publisher,
    url,
    format,
    file,
    coversYear,
    terms,
  }),
);
