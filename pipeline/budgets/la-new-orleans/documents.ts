// The City of New Orleans's operating budget books, as the Mayor's budget page lists them
// (https://nola.gov/next/mayors-office/topics/budget/, "Past Budgets"): the Proposed and Adopted
// Operating Budget books, published by the Chief Administrative Office's budget office.
//
// robots.txt, read 2026-12-14: nola.gov (served by Cloudflare) disallows only /admin for "*"; its
// other groups name Twitterbot, facebookexternalhit, Googlebot and bingbot, not this pipeline's
// agent and not any of Anthropic's (ClaudeBot, Claude-User, anthropic-ai). No file-type rules for
// "*" and no Crawl-delay. Every book is a /nola/media/Mayor-s-Office/Budget/... PDF fetched over
// https with the shared User-Agent; no request met a bot block (every answer was 200, or 404 for
// the guessed paths noted in the place file).
//
// Not read:
// - The 2022 Proposed Budget Book (271 MB): its text layer is in fonts pdftotext cannot decode
//   (the summary tables come out as runs of shifted characters), so its figures cannot be read.
// - The 2020 books: the 2020 Proposed Budget Book has the same undecodable fonts, and no 2020
//   Adopted Budget Book is posted. The 2021 Adopted Budget Book's "Adopted FY20" column is not
//   used as a restatement: its department figures do not add up to its total (it prints the Chief
//   Administrative Office at $6,320,337 where the 2021 Budget in Brief prints $62,850,337).
// - 2025, 2026 and 2027: the City publishes these budgets only in its Questica OpenBook viewer
//   (nola.openbook.questica.com, a JavaScript application with no published data files) and as
//   presentations to the Council, whose figures are chart labels rounded to $0.1 million and whose
//   department tables print no totals. No book was found at the paths the earlier books use.
import type { BudgetStage } from "../../../schema/budgets.ts";
import type { DocumentSpec } from "../lib/place.ts";

export const PUBLISHER = "City of New Orleans, Louisiana (Chief Administrative Office, Budget)";
export const TERMS =
  "Public record published by the City of New Orleans on nola.gov; no license stated, reused as a public record with attribution";

const BASE = "https://nola.gov/nola/media/Mayor-s-Office/Budget/";

/**
 * PDF pages (1-based) of the summary tables of the 2021 to 2024 books; a table that runs on lists
 * every page.
 */
export interface BookPages {
  layout: "2021";
  revenueByFund: number[];
  generalFundRevenue: number[];
  fundSource: number[];
  generalFundDepartments: number[];
  otherFundDepartments: number[];
  allDepartments: number[];
  /** Detailed Personnel Schedules (adopted books only): General Fund, Non-General Fund, total. */
  positions: { general: number; other: number; all: number } | null;
}

/**
 * The 2019 books: the departments' General Fund, Non-General Fund and total appropriations in one
 * table ("Total Departmental Expenditures by Fund"), and the positions laid out the same way
 * ("Detailed City-Wide Personnel Schedule by Department"), each a single page.
 */
export interface BookPages2019 {
  layout: "2019";
  revenueByFund: number[];
  generalFundRevenue: number[];
  departmentsByFund: number;
  positionsByFund: number;
}

export interface BudgetBook extends DocumentSpec {
  fiscalYear: number;
  /**
   * The edition, which decides the stage of every figure read from the book: the City lists each
   * book as the "Proposed" or "Adopted" operating budget, and the budget-year column of every table
   * read is headed with the same word, which the place file requires.
   */
  stage: BudgetStage;
  /** How the budget years are printed in the column headers: "2024", or "FY21". */
  yearLabel: string;
  pages: BookPages | BookPages2019;
  /** Tables left out because the book's lines do not add up to its printed total, with why. */
  omit: { table: OmittedTable; why: string }[];
}

export type OmittedTable = "departments-all-funds" | "departments-non-general-fund";

function book(
  fiscalYear: number,
  stage: BudgetStage,
  title: string,
  path: string,
  yearLabel: string,
  pages: BookPages | BookPages2019,
  omit: BudgetBook["omit"] = [],
): BudgetBook {
  const id = `fy${fiscalYear}-${stage}`;
  return {
    id,
    title,
    publisher: PUBLISHER,
    url: `${BASE}${path}`,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: fiscalYear,
    terms: TERMS,
    fiscalYear,
    stage,
    yearLabel,
    pages,
    omit,
  };
}

const twoPages = (p: number) => [p, p + 1];

