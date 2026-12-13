// The State of Missouri's budget documents that this workspace fetches, kept apart from the place
// file so ./prefetch.ts can download them one at a time.
//
// Missouri budgets one fiscal year at a time (July 1 to June 30). In December the Governor's
// budget office and the chairs of House Budget and Senate Appropriations announce the Consensus
// Revenue Estimate; in January the Governor presents the Executive Budget with the State of the
// State address; the General Assembly passes the appropriation bills (House Bills 1 to 13 for the
// operating budget, 17 to 20 for reappropriations, capital and federal relief funds) by early May;
// the Governor signs them, with line-item vetoes, by June 30, and the General Assembly may take up
// the vetoes in its September veto session. Every budget figure read here is published by the
// Office of Administration, Division of Budget and Planning (budplan.oa.mo.gov):
//
// - Proposed: the Governor's "Fiscal Year <yyyy> Budget Summary" (the summary section of the
//   Executive Budget, published separately from FY 2023), and for FY 2022 the Executive Budget book
//   itself, whose summary section prints the same tables. The site's "Budget Summary FY2022" link
//   serves the FY 2023 summary (same bytes), so FY 2022 is read from the book.
// - Adopted: "Fiscal Year <yyyy> Totals by Department", which OA posts on each year's
//   appropriation-bills page the day the Governor signs the bills. Its columns are the prior year's
//   final budget, the "General Assembly Passed Budget", the "After Veto Recommendation Budget" and
//   the change; the After Veto column is read (see ./29.ts on vetoes).
// - Dates: OA's appropriation-bills pages (the bills' effective dates), and for FY 2026 and 2027
//   the Governor's press releases on governor.mo.gov (State of the State; signing).
//
// robots.txt, read before any download (2026-12-13):
// - budplan.oa.mo.gov: one "*" group, Drupal's defaults (/core/, /profiles/, /admin/, /search/,
//   /user/..., /node/add/, README.txt, web.config); no file-type rule, no Crawl-delay, no group
//   naming our agent. /media/pdf/<slug> pages and /sites/g/files/... PDFs are allowed.
// - governor.mo.gov: the same Drupal defaults; /press-releases/archive/... is allowed.
// - oa.mo.gov (not used): "Crawl-delay: 10" for "*".
// - house.mo.gov (not used): "Disallow: /*?" for "*" (every URL with a query string, so the House
//   Budget Committee's AppropriationNotes.aspx?fileid=... files and bill pages are refused) and
//   "Crawl-delay: 120"; one request was made to /budget.aspx, more than 120 seconds after the
//   robots.txt request. documents.house.mo.gov: "Crawl-delay: 20" and nothing disallowed; it was
//   used only to read bill histories by hand (see ./29.ts), 20 seconds or more apart.
// - www.senate.mo.gov: disallows only /Trade/ and /DistrictWebApps/; the veto-session journals of
//   2021 and 2023 were read by hand (see ./29.ts).
// No request was answered with a bot block, and nothing used Chrome.
import type { DocumentSpec } from "../lib/place.ts";

export const OA = "State of Missouri, Office of Administration, Division of Budget and Planning";
export const GOVERNOR = "State of Missouri, Office of the Governor";

const TERMS =
  "Public record published by the State of Missouri; no license stated, reused as a public record with attribution";

const FILES = "https://budplan.oa.mo.gov/sites/g/files/zuston231/files/media/pdf/";
const PRESS = "https://governor.mo.gov/press-releases/archive/";

export interface MoYear {
  fy: number;
  proposed: {
    doc: string;
    /** PDF pages of the department budget summary (dollars). */
    spending: number[];
    /** PDF pages of the FTE summary. */
    fte: number[];
    /** PDF page of "General Revenue Collections and Estimates". */
    revenue: number;
    /** The budget-year column header as printed, its stacked lines joined. */
    column: string;
    /** The FTE summary's budget-year column header (FY 2024 prints "FY 24"). */
    fteColumn: string;
    /** The summary's title as printed on each page. */
    title: RegExp;
    fteTitle: RegExp;
  };
  adopted: { doc: string; pages: number[] };
  /** OA's appropriation-bills page for the year (effective dates). */
  billsPage: { doc: string; quote: string };
}

