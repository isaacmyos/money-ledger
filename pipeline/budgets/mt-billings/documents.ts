// The City of Billings, Montana's budget books, as the Finance Department's "Budgets & Financial
// Reports" page (https://www.billingsmt.gov/475/Budgets-Financial-Reports) links them: one book a
// year, "FY <yyyy> Operating Budget & 5-Year Capital Improvement Plan". Kept apart from the place
// file so ./prefetch.ts can download them one at a time.
//
// robots.txt on www.billingsmt.gov, read on December 14, 2026 before any download:
// - The "*" group (which is ours: no group names EveryTaxDollarBot) disallows only admin, search,
//   calendar, RSS, map and login paths (/admin, /Search, /map.aspx, /rss.aspx, ...), sets
//   "Crawl-delay: 10" and has no file-type rule. /475/... and /DocumentCenter/View/... are allowed.
// - A separate group names AI crawlers (ClaudeBot, Claude-SearchBot, GPTBot and others) with the
//   same path list and no Crawl-delay; it does not name our agent and disallows nothing read here.
// - Baiduspider and Yandex are disallowed "/".
// Every request to the host is spaced at least 12 seconds apart (./prefetch.ts), more than the
// 10-second Crawl-delay. No request was answered with a bot block.
//
// The City Council's agendas and packets (where the City Administrator's preliminary budget is
// filed) are on public.destinyhosted.com and destinyhosted.com, whose robots.txt disallows "/" for
// every agent (public.destinyhosted.com allows only another government's folder), so they were not
// fetched. No preliminary or proposed operating budget is posted on billingsmt.gov.
//
// The FY 2025 book is read for its budget calendar only. Its budget message is dated June 10, 2024
// and speaks of "this proposed balanced budget", and the file was produced on June 11, 2024, two
// weeks before the public hearing and adoption set for June 24, 2024; yet its pages are footed
// "City of Billings FY25 Adopted Budget Overview". Its edition is therefore not certain, and its
// figures are recorded at neither stage: the FY 2025 approved budget is read from the FY 2026
// book's restatement (the place file).
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Billings, Montana (Finance Department)";
export const TERMS =
  "Public record published by the City of Billings on billingsmt.gov; no license stated, reused as a public record with attribution";

const SITE = "https://www.billingsmt.gov/DocumentCenter/View/";

export interface BillingsBook extends DocumentSpec {
  /** The fiscal year the book budgets (the year it ends). */
  fiscalYear: number;
  /** The City's link text on the Budgets & Financial Reports page. */
  linkText: string;
  /** PDF page indexes of the summary pages and the dated pages. */
  pages: {
    /** SUMMARY ALL FUNDS OPERATING BUDGET, by fund type. */
    fundTypes: number;
    /** SUMMARY ALL FUNDS OPERATING BUDGET, BUDGET FY yy against the prior year and actuals. */
    allFunds: number;
    /** GENERAL OPERATING FUND SUMMARY. */
    generalSummary: number;
    /** GENERAL OPERATING FUND OPERATING BUDGET, FUND 0100 (revenue by class, departments). */
    generalFund: number;
    /** The budget calendar. */
    calendar: number;
    /** The first page of the budget message. */
    message: number;
  };
}

interface Edition {
  /** The document's title, as on its cover, with the edition. */
  title: string;
  /** Why the book is the approved edition, for the snapshot's notes. */
  evidence: string;
}

