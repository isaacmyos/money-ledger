// The City of Charleston, West Virginia's budget books, as the City posts them on charlestonwv.gov
// ("Documents", department Finance: one page a year, "Municipal Budget July 1, <yyyy> - June 30,
// <yyyy>", each linking one PDF). Kept apart from the place file so the tests can read the list.
//
// One book a year, in one of two editions, told apart by the cover:
// - The Mayor's budget as presented to City Council ("Presented March 2, 2026", FY 2027): the
//   proposal (stage proposed). Only the FY 2027 book on the site is this edition; the page posted
//   it on June 16, 2026, but its cover and every page are the edition presented on March 2.
// - The budget as City Council approved it ("Approved March 17, 2025", "Approved by City Council
//   March 16, 2020"): adopted. FY 2021 to FY 2026 are this edition. Their tables still head the
//   budget year's spending column "Proposed FY <yyyy>" and its revenue column "Estimated FY
//   <yyyy>"; the stage comes from the cover, never from those headers (./aliases.ts), and the place
//   file checks that each approved book's budget-year spending equals the "Original FY <yyyy>"
//   column of the next year's book.
//
// robots.txt (www.charlestonwv.gov and charlestonwv.gov serve the same file, read December 14,
// 2026): Drupal's defaults for "*" only (disallow /core/, /profiles/, /admin/, /search/, /user/...,
// /media/oembed, README files); no Crawl-delay, no file-type rule, no group naming our agent or an
// AI crawler. The site's search (/search/node, which the inventory used) is disallowed and was not
// requested; the budget pages were found through the Documents list filtered to Finance
// (/government/documents?field_department_taxonomy_target_id=15). The books are under
// /sites/default/files/documents/, which no rule covers. Every request answered 200 (nginx; no bot
// block). Nothing used Chrome.
//
// Not used:
// - The FY 2020 book ("Approved by City Council on March 18, 2019") prints its summaries in another
//   layout (five "FYE" columns); FY 2015 to 2019 are older still.
// - City Council's journals and agendas since 2019 are on charlestonwv.civicclerk.com, whose
//   robots.txt disallows "/" for ClaudeBot, anthropic-ai and Claude-Web; nothing there was
//   requested beyond robots.txt, so no FY 2027 adoption is recorded.
// - The State Auditor's Local Government Services Division (www.wvsao.gov), with which the City
//   files its approved budget: the connection was reset from the workspace on two tries at
//   robots.txt, so nothing there was read.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PLACE_ID = "5414600";
export const PUBLISHER = "City of Charleston, West Virginia (Finance Department)";
export const TERMS =
  "Public record published by the City of Charleston, West Virginia on charlestonwv.gov; no license stated, reused as a public record with attribution";

const FILES = "https://www.charlestonwv.gov/sites/default/files/documents/";

export interface CharlestonWvDoc extends DocumentSpec {
  fiscalYear: number;
  stage: BudgetStage;
  /** The edition as the cover prints it, in words: "Approved March 17, 2025". */
  edition: string;
}

const MONTHS = [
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

/** "2025-03-17" -> "March 17, 2025". */
export function inWords(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  if (!m || !month) throw new Error(`not a date: ${iso}`);
  return `${month} ${Number(m[3])}, ${m[1]}`;
}

function book(
  fiscalYear: number,
  stage: BudgetStage,
  path: string,
  edition: string,
): CharlestonWvDoc {
  const id = `fy${fiscalYear}-${stage}`;
  const years = `July 1, ${fiscalYear - 1} - June 30, ${fiscalYear}`;
  const title =
    stage === "proposed"
      ? `City of Charleston Municipal Budget, ${years}: Mayor's proposed budget (${edition})`
      : `City of Charleston Municipal Budget, ${years}: adopted budget (${edition})`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${FILES}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition,
  };
}

export const DOCUMENTS: CharlestonWvDoc[] = [
  book(
    2027,
    "proposed",
    "2026-06/FY%202027%20City%20of%20Charleston%20Municipal%20Budget.pdf",
    "Presented March 2, 2026",
  ),
  book(
    2026,
    "adopted",
    "2025-08/City%20Of%20Charleston%20-%20Municipal%20Budget%20-%20FY%202026.pdf",
    "Approved March 17, 2025",
  ),
  book(
    2025,
    "adopted",
    "2024-06/FY%202025%20City%20of%20Charleston%20-%20Municpal%20Budget%20-%20Approved.pdf",
    "Approved March 18, 2024",
  ),
  book(
    2024,
    "adopted",
    "2023-06/Municipal%20Budget%20July%201%2C%202023%20-%20June%2030%2C%202024.pdf",
    "Approved March 20, 2023",
  ),
  book(
    2023,
    "adopted",
    "2022-07/City%20of%20Charleston%20Municipal%20Budget%20%20-%20FY%202023%20-%20Approved.pdf",
    "Approved by City Council March 21, 2022",
  ),
  book(
    2022,
    "adopted",
    "2021-06/FY%202022%20-%20City%20of%20Charleston%20-%20Municipal%20Budget%20-%20Approved_0.pdf",
    "Approved by Council March 15, 2021",
  ),
  book(
    2021,
    "adopted",
    "2021-03/FY%202021%20-%20City%20of%20Charleston%20-%20Municipal%20Budget%20%20-%20Approved.pdf",
    "Approved by City Council March 16, 2020",
  ),
];

export const DOC = (id: string): CharlestonWvDoc => {
  const d = DOCUMENTS.find((x) => x.id === id);
  if (!d) throw new Error(`no document ${id}`);
  return d;
};
