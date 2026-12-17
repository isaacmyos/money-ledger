// The City of Burlington, Vermont's budget documents, as the Clerk/Treasurer's Office posts them
// under Finance & Budgets > Budgets (https://www.burlingtonvt.gov/505/Budgets), one page per fiscal
// year (/1225/Fiscal-Year-2027-Budget, /1085/Fiscal-Year-2026-Budget, /507/... for 2025 and so on).
// Kept apart from the place file so ./prefetch.ts can download them one at a time.
//
// What the pages hold (read December 14, 2026): each year's "Budget Documents" are the Mayor's
// budget as delivered to the City Council in June: the Mayor's memo ("Proposed Fiscal Year 2027
// Budget"), the Total General Fund Budget (a Munis "Budget Worksheet Report" by account and
// department) and a PDF or spreadsheet for each department and fund. The Council's annual
// appropriation resolution adopts "the Mayor's Budget" with the changes the resolution lists, and
// the City posts no separate adopted book; the one exception is fiscal year 2021, whose page also
// posts "FY 21 GF approved by Council". The fiscal year 2027 section is headed "Budget Documents
// (DRAFT)".
//
// robots.txt (www.burlingtonvt.gov, read December 14, 2026, HTTP 200, no bot block): our agent
// falls under `User-agent: *`, which disallows admin, search, calendar, map, RSS and login paths and
// sets `Crawl-delay: 10`; a separate group names AI crawlers (ClaudeBot and Claude-SearchBot among
// them) with the same disallows plus a few more pages (calendar, bids, FAQ, CivicAlerts). No group
// has a file-type rule. /DocumentCenter/View/ and the numbered budget pages are allowed in both
// groups. Every request is spaced at least 11 seconds apart (./prefetch.ts).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of Burlington, Vermont (Clerk/Treasurer's Office)";
export const TERMS =
  "Public record published by the City of Burlington, Vermont; no license stated, reused as a public record with attribution";

const SITE = "https://www.burlingtonvt.gov";
const view = (path: string) => `${SITE}/DocumentCenter/View/${path}`;

/** A General Fund budget worksheet; its edition decides the stage of every figure read from it. */
export interface Worksheet extends DocumentSpec {
  fiscalYear: number;
  stage: BudgetStage;
  /** The edition, as the City's documents name it. */
  edition: string;
}

