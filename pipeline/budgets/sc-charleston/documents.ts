// The City of Charleston, South Carolina's budget documents, as the Budget & Management Division
// links them on "General Operating Budget Documents"
// (https://www.charleston-sc.gov/799/General-Operating-Budget-Documents). Kept apart from the place
// file so ./prefetch.ts can download them one at a time.
//
// Two editions a year:
// - The General Fund and Enterprise Funds budget the Mayor presents to City Council two weeks
//   before the budget ordinances' first reading. Its cover reads "<yyyy> DRAFT BUDGET <date>"
//   (2020, 2022, 2023, 2025, 2027 are posted); from 2025 its summary page heads the column
//   "FY <yyyy> Proposed". The proposal (stage proposed).
// - What City Council adopts in December: the "<yyyy> General Fund-Enterprise Funds Approved
//   Budget" (cover "<yyyy> approved budget <date>", summary column "FY <yyyy> Adopted"; read for
//   2026) and the Official Budget Document, the full book (cover "<yyyy> APPROVED BUDGET & CAPITAL
//   IMPROVEMENT PLAN" from 2022; title page "<yyyy> ANNUAL BUDGET ... Final Adoption by City
//   Council on <date>"), whose summary tables head the budget year "<yyyy> BUDGET". Both adopted.
//
// robots.txt (www.charleston-sc.gov, read 2026-12-14): the "*" group disallows admin, search, map,
// RSS, error and login pages and the iCalendar module, and sets "Crawl-delay: 10"; a group naming
// ClaudeBot, Claude-SearchBot and other AI crawlers disallows the same pages plus calendar.aspx,
// civicalerts.aspx (news), bids.aspx and faq.aspx. No file-type rule and no rule for /DocumentCenter/
// or the budget pages; nothing under a disallowed path is requested. Downloads are spaced more than
// ten seconds apart (./prefetch.ts). The host answered 200 to every request (no bot block).
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PLACE_ID = "4513330";
export const PUBLISHER =
  "City of Charleston, South Carolina (Budget, Finance & Revenue Collections)";
export const TERMS =
  "Public record published by the City of Charleston on charleston-sc.gov; no license stated, reused as a public record with attribution";

const VIEW = "https://www.charleston-sc.gov/DocumentCenter/View/";

/** Which kind of document: the General Fund and Enterprise Funds budget, or the full book. */
export type DocKind = "operating" | "book";

export interface CharlestonDoc extends DocumentSpec {
  fiscalYear: number;
  stage: BudgetStage;
  kind: DocKind;
}

function doc(
  fiscalYear: number,
  stage: BudgetStage,
  kind: DocKind,
  view: string,
  title: string,
): CharlestonDoc {
  const id = `fy${fiscalYear}-${kind}-${stage}`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${VIEW}${view}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    kind,
  };
}

// Titles as the documents print them: the cover of the General Fund and Enterprise Funds budget
// ("<yyyy> DRAFT BUDGET <date>", "<yyyy> approved budget <date>") and the title page of the budget
// book ("<yyyy> ANNUAL BUDGET For the fiscal year beginning January 1, <yyyy> Final Adoption by
// City Council on <date>"; the 2025 and 2026 title pages set their digits in a font pdftotext reads
// as other characters, and the dates are those of the books' Budget Message).
const draft = (fy: number, view: string) =>
  doc(fy, "proposed", "operating", view, `City of Charleston ${fy} Draft Budget`);
const approved = (fy: number, view: string) =>
  doc(fy, "adopted", "operating", view, `City of Charleston ${fy} Approved Budget`);
const book = (fy: number, view: string, adoptedOn: string) =>
  doc(
    fy,
    "adopted",
    "book",
    view,
    `City of Charleston, South Carolina ${fy} Annual Budget, Final Adoption by City Council on ${adoptedOn}`,
  );

// Not used: the "2021 Draft Budget Document" (DocumentCenter/View/28301), whose cover reads "2021
// DRAFT BUDGET (as amended) december 1, 2020" and whose pages are dated "As of: 12/18/2020": it is
// the proposal as amended at the first reading and approved on December 15, 2020, not the proposal
// the Mayor presented on November 17, 2020, so it is neither stage alone. The "2024 General
// Fund-Enterprise Funds Approved Budget" (View/35552) repeats the 2024 book's General Fund and
// Enterprise Funds figures and adds nothing the book does not print. The links "2023 General Fund
// and Enterprise Funds Approved Budget" (View/33024) and "2025 General Fund-Enterprise Funds
// Approved Budget" (View/37851) serve the draft editions (covers "2023 DRAFT BUDGET November 22,
// 2022" and "2025 DRAFT BUDGET November 19, 2024"; the 2025 summary heads its column "FY 2025
// Proposed"): the edition decides, so both are read as proposals.
export const DOCUMENTS: CharlestonDoc[] = [
  draft(2027, "42195"),
  book(2026, "40728", "December 16, 2025"),
  approved(2026, "40104"),
  book(2025, "38747", "December 17, 2024"),
  draft(2025, "37851"),
  book(2024, "36387", "December 19, 2023"),
  book(2023, "33741", "December 20, 2022"),
  draft(2023, "33024"),
  book(2022, "31429", "December 21, 2021"),
  draft(2022, "30888"),
  book(2021, "28902", "December 15, 2020"),
  book(2020, "26154", "December 17, 2019"),
  draft(2020, "25393"),
];

export const DOC = (id: string): CharlestonDoc => {
  const d = DOCUMENTS.find((x) => x.id === id);
  if (!d) throw new Error(`no document ${id}`);
  return d;
};
