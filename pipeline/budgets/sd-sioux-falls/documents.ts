// The City of Sioux Falls' budget books and the City Council minutes that date each budget.
// Kept apart from the place file so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from (read 2026-12-14):
// - Books: the "Current Budget Documents" and "Related Information" links on
//   https://www.siouxfalls.gov/government/mayor/plans-budgets-performance/budget (siouxfalls.gov/budget
//   redirects there). The page says "Approved budgets are official City records" and that the City
//   keeps the budgets of the past five years online. The Mayor's proposed (recommended) budget
//   books are not posted there or anywhere else found on the City's sites.
// - Minutes: the City Clerk's OnBase Agenda Online (amv.siouxfalls.gov), meeting search
//   (Meetings/Search?dropid=11&mtids=105,117,104&dropsv=...&dropev=..., the meeting list a browser
//   gets), each meeting's "Minutes" PDF (Documents/DownloadFileBytes/<name>.pdf?documentType=2).
// - The July 30, 2026 news release "Mayor Erickson Releases Proposed 2027 Budget".
//
// robots.txt (read 2026-12-14): www.siouxfalls.gov (behind Akamai, which answered 200 to every
// request from the workspace) has one group, "User-agent: *", with no Crawl-delay; it disallows
// named pages (among them /Document-Archive, the Finance "Financial-Reports" paths and
// /government/mayor/plans-budgets-performance/budget/live and /New-page), names no other agent
// (no Claude or AI-crawler group) and has no file-type rule. Nothing under /files/assets/, the
// budget page or /news/ is disallowed. amv.siouxfalls.gov answers 404 for /robots.txt (no
// rules). Downloads are spaced several seconds apart (./prefetch.ts).
//
// Stage: each book is the edition the City posts as that year's budget after the Council's
// adoption; none prints "adopted" or "proposed" on its cover ("2027 Budget"), so the edition was
// checked against the record (see the place file's notes): every book was produced after the
// Council adopted the budget, and where a Council amendment changed a figure the book follows the
// amendment (2027: the book's total, $797,259,815, is the July proposal of "$794 million" plus the
// September 8, 2026 amendments; 2025: the $8,100,000 land acquisition the Council removed is not in
// the book). The titles below name the edition so the stage check can read it.
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Sioux Falls, South Dakota (Finance Department)";
export const CLERK = "City of Sioux Falls, South Dakota (City Clerk)";
export const TERMS =
  "Public record published by the City of Sioux Falls; no license stated, reused as a public record with attribution";

const SITE = "https://www.siouxfalls.gov";
const AMV = "https://amv.siouxfalls.gov/OnBaseAgendaOnline/Documents/DownloadFileBytes";

/** A budget book as the City posts it after adoption. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** When the PDF says it was made (its CreationDate), after the Council's vote. */
  made: string;
}