function worksheet(
  fiscalYear: number,
  stage: BudgetStage,
  path: string,
  title: string,
  edition: string,
): Worksheet {
  const kind = stage === "proposed" ? "proposed" : "approved";
  return {
    id: `fy${fiscalYear}-${kind}-general-fund`,
    title,
    publisher: PUBLISHER,
    url: view(path),
    format: "pdf",
    file: `fy${fiscalYear}-${kind}-general-fund.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition,
  };
}

const proposedTitle = (fy: number, link: string) =>
  `City of Burlington, Vermont, Mayor's Proposed Budget for Fiscal Year ${fy}: ${link} (Budget Worksheet Report)`;

export const WORKSHEETS: Worksheet[] = [
  worksheet(
    2027,
    "proposed",
    "12143/6---Total-General-Fund-Budget",
    proposedTitle(2027, "6 - Total General Fund Budget"),
    "Mayor's Recommended Budget, as presented to the City Council on June 15, 2026",
  ),
  worksheet(
    2026,
    "proposed",
    "9021/4---Total-General-Fund-Budget",
    proposedTitle(2026, "4 - Total General Fund Budget"),
    "Mayor's final proposed budget, as presented to the City Council on June 25, 2025",
  ),
  worksheet(
    2025,
    "proposed",
    "1727/4--Total-General-Fund-Budget",
    proposedTitle(2025, "4 - Total General Fund Budget"),
    "Mayor's proposed budget, as presented to the City Council on June 24, 2024",
  ),
  worksheet(
    2023,
    "proposed",
    "1834/4---Total-General-Fund-Budget",
    proposedTitle(2023, "4 - Total General Fund Budget"),
    "Mayor's proposed budget, as presented to the City Council on June 23, 2022",
  ),
  worksheet(
    2022,
    "proposed",
    "1878/4-General-Fund-Budget--v2",
    proposedTitle(2022, "4. General Fund Budget -v2"),
    "Mayor's proposed budget (second version, June 25, 2021), presented to the City Council on June 11, 2021",
  ),
  worksheet(
    2021,
    "proposed",
    "1920/4-Total-General-Fund-Budget",
    proposedTitle(2021, "4. Total General Fund Budget"),
    "Mayor's Proposed Budget, as presented to the City Council on June 29, 2020",
  ),
  worksheet(
    2021,
    "adopted",
    "1915/FY-21-GF-approved-by-Council",
    "City of Burlington, Vermont, Fiscal Year 2021 General Fund Budget as Approved by Council (FY 21 GF approved by Council)",
    "General Fund budget as approved by the City Council",
  ),
];

export function worksheetFor(fiscalYear: number, stage: BudgetStage): Worksheet {
  const found = WORKSHEETS.find((w) => w.fiscalYear === fiscalYear && w.stage === stage);
  if (!found) throw new Error(`no ${stage} worksheet for fiscal year ${fiscalYear}`);
  return found;
}

function memo(fiscalYear: number, path: string, title: string): DocumentSpec {
  return {
    id: `fy${fiscalYear}-mayors-memo`,
    title,
    publisher: "City of Burlington, Vermont (Office of the Mayor)",
    url: view(path),
    format: "pdf",
    file: `fy${fiscalYear}-mayors-memo.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
  };
}

export const MEMOS: DocumentSpec[] = [
  memo(
    2027,
    "12156/Mayors-FY27-Budget-Memo",
    "Mayor's FY27 Budget Memo: Proposed Fiscal Year 2027 Budget",
  ),
  memo(
    2026,
    "9048/Mayors-FY26-Budget-Memo",
    "Mayor's FY26 Budget Memo: Proposed Fiscal Year 2026 Budget",
  ),
  memo(
    2025,
    "8670/Mayors-FY25-Budget-Memo",
    "Mayor's FY25 Budget Memo: Proposed Fiscal Year 2025 Budget",
  ),
  memo(
    2023,
    "1832/1---Fiscal-Year-2023-Budget-Memo",
    "Fiscal Year 2023 Budget Memo (the Mayor's proposed budget)",
  ),
  memo(
    2022,
    "1882/6-12-21-Mayors-Proposed-Budget-FY-22",
    "Mayor's Memo: Fiscal Year 2022 Proposed Budget",
  ),
  memo(
    2021,
    "1914/20200629-Mayors-Memo---Fiscal-Year-2021-Proposed-Budget_vfinal",
    "Mayor's Memo: Fiscal Year 2021 Proposed Budget",
  ),
];

export function memoFor(fiscalYear: number): DocumentSpec {
  const found = MEMOS.find((m) => m.coversYear === fiscalYear);
  if (!found) throw new Error(`no memo for fiscal year ${fiscalYear}`);
  return found;
}

/** City-wide budgeted FTE, fiscal year 2027 (posted with the Mayor's budget). */
export const FTES_2027: DocumentSpec = {
  id: "fy2027-proposed-ftes",
  title:
    "City of Burlington, Vermont, Mayor's Proposed Budget for Fiscal Year 2027: 5 - Budgeted FTEs City Wide",
  publisher: PUBLISHER,
  url: view("12142/5---Budgeted-FTEs-City-Wide"),
  format: "pdf",
  file: "fy2027-proposed-ftes.pdf",
  coversYear: 2027,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [
  ...WORKSHEETS.map(({ fiscalYear: _f, stage: _s, edition: _e, ...spec }) => spec),
  ...MEMOS,
  FTES_2027,
];
