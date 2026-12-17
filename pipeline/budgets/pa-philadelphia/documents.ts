// The City of Philadelphia's operating budget documents (fiscal year July 1 to June 30).
//
// The Mayor's Operating Budget in Brief is published by the Office of Budget and Program
// Evaluation each March, "As Proposed to the Council". The Finance Department's financial-reports
// page (https://www.phila.gov/departments/office-of-the-director-of-finance/financial-reports/)
// lists its documents only through a script that calls api.phila.gov/phila/document-finder, which
// answers the workspace with a CloudFront 403; under the bot-block rule it was not requested
// again. City Council's budget center pages (phlcouncil.com/budget<year>/) link the same books,
// re-hosted on phlcouncil.com (and FY 2025's on www.phila.gov/media/), so they are read from there.
// No adopted edition is linked anywhere the workspace can reach, so each year's adopted budget
// is read as the next March's book restates it (see 4260000.ts).
//
// phlcouncil.com's robots.txt allows every path and sets "Crawl-delay: 10"; www.phila.gov answers
// robots.txt with a 404 (no rules). ./prefetch.ts downloads the documents one at a time, eleven
// seconds apart, before the runner reads them from the cache.
import type { DocumentSpec } from "../lib/place.ts";

export const OBPE = "City of Philadelphia, Office of Budget and Program Evaluation";
export const COUNCIL = "Philadelphia City Council";
export const TERMS =
  "Public record of the City of Philadelphia; no license stated, reused as a public record with attribution";

function bib(fiscalYear: number, url: string, title: string): DocumentSpec {
  return {
    id: `fy${fiscalYear}-proposed`,
    title,
    publisher: OBPE,
    url,
    format: "pdf",
    file: `fy${fiscalYear}-budget-in-brief-proposed.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
  };
}

function release(id: string, coversYear: number, url: string, title: string): DocumentSpec {
  return {
    id,
    title,
    publisher: COUNCIL,
    url,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: TERMS,
  };
}

const UPLOADS = "https://phlcouncil.com/wp-content/uploads/";

/** The Mayor's Operating Budget in Brief, as proposed to the Council, by fiscal year. */
export const BOOKS: DocumentSpec[] = [
  bib(
    2027,
    `${UPLOADS}2026/03/budget-in-brief-fy2027-proposed.pdf`,
    "The Mayor's Operating Budget in Brief for Fiscal Year 2027, Fiscal 2027 Operating Budget As Proposed to the Council - March 2026",
  ),
  bib(
    2026,
    `${UPLOADS}2025/03/budget-in-brief-FY2026-proposed.pdf`,
    "The Mayor's Operating Budget in Brief for Fiscal Year 2026, Fiscal 2026 Operating Budget As Proposed to the Council - March 2025",
  ),
  bib(
    2025,
    "https://www.phila.gov/media/20240318154139/budget-in-brief-FY2025-proposed.pdf",
    "The Mayor's Operating Budget in Brief for Fiscal Year 2025, Fiscal 2025 Operating Budget As Proposed to the Council - March 2024",
  ),
  bib(
    2024,
    `${UPLOADS}2023/03/budget-in-brief-FY2024-proposed.pdf`,
    "The Mayor's Operating Budget in Brief for Fiscal Year 2024, Fiscal 2024 Operating Budget As Proposed to the Council - March 2023",
  ),
  bib(
    2023,
    `${UPLOADS}2022/03/Mayors-Operating-Budget-in-Brief-for-FY2023-Proposed-to-the-Council-in-March-2022.pdf`,
    "The Mayor's Operating Budget in Brief for Fiscal Year 2023, Fiscal 2023 Operating Budget As Proposed to the Council - March 2022",
  ),
  bib(
    2022,
    `${UPLOADS}2021/04/FY22-Budget-in-Brief-Proposed-FINAL.pdf`,
    "The Mayor's Operating Budget in Brief for Fiscal Year 2022, Fiscal 2022 Operating Budget As Proposed to the Council - April 2021",
  ),
];

/** City Council's news releases on the final passage of each year's budget. */
export const RELEASES: DocumentSpec[] = [
  release(
    "fy2027-council-release",
    2027,
    "https://phlcouncil.com/philadelphia-city-council-approved-the-fiscal-year-2027-operating-and-capital-budgets-on-thursday-june-11/",
    "Philadelphia City Council approved the Fiscal Year 2027 Operating and Capital Budgets on Thursday, June 11",
  ),
  release(
    "fy2026-council-release",
    2026,
    "https://phlcouncil.com/philadelphia-city-council-passes-fiscal-year-2026-operating-and-capital-budgets-during-june-12-city-council-session/",
    "Philadelphia City Council passes Fiscal Year 2026 Operating and Capital Budgets during June 12 City Council session",
  ),
  release(
    "fy2025-council-release",
    2025,
    "https://phlcouncil.com/philadelphia-city-council-gives-final-approval-on-fiscal-year-2025-operating-and-capital-budgets/",
    "Philadelphia City Council gives final approval on Fiscal Year 2025 Operating and Capital Budgets",
  ),
  release(
    "fy2024-council-release",
    2024,
    "https://phlcouncil.com/city-council-approves-fy2024-budget/",
    "City Council approves FY2024 budget",
  ),
  release(
    "fy2023-council-release",
    2023,
    "https://phlcouncil.com/city-council-passes-fy23-budget-puts-philadelphians-on-right-track/",
    "City Council passes FY23 budget, puts Philadelphians on right track",
  ),
  release(
    "fy2022-council-release",
    2022,
    "https://phlcouncil.com/city-council-fy2022-budget/",
    "City Council FY2022 budget",
  ),
];

/** City Council's budget center page for each year: the documents and the hearing schedule. */
export const CENTERS: DocumentSpec[] = [2027, 2026, 2025, 2024, 2023, 2022].map((year) =>
  release(
    `fy${year}-council-budget-center`,
    year,
    `https://phlcouncil.com/budget${year}/`,
    `FY${year} Council Budget Center`,
  ),
);

export const DOCUMENTS: DocumentSpec[] = [...BOOKS, ...RELEASES, ...CENTERS];
