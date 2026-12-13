// The State of South Dakota's budget documents that this workspace fetches, kept apart from the
// place file so ./prefetch.ts can download them one at a time.
//
// South Dakota budgets one fiscal year at a time (July 1 to June 30, named for the year it ends).
// The Governor proposes a budget in December; the Legislature passes the General Appropriations
// Act (the "general bill") on the last main day of its session in March, and the Governor signs it
// (the Governor may veto items of an appropriation; no general bill read here was vetoed). Four
// kinds of document are read:
//
// - Bureau of Finance and Management (BFM, bfm.sd.gov), proposed: the Governor's Budget Summary
//   Book of each year ("Summary of Governor's Budget"): its "TOTAL STATE GOVERNMENT BUDGET
//   (Including Informational Budgets)" table, column "GOVERNOR'S RECOMMENDED FY 2027", and its
//   "GENERAL FUND RECEIPTS" table, column "PROJECTED FY2027" (the budgeted revenue estimate the
//   recommendation rests on).
// - Legislative Research Council (LRC, sdlegislature.gov), proposed: the general bill as
//   introduced "at the request of the Governor" (FY 2024 to 2027; for FY 2022 and 2023 the bill says
//   only "Introduced by: The ... Committee on Appropriations"). Its statewide totals equal BFM's
//   Governor's recommended totals to the dollar in every year (the reader requires it), so its
//   department totals are the Governor's recommendation by department.
// - LRC, adopted: the General Appropriations Act as enrolled (the text passed by both chambers and
//   signed by the Governor): each department's totals and the statewide "STATE" totals.
// - BFM, adopted revenue: the Budget in Brief, BFM's summary of the budget as the Legislature
//   adopted it, published after the session: its "GENERAL FUND RECEIPTS" table, column
//   "ADOPTED FY2026" (FY 2022 to 2026) or "PROJECTED FY2027" (FY 2027), the revenue estimate the
//   Legislature adopted.
// - LRC, dates: the House and Senate Journals of the days the Governor's bill was introduced, the
//   act was reported and passed by each chamber, and the Governor's message that he approved it.
//
// The LRC's own fiscal summaries of the enacted budget were looked for and not found: the
// Legislature's budget pages (sdlegislature.gov/Budget/...) list the Joint Committee on
// Appropriations' hearing documents (agency briefs, motion sheets, revenue estimates) but no
// summary of the act as passed. The act itself is the LRC's statement of the enacted budget.
//
// robots.txt, read before any download (2026-12-13): bfm.sd.gov "Allow: /" with an empty Disallow
// (served through Cloudflare, which answered every request with the file); sdlegislature.gov
// disallows only /Edge-logo.svg, /Firefox-logo., /chrome-logo.svg, /Unsupported.js, /pdfviewer and
// /PDFViewer (no file-type rule); mylrc.sdlegislature.gov, which serves the documents, has an
// empty Disallow. None sets a Crawl-delay; ./prefetch.ts waits two seconds between downloads. No
// request met a bot block.
//
// mylrc.sdlegislature.gov stores most documents gzip-compressed and serves them with
// "Content-Encoding: gzip" even to a client that does not ask for it, so curl as the shared
// downloader runs it (no --compressed) saves gzip bytes. ./prefetch.ts decodes that transfer
// encoding and keeps the PDF the server sends; the runner then reads the cache (--offline).
import type { DocumentSpec } from "../lib/place.ts";

export const BFM = "State of South Dakota, Bureau of Finance and Management";
export const LRC = "South Dakota Legislature, Legislative Research Council";

const TERMS =
  "Public record published by the State of South Dakota; no license stated, reused as a public record with attribution";

export interface Journal {
  /** LRC document id. */
  id: number;
  chamber: "House" | "Senate";
  /** The journal's date, as the LRC titles it (YYYY-MM-DD). */
  date: string;
}

export interface Bill {
  /** "HB 1326". */
  name: string;
  /** LRC document id of this version of the bill. */
  doc: number;
}

export interface SdYear {
  fy: number;
  /** BFM's Governor's Budget Summary Book for the year. */
  summaryBook: true;
  /** BFM's Budget in Brief for the year (the budget as adopted), where published. */
  budgetInBrief: boolean;
  /** The general bill as introduced for the Governor, and the act as enrolled. */
  govBill: (Bill & { introduced: Journal }) | null;
  act:
    | (Bill & {
        /** First chamber's journal: the vote (and, unless `report` is set, the committee's report). */
        first: Journal;
        /** The journal printing the Joint Committee on Appropriations' report, when not `first`; null when none was made (the bill went straight to the floor). */
        report?: Journal | null;
        /** Second chamber's journal: the vote. */
        second: Journal;
        /** The journal printing the Governor's message that he approved the act. */
        approved: Journal;
      })
    | null;
}

const j = (id: number, chamber: Journal["chamber"], date: string): Journal => ({
  id,
  chamber,
  date,
});