function book(fiscalYear: number, path: string, made: string): Book {
  return {
    id: `fy${fiscalYear}-book`,
    title: `${fiscalYear} City of Sioux Falls Budget (the budget book as adopted by the City Council)`,
    publisher: PUBLISHER,
    url: `${SITE}${path}`,
    format: "pdf",
    file: `fy${fiscalYear}-book.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    made,
  };
}

export const BOOKS: Book[] = [
  book(
    2027,
    "/files/assets/public/v/1/city-government/budget/2027/2027-city-of-sioux-falls-budget-web.pdf",
    "2026-10-22",
  ),
  book(
    2026,
    "/files/assets/public/v/2/city-government/budget/2026/2026-city-of-sioux-falls-budget-new-web-1021.pdf",
    "2025-10-20",
  ),
  book(
    2025,
    "/files/assets/public/v/1/city-government/budget/2025/fin24_006-2025-budgetbook_approved.pdf",
    "2024-09-24",
  ),
  book(
    2024,
    "/files/assets/public/v/1/finance/budgets/budget-books/fin23_003-2024-budgetbook_approved.pdf",
    "2023-12-08",
  ),
  book(2023, "/files/assets/public/v/1/finance/budgets/2023-budget-book.pdf", "2022-10-26"),
  book(
    2022,
    "/files/assets/public/v/1/finance/budgets/fin21_004-2022-budgetbook-f.pdf",
    "2021-12-08",
  ),
];

export function bookFor(fy: number): Book {
  const b = BOOKS.find((x) => x.fiscalYear === fy);
  if (!b) throw new Error(`No Sioux Falls budget book for ${fy}`);
  return b;
}

/** Minutes of a City Council meeting, as OnBase Agenda Online serves them. */
export interface Minutes extends DocumentSpec {
  meetingId: number;
}

function minutes(
  fy: number,
  meetingId: number,
  name: string,
  meeting: string,
  date: string,
): Minutes {
  return {
    id: `minutes-${meetingId}`,
    title: `City of Sioux Falls, minutes of the ${meeting}, ${date}`,
    publisher: CLERK,
    url: `${AMV}/${encodeURIComponent(name).replace(/'/g, "%27")}.pdf?documentType=2&meetingId=${meetingId}`,
    format: "pdf",
    file: `minutes-${meetingId}.pdf`,
    coversYear: fy,
    terms: TERMS,
    meetingId,
  };
}

export const MINUTES = {
  address2027: minutes(
    2027,
    4310,
    "Budget_Address_4310_Minutes_7_30_2026_3_00_00_PM",
    "Budget Address",
    "July 30, 2026",
  ),
  hearing2027: minutes(
    2027,
    4322,
    "Regular_City_Council_Meeting_4322_Minutes_9_1_2026_6_00_00_PM",
    "Regular City Council Meeting",
    "September 1, 2026",
  ),
  adopted2027: minutes(
    2027,
    4335,
    "City_Council_Meeting_4335_Minutes_9_8_2026_6_00_00_PM",
    "City Council Meeting",
    "September 8, 2026",
  ),
  address2026: minutes(
    2026,
    4058,
    "Budget_Address_4058_Minutes_7_24_2025_3_00_00_PM",
    "Budget Address",
    "July 24, 2025",
  ),
  hearing2026: minutes(
    2026,
    4103,
    "Regular_City_Council_Meeting_4103_Minutes_9_2_2025_6_00_00_PM",
    "Regular City Council Meeting",
    "September 2, 2025",
  ),
  adopted2026: minutes(
    2026,
    4107,
    "City_Council_Meeting_4107_Minutes_9_9_2025_6_00_00_PM",
    "City Council Meeting",
    "September 9, 2025",
  ),
  address2025: minutes(
    2025,
    3839,
    "Mayor's_Annual_Budget_Address_3839_Minutes_7_25_2024_3_00_00_PM",
    "Mayor's Annual Budget Address",
    "July 25, 2024",
  ),
  hearing2025: minutes(
    2025,
    3826,
    "Regular_City_Council_Meeting_3826_Minutes_9_3_2024_6_00_00_PM",
    "Regular City Council Meeting",
    "September 3, 2024",
  ),
  adopted2025: minutes(
    2025,
    3857,
    "City_Council_Meeting_3857_Minutes_9_10_2024_6_00_00_PM",
    "City Council Meeting",
    "September 10, 2024",
  ),
  address2024: minutes(
    2024,
    3583,
    "Special_City_Council_Meeting_-_Budget_Address_3583_Minutes_7_20_2023_3_00_00_PM",
    "Special City Council Meeting - Budget Address",
    "July 20, 2023",
  ),
  hearing2024: minutes(
    2024,
    3633,
    "Regular_City_Council_Meeting_3633_Minutes_9_5_2023_6_00_00_PM",
    "Regular City Council Meeting",
    "September 5, 2023",
  ),
  adopted2024: minutes(
    2024,
    3642,
    "City_Council_Meeting_3642_Minutes_9_12_2023_6_00_00_PM",
    "City Council Meeting",
    "September 12, 2023",
  ),
  address2023: minutes(
    2023,
    3403,
    "Special_City_Council_Meeting_-_Budget_Address_3403_Minutes_7_21_2022_3_00_00_PM",
    "Special City Council Meeting - Budget Address",
    "July 21, 2022",
  ),
  hearing2023: minutes(
    2023,
    3427,
    "Regular_City_Council_Meeting_3427_Minutes_9_6_2022_6_00_00_PM",
    "Regular City Council Meeting",
    "September 6, 2022",
  ),
  adopted2023: minutes(
    2023,
    3424,
    "City_Council_Meeting_3424_Minutes_9_13_2022_6_00_00_PM",
    "City Council Meeting",
    "September 13, 2022",
  ),
  address2022: minutes(
    2022,
    3217,
    "Special_City_Council_Meeting_-_Budget_Address_3217_Minutes_7_22_2021_3_00_00_PM",
    "Special City Council Meeting - Budget Address",
    "July 22, 2021",
  ),
  hearing2022: minutes(
    2022,
    3240,
    "Regular_City_Council_Meeting_3240_Minutes_9_7_2021_6_00_00_PM",
    "Regular City Council Meeting",
    "September 7, 2021",
  ),
  adopted2022: minutes(
    2022,
    3248,
    "City_Council_Meeting_3248_Minutes_9_14_2021_6_00_00_PM",
    "City Council Meeting",
    "September 14, 2021",
  ),
} satisfies Record<string, Minutes>;

export const RELEASE_2027: DocumentSpec = {
  id: "news-2026-07-30-proposed",
  title:
    "City of Sioux Falls news release: Mayor Erickson Releases Proposed 2027 Budget (July 30, 2026)",
  publisher: "City of Sioux Falls, South Dakota (Mayor's Office)",
  url: `${SITE}/news/2026/07/30/2260730-mayors_budget`,
  format: "html",
  file: "news-2026-07-30-proposed.html",
  coversYear: 2027,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [...BOOKS, ...Object.values(MINUTES), RELEASE_2027];