export const YEARS: MoYear[] = [
  {
    fy: 2027,
    proposed: {
      doc: "mo-budget-summary-fy2027",
      spending: [10, 11, 12, 13],
      fte: [14, 15, 16, 17],
      revenue: 7,
      column: "FY 2027 Governor's Recommendation",
      fteColumn: "FY 2027 Governor's Recommendation",
      title: /Fiscal Year 2027 Budget Summary/,
      fteTitle: /Fiscal Year 2027 Budget FTE Summary/,
    },
    adopted: { doc: "mo-totals-fy2027", pages: [1, 2, 3, 4, 5, 6] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2027",
      quote:
        "House Bills 2 - 13 and House Bills 17, 18, 19, and 20 : July 1, 2026 through June 30, 2027",
    },
  },
  {
    fy: 2026,
    proposed: {
      doc: "mo-budget-summary-fy2026",
      spending: [10, 11, 12, 13],
      fte: [14, 15, 16, 17],
      revenue: 7,
      column: "FY 2026 Governor's Recommendation",
      fteColumn: "FY 2026 Governor's Recommendation",
      title: /Fiscal Year 2026 Budget Summary/,
      fteTitle: /Fiscal Year 2026 Budget FTE Summary/,
    },
    adopted: { doc: "mo-totals-fy2026", pages: [1, 2, 3, 4, 5] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2026",
      quote:
        "House Bills 2 - 13 and House Bills 17, 18, and 20 : July 1, 2025 through June 30, 2026",
    },
  },
  {
    fy: 2025,
    proposed: {
      doc: "mo-budget-summary-fy2025",
      spending: [10, 11, 12, 13],
      fte: [14, 15, 16, 17],
      revenue: 7,
      column: "FY 2025 Governor's Recommendation",
      fteColumn: "FY 2025 Governor's Recommendation",
      title: /Fiscal Year 2025 Budget Summary/,
      fteTitle: /Fiscal Year 2025 Budget FTE Summary/,
    },
    adopted: { doc: "mo-totals-fy2025", pages: [1, 2, 3, 4, 5, 6] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2025",
      quote:
        "House Bills 2002 - 2013 and House Bills 2017 - 2020, July 1, 2024 through June 30, 2025",
    },
  },
  {
    fy: 2024,
    proposed: {
      doc: "mo-budget-summary-fy2024",
      spending: [11, 12, 13, 14],
      fte: [15, 16, 17],
      revenue: 8,
      column: "FY 2024 Governor's Recommendation",
      fteColumn: "FY 24 Governor's Recommendation",
      title: /Fiscal Year 2024 Budget Summary/,
      fteTitle: /Fiscal Year 2024 Budget FTE Summary/,
    },
    adopted: { doc: "mo-totals-fy2024", pages: [1, 2, 3, 4, 5] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2024",
      quote: "House Bills 1 - 13 and House Bills 17 - 20, July 1, 2023 through June 30, 2024",
    },
  },
  {
    fy: 2023,
    proposed: {
      doc: "mo-budget-summary-fy2023",
      spending: [12, 13, 14, 15],
      fte: [16, 17, 18],
      revenue: 9,
      column: "FY 2023 Governor's Recommendation",
      fteColumn: "FY 2023 Governor's Recommendation",
      title: /Fiscal Year 2023 Budget Summary/,
      fteTitle: /Fiscal Year 2023 Budget FTE Summary/,
    },
    adopted: { doc: "mo-totals-fy2023", pages: [1, 2, 3, 4, 5] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2023",
      quote: "House Bills 1 - 13 and House Bills 17 - 20, July 1, 2022 through June 30, 2023",
    },
  },
  {
    fy: 2022,
    proposed: {
      doc: "mo-executive-budget-fy2022",
      spending: [50, 51, 52, 53],
      fte: [54, 55, 56],
      revenue: 47,
      column: "FY 2022 Governor's Recommendation",
      fteColumn: "FY 2022 Governor's Recommendation",
      title: /FY 2022 BUDGET SUMMARY/,
      fteTitle: /FY 2022 FTE SUMMARY/,
    },
    adopted: { doc: "mo-totals-fy2022", pages: [1, 2, 3, 4, 5] },
    billsPage: {
      doc: "mo-appropriation-bills-fy2022",
      quote: "House Bills 1 - 13 and House Bills 17 - 19, July 1, 2021 through June 30, 2022",
    },
  },
];

