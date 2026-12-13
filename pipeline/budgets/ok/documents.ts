// The State of Oklahoma's budget documents that this workspace fetches, kept apart from the place
// file so ./prefetch.ts can download them one at a time.
//
// Oklahoma budgets one fiscal year at a time (July 1 to June 30). The State Board of Equalization
// certifies the revenue available for appropriation in December (the estimate the Governor's budget
// rests on), again in February (the one the Legislature writes the budget against) and in June,
// after the session, with the session's revenue laws. The Governor's Executive Budget, prepared by
// the Office of Management and Enterprise Services (OMES), goes to the Legislature on the first
// Monday in February; the Legislature passes the General Appropriations bill and the agency
// appropriation bills in May; the Governor signs or vetoes them (line items of appropriation bills
// may be vetoed), and the Legislature may override before it adjourns. OMES publishes every
// document read here on oklahoma.gov:
//
// - Proposed: the Governor's "FY <yyyy> Executive Budget" (the "Balanced Budget by Agency" summary
//   and the "Detailed Recommendations by Agency" tables), and the December Board of Equalization
//   packet's Schedule 3 ("Revenue Certification Proposals"), the General Revenue Fund estimate the
//   Executive Budget states it uses.
// - Adopted: the June Board of Equalization packet's Appendix 4 ("Authorized Expenditures
//   Summary"): the session's legislative appropriations by fund, as OMES states them after the
//   session; and the General Revenue Fund estimate the Board certified in June, as the next June
//   packet's Schedule 2 prints it.
// - Adopted, restated: the next Executive Budget's column of the year's appropriations by agency
//   (the Legislature's appropriation bills are on www.oklegislature.gov, which robots.txt closes).
// - Dates: the Executive Budget's cover; the Governor's press releases (FY 2024 and FY 2025).
//
// robots.txt, read before any download (2026-12-13):
// - oklahoma.gov (and www.oklahoma.gov): "User-agent: *" with "Allow: /" only; no Disallow, no
//   file-type rule, no Crawl-delay. Every document here is on oklahoma.gov.
// - www.oklegislature.gov: "User-agent: *" disallows "/" (the whole site) and "/*.pdf$", and
//   "ClaudeBot" is disallowed by name; nothing was requested there beyond robots.txt, so the
//   enacted bills and the Legislature's bill histories are not read.
// - oksenate.gov: Drupal's defaults (/core/, /profiles/, /admin/, /search/, /user/...); no
//   file-type rule for "*", no Crawl-delay. Its publications and fiscal staff handouts were read by
//   hand to look for an enacted statement (the newest Appropriations Report is FY 2022; the
//   newest end-of-session handout, "Appropriation Summary" of May 22, 2025, prints the FY 2026
//   General Appropriations bill as passed), but none is used.
// - www.okhouse.gov and former.okhouse.gov: no robots.txt (HTTP 404). The House fiscal pages list
//   one 2026 document (A&B subcommittee summaries) and a Power BI dashboard; none is used.
// - data.ok.gov: "Crawl-delay: 10" and "/api/" disallowed; not used (its budget datasets end in
//   FY 2017).
// Requests were made one at a time, two or more seconds apart; no host answered with a bot block,
// and nothing used Chrome.
import type { DocumentSpec } from "../lib/place.ts";

export const OMES = "State of Oklahoma, Office of Management and Enterprise Services";
export const GOVERNOR = "State of Oklahoma, Office of the Governor";

const BOOK_TERMS =
  "Published by the State of Oklahoma, Office of Management and Enterprise Services, under a Creative Commons Attribution-NonCommercial-NoDerivs 3.0 Unported License (as the book states); figures cited as a public record with attribution";
const TERMS =
  "Public record published by the State of Oklahoma; no license stated, reused as a public record with attribution";

const DAM = "https://oklahoma.gov/content/dam/ok/en/omes/documents/";
const NEWS = "https://oklahoma.gov/governor/newsroom/newsroom/";

const book = (fy: number): DocumentSpec => ({
  id: `ok-executive-budget-fy${fy}`,
  title: `FY ${fy} Executive Budget`,
  publisher: OMES,
  url: `${DAM}bud${String(fy).slice(2)}.pdf`,
  format: "pdf",
  file: `bud${String(fy).slice(2)}.pdf`,
  coversYear: fy,
  terms: BOOK_TERMS,
});

const packet = (id: string, file: string, title: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: OMES,
  url: `${DAM}${file}`,
  format: "pdf",
  file,
  coversYear,
  terms: TERMS,
});

