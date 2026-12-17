// The City of Columbus, Ohio's budget documents, as the Department of Finance and Management's
// Budget Management page links them
// (https://www.columbus.gov/Government/Departments/Finance-and-Management/Budget-Management and its
// "FY 2027 Proposed Operating Budget" page). Kept apart from the place file so ./prefetch.ts can
// download them one at a time.
//
// robots.txt, read 2026-12-14 before any download:
// - www.columbus.gov: one group, "User-agent: *", about 1,450 Disallow lines for individual pages
//   (none under /files/, no file-type rule such as "*.pdf$", no group naming our agent or an AI
//   crawler, no Crawl-delay). The Budget Management pages and every /files/sharedassets/ PDF read
//   here are allowed. Not requested, because disallowed: /Government/City-Auditor/Tax-Budget and
//   the Finance and Management Document Library's archive pages.
// - opendata.columbus.gov: "User-agent: *", Crawl-delay 60; an ArcGIS Hub of GIS layers with no
//   budget dataset (data/inventory/3918000.json), so it is not read.
// - columbus.legistar.com and webapi.legistar.com (Council's legislation, where the adopted
//   appropriation ordinances are): robots.txt itself answers with an Akamai "Access Denied" (HTTP
//   403), a bot block, so nothing there is requested.
// www.columbus.gov answered every request with HTTP 200 and the shared User-Agent; nothing used
// Chrome. Downloads are spaced 5 seconds apart as a courtesy (./prefetch.ts).
//
// The City publishes the Mayor's proposed operating budget each November. City Council's adopted
// budget is not published as a book; the Finance and Management Document Library links a short
// "Adopted Budget" summary for 2025, and 2024's is in the archive folder (ADOPTED below).
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Columbus, Ohio (Department of Finance and Management)";
export const TERMS =
  "Public record published by the City of Columbus on columbus.gov; no license stated, reused as a public record with attribution";

const FILES = "https://www.columbus.gov/files/sharedassets/city/";

export interface ProposedBook extends DocumentSpec {
  /** The fiscal (calendar) year the book proposes. */
  fiscalYear: number;
  /** The City's link text on the Budget Management page. */
  linkText: string;
}

function book(fiscalYear: number, path: string, linkText: string): ProposedBook {
  const id = `fy${fiscalYear}-proposed`;
  return {
    id,
    title: `City of Columbus, Ohio, ${fiscalYear} Proposed Operating Budget (the Mayor's budget proposal)`,
    publisher: PUBLISHER,
    url: `${FILES}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    linkText,
  };
}

export const BOOKS: ProposedBook[] = [
  book(
    2027,
    "v/2/finance/budget/2027/fy2027-proposed-operating-budget.pdf",
    "click here to download the complete 2027 operating budget proposal in a single document",
  ),
  book(
    2026,
    "v/2/finance/budget/2026/fy2026-proposed-operating-budget.pdf",
    "FY26 Budget Proposal",
  ),
  book(
    2025,
    "v/2/finance/budget/2025/fy2025-proposed-operating-budget.pdf",
    "FY25 Budget Proposal",
  ),
  // 2024: the complete book's link (v/7/finance/archive/budget-proposals/fy2024-city-of-columbus-
  // proposed-operating-budget.pdf, on the Budget Management page and the 2024 Operating Budget
  // page) and the 2024 page's section links for the General Fund and All Funds summaries
  // (.../2024-budget-pdfs/006-2024.pdf and 007-2024.pdf, whose v/1 paths redirect to v/2) all
  // answered 404 on 2026-12-14, so the 2024 proposal is not read.
  book(
    2023,
    "v/1/finance/archive/budget-proposals/city-of-columbus-2023-budget-proposal.pdf",
    "FY23 Budget Proposal",
  ),
  book(
    2022,
    "v/1/finance/archive/budget-proposals/city-of-columbus-2022-budget-proposal.pdf",
    "FY22 Budget Proposal",
  ),
  book(
    2021,
    "v/1/finance/archive/budget-proposals/city-of-columbus-2021-proposed-budget.pdf",
    "FY21 Budget Proposal",
  ),
];

/** The proposed document holding a year's General Fund Summary or All Funds Summary. */
export function bookFor(fiscalYear: number, part: "general-fund" | "all-funds"): ProposedBook {
  const found =
    BOOKS.find((b) => b.id === `fy${fiscalYear}-proposed-${part}`) ??
    BOOKS.find((b) => b.id === `fy${fiscalYear}-proposed`);
  if (!found) throw new Error(`No Columbus proposed book for ${fiscalYear}`);
  return found;
}

export interface AdoptedSummary extends DocumentSpec {
  fiscalYear: number;
  /** Where the URL came from. */
  foundAt: string;
}

function adopted(fiscalYear: number, path: string, foundAt: string): AdoptedSummary {
  const id = `fy${fiscalYear}-adopted`;
  return {
    id,
    // The cover's own words.
    title: `City of Columbus ${fiscalYear} Adopted Budget`,
    publisher: PUBLISHER,
    url: `${FILES}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    foundAt,
  };
}

/**
 * The Department of Finance and Management's "Adopted Budget" summaries (seven pages: the story of
 * Council's amendments, then the proposed and amended appropriations side by side). The Finance
 * and Management Document Library links only 2025's ("FY25 Adopted Budget Summary"). 2024's was
 * found by trying the same file name for 2024 in the same folder: the server answered with a 301
 * to the archive folder below (robots.txt allows both). The same names for 2020 to 2023 and 2026,
 * and a few variants, answered 404, so those years have no adopted summary here.
 */
export const ADOPTED: AdoptedSummary[] = [
  adopted(
    2025,
    "v/1/finance/document-library/adopted-budgets/fy25-2025-adopted-budget.pdf",
    'Finance and Management Document Library, "FY25 Adopted Budget Summary"',
  ),
  adopted(
    2024,
    "v/1/finance/archive/adopted-budgets/fy24-2024-adopted-budget.pdf",
    "the 301 redirect from .../finance/document-library/adopted-budgets/fy24-2024-adopted-budget.pdf",
  ),
];

export function adoptedFor(fiscalYear: number): AdoptedSummary {
  const found = ADOPTED.find((b) => b.fiscalYear === fiscalYear);
  if (!found) throw new Error(`No Columbus adopted summary for ${fiscalYear}`);
  return found;
}
