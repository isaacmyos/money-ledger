// Salt Lake City's budget books, as the Finance Department's "Salt Lake City Budget" page links them
// (https://www.slc.gov/finance/investor-relations-city-financials/budget/), in its "Mayor's Rec
// Budget" and "Council Adopted Budget" columns. Kept apart from the place file so ./prefetch.ts can
// download them one at a time.
//
// robots.txt, read 2026-12-13: www.slcdocs.com (where the books are) prints only comments (no
// rules, no Crawl-delay), so every path is allowed. www.slc.gov allows "/" for all agents except a
// list of named AI crawlers (ours is not among them), disallowing only /c96c02533975e00a and
// /wp-admin/ for "*"; no Crawl-delay. Every URL here is a plain /budget/*.pdf path on
// www.slcdocs.com, fetched over https.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER =
  "Salt Lake City Corporation, Utah (Department of Finance, Budget Division)";
export const TERMS =
  "Public record published by Salt Lake City Corporation on slc.gov and slcdocs.com; no license stated, reused as a public record with attribution";

const BASE = "https://www.slcdocs.com/budget/";

export interface BudgetBook extends DocumentSpec {
  fiscalYear: number;
  /**
   * The edition, which decides the stage of every figure read from the book: the City's budget page
   * lists each book in its "Mayor's Rec Budget" or "Council Adopted Budget" column, and the covers
   * read "Mayor's Recommended Budget" or "Capital and Operating Budget" (the adopted book).
   */
  stage: BudgetStage;
  /** The edition's name, for the snapshot's stage label. */
  edition: string;
  /** The Capital and Operating Budget table's first and last page (PDF index). */
  capitalOperating: [number, number] | null;
  /** Department totals the table misprints: printed total less the sum of its rows. */
  totalErrata?: { department: string; difference: number; note: string }[];
  /** The Budget-in-Brief's General Fund Expenditures table, and the budget year's column in it. */
  generalBrief: { page: number; columns: number; column: number; columnLabel: string } | null;
  /**
   * The Staffing Document Summary and its budget-year column header. `totalsOnly` (a note saying
   * why) keeps the General Fund and all-funds totals but leaves the table by department out.
   */
  staffing: { page: number; columnLabel: string; totalsOnly?: string } | null;
  /** Why a table or the whole book is not read. */
  notes: string[];
}

const ADOPTED = "Council Adopted Budget";
const PROPOSED = "Mayor's Recommended Budget";

function book(
  fiscalYear: number,
  stage: BudgetStage,
  file: string,
  title: string,
  rest: Pick<BudgetBook, "capitalOperating" | "generalBrief" | "staffing"> &
    Partial<Pick<BudgetBook, "totalErrata" | "notes">>,
): BudgetBook {
  const id = `fy${fiscalYear}-${stage}`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${BASE}${file}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    edition: stage === "proposed" ? PROPOSED : ADOPTED,
    notes: [],
    ...rest,
  };
}

/** The adopted book's cover reads "Capital and Operating Budget"; the City's link column names it. */
const adoptedTitle = (fy: string) =>
  `Salt Lake City Capital and Operating Budget, Fiscal Year ${fy} (${ADOPTED})`;
const proposedTitle = (fy: string) => `Salt Lake City ${PROPOSED}, Fiscal Year ${fy}`;