function book(
  fiscalYear: number,
  path: string,
  linkText: string,
  edition: Edition | null,
  pages: BillingsBook["pages"],
): BillingsBook & { evidence: string | null } {
  const id = edition ? `fy${fiscalYear}-approved` : `fy${fiscalYear}-book`;
  return {
    id,
    title:
      edition?.title ??
      `City of Billings, Montana, Fiscal Year ${fiscalYear} Operating Budget + Five-Year Capital Improvement Plan`,
    publisher: PUBLISHER,
    url: `${SITE}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    linkText,
    pages,
    evidence: edition?.evidence ?? null,
  };
}

const approved = (cover: string, evidence: string): Edition => ({
  title: `City of Billings, Montana, ${cover}`,
  evidence,
});

/**
 * The books on the City's page, newest first. The covers print no edition, and each book's budget
 * message is adapted from the City Administrator's preliminary budget message, so the edition is
 * read from when and how the book was issued (each book's `evidence`), and the place file also
 * requires the next year's book to restate the same totals as the year's approved budget.
 */
export const BOOKS = [
  book(
    2027,
    "56351/FY-2027-Operating-Budget--5-year-Capital-Improvement-Plan",
    "FY 2027 Operating Budget & 5-year Capital Improvement Plan",
    approved(
      "Budget FY 2027: Fiscal Year 2027 (FY27) Approved Operating and Capital Budget, with the 5-Year Capital Improvement Plan",
      'The budget message presents "the City of Billings Fiscal Year 2027 (FY27) Approved Operating and Capital budget" and its section "The FY27 Approved Budget"; the file is "FY27 Budget Approved.pdf", produced on July 13, 2026, after the City Council\'s public hearing and adoption set for June 22, 2026 in the book\'s budget calendar. The message itself is dated June 8, 2026, before the hearing.',
    ),
    {
      fundTypes: 262,
      allFunds: 263,
      generalSummary: 269,
      generalFund: 270,
      calendar: 25,
      message: 7,
    },
  ),
  book(
    2026,
    "54230/FY-2026-Operating-Budget--5-year-Capital-Improvement-Plan",
    "FY 2026 Operating Budget & 5-year Capital Improvement Plan",
    approved(
      "Fiscal Year 2026 Operating Budget + Five-Year Capital Improvement Plan (the approved budget)",
      "The budget message is dated September 4, 2025, after the City Council's public hearing and adoption set for June 23, 2025 in the book's budget calendar (its charts still label the year \"FY26 Proposed Budget\").",
    ),
    { fundTypes: 29, allFunds: 30, generalSummary: 35, generalFund: 36, calendar: 24, message: 10 },
  ),
  book(
    2025,
    "52831/FY-2025-Operating-Budget--5-Year-Capital-Improvement-Plan",
    "FY 2025 Operating Budget & 5-Year Capital Improvement Plan",
    null,
    { fundTypes: 32, allFunds: 33, generalSummary: 38, generalFund: 39, calendar: 27, message: 10 },
  ),
  book(
    2024,
    "50053/FY-2024-Operating-Budget--5-Year-Capital-Improvement-Plan",
    "FY 2024 Operating Budget & 5-Year Capital Improvement Plan",
    approved(
      "Fiscal Year 2024 Operating Budget + Five Year Capital Improvement Plan (the approved budget)",
      "The budget message is dated June 26, 2023, the day of the City Council's public hearing and adoption in the book's budget calendar, and the file was produced on July 28, 2023.",
    ),
    { fundTypes: 29, allFunds: 30, generalSummary: 35, generalFund: 36, calendar: 24, message: 9 },
  ),
  book(
    2023,
    "47949/FY-2023-Operating-Budget--5-Year-Capital-Improvement-Plan",
    "FY 2023 Operating Budget & 5-Year Capital Improvement Plan",
    approved(
      "Fiscal Year 2023 Operating Budget + Five Year Capital Improvement Plan (the approved budget)",
      'The budget message is dated July 27, 2022, after the City Council\'s public hearing and adoption set for June 28, 2022 in the book\'s budget calendar, and the file (titled "FY23 Adopted Budget Overview") was produced on August 8, 2022. The message keeps the preliminary budget\'s wording ("THE FY23 PROPOSED BUDGET", "FY23 Proposed Budget Overview").',
    ),
    { fundTypes: 30, allFunds: 31, generalSummary: 36, generalFund: 37, calendar: 25, message: 9 },
  ),
  book(
    2022,
    "45266/FY-2022-Operating-Budget--5-Year-Capital-Improvement-Plan",
    "FY 2022 Operating Budget & 5-Year Capital Improvement Plan",
    approved(
      "Fiscal Year 2022 Operating Budget + Five Year Capital Improvement Plan (the approved budget)",
      'The budget message ("THE FY22 ADOPTED BUDGET") is dated August 8, 2021, after the City Council\'s public hearing and adoption set for June 28, 2021 in the book\'s budget calendar, and the file is titled "FY22 Approved Budget Overview Final".',
    ),
    { fundTypes: 36, allFunds: 37, generalSummary: 42, generalFund: 43, calendar: 31, message: 10 },
  ),
];

export function bookFor(fiscalYear: number): (typeof BOOKS)[number] {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear);
  if (!found) throw new Error(`No Billings book for FY ${fiscalYear}`);
  return found;
}

/** The documents the place reads (the evidence field is the place file's, not the runner's). */
export const DOCUMENTS: DocumentSpec[] = BOOKS.map(({ evidence: _evidence, ...d }) => d);
