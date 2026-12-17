// The City of Jackson, Mississippi's budget books, as the Department of Finance and
// Administration (Budget Division) posts them on jacksonms.gov. Kept apart from the place file so
// ./prefetch.ts can download them one at a time, a few seconds apart.
//
// Where the URLs come from (read December 14, 2026): the "Budget Documents" and "Annual Budget"
// lists on https://jacksonms.gov/government/city-budget-and-financial-information/. The page names
// each file's edition ("FY 2023-24 Adopted Budget", "FY 2024-25 Proposed Budget Proposed version",
// "FY 2025-26 Adopted Budget Book") and says "The FY 2024-25 file is the proposed budget book."
// No FY 2025-26 proposal and no FY 2026-27 book (proposed or adopted) is posted.
//
// robots.txt (read December 14, 2026): one "User-agent: *" group, which allows /wp-content/uploads/
// and disallows only WordPress admin and system paths (/wp-admin/, /wp-login.php, /readme.html,
// /license.txt), internal search (/?s=), author archives, comment feeds, trackbacks, /jp/, /shop/,
// /shopping/ and /mule-item. No group names our agent or any AI crawler, there is no file-type rule
// and no crawl delay. The host (Sucuri Cloudproxy) answered every request with HTTP 200.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "City of Jackson, Mississippi (Department of Finance and Administration, Budget Division)";
export const TERMS =
  "Public record published by the City of Jackson, Mississippi; no license stated, reused as a public record with attribution";

const UPLOADS = "https://jacksonms.gov/wp-content/uploads";

/** "FY 2025-26" for fiscal 2026. */
export const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** A budget book: the Mayor's proposed budget or the City Council's adopted budget. */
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
    title: `City of Jackson, Mississippi, ${edition} (${fyLabel(fiscalYear)})`,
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
  book(2026, "adopted", "2026/04/Fiscal-Year-2025-2026-Adopted-Budget.pdf", "Adopted Budget"),
  book(
    2025,
    "proposed",
    "2026/12/City-of-Jackson-FY2024-25-Proposed-Budget.pdf",
    "Proposed Budget",
  ),
  book(2024, "adopted", "2026/12/City-of-Jackson-FY2023-24-Adopted-Budget.pdf", "Adopted Budget"),
  book(2023, "adopted", "2026/12/City-of-Jackson-FY2022-23-Adopted-Budget.pdf", "Adopted Budget"),
  book(2022, "adopted", "2026/12/City-of-Jackson-FY2021-22-Adopted-Budget.pdf", "Adopted Budget"),
  book(2021, "adopted", "2026/12/City-of-Jackson-FY2020-21-Adopted-Budget.pdf", "Adopted Budget"),
];

export const DOCUMENTS: DocumentSpec[] = BOOKS;
