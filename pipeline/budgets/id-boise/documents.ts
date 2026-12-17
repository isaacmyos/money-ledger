// The City of Boise, Idaho's budget documents. The Finance Department's Budget Library
// (https://www.cityofboise.org/departments/finance/budget-and-financial-management/budget-library/)
// lists the adopted budget books in a data-cards attribute, from FY 2012-13 to FY 2027; the
// Mayor's proposed (draft) budget books are not on the City's site. The Mayor's Office news
// releases on cityofboise.org date the proposals and print the proposed General Fund total.
//
// robots.txt, read 2026-12-14 before any download: www.cityofboise.org allows "/" for every agent
// ("User-agent: *", "Allow: /") and disallows only /city_clerk/, which nothing here touches. It has
// no Crawl-delay, no file-type rule and no group naming our agent or an AI crawler. No request was
// answered with a bot block; every file was fetched with curl and the shared User-Agent, spaced
// 5 seconds apart as a courtesy (./prefetch.ts).
//
// Not used: the City Council's agenda and minutes system (boisecityid.iqm2.com, Granicus), which
// holds the budget workshop and hearing packets, answered HTTP 429 to its own /robots.txt twice
// (a minute apart), so its rules could not be read and nothing on it was requested. The Boise
// OpenBook (cityofboise.openbook.questica.com) is a JavaScript application with no documented
// download.
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Boise, Idaho (Finance Department, Budget Office)";
export const NEWS_PUBLISHER = "City of Boise, Idaho (Mayor's Office)";
export const TERMS =
  "Public record published by the City of Boise on cityofboise.org; no license stated, reused as a public record with attribution";

const SITE = "https://www.cityofboise.org";

/** Where each summary table is in an adopted book (PDF page index). */
export interface BookPages {
  /** Four Year Summary of Revenues and Expenditures - Funds by Type, the revenue half. */
  revenueByFund: number;
  /** The same summary's expenditure half. */
  spendingByFund: number;
  /** General Fund Four Year Summary: Revenue by Category and Expenditures by Category. */
  generalFund: number;
  /** General Fund Four Year Summary: Expenditures by Department; null where it cannot be read. */
  generalByDepartment: number | null;
  /** Authorized Staffing Levels, Summary Totals by Fund; null where it cannot be read. */
  positions: { general: number; all: number } | null;
}

export interface AdoptedBook extends DocumentSpec {
  fiscalYear: number;
  /** The City's link text in the Budget Library: it names the edition. */
  linkText: string;
  pages: BookPages;
  /** Why a table is not read from this book. */
  notes: string[];
}

