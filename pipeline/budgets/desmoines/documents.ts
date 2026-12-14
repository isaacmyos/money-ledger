// The City of Des Moines, Iowa's budget documents, as the Finance Department's "CIP and Operating
// Budgets" page (https://www.dsm.city/departments/finance/cip_and_operating_budgets.php) links them.
// Kept apart from the place file so ./prefetch.ts can download them one at a time.
//
// robots.txt, read 2026-12-14 before any download:
// - www.dsm.city allows "/" for every agent ("User-agent: *", "Allow: /"), with no Crawl-delay and
//   no file-type rule. Its document links answer with a 302 to cms2.revize.com (the City's CMS).
// - cms2.revize.com disallows "/" for "*" but allows "/*.pdf" (and other document types): every
//   file fetched here is a .pdf path, allowed. No Crawl-delay; no group names our agent.
// Neither host answered with a bot block; every file was fetched with curl and the shared
// User-Agent. Downloads are spaced 5 seconds apart as a courtesy (./prefetch.ts).
//
// Iowa's adopted budget form (Form 631, filed with the Department of Management) is not used:
// data.iowa.gov and city-budget-explorer.iowa.gov, where DOM's city budget data are published,
// disallow "/" for ClaudeBot, anthropic-ai and Claude-Web in their robots.txt; DOM's "City Budget
// Report Files" are Google Drive downloads (drive.google.com/uc), which drive.google.com's
// robots.txt disallows; the old Local Budget system (www.iowaonline.state.ia.us/localbudgets)
// now lists county budgets only; and the new Local Government Valuation & Finance System
// (dom-localgov.iowa.gov) is a JavaScript application with no documented download.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "City of Des Moines, Iowa (Finance Department, Research and Budget Office)";
export const TERMS =
  "Public record published by the City of Des Moines on dsm.city; no license stated, reused as a public record with attribution";

const SITE = "https://www.dsm.city/";
const FINANCE = `${SITE}Documents/Departments/Finance/`;

/** A URL as the City's page links it, with spaces encoded. */
const url = (path: string) => encodeURI(path);

export interface OperatingBook extends DocumentSpec {
  /** The fiscal year the book budgets (the year it ends). */
  fiscalYear: number;
  /** The edition, from the cover and the City's link text; it decides the stage of the book. */
  stage: BudgetStage;
  /** The edition's name, for the snapshot's stage label. */
  edition: string;
  /** The City's link text on the budget page. */
  linkText: string;
  /** The Budget Summary page (PDF index). */
  summaryPage: number;
  /** The first and last page (PDF index) of Expenditures by Department and Activity. */
  departmentPages: [number, number];
}

function book(
  fiscalYear: number,
  stage: BudgetStage,
  href: string,
  linkText: string,
  title: string,
  summaryPage: number,
  departmentPages: [number, number],
): OperatingBook {
  const id = `fy${fiscalYear}-${stage === "proposed" ? "recommended" : "adopted"}`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: url(href),
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition: stage === "proposed" ? "City Manager's Recommended Operating Budget" : "Adopted",
    linkText,
    summaryPage,
    departmentPages,
  };
}

const fy = (year: number) => `${year - 1}-${String(year).slice(2)}`;

const detailTitle = (edition: "Recommended" | "Adopted", year: number) =>
  `City of Des Moines, Iowa, ${edition} Operating Budget, Department Detail, ${fy(year)} (for the fiscal year ending June 30, ${year})`;
const adoptedTitle = (year: number) =>
  `City of Des Moines, Iowa, Adopted Operating Budget, Fiscal Year ${year} (${fy(year)})`;

/**
 * The operating budget books read. The City's page also links the FY 2023-24 Adopted Operating
 * Budget, which is not read: like the FY 2024-25 to 2026-27 books it heads its budget-year column
 * "RECOMM." (see the place file), and its year's adopted figures are read from the next book.
 */
export const BOOKS: OperatingBook[] = [
  book(
    2027,
    "adopted",
    `${SITE}FY26.FY27 Adopted Operating Budget Book Final.pdf`,
    "FY2027 Adopted Operating Budget",
    adoptedTitle(2027),
    10,
    [14, 18],
  ),
  book(
    2026,
    "adopted",
    `${SITE}FY2026 Adopted Operating Budget.pdf`,
    "FY2026 Adopted Operating Budget",
    adoptedTitle(2026),
    10,
    [14, 18],
  ),
  book(
    2025,
    "adopted",
    `${FINANCE}Operating Budget/FY25 Adopted Operating Budget.pdf`,
    "FY25 Adopted Operating Budget.pdf",
    adoptedTitle(2025),
    11,
    [15, 19],
  ),
  book(
    2023,
    "adopted",
    `${FINANCE}Operating Budget/FY23 Adopted Operating Budget.pdf`,
    "FY23 Adopted Operating Budget.pdf",
    detailTitle("Adopted", 2023),
    7,
    [11, 15],
  ),
  book(
    2022,
    "adopted",
    `${FINANCE}Operating Budget/FY22 Adopted Operating Budget.pdf`,
    "FY22 Adopted Operating Budget.pdf",
    detailTitle("Adopted", 2022),
    6,
    [10, 14],
  ),
  book(
    2021,
    "proposed",
    `${FINANCE}Operating Budget/FY21 Recommended Operating Budget.pdf`,
    "FY21 Recommended Operating Budget.pdf",
    detailTitle("Recommended", 2021),
    6,
    [12, 17],
  ),
];

export function bookFor(fiscalYear: number, stage: BudgetStage): OperatingBook {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage);
  if (!found) throw new Error(`No Des Moines ${stage} book for FY ${fiscalYear}`);
  return found;
}

/** Documents cited for dates only. */
export const NOTICES: DocumentSpec[] = [
  {
    id: "fy2021-budget-memo",
    title:
      "City of Des Moines, Iowa, Adjustments to the FY 2020 and FY 2021 Operating and Capital Budgets (Finance Department memorandum to the City Manager, April 15, 2020)",
    publisher: PUBLISHER,
    url: url(`${FINANCE}Operating Budget/FY21 Operating Budget Memo.pdf`),
    format: "pdf",
    file: "fy2021-budget-memo.pdf",
    coversYear: 2021,
    terms: TERMS,
  },
  {
    id: "fy2023-max-levy-resolution",
    title:
      "City of Des Moines, Iowa, Hearing and Adoption of Resolution Establishing the Total Maximum Property Tax Dollars Certified for Levy for the Fiscal Year Ending June 30, 2023 (City Council, February 7, 2022)",
    publisher: PUBLISHER,
    url: url(
      `${FINANCE}Maximum Property Tax Levy/FY2023 Hearing and Adoption of Resolution Establishing Total Maximum Property Tax Dollars Certified for Levy.pdf`,
    ),
    format: "pdf",
    file: "fy2023-max-levy-resolution.pdf",
    coversYear: 2023,
    terms: TERMS,
  },
  {
    id: "fy2026-levy-notice",
    title:
      "City of Des Moines, Iowa, Notice of Public Hearing, Proposed Property Tax Levy, Fiscal Year July 1, 2025 - June 30, 2026",
    publisher: PUBLISHER,
    url: url(`${FINANCE}Maximum Property Tax Levy/FY2026 Notice of Proposed Property Tax Levy.pdf`),
    format: "pdf",
    file: "fy2026-levy-notice.pdf",
    coversYear: 2026,
    terms: TERMS,
  },
];