const pdf = (
  id: string,
  title: string,
  path: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher: OA,
  url: `${FILES}${path}`,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

const page = (
  id: string,
  title: string,
  publisher: string,
  url: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({ id, title, publisher, url, format: "html", file, coversYear, terms: TERMS });

export const DOCUMENTS: DocumentSpec[] = [
  // Adopted: Totals by Department (after vetoes).
  pdf(
    "mo-totals-fy2027",
    "Fiscal Year 2027 Totals by Department",
    "2026/06/Fiscal%20Year%202027%20Totals%20by%20Department.pdf",
    "fy2027-totals-by-department.pdf",
    2027,
  ),
  pdf(
    "mo-totals-fy2026",
    "Fiscal Year 2026 Totals by Department",
    "2025/10/Fiscal%20Year%202026%20Totals%20by%20Department.pdf",
    "fy2026-totals-by-department.pdf",
    2026,
  ),
  pdf(
    "mo-totals-fy2025",
    "FY25 Totals By Department",
    "2025/09/FY%2025%20Totals%20for%20Web.pdf",
    "fy2025-totals-by-department.pdf",
    2025,
  ),
  pdf(
    "mo-totals-fy2024",
    "Fiscal Year 2024 Totals by Department",
    "2024/06/totals-by-department-fy2024.pdf",
    "fy2024-totals-by-department.pdf",
    2024,
  ),
  pdf(
    "mo-totals-fy2023",
    "Fiscal Year 2023 Totals by Department",
    "2024/05/Fiscal_Year_2023_Totals_by_Department.pdf",
    "fy2023-totals-by-department.pdf",
    2023,
  ),
  pdf(
    "mo-totals-fy2022",
    "Fiscal Year 2022 Totals by Department",
    "2024/06/totals-by-department-fy2022.pdf",
    "fy2022-totals-by-department.pdf",
    2022,
  ),
  // Proposed: the Governor's Executive Budget summary.
  pdf(
    "mo-budget-summary-fy2027",
    "The Missouri Budget, Fiscal Year 2027: Budget Summary of the Governor's Executive Budget",
    "2026/01/Budget%20Summary%20FY%202027%20Executive%20Budget%20%281-28-26%29.pdf",
    "fy2027-executive-budget-summary.pdf",
    2027,
  ),
  pdf(
    "mo-budget-summary-fy2026",
    "The Missouri Budget, Fiscal Year 2026: Budget Summary of the Governor's Executive Budget (updated)",
    "2025/09/Budget_Summary_FY_2026_Executive_Budget_UPDATED_0.pdf",
    "fy2026-executive-budget-summary.pdf",
    2026,
  ),
  pdf(
    "mo-budget-summary-fy2025",
    "The Missouri Budget, Fiscal Year 2025: Budget Summary of the Governor's Executive Budget (updated 3/4/24)",
    "2024/03/budget-summary-fy25.pdf",
    "fy2025-executive-budget-summary.pdf",
    2025,
  ),
  pdf(
    "mo-budget-summary-fy2024",
    "The Missouri Budget, Fiscal Year 2024: Budget Summary of the Governor's Executive Budget",
    "2023/12/FY_2024_Budget_Summary_Docs.pdf",
    "fy2024-executive-budget-summary.pdf",
    2024,
  ),
  pdf(
    "mo-budget-summary-fy2023",
    "The Missouri Budget, Fiscal Year 2023: Budget Summary of the Governor's Executive Budget",
    "2024/03/budget-summary-fy23.pdf",
    "fy2023-executive-budget-summary.pdf",
    2023,
  ),
  pdf(
    "mo-executive-budget-fy2022",
    "The Missouri Budget, Fiscal Year 2022: Governor's Executive Budget",
    "2024/03/executive-budget-fy22_1.pdf",
    "fy2022-executive-budget.pdf",
    2022,
  ),
  // Dates: OA's appropriation-bills pages.
  page(
    "mo-appropriation-bills-fy2027",
    "Appropriation Bills Fiscal Year 2027",
    OA,
    "https://budplan.oa.mo.gov/appropriation-bills-fiscal-year-2027",
    "appropriation-bills-fy2027.html",
    2027,
  ),
  page(
    "mo-appropriation-bills-fy2026",
    "Appropriation Bills Fiscal Year 2026",
    OA,
    "https://budplan.oa.mo.gov/budget-information/fy2026/appropriation-bills",
    "appropriation-bills-fy2026.html",
    2026,
  ),
  page(
    "mo-appropriation-bills-fy2025",
    "Appropriation Bills Fiscal Year 2025",
    OA,
    "https://budplan.oa.mo.gov/budget-information/fy2025/appropriation-bills",
    "appropriation-bills-fy2025.html",
    2025,
  ),
  page(
    "mo-appropriation-bills-fy2024",
    "Appropriation Bills (Fiscal Year 2024)",
    OA,
    "https://budplan.oa.mo.gov/budget-information/fy2024/appropriation-bills",
    "appropriation-bills-fy2024.html",
    2024,
  ),
  page(
    "mo-appropriation-bills-fy2023",
    "Appropriation Bills (Fiscal Year 2023)",
    OA,
    "https://budplan.oa.mo.gov/budget-information/fy2023/appropriation-bills",
    "appropriation-bills-fy2023.html",
    2023,
  ),
  page(
    "mo-appropriation-bills-fy2022",
    "Appropriation Bills (FY 2022)",
    OA,
    "https://budplan.oa.mo.gov/budget-information/fy2022/appropriation-bills",
    "appropriation-bills-fy2022.html",
    2022,
  ),
  // Dates: the Governor's press releases (FY 2026 and 2027).
  page(
    "mo-governor-sos-2026",
    "A Foundation for Growth: Governor Kehoe Delivers 2026 State of the State Address",
    GOVERNOR,
    `${PRESS}foundation-growth-governor-kehoe-delivers-2026-state-state-address`,
    "governor-2026-state-of-the-state.html",
    2027,
  ),
  page(
    "mo-governor-signs-fy2027",
    "Governor Kehoe Takes Action on FY27 State Budget Bills",
    GOVERNOR,
    `${PRESS}governor-kehoe-takes-action-fy27-state-budget-bills`,
    "governor-signs-fy2027.html",
    2027,
  ),
  page(
    "mo-governor-sos-2025",
    "Securing Missouri's Future: Governor Kehoe Delivers First State of the State Address",
    GOVERNOR,
    `${PRESS}securing-missouris-future-governor-kehoe-delivers-first-state-state-address`,
    "governor-2025-state-of-the-state.html",
    2026,
  ),
  page(
    "mo-governor-signs-fy2026",
    "Governor Kehoe Takes Action on FY26 State Operating Budget Bills",
    GOVERNOR,
    `${PRESS}governor-kehoe-takes-action-fy26-state-operating-budget-bills`,
    "governor-signs-fy2026.html",
    2026,
  ),
];
