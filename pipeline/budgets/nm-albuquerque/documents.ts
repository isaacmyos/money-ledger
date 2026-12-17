// The City of Albuquerque's budget books, as the Department of Finance and Administrative Services
// (Office of Management and Budget) links them: the approved books from the "Annual Budget" page
// (https://www.cabq.gov/dfa/budget/annual-budget) and the Mayor's proposed books from the DFA
// documents folder (https://www.cabq.gov/dfa/documents). Kept apart from the place file so
// ./prefetch.ts can download them one at a time.
//
// robots.txt, read 2026-12-13: www.cabq.gov allows everything for "*" ("Disallow:" with no path);
// its Googlebot group disallows query strings and a few Plone views, which do not apply to us. No
// file-type rules for our agent and no Crawl-delay. Every URL here is a plain /dfa/documents/*.pdf
// path or a /mayor/news/ or /council/news/ page on www.cabq.gov, fetched over https; Cloudflare
// serves the host and answered 200 to every request (no bot block). The Council's legislative
// records host, cabq.legistar.com, answered even its robots.txt with an Akamai "Access Denied"
// (HTTP 403), a bot block, so nothing there was requested again or used.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "City of Albuquerque, New Mexico (Department of Finance and Administrative Services, Office of Management and Budget)";
export const TERMS =
  "Public record published by the City of Albuquerque on cabq.gov; no license stated, reused as a public record with attribution";

const BASE = "https://www.cabq.gov/dfa/documents/";

export interface BudgetBook extends DocumentSpec {
  fiscalYear: number;
  /**
   * The edition, which decides the stage of every figure read from the book: the City links each
   * book as the "Proposed Budget" or the "Approved Budget", and every consolidation table's title
   * names it ("COMBINED APPROPRIATIONS BY FUND GROUP AND DEPARTMENT - APPROVED BUDGET FY/27"),
   * which the place file checks on each page it reads.
   */
  stage: BudgetStage;
  /** The edition's word in the tables' titles. */
  edition: "APPROVED" | "PROPOSED";
  /** PDF pages (1-based) of the Financial Consolidations tables and the positions table. */
  pages: {
    /** Combined Appropriations by Fund Group and Department. */
    department: number;
    /** Combined Revenues by Fund Group and Source; null where the book does not print it. */
    revenue: number | null;
    /** Consolidated Revenues, Appropriations and Fund Balances. */
    funds: number | null;
    /** Full-Time Personnel Complement by Department: the first page, by fund. */
    positions: number;
    /** The Budget Calendar of Events. */
    calendar: number;
  };
  /** Why a table is not read. */
  notes: string[];
}