export const DOCUMENTS: DocumentSpec[] = [
  book(2023),
  book(2024),
  book(2025),
  book(2026),
  book(2027),
  packet(
    "ok-boe-2021-12",
    "BOE12272021.pdf",
    "State Board of Equalization, Proposed FY-2023 Revenue Certification, Monday, December 27, 2021",
    2023,
  ),
  packet(
    "ok-boe-2022-12",
    "BOEpacket12292022.pdf",
    "State Board of Equalization, Proposed FY-2024 Revenue Certification, Thursday, December 29, 2022",
    2024,
  ),
  packet(
    "ok-boe-2023-12",
    "BOEPacket122023.pdf",
    "State Board of Equalization, Proposed FY 2025 Revenue Certification, Friday, December 22, 2023",
    2025,
  ),
  packet(
    "ok-boe-2024-12",
    "boe12202024.pdf",
    "State Board of Equalization, Proposed FY 2026 Revenue Certification, Friday, Dec. 20, 2024",
    2026,
  ),
  packet(
    "ok-boe-2025-12",
    "boe-packet-fy27.pdf",
    "State Board of Equalization, Proposed FY 2027 Revenue Certification, Friday, Dec. 19, 2025",
    2027,
  ),
  packet(
    "ok-boe-2022-06",
    "boe06162022.pdf",
    "State Board of Equalization, Proposed FY-2023 Revenue Certification, Thursday, June 16, 2022",
    2023,
  ),
  packet(
    "ok-boe-2023-06",
    "boe06192023.pdf",
    "State Board of Equalization, Proposed FY-2024 Revenue Certification, Monday, June 19, 2023",
    2024,
  ),
  packet(
    "ok-boe-2024-06",
    "boe06172024.pdf",
    "State Board of Equalization, Proposed FY 2025 Revenue Certification, Monday, June 17, 2024",
    2025,
  ),
  packet(
    "ok-boe-2025-06",
    "boe-packet-2025-06-13.pdf",
    "State Board of Equalization, Proposed FY 2026 Revenue Certification, Friday, June 13, 2025",
    2026,
  ),
  packet(
    "ok-boe-2026-06",
    "boe-packet-2026-06-15-UA.pdf",
    "State Board of Equalization, Proposed FY 2027 Revenue Certification, Monday, June 15, 2026",
    2027,
  ),
  {
    id: "ok-governor-fy2024-budget-law",
    title: "Governor Stitt Lets FY24 Budget Go Into Law Without Signature",
    publisher: GOVERNOR,
    url: `${NEWS}2023/june2023/governor-stitt-lets-fy24-budget-go-into-law-without-signature.html`,
    format: "html",
    file: "governor-fy2024-budget-law.html",
    coversYear: 2024,
    terms: TERMS,
  },
  {
    id: "ok-governor-fy2025-budget-signed",
    title: "Governor Stitt Signs FY25 Budget",
    publisher: GOVERNOR,
    url: `${NEWS}2024/june2024/governor-stitt-signs-fy25-budget.html`,
    format: "html",
    file: "governor-fy2025-budget-signed.html",
    coversYear: 2025,
    terms: TERMS,
  },
];

/** Where a table is in a document: PDF pages (1-based) and the printed page labels. */
export interface At {
  doc: string;
  pages: number[];
  labels: string[];
}

/** One fiscal year: which document, page and column holds each figure. */
export interface OkYear {
  fy: number;
  /** The Governor's Executive Budget for the year. */
  proposed: {
    doc: string;
    /** The column header as printed (stacked lines joined), for the "Balanced Budget by Agency". */
    column: string | null;
    /** The summary page (one page) and the pages of the detailed tables by agency. */
    summary: At | null;
    agencies: At | null;
    /** The line that opens the summary table. */
    summaryStart: RegExp;
    /** FY 2026: the book's agency tables are printed in a font pdftotext cannot read. */
    narrativeTotal?: { page: number; label: string; quote: string };
    /** The page of "Estimated General Revenue for FY <yyyy> is $..." (the December estimate). */
    revenueStatement: { page: number; label: string };
  };
  /** The December Board of Equalization packet's Schedule 3. */
  decemberEstimate: At & { column: string; month: string };
  /** The June Board of Equalization packet's Appendix 4, for the session that enacted the year. */
  enacted: At & { column: string; appendix: string; month: string };
  /** The certified June estimate, as the next June packet's Schedule 2 prints it. */
  certified: (At & { column: string; month: string }) | null;
  /** The next Executive Budget's column of this year's appropriations (restated). */
  restated: {
    doc: string;
    column: string;
    summary: At;
    agencies: At;
    summaryStart: RegExp;
  } | null;
  /** A press release dating the adoption. */
  adoptedEvent?: { doc: string; date: string; label: string; quote: string };
  /** What the Governor's veto list records for the session (see ./40.ts). */
  vetoes: string;
}

