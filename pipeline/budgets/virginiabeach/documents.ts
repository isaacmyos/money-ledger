// The City of Virginia Beach's operating budget books, as Budget and Management Services publishes
// them on its S3 document bucket (virginia-beach-departments-docs). Kept apart from the place file
// so ./prefetch.ts can download them one at a time.
//
// Where the URLs come from:
// - Adopted Operating Budgets, FY 2021-22 to FY 2026-27: the links on
//   https://budget.virginiabeach.gov/city-budget/budget-archives (and /city-budget/adopted-budget
//   for FY 2026-27).
// - The City Manager's Proposed FY 2026-27 Operating Budget: no page links it any more
//   (VirginiaBeach.gov/ProposedBudget, which the City's March 2026 news posts give, now redirects to
//   the budget home page). The City's post of May 12, 2026 ("Virginia Beach City Council Votes to
//   Adopt Revised FY 2027 Budget") links the Council's reconciliation document under
//   .../budget/Budget/Proposed/; the proposed book was found in the same folder under the same
//   naming as the adopted books (FY27-Proposed-Operating-Budget.pdf). The bucket was not listed.
//
// robots.txt (read 2026-12-13): budget.virginiabeach.gov and virginiabeach.gov serve a robots.txt
// body (with HTTP 404) whose "User-agent: *" group disallows /cpresources/, /vendor/, /.env and
// /cache/ only; virginiabeach.gov also disallows all paths for GPTBot and bingbot (not our agent,
// and no Claude agent is named). Neither has a Crawl-delay or a file-type rule. The bucket's host,
// s3.us-east-1.amazonaws.com, answers /robots.txt with an S3 AccessDenied (HTTP 403), which RFC 9309
// treats as no robots.txt. ./prefetch.ts spaces downloads three seconds apart anyway.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "City of Virginia Beach, Virginia (Department of Budget and Management Services)";
export const TERMS =
  "Public record published by the City of Virginia Beach; no license stated, reused as a public record with attribution";

const BUCKET = "https://s3.us-east-1.amazonaws.com/virginia-beach-departments-docs/budget/Budget";

/** "FY 2026-27" for fiscal 2027. */
export const fyLabel = (fy: number) => `FY ${fy - 1}-${String(fy).slice(2)}`;

/** An operating budget book: the City Manager's Proposed or the Council's Adopted. */
export interface Book extends DocumentSpec {
  fiscalYear: number;
  /** The edition, which decides the stage of every figure read from the book. */
  stage: BudgetStage;
  /** The book's own name for its edition, as on its cover and running foot. */
  edition: string;
}

function book(fiscalYear: number, stage: BudgetStage, path: string): Book {
  const id = `fy${fiscalYear}-${stage}`;
  const word = stage === "proposed" ? "Proposed" : "Adopted";
  return {
    id,
    title: `City of Virginia Beach, Virginia, Fiscal Year ${fiscalYear - 1}-${String(fiscalYear).slice(2)} ${word} Operating Budget (Resource Management Plan)`,
    publisher: PUBLISHER,
    url: `${BUCKET}/${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition: stage === "proposed" ? "Proposed Operating Budget" : "Adopted Operating Budget",
  };
}

export const BOOKS: Book[] = [
  book(2027, "adopted", "Adopted/FY27/FY2026-27-Adopted-Operating-Budget.pdf"),
  book(2027, "proposed", "Proposed/FY27-Proposed-Operating-Budget.pdf"),
  book(2026, "adopted", "Adopted/FY26/FY2025-26-Adopted-Operating-Budget.pdf"),
  book(2025, "adopted", "Adopted/FY-25-Adopted-Operating-Budget.pdf"),
  book(2024, "adopted", "Adopted/FY24-Adopted-Operating-Budget.pdf"),
  book(2023, "adopted", "Adopted/FY23-Operating-Budget.pdf"),
  book(2022, "adopted", "Archives/FY2022/FY2022-Adopted-Operating-Budget.pdf"),
];

export const DOCUMENTS: DocumentSpec[] = BOOKS.map(
  ({ id, title, publisher, url, format, file, coversYear, terms }) => ({
    id,
    title,
    publisher,
    url,
    format,
    file,
    coversYear,
    terms,
  }),
);

export function bookFor(fy: number, stage: BudgetStage): Book {
  const b = BOOKS.find((x) => x.fiscalYear === fy && x.stage === stage);
  if (!b) throw new Error(`No ${stage} book for FY ${fy}`);
  return b;
}
