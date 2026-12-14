// The City of Fargo's budget documents, as its Finance Department posts them on fargond.gov. Kept
// apart from the place file so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from (read 2026-12-14): the Finance Department's City Budget page
// (https://fargond.gov/city-government/departments/finance/city-budget; /city-government/city-budget
// redirects there) links
// - the 2027 Budget Workshop binder ("here for reference"): the Budget Team's preliminary 2027
//   budget, sent to the Board of City Commissioners on July 15, 2026;
// - its Budget Archives: approved books as PDFs on download.fargond.gov for 2013 to 2022, and the
//   2023 to 2027 books on ClearGov (city-fargo-nd-budget-book.cleargov.com).
// The 2022 ACFR is linked from the Financial Reports page
// (https://fargond.gov/city-government/departments/finance/financial-reports).
//
// robots.txt (read 2026-12-14): fargond.gov and download.fargond.gov answer /robots.txt with HTTP 404
// (nginx, no bot block), so there are no rules: no Crawl-delay, no file-type rule, no group naming an
// AI crawler or a Claude agent. Every request got HTTP 200. Downloads are still spaced a few seconds
// apart (./prefetch.ts).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Fargo, North Dakota (Finance Department)";
export const TERMS =
  "Public record published by the City of Fargo; no license stated, reused as a public record with attribution";

const DOWNLOAD = "https://download.fargond.gov";

/** A budget book; its edition decides the stage of every figure read from it. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  stage: BudgetStage;
  /** The book's own name for its edition, as on its cover or title page. */
  edition: string;
}

function approved(fiscalYear: number, path: string): Book {
  return {
    id: `fy${fiscalYear}-approved`,
    title: `City of Fargo, North Dakota, ${fiscalYear} Approved Budget`,
    publisher: PUBLISHER,
    url: `${DOWNLOAD}/${path}`,
    format: "pdf",
    file: `fy${fiscalYear}-approved.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage: "adopted",
    edition: `${fiscalYear} Approved Budget`,
  };
}

/** The approved books, 2019 to 2022 (each book's table of contents is headed "<year> APPROVED BUDGET"). */
export const APPROVED_BOOKS: Book[] = [
  approved(2022, "0/2022_approved_budget.pdf"),
  approved(2021, "0/2021_mayors_approved_budget_electronic_version.pdf"),
  approved(2020, "0/2020_mayors_approved_budget_electronic_copy.pdf"),
  approved(2019, "0/2019_city_of_fargo_-_approved_budget_-_electronic.pdf"),
];

export const BINDER_2027: Book = {
  id: "fy2027-preliminary-binder",
  title:
    "City of Fargo 2027 Budget Workshop Binder: the Budget Team's Preliminary 2027 Budget (Finance Office, July 15, 2026)",
  publisher: PUBLISHER,
  url: `${DOWNLOAD}/0/2027_budget_workshop_-_binder_for_website.pdf`,
  format: "pdf",
  file: "fy2027-preliminary-binder.pdf",
  coversYear: 2027,
  terms: TERMS,
  fiscalYear: 2027,
  stage: "proposed",
  edition: "City of Fargo Preliminary 2027 Budget",
};

export const BUDGET_PAGE: DocumentSpec = {
  id: "city-budget-page",
  title: "City Budget (City of Fargo Finance Department web page, 2027 Budget)",
  publisher: PUBLISHER,
  url: "https://fargond.gov/city-government/departments/finance/city-budget",
  format: "html",
  file: "city-budget-page.html",
  coversYear: 2027,
  terms: TERMS,
};

/** Read only to confirm that the 2022 Approved Budget is the adopted budget (its original budget). */
export const ACFR_2022: DocumentSpec = {
  id: "acfr-2022",
  title: "City of Fargo, North Dakota, Annual Comprehensive Financial Report, 2022",
  publisher: PUBLISHER,
  url: `${DOWNLOAD}/0/city_of_fargo_2022_acfr.pdf`,
  format: "pdf",
  file: "acfr-2022.pdf",
  coversYear: 2022,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [...APPROVED_BOOKS, BINDER_2027, BUDGET_PAGE, ACFR_2022];

export function bookFor(fiscalYear: number): Book {
  const found = APPROVED_BOOKS.find((b) => b.fiscalYear === fiscalYear);
  if (!found) throw new Error(`no approved book for ${fiscalYear}`);
  return found;
}
