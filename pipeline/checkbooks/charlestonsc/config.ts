// City of Charleston, South Carolina: the Spending Transparency Reports, published by the City at
// https://www.charleston-sc.gov/677/Spending-Transparency-Reports as one Excel workbook and one PDF
// per month. The page: "The Spending Transparency Report Includes Accounts payable transactions
// over $150 reported by month, sorted by check date and vendor name. The Spending Transparency
// Report Excludes Information exempt from disclosure under the S.C. Freedom of Information Act,
// the federal Health Insurance Portability and Accountability Act (HIPAA) and fees associated with
// City of Charleston legal actions." Fields: Vendor (the payee), Date (the date the payment check
// was printed), Description, Division (written "Cost Center" in the workbooks), Object (written
// "Spend Category") and Amount. "Bank of America" lines are the monthly payments of the City's
// purchase cards (P-Cards).
//
// The page links the months from February 2024 to October 2026 (checked December 14, 2026), and no
// archive of earlier months. The City's fiscal year is the calendar year, so 2025 is the only year
// with all twelve months published: 2024 lacks January, and 2026 is in progress.
//
// Robots (checked December 14, 2026, with our User-Agent): www.charleston-sc.gov/robots.txt has a
// "User-agent: *" group with page-level Disallow lines (/admin, /search, /map.aspx, /rss.aspx,
// /publiclogin.aspx and others) and "Crawl-delay: 10"; groups for Baiduspider and Yandex
// (Disallow: /); groups with a crawl delay of 20 for Siteimprove's crawlers; and one group naming
// AI and SEO crawlers, among them ClaudeBot and Claude-SearchBot, with the same page-level
// Disallow lines plus /calendar.aspx, /bids.aspx, /faq.aspx and similar pages. No group names our
// agent, Claude-User, Claude-Web or anthropic-ai. No group disallows /677/ (the reports page),
// /125/ (the ACFR page) or /DocumentCenter/ (the files). Requests are spaced ten seconds apart, the
// "*" group's crawl delay. The files are served by the same host, with no redirect, bot protection
// page, terms, form or login.
import type { PrivacyConfig } from "../lib/privacy.ts";
import { nameKey } from "../lib/normalize.ts";

export const CHS = {
  /** Code for file names (data/sources/checkbooks-charlestonsc.json and the raw manifest). */
  code: "charlestonsc",
  placeId: "4513330",
  state: "SC",
  name: "Charleston",
  /** The fiscal year is the calendar year. */
  fiscalYearStartMonth: 1,
  host: "https://www.charleston-sc.gov",
  pageUrl: "https://www.charleston-sc.gov/677/Spending-Transparency-Reports",
  /** Raw files: data/raw/checkbooks/<placeId>/ (not committed). */
  rawDir: "data/raw/checkbooks/4513330",
  firstYear: 2025,
  lastYear: 2025,
  /** The report lists accounts payable transactions over this amount only. */
  thresholdDollars: 150,
  topPayees: 100,
  /** Milliseconds between requests to the host: robots.txt's "Crawl-delay: 10" for "*". */
  pauseMs: 10_000,
  terms:
    "Public record, published by the City of Charleston on its Spending Transparency Reports page with no license attached; the page asks no terms to be accepted (read December 14, 2026)",
} as const;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** One month's report: the Excel workbook and the PDF, as linked from the page. */
export interface ChsMonthFiles {
  xls: string;
  pdf: string;
}

/**
 * The monthly reports, as linked from the page on December 14, 2026 (paths on the City's host).
 * The page labels both files of a month "XLS" and "PDF"; the "XLS" files are .xlsx workbooks.
 */
