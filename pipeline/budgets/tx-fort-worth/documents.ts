// The City of Fort Worth's budget books, as the FWLab (the City's budget office, formerly Financial
// Management Services' budget division) posts them on www.fortworthtexas.gov. Kept apart from the
// place file so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from: the links on the FWLab's budget pages,
// https://www.fortworthtexas.gov/departments/the-fwlab/budget/fy2027 (and /fy2026 ... /fy2022);
// /departments/finance/budget redirects there.
//
// robots.txt (read 2026-12-14): www.fortworthtexas.gov serves one group, "User-agent: *", with
// about 2,900 Disallow lines for single CMS pages (galleries, banners, copies of pages, a few
// budget engagement pages such as /Home/Tabs/2027-Budget). None covers /departments/the-fwlab/budget/
// fy20xx or /files/assets/public/, where the books are; there is no file-type rule (no "*.pdf$"),
// no Crawl-delay and no group naming our agent or any AI agent. ./prefetch.ts spaces downloads
// three seconds apart anyway. The City's open-data hub (data.fortworthtexas.gov, Crawl-delay: 60)
// holds no budget table with a labeled edition (the inventory found only a Power BI dashboard), so
// it is not read.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Fort Worth, Texas (The FWLab, budget division)";
export const TERMS =
  "Public record published by the City of Fort Worth; no license stated, reused as a public record with attribution";

const FILES = "https://www.fortworthtexas.gov/files/assets/public";

/** "FY 2026-27" for fiscal 2027. */
export const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** A budget book: the City Manager's Recommended or the Council's Adopted. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
}

function book(fiscalYear: number, stage: BudgetStage, title: string, path: string): Book {
  const id = `fy${fiscalYear}-${stage}`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${FILES}/${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
  };
}

export const BOOKS: Book[] = [
  book(
    2027,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2027 Adopted Budget",
    "v/1/the-fwlab/documents/budget/fy2027/adopted/city-of-fort-worth-budget-book-fy27.pdf",
  ),
  book(
    2027,
    "proposed",
    "City of Fort Worth, Texas, Fiscal Year 2027 City Manager's Recommended Budget",
    "v/1/the-fwlab/documents/budget/fy2027/recommended-budget/fy2027-recommended-budget-book-digital.pdf",
  ),
  book(
    2026,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2026 Adopted Budget",
    "v/2/the-fwlab/documents/budget/fy2026-budget/adopted-budget/fy-2026-adopted-operating-budget-book.pdf",
  ),
  book(
    2026,
    "proposed",
    "City of Fort Worth, Texas, Fiscal Year 2026 City Manager's Recommended Budget",
    "v/2/the-fwlab/documents/budget/fy2026-budget/recommended-budget/fy2026-recommended-book.pdf",
  ),
  book(
    2025,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2025 Adopted Budget",
    "v/1/the-fwlab/documents/budget/fy2025-budget/fy-2025-adopted-budget-book.pdf",
  ),
  book(
    2025,
    "proposed",
    "City of Fort Worth, Texas, FY2025 Recommended Budget (City Manager's presentation to City Council, August 13, 2024)",
    "v/1/the-fwlab/documents/budget/fy2025-budget/city-managers-recommended-fy2025-operating-capital-budgets.pdf",
  ),
  book(
    2024,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2024 Adopted Budget",
    "v/2/the-fwlab/documents/budget/fy2024-budget/adopted/fy2024-adopted-annual-budget.pdf",
  ),
  book(
    2023,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2023 Adopted Budget",
    "v/3/the-fwlab/documents/budget/fy2023-budget/cfw-fy2023-adopted-budget.pdf",
  ),
  book(
    2023,
    "proposed",
    "City of Fort Worth, Texas, Fiscal Year 2023 City Manager's Recommended Budget",
    "v/3/the-fwlab/documents/budget/fy2023-budget/fy23-recommended-book-final-operating.pdf",
  ),
  book(
    2022,
    "adopted",
    "City of Fort Worth, Texas, Fiscal Year 2022 Adopted Budget",
    "v/1/the-fwlab/documents/budget/fy2022-budget/fy2022-adopted-budget.pdf",
  ),
];

/** The FY2025 notice of public hearing, which dates the hearing and the vote. */
export const NOTICE_FY2025: DocumentSpec = {
  id: "fy2025-hearing-notice",
  title: "City of Fort Worth, Notice of Public Hearing, FY2025 Budget",
  publisher: PUBLISHER,
  url: `${FILES}/v/1/the-fwlab/documents/budget/fy2025-budget/fy2025-budget-notice.pdf`,
  format: "pdf",
  file: "fy2025-hearing-notice.pdf",
  coversYear: 2025,
  terms: TERMS,
};

/** Other documents: notices that date the steps. */
export const OTHER: DocumentSpec[] = [NOTICE_FY2025];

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
  ...OTHER,
];

export function bookFor(fy: number, stage: BudgetStage): Book {
  const b = BOOKS.find((x) => x.fiscalYear === fy && x.stage === stage);
  if (!b) throw new Error(`No ${stage} book for FY ${fy}`);
  return b;
}