function book(
  fiscalYear: number,
  stage: BudgetStage,
  file: string,
  pages: BudgetBook["pages"],
  notes: string[] = [],
): BudgetBook {
  const id = `fy${fiscalYear}-${stage}`;
  const edition = stage === "proposed" ? "Proposed Budget" : "Approved Budget";
  return {
    id,
    title: `City of Albuquerque Fiscal Year ${fiscalYear} ${edition}`,
    publisher: PUBLISHER,
    url: `${BASE}${file}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition: stage === "proposed" ? "PROPOSED" : "APPROVED",
    pages,
    notes,
  };
}

const NO_REVENUE_TABLE =
  "The FY 2025 Proposed Budget's Financial Consolidations print only the Combined Appropriations table (PDF page 48); the Combined Revenues and Consolidated Revenues, Appropriations and Fund Balances tables are not in the book, so the proposal's revenue by source is not recorded. Its General Fund Revenue Estimates table (PDF page 69) has blank cells and letter-spaced subtotal labels and is not read.";

export const BOOKS: BudgetBook[] = [
  book(2027, "adopted", "fy27-approved-numbered-final-w-hyperlinks-7-31-2026.pdf", {
    department: 314,
    revenue: 313,
    funds: 315,
    positions: 349,
    calendar: 331,
  }),
  book(2027, "proposed", "fy27-proposed-budget-with-weblink-final-4-01-2026.pdf", {
    department: 50,
    revenue: 49,
    funds: 51,
    positions: 218,
    calendar: 201,
  }),
  book(2026, "adopted", "fy26-approved-final.pdf", {
    department: 302,
    revenue: 301,
    funds: 303,
    positions: 337,
    calendar: 319,
  }),
  book(2026, "proposed", "fy26-proposed-budget-web-version.pdf", {
    department: 50,
    revenue: 49,
    funds: 51,
    positions: 213,
    calendar: 195,
  }),
  book(2025, "adopted", "fy25-approved-budget-final-numbered-hyperlinks-7-31-2024.pdf", {
    department: 290,
    revenue: 289,
    funds: 291,
    positions: 325,
    calendar: 307,
  }),
  book(
    2025,
    "proposed",
    "fy25-proposed-budget-web-version.pdf",
    {
      department: 48,
      revenue: null,
      funds: null,
      positions: 218,
      calendar: 199,
    },
    [NO_REVENUE_TABLE],
  ),
  book(2024, "adopted", "fy24-web-version.pdf", {
    department: 274,
    revenue: 273,
    funds: 275,
    positions: 309,
    calendar: 291,
  }),
  book(2023, "adopted", "fy23-approved-budget-final-sept-13.pdf", {
    department: 282,
    revenue: 281,
    funds: 283,
    positions: 318,
    calendar: 299,
  }),
  book(2023, "proposed", "fy23-proposed-final-web-version.pdf", {
    department: 49,
    revenue: 48,
    funds: 50,
    positions: 209,
    calendar: 189,
  }),
  book(2022, "adopted", "fy22-approved-budget-numbered-w-hyperlinks-final.pdf", {
    department: 268,
    revenue: 267,
    funds: 269,
    positions: 303,
    calendar: 285,
  }),
];

export function bookFor(fiscalYear: number, stage: BudgetStage): BudgetBook | null {
  return BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage) ?? null;
}

/** News releases of the Mayor's Office and the City Council on cabq.gov, for the budgets' dates. */
export interface NewsPage extends DocumentSpec {
  /** The release's date as printed on it. */
  printed: string;
}

function news(
  id: string,
  path: string,
  title: string,
  printed: string,
  coversYear: number,
): NewsPage {
  return {
    id,
    title,
    publisher: path.startsWith("council/")
      ? "City of Albuquerque, New Mexico (City Council)"
      : "City of Albuquerque, New Mexico (Office of the Mayor)",
    url: `https://www.cabq.gov/${path}`,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: TERMS,
    printed,
  };
}

export const NEWS: NewsPage[] = [
  news(
    "news-2023-03-31-mayor",
    "mayor/news/keller-administration-outlines-vision-for-upcoming-fiscal-year-budget",
    "Keller Administration Outlines Vision for Upcoming Fiscal Year Budget (Mayor's Office news release, March 31, 2023)",
    "March 31, 2023",
    2024,
  ),
  news(
    "news-2024-04-01-mayor",
    "mayor/news/keller-administration-outlines-vision-for-upcoming-fiscal-year-budget-1",
    "Keller Administration Outlines Vision for Upcoming Fiscal Year Budget (Mayor's Office news release, April 1, 2024)",
    "April 01, 2024",
    2025,
  ),
  news(
    "news-2024-05-21-council",
    "council/news/city-council-crafts-budget-amendment-to-adds-3-5-million-to-cao-operating-budget-to-ensure-transparency-and-clarity-within-city-government-operations",
    "City Council Crafts Budget Amendment to Add $3.5 Million to CAO Operating Budget (City Council news release, May 21, 2024)",
    "May 21, 2024",
    2025,
  ),
  news(
    "news-2025-04-02-mayor",
    "mayor/news/city-administration2019s-budget-prioritizes-safety-jobs-families",
    "City Administration's Budget Prioritizes Safety, Jobs & Families (Mayor's Office news release, April 2, 2025)",
    "April 02, 2025",
    2026,
  ),
  news(
    "news-2025-05-19-council",
    "council/news/city-council-passes-city2019s-operating-budget-and-adopts-key-one-year-objectives",
    "City Council Passes City's Operating Budget and Adopts Key One-Year Objectives (City Council news release, May 19, 2025)",
    "May 19, 2025",
    2026,
  ),
  news(
    "news-2026-05-14-council",
    "council/news/city-councils-committee-of-the-whole-uncovers-11-8m-discrepancy-in-mayors-proposed-fy27-budget",
    "City Council's Committee of the Whole Uncovers $11.8M Discrepancy in Mayor's Proposed FY27 Budget (City Council news release, May 14, 2026)",
    "May 14, 2026",
    2027,
  ),
];

/** Every document, books first, in the order ./prefetch.ts downloads them. */
export const DOCUMENTS: DocumentSpec[] = [...BOOKS, ...NEWS];