export const CHS_FILES: Readonly<Record<string, ChsMonthFiles>> = {
  "2025-01": {
    xls: "/DocumentCenter/View/38938/STR---January-2025-XLS",
    pdf: "/DocumentCenter/View/38937/STR---January-2025-PDF",
  },
  "2025-02": {
    xls: "/DocumentCenter/View/38940/STR--February-2025-XLS",
    pdf: "/DocumentCenter/View/38939/STR---February-2025-PDF",
  },
  "2025-03": {
    xls: "/DocumentCenter/View/38942/STR---March-2025-XLS",
    pdf: "/DocumentCenter/View/38941/STR---March-2025-PDF",
  },
  "2025-04": {
    xls: "/DocumentCenter/View/38944/STR---April-2025-XLS",
    pdf: "/DocumentCenter/View/38943/STR---April-2025-PDF",
  },
  "2025-05": { xls: "/DocumentCenter/View/40485", pdf: "/DocumentCenter/View/40484" },
  "2025-06": { xls: "/DocumentCenter/View/40483", pdf: "/DocumentCenter/View/40482" },
  "2025-07": { xls: "/DocumentCenter/View/40481", pdf: "/DocumentCenter/View/40480" },
  "2025-08": { xls: "/DocumentCenter/View/40477", pdf: "/DocumentCenter/View/40476" },
  "2025-09": { xls: "/DocumentCenter/View/40491", pdf: "/DocumentCenter/View/40490" },
  "2025-10": { xls: "/DocumentCenter/View/40489", pdf: "/DocumentCenter/View/40488" },
  "2025-11": { xls: "/DocumentCenter/View/40487", pdf: "/DocumentCenter/View/40486" },
  "2025-12": { xls: "/DocumentCenter/View/40479", pdf: "/DocumentCenter/View/40478" },
};

/** The months of a year, "2025-01" to "2025-12". */
export const monthsOf = (year: number): string[] =>
  MONTH_NAMES.map((_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);

export function monthFiles(month: string): ChsMonthFiles {
  const f = CHS_FILES[month];
  if (!f) throw new Error(`No Charleston report for ${month}`);
  return f;
}

export const xlsUrl = (month: string) => `${CHS.host}${monthFiles(month).xls}`;
export const pdfUrl = (month: string) => `${CHS.host}${monthFiles(month).pdf}`;
export const xlsRelPath = (month: string) => `${CHS.rawDir}/xlsx/${month}.xlsx`;
export const pdfRelPath = (month: string) => `${CHS.rawDir}/pdf/${month}.pdf`;
/** Path prefix of one year's workbooks, for its source record. */
export const xlsYearPrefix = (year: number) => `${CHS.rawDir}/xlsx/${year}-`;

/** "January 2025" for "2025-01". */
export const monthInWords = (month: string) =>
  `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** Years not published in full. */
export const CHS_MISSING_YEARS: { fiscalYear: number; reason: string }[] = [
  ...[2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023].map((fiscalYear) => ({
    fiscalYear,
    reason:
      "The City's Spending Transparency Reports page links monthly reports from February 2024 onward only, with no archive of earlier months.",
  })),
  {
    fiscalYear: 2024,
    reason:
      "Incomplete: the page links the reports for February to December 2024 but none for January 2024, so the year is left out.",
  },
];

/** The City's FY2025 Annual Comprehensive Financial Report, for the comparison (filled in run.ts). */
export const CHS_ACFR = {
  id: "charlestonsc-acfr-2025",
  pageUrl: "https://www.charleston-sc.gov/125/Annual-Comprehensive-Financial-Reports",
  url: "https://www.charleston-sc.gov/DocumentCenter/View/42008/City-of-Charleston-ACFR-123125",
  file: "acfr/acfr-2025.pdf",
  title: "Annual Comprehensive Financial Report, fiscal year ended December 31, 2025",
} as const;

/** Names are read with single spaces. */
export const chsCleanName = (raw: string): string => raw.replace(/\s+/g, " ").trim();

export const CHS_PRIVACY: PrivacyConfig = {
  redactedLabels: [],
  bulkLabels: [],
  // The report has no entity type.
  isIndividualType: () => false,
  isOrganizationType: () => false,
  isGovernmentType: () => false,
  // Reviewed with run.ts --review (December 14, 2026): companies and a nonprofit among the top
  // payees whose names carry no legal form or institutional word: the deferred compensation plan's
  // administrator, two telephone companies, a cable company and the parks conservancy.
  knownOrganizations: new Set(
    ["Empower", "AT&T Mobility", "AT&T", "The Charleston Parks Conservancy", "Comcast"].map(
      nameKey,
    ),
  ),
  knownGovernments: new Set<string>(),
  cleanName: chsCleanName,
};
