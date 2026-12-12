// The District of Columbia's budget documents that this workspace may fetch. Kept apart from the
// place file so ./prefetch.ts can download them one at a time.
//
// Adopted: each year's Local Budget Act, the Council's act adopting the operating budget by
// appropriation title and agency, as the D.C. Law Library (code.dccouncil.gov, the Council's
// official publication of D.C. laws) prints it. Since the Local Budget Autonomy Amendment Act the
// Local Budget Act appropriates every operating fund except the federal payments, which the
// Federal Portion Budget Request Act asks Congress to appropriate; the Local Budget Act's totals
// include those payments, so its operating total is the gross operating budget.
// Revenue: the Office of Revenue Analysis's Revenue chapter of each Approved Budget and Financial
// Plan (ora-cfo.dc.gov), Table 3-1, the budget year's "Original" column: the CFO's revenue
// estimate the approved budget rests on.
// Dates: the Mayor's budget page on mayor.dc.gov (the day the proposal was presented) and the
// law's legislative history in the D.C. Law Library (first and second readings).
//
// Not fetched: the OCFO's budget books (Executive Summary, agency chapters, Operating Appendices)
// for the Mayor's proposed and the approved budgets are shared from app.box.com, whose robots.txt
// disallows every path for all agents except the share pages (/s/, /shared/, /v/); the file
// itself is served from /index.php?rm=box_download_shared_file or, for a direct link, from
// /public/static/, both disallowed. The Council's legislative system (lims.dccouncil.gov), which
// holds the Mayor's bills as introduced and the signed acts as PDFs, disallows "/" for all agents.
import type { DocumentSpec } from "../lib/place.ts";

export const COUNCIL = "Council of the District of Columbia (D.C. Law Library)";
export const ORA =
  "Government of the District of Columbia, Office of the Chief Financial Officer, Office of Revenue Analysis";
export const MAYOR = "Government of the District of Columbia, Executive Office of the Mayor";

const COUNCIL_TERMS =
  "D.C. Law Library (code.dccouncil.gov): the codes and laws on this website are in the public domain";
const DC_TERMS =
  "Public record of the Government of the District of Columbia; no license stated, reused as a public record with attribution";

export interface DcYear {
  fy: number;
  /** D.C. Law number of the Fiscal Year <fy> Local Budget Act ("26-179"). */
  law: string;
  /** Calendar year in the act's short title ("of 2026"). */
  actYear: number;
  /**
   * Path of the Revenue chapter of the Approved Budget and Financial Plan on ora-cfo.dc.gov; null
   * where ORA posts another edition (FY 2026's chapter is the Proposed Budget and Financial Plan's).
   */
  revenue: string | null;
  /** The Mayor's page for the year's proposed budget, where it dates the proposal. */
  mayorPage: string | null;
}

const ORA_FILES = "https://ora-cfo.dc.gov/sites/default/files/dc/sites/ora-cfo/";

export const YEARS: DcYear[] = [
  {
    fy: 2027,
    law: "26-179",
    actYear: 2026,
    revenue: "documents/FY2027_Revenue_Chapter.pdf",
    mayorPage: "https://mayor.dc.gov/budget",
  },
  {
    fy: 2026,
    law: "26-51",
    actYear: 2025,
    revenue: null,
    mayorPage:
      "https://mayor.dc.gov/page/mayor-bowser-presents-grow-dc-our-fiscal-year-2026-budget",
  },
  {
    fy: 2025,
    law: "25-218",
    actYear: 2024,
    revenue: "publication/attachments/FY%202025%20Revenue%20Chapter_0.pdf",
    mayorPage: null,
  },
  {
    fy: 2024,
    law: "25-47",
    actYear: 2023,
    revenue: "publication/attachments/FY%2024%20DC%20Revenue%20Chapter.pdf",
    mayorPage: null,
  },
  {
    fy: 2022,
    law: "24-43",
    actYear: 2021,
    revenue: "publication/attachments/FY22%20DC%20Revenue%20Chapter.pdf",
    mayorPage: null,
  },
  {
    fy: 2021,
    law: "23-136",
    actYear: 2020,
    revenue: "publication/attachments/FY21%20DC%20Revenue%20Chapter%20082720.pdf",
    mayorPage: "https://mayor.dc.gov/page/mayor-bowsers-fy2021-budget",
  },
];

export const docId = {
  law: (y: DcYear) => `local-budget-act-fy${y.fy}`,
  revenue: (y: DcYear) => `revenue-chapter-fy${y.fy}`,
  mayor: (y: DcYear) => `mayor-budget-page-fy${y.fy}`,
};

export const actTitle = (y: DcYear) =>
  `D.C. Law ${y.law}. Fiscal Year ${y.fy} Local Budget Act of ${y.actYear}`;
export const revenueTitle = (y: DcYear) =>
  `Revenue Chapter (FY ${y.fy} Approved Budget and Financial Plan)`;

export const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) => {
  const docs: DocumentSpec[] = [
    {
      id: docId.law(y),
      title: actTitle(y),
      publisher: COUNCIL,
      url: `https://code.dccouncil.gov/us/dc/council/laws/${y.law}`,
      format: "html",
      file: `fy${y.fy}-local-budget-act.html`,
      coversYear: y.fy,
      terms: COUNCIL_TERMS,
    },
  ];
  if (y.revenue)
    docs.push({
      id: docId.revenue(y),
      title: revenueTitle(y),
      publisher: ORA,
      url: `${ORA_FILES}${y.revenue}`,
      format: "pdf",
      file: `fy${y.fy}-revenue-chapter.pdf`,
      coversYear: y.fy,
      terms: DC_TERMS,
    });
  if (y.mayorPage)
    docs.push({
      id: docId.mayor(y),
      title: `Mayor Bowser's Fiscal Year ${y.fy} Budget (mayor.dc.gov)`,
      publisher: MAYOR,
      url: y.mayorPage,
      format: "html",
      file: `fy${y.fy}-mayor-budget-page.html`,
      coversYear: y.fy,
      terms: DC_TERMS,
    });
  return docs;
});