const exec = (fy: number, pages: number[]): At => ({
  doc: `ok-executive-budget-fy${fy}`,
  pages,
  labels: pages.map((p) => `printed page ${p - 7}`),
});

const SUMMARY = /^\s*SUMMARY\b/;

export const YEARS: OkYear[] = [
  {
    fy: 2027,
    proposed: {
      doc: "ok-executive-budget-fy2027",
      column: "FY 2027 Proposed Appropriation",
      summary: exec(2027, [19]),
      agencies: exec(2027, [20, 21, 22]),
      summaryStart: SUMMARY,
      revenueStatement: { page: 10, label: "printed page 3" },
    },
    decemberEstimate: {
      doc: "ok-boe-2025-12",
      pages: [6],
      labels: ["packet page 3"],
      column: "PROPOSED COLLECTION FY 2027 ESTIMATE Dec 2025",
      month: "December 2025",
    },
    enacted: {
      doc: "ok-boe-2026-06",
      pages: [18],
      labels: ["packet page 13"],
      column: "LEGISLATIVE APPROPRIATIONS 2026 Session FY 2027 Jun 2026",
      appendix: "Appendix 4",
      month: "June 2026",
    },
    certified: null,
    restated: null,
    vetoes:
      "The Governor's veto list for the 2026 session (oklahoma.gov/governor/vetoes.html, read December 13, 2026) prints 36 veto messages, none of them on an appropriation bill (House Bill 1250, for one, creates a revolving fund without appropriating to it), and three pocket vetoes without a message (Senate Bills 237, 423 and 1894), none of which is among the appropriation bills the packet names (Senate Bill 1177, House Bills 4075 to 4078 and others).",
  },
  {
    fy: 2026,
    proposed: {
      doc: "ok-executive-budget-fy2026",
      column: null,
      summary: null,
      agencies: null,
      summaryStart: SUMMARY,
      narrativeTotal: {
        page: 15,
        label: "printed page 8",
        quote:
          "The Governor’s FY 2026 budget recommends an FY 2026 recurring expenditure base of $11,093,524,536.",
      },
      revenueStatement: { page: 10, label: "printed page 3" },
    },
    decemberEstimate: {
      doc: "ok-boe-2024-12",
      pages: [6],
      labels: ["packet page 3"],
      column: "PROPOSED COLLECTION FY 2026 ESTIMATE Dec 2024",
      month: "December 2024",
    },
    enacted: {
      doc: "ok-boe-2025-06",
      pages: [20],
      labels: ["packet page 15"],
      column: "LEGISLATIVE APPROPRIATIONS 2025 Session FY 2026 Jun 2025",
      appendix: "Appendix A-4",
      month: "June 2025",
    },
    certified: {
      doc: "ok-boe-2026-06",
      pages: [5],
      labels: ["packet page 2"],
      column: "FY 2026 ESTIMATE Jun 2025",
      month: "June 2026",
    },
    restated: {
      doc: "ok-executive-budget-fy2027",
      column: "FY 2026 Appropriations",
      summary: exec(2027, [19]),
      agencies: exec(2027, [20, 21, 22]),
      summaryStart: SUMMARY,
    },
    vetoes:
      "The Governor's veto list for the 2025 session (oklahoma.gov/governor/vetoes.html, read December 13, 2026) prints no veto of an appropriation bill. Of the vetoed bills that would cost money, House Bill 2778 (a child care workforce subsidy the Governor put at $11 million) was overridden; it creates the program rather than appropriating to it.",
  },
  {
    fy: 2025,
    proposed: {
      doc: "ok-executive-budget-fy2025",
      column: "FY 2025 Recommendation",
      summary: exec(2025, [16]),
      agencies: exec(2025, [16, 17, 18]),
      summaryStart: SUMMARY,
      revenueStatement: { page: 10, label: "printed page 3" },
    },
    decemberEstimate: {
      doc: "ok-boe-2023-12",
      pages: [6],
      labels: ["packet page 3"],
      column: "PROPOSED COLLECTION FY 2025 ESTIMATE Dec 2023",
      month: "December 2023",
    },
    enacted: {
      doc: "ok-boe-2024-06",
      pages: [20],
      labels: ["packet page 15"],
      column: "LEGISLATIVE APPROPRIATIONS 2024 Session FY 2025 Jun 2024",
      appendix: "Appendix A-4",
      month: "June 2024",
    },
    certified: {
      doc: "ok-boe-2025-06",
      pages: [5],
      labels: ["packet page 2"],
      column: "FY 2025 ESTIMATE Jun 2024",
      month: "June 2025",
    },
    restated: null,
    adoptedEvent: {
      doc: "ok-governor-fy2025-budget-signed",
      date: "2024-06-12",
      label: "Governor Stitt signs the budget for fiscal year 2025",
      quote:
        "Today, Governor Kevin Stitt signed the budget for the state’s 2025 fiscal year into law.",
    },
    vetoes:
      "The Governor's veto list for the 2024 session (oklahoma.gov/governor/vetoes.html, read December 13, 2026) names no vetoed appropriation bill. It does not list line-item vetoes: the State Department of Education reported on June 14, 2024 a line-item veto of Sections 15 and 16 of Senate Bill 1122; the June 17, 2024 packet was prepared after it.",
  },
  {
    fy: 2024,
    proposed: {
      doc: "ok-executive-budget-fy2024",
      column: "FY 2024 Recommended Appropriation",
      summary: exec(2024, [16]),
      agencies: exec(2024, [16, 17, 18, 19]),
      summaryStart: SUMMARY,
      revenueStatement: { page: 10, label: "printed page 3" },
    },
    decemberEstimate: {
      doc: "ok-boe-2022-12",
      pages: [5],
      labels: ["packet page 3"],
      column: "PROPOSED COLLECTION FY-2024 ESTIMATE Dec 2022",
      month: "December 2022",
    },
    enacted: {
      doc: "ok-boe-2023-06",
      pages: [18],
      labels: ["packet page 14"],
      column: "LEGISLATIVE APPROPRIATIONS 2023 Session FY 2024 June 2023",
      appendix: "Appendix A-4",
      month: "June 2023",
    },
    certified: {
      doc: "ok-boe-2024-06",
      pages: [5],
      labels: ["packet page 2"],
      column: "FY 2024 ESTIMATE Jun 2023",
      month: "June 2024",
    },
    restated: {
      doc: "ok-executive-budget-fy2025",
      column: "FY 2024 Appropriation",
      summary: exec(2025, [16]),
      agencies: exec(2025, [16, 17, 18]),
      summaryStart: SUMMARY,
    },
    adoptedEvent: {
      doc: "ok-governor-fy2024-budget-law",
      date: "2023-06-02",
      label:
        "The FY 2024 budget, including the general appropriations bill (House Bill 1004x), becomes law without the Governor's signature",
      quote:
        "Today, Governor Kevin Stitt let the state budget for fiscal year 2024 go into law without his signature, subject to objections.",
    },
    vetoes:
      "The Governor's veto list for the 2023 session (oklahoma.gov/governor/vetoes.html, read December 13, 2026) includes Senate Bill 1130, which would have appropriated $600,000,000 of enhanced federal Medicaid match from the Health Care Authority's Disbursing Fund to the Authority; the 59th Legislature's list of overrides does not name it, so the veto stood. The packet's appropriations from additional revolving funds for FY 2024 are $0, so it is not in these figures.",
  },
  {
    fy: 2023,
    proposed: {
      doc: "ok-executive-budget-fy2023",
      column: "Proposed FY 2023 Appropriations",
      summary: exec(2023, [19]),
      agencies: exec(2023, [19, 20]),
      summaryStart: /^\s*Agency\s/,
      revenueStatement: { page: 11, label: "printed page 4" },
    },
    decemberEstimate: {
      doc: "ok-boe-2021-12",
      pages: [5],
      labels: ["packet page 3"],
      column: "PROPOSED FY-2023 ESTIMATE 21-Dec",
      month: "December 2021",
    },
    enacted: {
      doc: "ok-boe-2022-06",
      pages: [16],
      labels: ["packet page 14"],
      column: "FY-2023 16-Jun-22 LEGISLATIVE APPROPRIATIONS",
      appendix: "Appendix A-4",
      month: "June 2022",
    },
    certified: {
      doc: "ok-boe-2023-06",
      pages: [5],
      labels: ["packet page 2"],
      column: "FY 2023 ESTIMATE June 2022",
      month: "June 2023",
    },
    restated: {
      doc: "ok-executive-budget-fy2024",
      column: "FY 2023 Appropriations",
      summary: exec(2024, [16]),
      agencies: exec(2024, [16, 17, 18, 19]),
      summaryStart: SUMMARY,
    },
    vetoes:
      "The Governor's veto list for the 2022 session (oklahoma.gov/governor/vetoes.html, read December 13, 2026) includes House Bill 4473, which would have appropriated $181,026,750 to the Inflation Relief Stimulus Fund; the 58th Legislature's list of overrides does not name it, so the veto stood. The packet's FY 2023 total agrees with the FY 2024 Executive Budget's restatement of FY 2023 appropriations plus the Statewide Recovery Fund to within $20,001 (see the restated snapshot), which it could not if the $181 million were in it.",
  },
];