function book(
  fiscalYear: number,
  path: string,
  pages: BookPages,
  notes: string[] = [],
): AdoptedBook {
  const id = `fy${fiscalYear}-adopted`;
  return {
    id,
    title: `City of Boise, Idaho, FY ${fiscalYear} Adopted Budget (year ending September 30, ${fiscalYear})`,
    publisher: PUBLISHER,
    url: `${SITE}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    linkText: `FY ${fiscalYear} Adopted Budget`,
    pages,
    notes,
  };
}

const ADA_TEXT =
  "carries a second text layer over the table (accessibility text that repeats or annotates the printed words), so the text read from the page merges, splits or repeats rows";

export const BOOKS: AdoptedBook[] = [
  book(2027, "/media/21519/fy-2027-adopted-budget.pdf", {
    revenueByFund: 52,
    spendingByFund: 53,
    generalFund: 55,
    generalByDepartment: 56,
    positions: { general: 108, all: 109 },
  }),
  book(
    2026,
    "/media/20517/adopted-budget-2026.pdf",
    {
      revenueByFund: 49,
      spendingByFund: 50,
      generalFund: 52,
      generalByDepartment: null,
      positions: null,
    },
    [
      `General Fund spending by department and positions are not recorded for FY 2026: the book's Expenditures by Department table (PDF page 53, where the Contractual Services footnote runs into the rows for Contractual Services, Finance, Fire and Human Resources) and its Authorized Staffing Levels summary (PDF page 93) each ${ADA_TEXT}. The General Fund is recorded by category (personnel, maintenance and operations, capital).`,
    ],
  ),
  book(
    2025,
    "/media/19352/fy-25-adopted-budget-ada-compressed.pdf",
    {
      revenueByFund: 49,
      spendingByFund: 50,
      generalFund: 52,
      generalByDepartment: null,
      positions: { general: 125, all: 125 },
    },
    [
      `General Fund spending by department is not recorded for FY 2025: the book's Expenditures by Department table (PDF page 53) ${ADA_TEXT}: the Contractual Services footnote runs into the rows for Contractual Services, Finance, Fire and Human Resources. The General Fund is recorded by category (personnel, maintenance and operations, capital).`,
    ],
  ),
  book(
    2024,
    "/media/17669/ada-boise-budget-adopted-fy24_amended.pdf",
    {
      revenueByFund: 51,
      spendingByFund: 52,
      generalFund: 54,
      generalByDepartment: null,
      positions: null,
    },
    [
      `General Fund spending by department and positions are not recorded for FY 2024: the book's Expenditures by Department table (PDF page 55) and Authorized Staffing Levels summary (PDF page 116) each ${ADA_TEXT}. The General Fund is recorded by category (personnel, maintenance and operations, capital), which the book prints cleanly.`,
    ],
  ),
  book(2023, "/media/15915/web-version-fy-2023-adopted-budget.pdf", {
    revenueByFund: 49,
    spendingByFund: 50,
    generalFund: 52,
    generalByDepartment: 53,
    positions: { general: 155, all: 155 },
  }),
  book(2022, "/media/14498/010-budget-book_3922_web.pdf", {
    revenueByFund: 34,
    spendingByFund: 34,
    generalFund: 35,
    generalByDepartment: 35,
    positions: { general: 87, all: 87 },
  }),
];

export function bookFor(fiscalYear: number): AdoptedBook {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear);
  if (!found) throw new Error(`No Boise adopted book for FY ${fiscalYear}`);
  return found;
}

/** A Mayor's Office news release on cityofboise.org. */
export interface NewsRelease extends DocumentSpec {
  /** The release's date as the page prints it. */
  printedDate: string;
}

function news(
  id: string,
  coversYear: number,
  headline: string,
  printedDate: string,
  path: string,
): NewsRelease {
  return {
    id,
    title: `${headline} (City of Boise news release, ${printedDate})`,
    publisher: NEWS_PUBLISHER,
    url: `${SITE}${path}`,
    format: "html",
    file: `${id}.html`,
    coversYear,
    terms: TERMS,
    printedDate,
  };
}

export const NEWS: NewsRelease[] = [
  news(
    "news-2021-06-18",
    2022,
    "Boise Presents Proposed 2022 Budget",
    "June 18, 2021",
    "/news/mayor/2021/june/boise-presents-proposed-2022-budget/",
  ),
  news(
    "news-2021-07-20",
    2022,
    "City of Boise Proposed 2022 Budget Highlights and Public Hearing Information",
    "July 20, 2021",
    "/news/mayor/2021/july/city-of-boise-proposed-2022-budget-highlights-and-public-hearing-information/",
  ),
  news(
    "news-2022-06-17",
    2023,
    "Mayor McLean Presents Proposed 2023 Budget",
    "June 17, 2022",
    "/news/mayor/2022/june/mayor-mclean-presents-proposed-2023-budget/",
  ),
  news(
    "news-2023-06-16",
    2024,
    "Mayor McLean Presents Proposed FY24 Budget",
    "June 16, 2023",
    "/news/mayor/2023/june/mayor-mclean-presents-proposed-fy24-budget/",
  ),
  news(
    "news-2026-06-09",
    2027,
    "Mayor McLean Proposes Lower Property Tax Increase in FY27 Budget",
    "June 9, 2026",
    "/news/mayor/2026/june/mayor-mclean-proposes-lower-property-tax-increase-in-fy27-budget/",
  ),
];

export function newsFor(id: string): NewsRelease {
  const found = NEWS.find((n) => n.id === id);
  if (!found) throw new Error(`No Boise news release ${id}`);
  return found;
}