export const YEARS: SdYear[] = [
  {
    fy: 2028,
    summaryBook: true,
    budgetInBrief: false,
    govBill: null,
    act: null,
  },
  {
    fy: 2027,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "HB 1139", doc: 297483, introduced: j(296939, "House", "2026-01-26") },
    act: {
      name: "HB 1326",
      doc: 306741,
      first: j(306693, "House", "2026-03-12"),
      second: j(306687, "Senate", "2026-03-12"),
      approved: j(306736, "House", "2026-03-30"),
    },
  },
  {
    fy: 2026,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "SB 189", doc: 279602, introduced: j(279373, "Senate", "2025-02-03") },
    act: {
      name: "SB 220",
      doc: 284540,
      first: j(284511, "Senate", "2025-03-13"),
      report: j(284476, "Senate", "2025-03-12"),
      second: j(284520, "House", "2025-03-13"),
      approved: j(284565, "Senate", "2025-03-31"),
    },
  },
  {
    fy: 2025,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "HB 1205", doc: 263489, introduced: j(263279, "House", "2024-01-30") },
    act: {
      name: "HB 1259",
      doc: 267379,
      first: j(267307, "House", "2024-03-07"),
      second: j(267335, "Senate", "2024-03-07"),
      approved: j(267383, "House", "2024-03-25"),
    },
  },
  {
    fy: 2024,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "SB 203", doc: 247961, introduced: j(247759, "Senate", "2023-02-01") },
    act: {
      name: "SB 210",
      doc: 251413,
      first: j(251323, "Senate", "2023-03-09"),
      second: j(251318, "House", "2023-03-09"),
      approved: j(251377, "Senate", "2023-03-27"),
    },
  },
  {
    fy: 2023,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "HB 1338", doc: 232391, introduced: j(232267, "House", "2022-02-03") },
    act: {
      name: "HB 1340",
      doc: 236436,
      first: j(236366, "House", "2022-03-10"),
      report: null,
      second: j(236369, "Senate", "2022-03-10"),
      approved: j(236428, "House", "2022-03-28"),
    },
  },
  {
    fy: 2022,
    summaryBook: true,
    budgetInBrief: true,
    govBill: { name: "SB 194", doc: 216606, introduced: j(216401, "Senate", "2021-02-04") },
    act: {
      name: "SB 195",
      doc: 220274,
      first: j(220211, "Senate", "2021-03-11"),
      second: j(220222, "House", "2021-03-11"),
      approved: j(220278, "Senate", "2021-03-29"),
    },
  },
];

/** Document ids for a year. */
export function ids(fy: number) {
  return {
    summaryBook: `fy${fy}-summary-book`,
    budgetInBrief: `fy${fy}-budget-in-brief`,
    govBill: `fy${fy}-governors-bill`,
    act: `fy${fy}-act`,
    journal: (journal: Journal) => `journal-${journal.id}`,
  };
}

const usDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${m}/${d}/${y}`;
};

function bfmDoc(id: string, title: string, path: string, file: string, fy: number): DocumentSpec {
  return {
    id,
    title,
    publisher: BFM,
    url: `https://bfm.sd.gov/budget/${path}`,
    format: "pdf",
    file,
    coversYear: fy,
    terms: TERMS,
  };
}

function lrcDoc(
  id: string,
  title: string,
  kind: "Bill" | "Journal",
  doc: number,
  session: number,
  fy: number,
): DocumentSpec {
  return {
    id,
    title,
    publisher: LRC,
    url: `https://mylrc.sdlegislature.gov/api/Documents/${kind}/${doc}.pdf?Year=${session}`,
    format: "pdf",
    file: `lrc-${kind.toLowerCase()}-${doc}.pdf`,
    coversYear: fy,
    terms: TERMS,
  };
}

/** A journal's title as the LRC lists it ("3/12/2026 House of Representatives Journal"). */
export function journalTitle(journal: Journal): string {
  const body = journal.chamber === "House" ? "House of Representatives" : "Senate";
  return `${usDate(journal.date)} ${body} Journal`;
}

function yearDocuments(y: SdYear): DocumentSpec[] {
  const id = ids(y.fy);
  const session = y.fy - 1;
  // Titles name the edition, and so the stage, in the words the stage check reads: the proposed
  // documents say "recommended" or "introduced" and never "appropriations"; the adopted ones say
  // "enacted" or "adopted" and never "recommended".
  const out: DocumentSpec[] = [
    bfmDoc(
      id.summaryBook,
      `Summary of Governor's Budget, Fiscal Year ${y.fy}: the Governor's recommended budget (Governor's Budget Summary Book)`,
      `FY${y.fy}/SummaryBook_FY${y.fy}.pdf`,
      `bfm-summary-book-fy${y.fy}.pdf`,
      y.fy,
    ),
  ];
  if (y.budgetInBrief)
    out.push(
      bfmDoc(
        id.budgetInBrief,
        `Budget in Brief, Fiscal Year ${y.fy}: the budget as adopted by the Legislature`,
        `BiB/SD_BIB_FY${y.fy}.pdf`,
        `bfm-budget-in-brief-fy${y.fy}.pdf`,
        y.fy,
      ),
    );
  if (y.govBill)
    out.push(
      lrcDoc(
        id.govBill,
        `${session} South Dakota Legislature, ${y.govBill.name} as introduced: the general bill for fiscal year ${y.fy}, introduced as the Governor's recommended budget`,
        "Bill",
        y.govBill.doc,
        session,
        y.fy,
      ),
    );
  if (y.act) {
    out.push(
      lrcDoc(
        id.act,
        `${session} South Dakota Legislature, ${y.act.name} enrolled: the General Appropriations Act for fiscal year ${y.fy}, as enacted`,
        "Bill",
        y.act.doc,
        session,
        y.fy,
      ),
    );
  }
  const journals = [
    ...(y.govBill ? [y.govBill.introduced] : []),
    ...(y.act
      ? [y.act.first, ...(y.act.report ? [y.act.report] : []), y.act.second, y.act.approved]
      : []),
  ];
  for (const journal of journals)
    out.push(
      lrcDoc(id.journal(journal), journalTitle(journal), "Journal", journal.id, session, y.fy),
    );
  return out;
}

export const DOCUMENTS: DocumentSpec[] = YEARS.flatMap(yearDocuments);