export const BOOKS: BudgetBook[] = [
  book(2027, "adopted", "bookFY27.pdf", adoptedTitle("2026-27"), {
    capitalOperating: [48, 59],
    generalBrief: { page: 30, columns: 5, column: 2, columnLabel: "FY 27 Adopted Budget" },
    staffing: { page: 447, columnLabel: "Budget FY2027" },
  }),
  book(2027, "proposed", "Mayor2027.pdf", proposedTitle("2026-27"), {
    capitalOperating: [40, 51],
    generalBrief: { page: 21, columns: 5, column: 2, columnLabel: "FY 27 Recommended Budget" },
    staffing: { page: 288, columnLabel: "Budget FY2027" },
  }),
  book(2026, "adopted", "bookFY26.pdf", adoptedTitle("2025-26"), {
    capitalOperating: [51, 61],
    generalBrief: { page: 30, columns: 5, column: 2, columnLabel: "FY 26 Adopted Budget" },
    staffing: { page: 425, columnLabel: "Budget FY2026" },
  }),
  book(2026, "proposed", "Mayor2026.pdf", proposedTitle("2025-26"), {
    capitalOperating: [38, 48],
    generalBrief: { page: 21, columns: 5, column: 2, columnLabel: "FY 26 Recommended Budget" },
    staffing: { page: 277, columnLabel: "Budget FY2026" },
  }),
  book(2025, "adopted", "bookFY25.pdf", adoptedTitle("2024-25"), {
    capitalOperating: [57, 68],
    generalBrief: { page: 34, columns: 5, column: 2, columnLabel: "FY 25 Adopted Budget" },
    staffing: {
      page: 415,
      columnLabel: "Budget FY2025",
      totalsOnly:
        'The FY 2024-25 adopted Staffing Document Summary prints a footnote marker ("1") against Public Lands\' 165.85 positions, which pdfplumber reads into the figure ("165.851"), so the second reading cannot confirm that line. The General Fund positions by department are left out for FY 2025 adopted; the GENERAL FUND TOTAL (2,235.95) and TOTAL POSITIONS (3,677.10), which both readings confirm, are recorded.',
    },
  }),
  book(2025, "proposed", "Mayor2025.pdf", proposedTitle("2024-25"), {
    capitalOperating: [43, 54],
    generalBrief: { page: 22, columns: 5, column: 2, columnLabel: "FY 25 Recommended Budget" },
    staffing: { page: 269, columnLabel: "Budget FY2025" },
  }),
  book(2024, "adopted", "bookFY24.pdf", adoptedTitle("2023-24"), {
    capitalOperating: [58, 68],
    generalBrief: { page: 35, columns: 5, column: 2, columnLabel: "FY 24 Adopted Budget" },
    staffing: { page: 115, columnLabel: "Budget FY2024" },
  }),
  book(2024, "proposed", "Mayor2024.pdf", proposedTitle("2023-24"), {
    capitalOperating: [44, 54],
    generalBrief: { page: 22, columns: 5, column: 2, columnLabel: "FY 24 Recommended Budget" },
    staffing: { page: 277, columnLabel: "Budget FY2024" },
  }),
  book(2023, "adopted", "bookFY23.pdf", adoptedTitle("2022-23"), {
    capitalOperating: [56, 65],
    totalErrata: [
      {
        department: "NON DEPARTMENTAL",
        difference: -9_458_748,
        note: "The FY 2022-23 adopted book's Capital and Operating Budget prints NON DEPARTMENTAL TOTAL EXPENDITURES as $259,444,093, $9,458,748 less than its rows: the total leaves out the Quarter Cent Sales Tax for Transportation row ($9,458,748, with a $141,252 increase to fund balance printed under it). The rows are recorded; they add up to the table's TOTAL EXPENSE BUDGET ($1,589,733,740), which counts that row.",
      },
    ],
    generalBrief: { page: 35, columns: 6, column: 3, columnLabel: "FY 23 Adopted Budget" },
    staffing: { page: 398, columnLabel: "Budget FY2023" },
  }),
  book(2023, "proposed", "mayor2023.pdf", proposedTitle("2022-23"), {
    capitalOperating: null,
    generalBrief: null,
    staffing: null,
    notes: [
      'The FY 2022-23 Mayor\'s Recommended Budget (mayor2023.pdf) cannot be read: its fonts carry no map from glyphs to characters, so after the table of contents pdftotext returns scrambled symbols (PDF page 25 begins ")5+./") and pdfplumber returns only glyph numbers ("(cid:41)(cid:30)..."), figures included. The pipeline does not OCR or decode fonts, so the FY 2023 proposal is not recorded.',
    ],
  }),
  book(2022, "adopted", "bookFY22.pdf", adoptedTitle("2021-22"), {
    capitalOperating: [41, 50],
    generalBrief: { page: 28, columns: 5, column: 2, columnLabel: "FY 22 Adopted Budget" },
    staffing: { page: 363, columnLabel: "Budget 2021-2022" },
  }),
  book(2022, "proposed", "mayor2022.pdf", proposedTitle("2021-22"), {
    capitalOperating: [32, 42],
    generalBrief: null,
    staffing: { page: 233, columnLabel: "Budget 2021-2022" },
    notes: [
      "The FY 2021-22 Mayor's Recommended Budget's Budget-in-Brief prints its General Fund Expenditures in dollars and cents for one department (Economic Development, $2,514,914.68), so that table is not read; the General Fund by department comes from the same book's Capital and Operating Budget, which prints the General Fund's departments under TOTAL GENERAL FUND: in whole dollars ($349,738,555 in all, the Budget-in-Brief's total too).",
      "The FY 2021-22 Mayor's Recommended Budget prints its TOTAL REVENUE BUDGET in dollars and cents ($1,323,820,645.28), so the all-funds revenue by fund is not recorded for the proposal; the General Fund's revenue, printed in whole dollars, is.",
    ],
  }),
];

export function bookFor(fiscalYear: number, stage: BudgetStage): BudgetBook {
  const found = BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage);
  if (!found) throw new Error(`No Salt Lake City book for FY ${fiscalYear} ${stage}`);
  return found;
}