export const BOOKS: BudgetBook[] = [
  book(
    2024,
    "adopted",
    "City of New Orleans 2024 Adopted Annual Operating Budget",
    "2024/2024-Adopted-Budget-Book.pdf",
    "2024",
    {
      layout: "2021",
      revenueByFund: [96, 97],
      generalFundRevenue: [98, 99, 100],
      fundSource: [105],
      generalFundDepartments: twoPages(118),
      otherFundDepartments: twoPages(120),
      allDepartments: twoPages(122),
      positions: { general: 125, other: 126, all: 127 },
    },
  ),
  book(
    2024,
    "proposed",
    "City of New Orleans 2024 Proposed Annual Operating Budget",
    "2024/2024-Proposed-Annual-Operating-Budget.pdf",
    "2024",
    {
      layout: "2021",
      revenueByFund: [97],
      generalFundRevenue: [98, 99, 100],
      fundSource: [105],
      generalFundDepartments: twoPages(118),
      otherFundDepartments: twoPages(120),
      allDepartments: twoPages(122),
      positions: null,
    },
  ),
  book(
    2023,
    "adopted",
    "City of New Orleans 2023 Adopted Operating Budget Book",
    "2023/2023-Budget-Book-City-of-New-Orleans-Compiled-Budget-Book.pdf",
    "2023",
    {
      layout: "2021",
      revenueByFund: [85],
      generalFundRevenue: [86, 87, 88],
      fundSource: [92],
      generalFundDepartments: twoPages(105),
      otherFundDepartments: twoPages(107),
      allDepartments: twoPages(109),
      positions: { general: 112, other: 113, all: 114 },
    },
  ),
  book(
    2023,
    "proposed",
    "City of New Orleans 2023 Proposed Annual Operating Budget",
    "2023/2023-Proposed-Budget-Book-City-of-New-Orleans-Compiled-Budget-Book.pdf",
    "2023",
    {
      layout: "2021",
      revenueByFund: [83],
      generalFundRevenue: [84, 85, 86],
      fundSource: [90],
      generalFundDepartments: twoPages(103),
      otherFundDepartments: twoPages(105),
      allDepartments: twoPages(107),
      positions: null,
    },
    [
      {
        table: "departments-all-funds",
        why: "The 2023 Proposed book's Total Expenditures by Department (PDF pages 107 and 108, printed pages 99 and 100) does not add up: its department figures sum to $1,471,612,811 while its Total Expenditures row prints $1,474,153,974 (the figure the adopted book prints for the adopted budget), $2,541,163 more. The proposal's all-funds total is taken from Total Expenditures by Fund Source, whose funds add up to its printed total.",
      },
      {
        table: "departments-non-general-fund",
        why: "The 2023 Proposed book's Total Departmental Expenditures - Non-General Fund (PDF pages 105 and 106) does not add up: its department figures sum to $737,683,198 while its total row prints $737,683,053, $145 less.",
      },
    ],
  ),
  book(
    2022,
    "adopted",
    "City of New Orleans 2022 Adopted Operating Budget Book",
    "2022/City-of-New-Orleans-2022-Adopted-Budget-Book.pdf",
    "2022",
    {
      layout: "2021",
      revenueByFund: [66],
      generalFundRevenue: [67, 68, 69],
      fundSource: [73],
      generalFundDepartments: twoPages(86),
      otherFundDepartments: twoPages(88),
      allDepartments: twoPages(90),
      positions: { general: 93, other: 94, all: 95 },
    },
  ),
  book(
    2021,
    "adopted",
    "City of New Orleans 2021 Adopted Budget Book",
    "2021/City-of-New-Orleans-2021-Adopted-Budget-Book.pdf",
    "FY21",
    {
      layout: "2021",
      revenueByFund: [60],
      generalFundRevenue: [66, 67, 68],
      fundSource: [72],
      generalFundDepartments: twoPages(85),
      otherFundDepartments: twoPages(87),
      allDepartments: twoPages(89),
      positions: { general: 92, other: 93, all: 94 },
    },
  ),
  book(
    2019,
    "adopted",
    "City of New Orleans 2019 Adopted Budget Book",
    "2019/2019-Adopted-Budget-Book_File.pdf",
    "2019",
    {
      layout: "2019",
      revenueByFund: [66],
      generalFundRevenue: [83, 84],
      departmentsByFund: 102,
      positionsByFund: 106,
    },
  ),
  book(
    2019,
    "proposed",
    "City of New Orleans 2019 Proposed Budget Book",
    "2019/2019-Proposed-Budget-Book-File_11-8-2018.pdf",
    "2019",
    {
      layout: "2019",
      revenueByFund: [67],
      generalFundRevenue: [82, 83],
      departmentsByFund: 101,
      positionsByFund: 105,
    },
  ),
];

/** The 2021 Proposed Budget in Brief: the only 2021 proposal the City posts. */
export const BRIEF_2021: DocumentSpec = {
  id: "fy2021-proposed",
  title: "City of New Orleans 2021 Proposed Annual Operating Budget in Brief",
  publisher: PUBLISHER,
  url: `${BASE}2021/FY21-Budget-in-Brief_Final.pdf`,
  format: "pdf",
  file: "fy2021-proposed.pdf",
  coversYear: 2021,
  terms: TERMS,
};

export const DOCUMENTS: DocumentSpec[] = [...BOOKS, BRIEF_2021];

export function bookFor(fiscalYear: number, stage: BudgetStage): BudgetBook | undefined {
  return BOOKS.find((b) => b.fiscalYear === fiscalYear && b.stage === stage);
}
