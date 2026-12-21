// City of Seattle (5363000). The fiscal year is the calendar year: FY 2026 is January 1 to
// December 31, 2026. Each September the Mayor transmits a proposed budget to the City Council; the
// Council's Select Budget Committee reviews and amends it, and the full Council adopts it in
// November. Seattle budgets for two years but appropriates one at a time (state law lets a city
// adopt a budget only a year at a time): in an even year the Mayor proposes a two-year budget and
// the Council adopts the first year and endorses the second; in an odd year the Mayor proposes
// mid-biennial adjustments to the endorsed year and the Council adopts it. So every fiscal year has
// its own proposal and its own adoption, and each cycle here is annual. Where a two-year proposal
// prints its second year as proposed (2026 in the 2025-2026 Proposed Budget, 2028 in the 2027-2028
// Proposed Budget), that year is recorded as a planned out-year of the cycle; the second year of an
// adopted book is "endorsed", not appropriated, and is not recorded.
//
// Figures come from the City Budget Office's books on seattle.gov, each published as separate
// section PDFs: the Expenditure Summary (Charts and Tables: General Fund and All Funds by
// department, in thousands of dollars), the General Fund Revenue Overview (General Fund revenue by
// source, in thousands) and the Summary of Position and Full-Time Equivalent (FTE) Changes by
// Department. A snapshot's stage is the book's edition ("2026 Proposed Budget", "2026 Adopted
// Budget"), which every page prints in its footer and which is checked on every page read; every
// column read is also checked to be headed with the budget year and that edition's word
// ("2026 Adopted") on its page. The tables are read by ./books.ts.
//
// Not used, and why:
// - The City's Operating Budget dataset on data.seattle.gov (8u2j-imqx, which the inventory names):
//   one figure per year in an "Approved Amount" column, with no edition (its 2027 and 2028 rows are
//   the 2027-2028 proposal, its earlier rows the last adopted figures, and earlier proposals are
//   overwritten), amounts with fractions of a cent, and operating appropriations only (its 2027
//   all-funds sum is $7.55 billion against the proposed book's $9.15 billion, which includes the
//   departments' capital appropriations). Its General Fund rows equal the book's General Fund
//   column (2027: $2,025,953 thousand).
// - The 2024 Proposed (mid-biennial) Expenditure Summary is printed as an image in both the section
//   PDF and the full book, so the FY 2024 proposed snapshot has no spending by department; its
//   General Fund spending comes from the General Fund Financial Plan (by service area).
// - The 2023 Adopted book's Expenditure Summary and General Fund revenue table: both head their
//   continued page "2023 Proposed" although the figures are the adopted ones (the Expenditure
//   Summary's total, $7,433,683 thousand, equals the 2023 Adopted column the next book restates),
//   so FY 2023 adopted spending and revenue are read from the 2023-2024 Adopted Mid-Biennial
//   Adjustments book's "2023 Adopted" columns (prior_year_restated) rather than under a misprinted
//   column; its FTE come from the 2023 book itself.
// - The 2023-2024 Proposed Budget heads its second year "2024 Endorsed Budget" in the Expenditure
//   Summary, so no out-year is recorded from it.
// - FY 2027 adopted: the Council passed the 2027 budget in November 2026, but the City Budget Office
//   has not published the 2027 Adopted Budget (its budget archive lists 2026 Adopted as the newest
//   adopted book when read, 2026-12-12).
// - Capital improvement program detail, revenue of funds other than the General Fund, and the
//   position counts (the books print positions and FTE; FTE is recorded).
import type {
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  cellAmount,
  columnHeadings,
  folioOf,
  pairHeadings,
  readSections,
  type Section,
  type SummaryRow,
  type SummarySpec,
  type Wrap,
} from "./books.ts";
import { capture, firstItems, itemAt } from "../../../shared/must.ts";

const CBO = "City of Seattle, City Budget Office";
const BASE = "https://www.seattle.gov/documents/Departments/FinanceDepartment";
const BOOK_TERMS =
  "Public budget document published by the City of Seattle on seattle.gov; reused with attribution";
const COUNCIL = "Seattle City Council (council.seattle.gov news releases)";
const MAYOR = "Office of the Mayor of Seattle (news releases)";
const NEWS_TERMS =
  "Public news release published by the City of Seattle; quoted briefly with attribution";

type Stage = BudgetSnapshot["stage"];

/** The stage an edition's name gives: the Mayor's proposed budget, or the budget the Council adopted. */
export function editionStage(edition: string): Stage {
  const proposed = /\bProposed\b/i.test(edition);
  const adopted = /\bAdopted\b/i.test(edition);
  if (proposed === adopted) throw new Error(`"${edition}" is not a proposed or an adopted edition`);
  return proposed ? "proposed" : "adopted";
}

const STAGE_WORD: Record<Stage, string> = { proposed: "Proposed", adopted: "Adopted" };

const SERVICE_AREAS = [
  "Arts, Culture & Recreation",
  "Education & Human Services",
  "Livable & Inclusive Communities",
  "Public Safety",
  "Utilities, Transportation & Environment",
  "Administration",
] as const;

/** Page footers, bare page numbers and the notes printed under the tables. */
const SKIP =
  /City of Seattle\s*[-–]|^\s*(- )?\d{1,4}( -)?\s*$|^\s*\*|^\s*∗\s*$|In the past, 10% of certain|as General Fund\. As of 2009|Fund\. General Fund support to the|^\s*revenues\.\s*$/;

interface ExpenditureSpec {
  /**
   * Read from another edition's document (its key): a later book's restatement of this year's
   * adopted column, used where this year's own book cannot be read as adopted.
   */
  source?: string;
  file: string;
  pages: number[];
  start: RegExp;
  wrap: Wrap;
  /** Which year pair holds the budget year (General Fund, then All Funds); 0 is the first pair. */
  pair: number;
  /** Figure columns printed (two per year); 8 unless given. */
  columns?: number;
  /** The planned out-year's pair, for a two-year proposal. */
  outPair?: number;
  /**
   * The 2027-2028 Proposed Budget prints Table 1 by service area, then one table of departments per
   * service area (Tables 2 to 7), each with its own total, in place of one table with subtotals.
   */
  serviceAreaTables?: readonly string[];
}

interface RevenueSpec {
  /** Read from another edition's document (its key), as for ExpenditureSpec. */
  source?: string;
  file: string;
  pages: number[];
  start: RegExp;
  wrap: Wrap;
  columns: number;
  column: number;
  outColumn?: number;
  /** The account code printed before each source in the 2022 books. */
  code?: RegExp;
}

/**
 * The General Fund Financial Plan (fund 00100): its expenditures by service area and "Total
 * Budgetary Expenditures", read where the Expenditure Summary cannot be (the 2024 proposal prints
 * that as an image).
 */
interface PlanSpec {
  file: string;
  page: number;
  columns: number;
  column: number;
}

interface FteSpec {
  file: string;
  /** The FTE table's pages; a later page continues the table without a header. */
  pages: number[];
  columns: number;
  column: number;
  outColumn?: number;
}

/** One edition of the budget: the Mayor's proposal or the adopted budget for a fiscal year. */
interface Edition {
  key: string;
  /** The edition as every page's footer names it: "2026 Adopted Budget". */
  book: string;
  /** The edition's own name for itself, for the snapshot's stage label. */
  stageLabel: string;
  fiscalYear: number;
  /** A two-year proposal's second year, printed as proposed. */
  outYear?: number;
  /** The folder on seattle.gov holding the edition's section PDFs. */
  dir: string;
  expenditure: ExpenditureSpec | null;
  /** The General Fund Financial Plan, where there is no readable Expenditure Summary. */
  plan?: PlanSpec;
  revenue: RevenueSpec | null;
  fte: FteSpec;
  notes: string[];
}

const FUND_ALL = /\bFund\s+All Funds\b/;

const EDITIONS: Edition[] = [
  {
    key: "p2027",
    book: "2027-2028 Proposed Budget",
    stageLabel: "Mayor's 2027-2028 Proposed Budget",
    fiscalYear: 2027,
    outYear: 2028,
    dir: "2728proposedbudget",
    expenditure: {
      file: "Charts_and_Tables.pdf",
      pages: [2, 3, 4, 5, 6],
      start: /^\s*(Fund\s+)?Source\s+Actuals\s+Actuals\s+Budget/,
      wrap: "after",
      pair: 2,
      outPair: 3,
      serviceAreaTables: [
        "Table 1: Expenditure Summary by Service Area",
        "Table 2: Expenditure Summary for Arts, Culture, and Recreation Departments",
        "Table 3: Expenditure Summary for Education and Human Services Departments",
        "Table 4: Expenditure Summary for Livable and Inclusive Communities Departments",
        "Table 5: Expenditure Summary for Public Safety Departments",
        "Table 6: Expenditure Summary for Utilities, Transportation, and Environment Departments",
        "Table 7: Expenditure Summary for Administration Departments",
      ],
    },
    revenue: {
      file: "GF%20RevenueOverview.pdf",
      pages: [7, 8],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Proposed\s+Proposed\s*$/,
      wrap: "prefix",
      columns: 5,
      column: 3,
      outColumn: 4,
    },
    fte: { file: "Positions_FTE%20Changes.pdf", pages: [3], columns: 5, column: 2, outColumn: 4 },
    notes: [],
  },
  {
    key: "a2026",
    book: "2026 Adopted Budget",
    stageLabel: "2026 Adopted Budget",
    fiscalYear: 2026,
    dir: "26adoptedbudget",
    expenditure: {
      file: "Charts_and_Tables.pdf",
      pages: [2, 3, 4],
      start: FUND_ALL,
      wrap: "centered",
      pair: 3,
    },
    revenue: {
      file: "GFRevenueOverview.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Endorsed\s+Revised\s+Adopted\s*$/,
      wrap: "centered",
      columns: 5,
      column: 4,
    },
    fte: { file: "Position_and_FTEChanges.pdf", pages: [4, 5], columns: 3, column: 2 },
    notes: [],
  },
  {
    key: "p2026",
    book: "2026 Proposed Budget",
    stageLabel:
      "Mayor's 2026 Proposed Budget (mid-biennial adjustments to the 2026 Endorsed Budget)",
    fiscalYear: 2026,
    dir: "2026proposedbudget",
    expenditure: {
      file: "Charts_and_Tables.pdf",
      pages: [2, 3, 4],
      start: FUND_ALL,
      wrap: "centered",
      pair: 3,
    },
    revenue: {
      file: "GF_Revenue.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Endorsed\s+Proposed\s*$/,
      wrap: "centered",
      columns: 5,
      column: 4,
    },
    fte: { file: "FTE_PostionChanges.pdf", pages: [3], columns: 3, column: 2 },
    notes: [],
  },
  {
    key: "a2025",
    book: "2025 Adopted and 2026 Endorsed Budget",
    stageLabel: "2025 Adopted Budget (2025 Adopted and 2026 Endorsed Budget)",
    fiscalYear: 2025,
    dir: "25Adopted_26Endorsed",
    expenditure: {
      file: "Charts_and_Table.pdf",
      pages: [2, 3, 4],
      start: FUND_ALL,
      wrap: "after",
      pair: 2,
    },
    revenue: {
      file: "GF%20Revenue%20Overview.pdf",
      pages: [6, 7],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Adopted\s+Endorsed\s*$/,
      wrap: "centered",
      columns: 5,
      column: 3,
    },
    fte: { file: "Position_FTE%20Changes.pdf", pages: [4, 5], columns: 5, column: 2 },
    notes: [
      "The 2026 Endorsed Budget printed beside the 2025 Adopted Budget is the Council's plan for the second year, not an appropriation; 2026 was adopted a year later and is recorded from the 2026 Adopted Budget.",
    ],
  },
  {
    key: "p2025",
    book: "2025-2026 Proposed Budget",
    stageLabel: "Mayor's 2025-2026 Proposed Budget",
    fiscalYear: 2025,
    outYear: 2026,
    dir: "2526proposedbudget",
    expenditure: {
      file: "Charts_and_Tables.pdf",
      pages: [2, 3, 4],
      start: FUND_ALL,
      wrap: "after",
      pair: 2,
      outPair: 3,
    },
    revenue: {
      file: "GF%20RevenueOverview.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Proposed\s+Proposed\s*$/,
      wrap: "centered",
      columns: 5,
      column: 3,
      outColumn: 4,
    },
    fte: { file: "Positions_FTE%20Changes.pdf", pages: [3], columns: 5, column: 2, outColumn: 4 },
    notes: [],
  },
  {
    key: "a2024",
    book: "2023-2024 Adopted Mid-Biennial Adjustments",
    stageLabel: "2024 Adopted Budget (2023-2024 Adopted Mid-Biennial Budget Adjustments)",
    fiscalYear: 2024,
    dir: "2324adopted_mid-biennial_adjustments",
    expenditure: {
      file: "ChartsTables_2324adopted_mid-biennium.pdf",
      pages: [2, 3],
      start: FUND_ALL,
      wrap: "prefix",
      pair: 3,
    },
    revenue: {
      file: "RevenueOverview_2324adopted_mid-biennium.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Endorsed\s+Revised\s+Adopted\s*$/,
      wrap: "prefix",
      columns: 5,
      column: 4,
    },
    fte: {
      file: "PositionFTE%20Changes_2324adopted_mid-biennium.pdf",
      pages: [3],
      columns: 3,
      column: 2,
    },
    notes: [],
  },
  {
    key: "p2024",
    book: "2023-2024 Proposed Mid-Biennial Budget Adjustments",
    stageLabel: "Mayor's 2024 Proposed Budget (2023-2024 Proposed Mid-Biennial Budget Adjustments)",
    fiscalYear: 2024,
    dir: "2324proposed_mid-biennial_budgetadjustments",
    expenditure: null,
    plan: { file: "FinancialPlans.pdf", page: 4, columns: 7, column: 3 },
    revenue: {
      file: "GFRevenueOverview.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Endorsed\s+Proposed\s*$/,
      wrap: "prefix",
      columns: 5,
      column: 4,
    },
    fte: { file: "DeptPostionsFTEChanges.pdf", pages: [4], columns: 3, column: 2 },
    notes: [
      "Spending by department is not recorded for the 2024 proposal: its Expenditure Summary is printed as an image (in the section PDF and in the full book), so the figures cannot be read from the text. General Fund spending is read from the General Fund Financial Plan (fund 00100), by service area, whose Total Budgetary Expenditures the books align with the Expenditure Summary's General Fund column (the plan's 2023 Adopted column, $1,606,167 thousand, equals the 2023 Adopted Expenditure Summary's General Fund total). All-funds spending is not recorded.",
    ],
  },
  {
    key: "a2023",
    book: "2023 Adopted and 2024 Endorsed budgets",
    stageLabel:
      "2023 Adopted Budget (as restated in the 2023-2024 Adopted Mid-Biennial Budget Adjustments; FTE from the 2023 Adopted and 2024 Endorsed Budgets)",
    fiscalYear: 2023,
    dir: "23Adopted24Endorsed",
    expenditure: {
      source: "a2024",
      file: "ChartsTables_2324adopted_mid-biennium.pdf",
      pages: [2, 3],
      start: FUND_ALL,
      wrap: "prefix",
      pair: 1,
    },
    revenue: {
      source: "a2024",
      file: "RevenueOverview_2324adopted_mid-biennium.pdf",
      pages: [5, 6],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Endorsed\s+Revised\s+Adopted\s*$/,
      wrap: "prefix",
      columns: 5,
      column: 1,
    },
    fte: { file: "Position%26FTE_2023Adopted_2024Endorsed.pdf", pages: [3], columns: 5, column: 2 },
    notes: [
      'Spending and General Fund revenue are the 2023 Adopted Budget as the next adopted book (the 2023-2024 Adopted Mid-Biennial Adjustments) restates it, in its "2023 Adopted Budget" and "2023 Adopted" columns. The 2023 Adopted and 2024 Endorsed book itself heads the continued pages of its Expenditure Summary (printed page 45) and of its General Fund revenue table (Figure 5, printed page 54) "2023 Proposed", although the figures are the adopted ones (its Expenditure Summary total, $7,433,683 thousand, equals the restated 2023 Adopted total), so its columns cannot be recorded as adopted. FTE are read from the 2023 Adopted book itself, whose FTE table heads the column "2023 Adopted Budget".',
      "The 2024 Endorsed Budget printed beside the 2023 Adopted Budget is the Council's plan for the second year, not an appropriation.",
    ],
  },
  {
    key: "p2023",
    book: "2023-2024 Proposed Budget",
    stageLabel: "Mayor's 2023-2024 Proposed Budget",
    fiscalYear: 2023,
    dir: "2324proposedbudget",
    expenditure: {
      file: "ChartsandTables.pdf",
      pages: [2, 3],
      start: /^\s*Fund\s+All Funds\s+Fund\s+All Funds\s+Fund\s+Funds/,
      wrap: "prefix",
      pair: 2,
    },
    revenue: {
      file: "GFRevenueOverview.pdf",
      pages: [7, 8],
      start: /^\s*(Revenue\s+)?Actuals\s+Adopted\s+Revised\s+Proposed\s+Proposed\s*$/,
      wrap: "prefix",
      columns: 5,
      column: 3,
    },
    fte: { file: "DeptPositionFTEChanges.pdf", pages: [3], columns: 5, column: 2 },
    notes: [
      'The proposal\'s second year is not recorded: the Expenditure Summary heads it "2024 Endorsed Budget", not proposed.',
    ],
  },
  {
    key: "a2022",
    book: "2022 Adopted Budget",
    stageLabel: "2022 Adopted Budget",
    fiscalYear: 2022,
    dir: "22adoptedbudget",
    expenditure: {
      file: "ChartsandTables.pdf",
      pages: [2, 3],
      start: FUND_ALL,
      wrap: "prefix",
      pair: 2,
      columns: 6,
    },
    revenue: {
      file: "RevenueOverview.pdf",
      pages: [8, 9, 10],
      start: /^\s*Code\s+Actuals\s+Actuals\s+Adopted\s+Revised\s+Adopted\s*$/,
      wrap: "after",
      columns: 5,
      column: 4,
      code: /^\d{6}\s+/,
    },
    fte: { file: "DeptPositionsFTEChanges.pdf", pages: [3], columns: 3, column: 2 },
    notes: [],
  },
  {
    key: "p2022",
    book: "2022 Proposed Budget",
    stageLabel: "Mayor's 2022 Proposed Budget",
    fiscalYear: 2022,
    dir: "22proposedbudget",
    expenditure: {
      file: "Charts_and_Tables.pdf",
      pages: [2, 3],
      start: FUND_ALL,
      wrap: "prefix",
      pair: 2,
      columns: 6,
    },
    revenue: {
      file: "GFRevenue.pdf",
      pages: [8, 9, 10],
      start: /^\s*Code\s+Actuals\s+Actuals\s+Adopted\s+Revised\s+Proposed\s*$/,
      wrap: "after",
      columns: 5,
      column: 4,
      code: /^\d{6}\s+/,
    },
    fte: { file: "Position_and_FTE.pdf", pages: [4], columns: 3, column: 2 },
    notes: [],
  },
];

type Part = "expenditure" | "plan" | "revenue" | "fte";

const PART_TITLE: Record<Part, string> = {
  expenditure: "Expenditure Summary Charts and Tables",
  plan: "Financial Plans",
  revenue: "General Fund Revenue Overview",
  fte: "Summary of Position and Full-Time Equivalent (FTE) Changes by Department",
};

const docId = (e: Edition, part: Part) => `${e.key}-${part}`;

function editionDocuments(e: Edition): DocumentSpec[] {
  const parts: [Part, string][] = [];
  if (e.expenditure && !e.expenditure.source) parts.push(["expenditure", e.expenditure.file]);
  if (e.plan) parts.push(["plan", e.plan.file]);
  if (e.revenue && !e.revenue.source) parts.push(["revenue", e.revenue.file]);
  parts.push(["fte", e.fte.file]);
  return parts.map(([part, file]) => ({
    id: docId(e, part),
    title: `City of Seattle ${e.book}: ${PART_TITLE[part]}`,
    publisher: CBO,
    url: `${BASE}/${e.dir}/${file}`,
    format: "pdf" as const,
    file: `${docId(e, part)}.pdf`,
    coversYear: e.fiscalYear,
    terms: BOOK_TERMS,
  }));
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** The edition whose document a table is read from: its own, or the one it names as source. */
function sourceOf(e: Edition, source: string | undefined): Edition {
  if (!source) return e;
  const found = EDITIONS.find((x) => x.key === source);
  if (!found) throw new Error(`${e.key}: no edition ${source}`);
  if (editionStage(found.book) !== editionStage(e.book) || found.fiscalYear <= e.fiscalYear)
    throw new Error(`${e.key}: ${source} is not a later book of the same stage`);
  return found;
}

/** The edition the page's footer names ("City of Seattle - 2026 Adopted Budget  33"). */
export function footerEdition(text: string): string | null {
  for (const line of text.split("\n").reverse()) {
    const m = /City of Seattle\s*[-–]\s*(.+?)(?:\s+\d{1,4})?\s*$/.exec(line);
    if (m) return norm(capture(m, 1));
  }
  return null;
}

/** Every page read must print the edition's own name in its footer. */
function checkFooters(ctx: PlaceContext, e: Edition, doc: string, pages: number[]): void {
  for (const page of pages) {
    const found = footerEdition(ctx.pageText(doc, page));
    if (found?.toLowerCase() !== e.book.toLowerCase())
      throw new Error(`${doc} p${page}: the footer names "${found}", expected "${e.book}"`);
  }
}

/**
 * Department names as the books print them over the years, spelled as the 2027-2028 Proposed
 * Budget's Expenditure Summary prints them, so a department lines up across years and tables. The
 * FTE tables name some departments differently from the Expenditure Summary ("Department of Parks
 * and Recreation" for Seattle Parks and Recreation); those are mapped here too.
 */
const NAMES: Readonly<Record<string, string>> = {
  "Finance General**": "Finance General",
  "Dept of Education and Early Learning": "Department of Education and Early Learning",
  "Human Services Dept": "Human Services Department",
  "Dept of Neighborhoods": "Department of Neighborhoods",
  "Seattle Dept of Construction and Inspections":
    "Seattle Department of Construction and Inspections",
  "Department of Construction and Inspections":
    "Seattle Department of Construction and Inspections",
  "Law Dept": "Law Department",
  "Seattle Fire Dept": "Seattle Fire Department",
  "Seattle Police Dept": "Seattle Police Department",
  "Seattle Dept of Transportation": "Seattle Department of Transportation",
  "Seattle Information Technology Dept": "Seattle Information Technology Department",
  "Seattle Information Technology": "Seattle Information Technology Department",
  "Legislative Dept": "Legislative Department",
  "Seattle Dept of Human Resources": "Seattle Department of Human Resources",
  "Civil Service Commissions": "Civil Service Department",
  "Employees' Retirement System": "Seattle Retirement",
  "Firefighter's Pension": "Firefighters' Pension",
  "Office of the City Auditor": "Office of City Auditor",
  "Department of Parks and Recreation": "Seattle Parks and Recreation",
  "Economic and Revenue Forecasts": "Office of Economic and Revenue Forecasts",
  "Office of the Inspector General": "Office of Inspector General for Public Safety",
  "Finance and Administrative Services*": "Finance and Administrative Services",
  // The Expenditure Summary's footnote: "*Formerly Community Safety and Communications Center".
  "Community Safety and Communications Center": "Community Assisted Response and Engagement",
};

/**
 * General Fund revenue sources printed two ways, spelled as the later books print them. The 2022
 * and 2023 books mark sources the General Fund now receives in full with "(100%)" (their footnote:
 * until 2009, 10% went to the Parks and Recreation Fund); the 2023 and 2024 adopted books print a
 * source with no parts as its own total ("Total Business & Occupation Tax").
 */
const REVENUE_NAMES: Readonly<Record<string, string>> = {
  "Business and Occupation Tax (100%)": "Business and Occupation Tax",
  "Total Business and Occupation Tax": "Business and Occupation Tax",
  "Business License Fees (100%)": "Business License Fees",
  "Court Fines (100%)": "Court Fines",
  "Professional and Occupational Licenses (100%)": "Professional and Occupational Licenses",
  "Tonnage Tax (100%)": "Tonnage Tax",
  "Utilities Business Tax - City Light (100%)": "Utilities Business Tax - City Light",
  "Utilities Business Tax - City SWU (100%)": "Utilities Business Tax - City SWU",
  "Utilities Business Tax - City Water (100%)": "Utilities Business Tax - City Water",
  "Utilities Business Tax - Drainage/Waste Water (100%)":
    "Utilities Business Tax - Drainage/Waste Water",
  "Utilities Business Tax - Private Utilities (100%)": "Utilities Business Tax - Private Utilities",
  "Utilities Business Tax – Private Utilities (100%)": "Utilities Business Tax - Private Utilities",
  "Total Utilities Business Tax - Private Utilities": "Utilities Business Tax - Private Utilities",
  "Property Tax-Medic One Levy": "Property Tax - Medic One Levy",
  "Federal Direct Grants – FEMA": "Federal Direct Grants - FEMA",
  "Transfer from - JumpStart Payroll Expense Tax Fund": "Transfer from - Payroll Expense Tax Fund",
  "Other Non Business Licenses": "Other Non-Business Licenses",
};

const BASIS = {
  spending: "expenditure-summary",
  revenue: "general-fund-revenue",
  fte: "budgeted-fte",
} as const;

function basisText(stage: Stage, which: "all" | "general" | "plan" | "revenue" | "fte"): string {
  const book = stage === "proposed" ? "the Mayor's proposed budget" : "the adopted budget";
  switch (which) {
    case "all":
      return `All Funds column of the Expenditure Summary in ${book}: every fund's appropriations by department, operating and capital, including the City-run utilities (Seattle City Light and Seattle Public Utilities), the internal service departments that bill other departments (Finance and Administrative Services, Information Technology, Human Resources) and the pension funds. General Fund transfers to other funds are shown in Finance General and again where the receiving fund spends them. Printed in thousands of dollars.`;
    case "general":
      return `General Fund column of the Expenditure Summary in ${book}, by department; the General Fund's transfers to other funds are shown in Finance General. Printed in thousands of dollars.`;
    case "plan":
      return `General Fund spending in ${book}, as the General Fund Financial Plan (fund 00100) totals it ("Total Budgetary Expenditures", by service area, with the Emergency Fund and Revenue Stabilization Fund contributions on their own lines): the same total as the Expenditure Summary's General Fund column, which the books align with the plan by reporting the General Fund's transfers in Finance General. Printed in thousands of dollars.`;
    case "revenue":
      return `General Fund revenue in ${book} (the General Fund Revenue Overview's table, which includes grants and transfers from other funds such as the Payroll Expense Tax fund): the budgeted revenue estimate, not actual collections. Printed in thousands of dollars.`;
    case "fte":
      return `Full-time equivalent positions in ${book}, by department ("Total Budgeted FTE"): the Seattle Public Library and the firefighters' and police pension funds, whose positions the books print for information only, are not included.`;
  }
}

const isZero = (v: number | null) => v === null || v === 0;

/** Lines of a table from rows: the figure in `column`, scaled to dollars; blanks and zeros left out. */
function linesOf(
  ctx: PlaceContext,
  meta: TableMeta,
  rows: SummaryRow[],
  column: number,
  columnLabel: string,
  scale: number,
  titleOf: (r: SummaryRow) => string = () => meta.title,
): BudgetLine[] {
  const out: BudgetLine[] = [];
  for (const r of rows) {
    const v = cellAmount(r, column);
    if (isZero(v)) continue;
    const amount = scale === 1 ? v : Math.round(v * scale);
    out.push(
      lineOf(
        { ...meta, page: r.page, pageLabel: folioOf(ctx, meta.doc, r.page), title: titleOf(r) },
        r.label,
        amount,
        columnLabel,
      ),
    );
  }
  return out;
}

function tableOf(
  ctx: PlaceContext,
  meta: TableMeta,
  lines: BudgetLine[],
  total: SummaryRow,
  totalTitle: string,
  column: number,
  columnLabel: string,
  scale: number,
): BudgetTable {
  const v = cellAmount(total, column);
  if (v === null) throw new Error(`${meta.id}: the total row prints no figure`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: scale === 1 ? v : Math.round(v * scale),
      receipt: {
        doc: meta.doc,
        page: total.page,
        pageLabel: folioOf(ctx, meta.doc, total.page),
        table: totalTitle,
        row: total.label,
        column: columnLabel,
      },
    },
    lines,
  };
}

/** Rows of a section must add up to its printed total, within the rounding of the printed figures. */
function checkSection(s: Section, column: number, where: string): void {
  const sum = s.rows.reduce((acc, r) => acc + (cellAmount(r, column) ?? 0), 0);
  const total = cellAmount(s.total, column) ?? 0;
  if (Math.abs(sum - total) > (s.rows.length + 1) / 2 + 1e-9)
    throw new Error(`${where}: rows add up to ${sum}, the table's total is ${total}`);
}

interface YearView {
  fiscalYear: number;
  stage: Stage;
  /** The year's heading as the books print it: "2026 Adopted". */
  heading: string;
}

function spendingTables(ctx: PlaceContext, e: Edition, y: YearView, pair: number): BudgetTable[] {
  const x = e.expenditure;
  if (!x) return [];
  const src = sourceOf(e, x.source);
  const doc = docId(src, "expenditure");
  checkFooters(ctx, src, doc, x.pages);
  const spec: SummarySpec = {
    doc,
    pages: x.pages,
    start: x.start,
    end: /^Total$/,
    subtotal: /^Subtotal$/,
    columns: x.columns ?? 8,
    wrap: x.wrap,
    headings: SERVICE_AREAS,
    skip: SKIP,
    continuation: /^\s*Summary Charts and Tables?\s*$/,
  };
  const sections = readSections(ctx, spec);
  const gf = 2 * pair;
  const all = 2 * pair + 1;
  let rows: SummaryRow[];
  let total: SummaryRow;
  let titleOf: (r: SummaryRow) => string;
  let totalTitle: string;
  let labels: { gf: string; all: string };
  if (x.serviceAreaTables) {
    // Table 1 by service area (its total is the book's total), then a table of departments for
    // each service area.
    const titles = x.serviceAreaTables;
    if (sections.length !== titles.length)
      throw new Error(`${doc}: ${sections.length} tables, expected ${titles.length}`);
    const [first, ...departments] = sections as [Section, ...Section[]];
    for (const [i, s] of departments.entries())
      for (const c of [gf, all]) checkSection(s, c, `${doc} ${titles[i + 1]}`);
    for (const c of [gf, all]) {
      const sum = departments.reduce((acc, s) => acc + (cellAmount(s.total, c) ?? 0), 0);
      if (Math.abs(sum - (cellAmount(first.total, c) ?? 0)) > (departments.length + 1) / 2)
        throw new Error(`${doc}: the department tables' totals do not add up to Table 1's total`);
    }
    for (const p of x.pages) {
      const text = ctx.pageText(doc, p);
      if (!text.includes(String(y.fiscalYear)) || !text.includes("Proposed"))
        throw new Error(`${doc} p${p}: no ${y.fiscalYear} proposed column`);
    }
    rows = departments.flatMap((s) => s.rows);
    total = first.total;
    const sectionOf = new Map(
      departments.flatMap((s, i) => s.rows.map((r) => [r, itemAt(titles, i + 1)])),
    );
    titleOf = (r) => sectionOf.get(r) ?? itemAt(titles, 0);
    totalTitle = itemAt(titles, 0);
    labels = {
      gf: `${y.fiscalYear} Proposed General Fund Budget`,
      all: `${y.fiscalYear} Proposed All Funds Budget`,
    };
  } else {
    if (sections.length !== 1) throw new Error(`${doc}: ${sections.length} tables, expected 1`);
    const s = itemAt(sections, 0);
    // Every page that prints the column header heads the pair with the year and the edition.
    for (const p of x.pages) {
      const headings = pairHeadings(ctx, doc, p, x.start);
      if (headings === null) continue; // a page that continues the table without its header
      if (headings[pair] !== y.heading)
        throw new Error(
          `${doc} p${p}: the columns read are headed "${headings[pair]}", expected "${y.heading}"`,
        );
    }
    rows = s.rows;
    total = s.total;
    titleOf = () => "Expenditure Summary (in thousands of dollars)";
    totalTitle = "Expenditure Summary (in thousands of dollars)";
    labels = { gf: `${y.heading} Budget: General Fund`, all: `${y.heading} Budget: All Funds` };
  }
  const base = {
    measure: "spending",
    dimension: "department",
    basisKey: BASIS.spending,
    precision: 1000,
    doc,
    page: null,
    pageLabel: "",
    title: "Expenditure Summary (in thousands of dollars)",
    aliases: NAMES,
  } as const;
  const allMeta: TableMeta = {
    ...base,
    id: "spending-all-funds-by-department",
    scope: "all_funds",
  };
  const gfMeta: TableMeta = {
    ...base,
    id: "spending-general-fund-by-department",
    scope: "general_fund",
  };
  return [
    tableOf(
      ctx,
      allMeta,
      linesOf(ctx, allMeta, rows, all, labels.all, 1000, titleOf),
      total,
      totalTitle,
      all,
      labels.all,
      1000,
    ),
    tableOf(
      ctx,
      gfMeta,
      linesOf(ctx, gfMeta, rows, gf, labels.gf, 1000, titleOf),
      total,
      totalTitle,
      gf,
      labels.gf,
      1000,
    ),
  ];
}

function planTable(ctx: PlaceContext, e: Edition, y: YearView): BudgetTable | null {
  const plan = e.plan;
  if (!plan) return null;
  const doc = docId(e, "plan");
  checkFooters(ctx, e, doc, [plan.page]);
  const text = ctx.pageText(doc, plan.page);
  if (!/^General Fund \(00100\)\s*$/m.test(text))
    throw new Error(`${doc} p${plan.page}: not the General Fund (00100) financial plan`);
  const headings = columnHeadings(
    ctx,
    doc,
    plan.page,
    /Amounts in \$1,000s\s+Actuals/,
    plan.columns,
  );
  const heading = headings[plan.column] ?? "";
  if (heading !== y.heading)
    throw new Error(
      `${doc} p${plan.page}: the column read is headed "${heading}", expected "${y.heading}"`,
    );
  const sections = readSections(ctx, {
    doc,
    pages: [plan.page],
    start: /^Expenditures\s*$/,
    end: /^Total Budgetary Expenditures$/,
    columns: plan.columns,
    wrap: "prefix",
    skip: SKIP,
  });
  const s = itemAt(sections, 0);
  const title = "General Fund (00100) financial plan, Expenditures (amounts in $1,000s)";
  const meta: TableMeta = {
    id: "spending-general-fund-by-service-area",
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS.spending,
    precision: 1000,
    doc,
    page: null,
    pageLabel: "",
    title,
  };
  // The plan's "Budget Adjustments" rows (carry-forwards and supplementals) print figures only in
  // the current year's Revised column, so none is a line of the proposal.
  const lines = linesOf(ctx, meta, s.rows, plan.column, heading, 1000);
  return tableOf(ctx, meta, lines, s.total, title, plan.column, heading, 1000);
}

const REVENUE_SUBTOTAL = /^Total\b(?! General Fund$)|\bTotal$/;

function revenueTable(
  ctx: PlaceContext,
  e: Edition,
  y: YearView,
  column: number,
): BudgetTable | null {
  const r = e.revenue;
  if (!r) return null;
  const src = sourceOf(e, r.source);
  const doc = docId(src, "revenue");
  checkFooters(ctx, src, doc, r.pages);
  // The column read is headed with the year and the edition on every page of the table.
  let label = "";
  for (const p of r.pages) {
    const heading = columnHeadings(ctx, doc, p, r.start, r.columns)[column];
    if (heading !== y.heading)
      throw new Error(
        `${doc} p${p}: the column read is headed "${heading}", expected "${y.heading}"`,
      );
    label = heading;
  }
  const sections = readSections(ctx, {
    doc,
    pages: r.pages,
    start: r.start,
    end: /^Total General Fund$/,
    subtotal: REVENUE_SUBTOTAL,
    subtotalRule: "trailing",
    columns: r.columns,
    wrap: r.wrap,
    skip: SKIP,
    ...(r.code ? { code: r.code } : {}),
  });
  if (sections.length !== 1) throw new Error(`${doc}: ${sections.length} tables, expected 1`);
  const s = itemAt(sections, 0);
  const title = `Budgeted revenue estimate (General Fund Revenue, ${y.fiscalYear}: thousands of dollars)`;
  const meta: TableMeta = {
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.revenue,
    precision: 1000,
    doc,
    page: null,
    pageLabel: "",
    title,
    aliases: REVENUE_NAMES,
  };
  return tableOf(
    ctx,
    meta,
    linesOf(ctx, meta, s.rows, column, label, 1000),
    s.total,
    title,
    column,
    label,
    1000,
  );
}

function fteTable(ctx: PlaceContext, e: Edition, y: YearView, column: number): BudgetTable {
  const f = e.fte;
  const doc = docId(e, "fte");
  checkFooters(ctx, e, doc, f.pages);
  const start = /^\s*Total\s+Changes\s+Budget\b/;
  const first = itemAt(f.pages, 0);
  const label = columnHeadings(ctx, doc, first, start, f.columns)[column];
  if (label !== `${y.heading} Budget`)
    throw new Error(
      `${doc} p${first}: the column read is headed "${label}", expected "${y.heading} Budget"`,
    );
  const sections = readSections(ctx, {
    doc,
    pages: f.pages,
    continuesAtTop: true,
    start,
    end: /^Total Budgeted (FTEs?|Positions)$/,
    columns: f.columns,
    wrap: "prefix",
    skip: SKIP,
  });
  const s = itemAt(sections, 0);
  const title = "Summary of Full-Time Equivalent (FTE) Changes by Department";
  const meta: TableMeta = {
    id: "positions-all-funds-by-department",
    measure: "positions",
    scope: "all_funds",
    dimension: "department",
    basisKey: BASIS.fte,
    precision: 0.01,
    doc,
    page: null,
    pageLabel: "",
    title,
    aliases: NAMES,
  };
  return tableOf(
    ctx,
    meta,
    linesOf(ctx, meta, s.rows, column, label, 1),
    s.total,
    title,
    column,
    label,
    1,
  );
}

const COMMON_NOTES = [
  "Read from the City Budget Office's section PDFs of the budget book: the Expenditure Summary (spending by department, General Fund and All Funds, in thousands of dollars), the General Fund Revenue Overview and the Summary of FTE Changes by Department. The stage is the book's edition, which every page names in its footer.",
  "Spending by department lists each department once; the service-area subtotals the books print are left out, and the departments add up to the book's total.",
];

function snapshot(ctx: PlaceContext, e: Edition, fiscalYear: number): BudgetSnapshot {
  const stage = editionStage(e.book);
  const out = fiscalYear !== e.fiscalYear;
  const y: YearView = { fiscalYear, stage, heading: `${fiscalYear} ${STAGE_WORD[stage]}` };
  const pick = (budget: number | undefined, outYear: number | undefined): number => {
    const v = out ? outYear : budget;
    if (v === undefined) throw new Error(`${e.key}: no column for ${fiscalYear}`);
    return v;
  };
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  if (e.expenditure) {
    const [all, gf] = firstItems(
      spendingTables(ctx, e, y, pick(e.expenditure.pair, e.expenditure.outPair)),
      2,
    );
    tables.push(all, gf);
    totals.push(totalOf(all, basisText(stage, "all")), totalOf(gf, basisText(stage, "general")));
  }
  const plan = out ? null : planTable(ctx, e, y);
  if (plan) {
    tables.push(plan);
    totals.push(totalOf(plan, basisText(stage, "plan")));
  }
  if (e.revenue) {
    const rev = revenueTable(ctx, e, y, pick(e.revenue.column, e.revenue.outColumn));
    if (rev) {
      tables.push(rev);
      totals.push(totalOf(rev, basisText(stage, "revenue")));
    }
  }
  const fte = fteTable(ctx, e, y, pick(e.fte.column, e.fte.outColumn));
  tables.push(fte);
  totals.push(totalOf(fte, basisText(stage, "fte")));
  const columnLabel = tables[0]?.total.receipt.column ?? y.heading;
  return {
    id: `fy${fiscalYear}-${stage}`,
    fiscalYear,
    stage,
    stageLabel: out ? `${e.stageLabel}, second year` : e.stageLabel,
    role: out
      ? "planned_out_year"
      : e.expenditure?.source || e.revenue?.source
        ? "prior_year_restated"
        : "budget_year",
    columnLabel,
    totals,
    tables,
    notes: [
      ...COMMON_NOTES,
      ...(out
        ? [
            `${fiscalYear} is the second year of the two-year proposal, printed as proposed; the Council endorses the second year and adopts it a year later, after the Mayor's mid-biennial adjustments, so it is recorded here as a planned year and again in its own cycle.`,
          ]
        : e.notes),
      ...(SNAPSHOT_NOTES[`${e.key}-${fiscalYear}`] ?? []),
    ],
  };
}

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "a2023-2023": [
    "Against Census: this all-funds total is about 1.8 times Census general expenditure of the City for 2023 (census-crosscheck.json); the City-run utilities and internal service charges in the budget explain most of the difference.",
  ],
};

// ---- events ----

interface NewsDoc {
  id: string;
  title: string;
  publisher: string;
  url: string;
  coversYear: number;
}

const NEWS: NewsDoc[] = [
  {
    id: "council-2026-09-24",
    title: "Seattle City Council kicks off 2027-2028 budget process (September 24, 2026)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2026/09/24/seattle-city-council-kicks-of-2027-2028-budget-process/",
    coversYear: 2027,
  },
  {
    id: "council-2026-11-19",
    title:
      "City Council moves balanced budget forward, boosting support for public safety and affordability (November 19, 2026)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2026/11/19/city-council-moves-balanced-budget-forward-boosting-support-for-public-safety-and-affordability/",
    coversYear: 2027,
  },
  {
    id: "mayor-2026-11-21",
    title: "Mayor Wilson Responds to City Council Approval of the 2027 Budget (November 21, 2026)",
    publisher: MAYOR,
    url: "https://wilson.seattle.gov/2026/11/21/mayor-wilson-responds-to-city-council-approval-of-the-2027-budget/",
    coversYear: 2027,
  },
  {
    id: "mayor-2025-09-23",
    title:
      "Mayor Harrell Announces 2026 Budget Proposal with Focus on Affordability, Public Safety, Homelessness, and Protecting Local Priorities from Federal Threats (September 23, 2025)",
    publisher: MAYOR,
    url: "https://harrell.seattle.gov/2025/09/23/mayor-harrell-announces-2026-budget-proposal-with-focus-on-affordability-public-safety-homelessness-and-protecting-local-priorities-from-federal-threats/",
    coversYear: 2026,
  },
  {
    id: "council-2025-11-20",
    title:
      "Seattle City Council Passes 2026 Budget: Summary of what's included (November 20, 2025)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2025/11/20/seattle-city-council-passes-2026-budget-summary-of-whats-included/",
    coversYear: 2026,
  },
  {
    id: "council-2025-11-21",
    title:
      "Councilmember Kettle secures funding for key District 7 and public safety priorities in 2026 budget (November 21, 2025)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2025/11/21/councilmember-kettle-secures-funding-for-key-district-7-and-public-safety-priorities-in-2026-budget/",
    coversYear: 2026,
  },
  {
    id: "mayor-2024-09-24",
    title: "Mayor Harrell Announces 2025-2026 Budget Proposal (September 24, 2024)",
    publisher: MAYOR,
    url: "https://harrell.seattle.gov/2024/09/24/mayor-harrell-announces-2025-2026-budget-proposal/",
    coversYear: 2025,
  },
  {
    id: "council-2024-11-19",
    title:
      "Seattle City Council Select Budget Committee approves 2025-2026 budget proposal, sends it to final Council vote (November 19, 2024)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2024/11/19/seattle-city-council-select-budget-committee-approves-2025-2026-budget-proposal-sends-it-to-final-council-vote/",
    coversYear: 2025,
  },
  {
    id: "council-2024-11-21",
    title:
      "Council passes budget, closing $250-plus million deficit, making record investment in affordable housing, protecting services (November 21, 2024)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2024/11/21/council-passes-budget-closing-250-plus-million-deficit-making-record-investment-in-affordable-housing-protecting-services/",
    coversYear: 2025,
  },
  {
    id: "mayor-2023-09-26",
    title: "Mayor Harrell Announces 2024 Budget Proposal (September 26, 2023)",
    publisher: MAYOR,
    url: "https://harrell.seattle.gov/2023/09/26/mayor-harrell-announces-2024-budget-proposal/",
    coversYear: 2024,
  },
  {
    id: "council-2023-10-20",
    title:
      "Seattle City Council Budget Chair Mosqueda Releases 2024 Balancing Package (October 20, 2023)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2023/10/20/seattle-city-council-budget-chair-mosqueda-releases-2024-balancing-package/",
    coversYear: 2024,
  },
  {
    id: "council-2023-11-20",
    title:
      "Seattle Councilmember Mosqueda celebrates final City budget, record investments in housing, health and human services (November 20, 2023)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2023/11/20/seattle-councilmember-mosqueda-celebrates-final-city-budget-record-investments-in-housing-health-and-human-services/",
    coversYear: 2024,
  },
  {
    id: "mayor-2022-09-27",
    title: "Mayor Harrell Announces 2023-2024 Budget Proposal (September 27, 2022)",
    publisher: MAYOR,
    url: "https://harrell.seattle.gov/2022/09/27/mayor-harrell-announces-2023-2024-budget-proposal/",
    coversYear: 2023,
  },
  {
    id: "council-2022-11-21",
    title: "Council finalizes amendments to Seattle's 2023-2024 budget (November 21, 2022)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2022/11/21/council-finalizes-amendments-to-seattles-2023-2024-budget/",
    coversYear: 2023,
  },
  {
    id: "council-2022-11-29",
    title: "The City of Seattle 2023-2024 Biennial Budget Passes (November 29, 2022)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2022/11/29/the-city-of-seattle-2023-2024-biennial-budget-passes/",
    coversYear: 2023,
  },
  {
    id: "council-2021-11-22",
    title:
      "Seattle City Council Finalizes 2022 Budget, Prioritizing Housing, Homeless Services, Healthy & Safe Communities (November 22, 2021)",
    publisher: COUNCIL,
    url: "https://council.seattle.gov/2021/11/22/seattle-city-council-finalizes-2022-budget-prioritizing-housing-homeless-services-healthy-safe-communities/",
    coversYear: 2022,
  },
];

const newsDocument = (n: NewsDoc): DocumentSpec => ({
  id: n.id,
  title: n.title,
  publisher: n.publisher,
  url: n.url,
  format: "html",
  file: `${n.id}.html`,
  coversYear: n.coversYear,
  terms: NEWS_TERMS,
});

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  status: BudgetEvent["status"];
  label: string;
  doc: string;
  quote: string;
}

const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_released",
      date: "2026-09-22",
      status: "held",
      label:
        "Mayor Wilson releases the 2027-2028 Proposed Budget and transmits it to the City Council",
      doc: "council-2026-11-19",
      quote:
        "The budget committee has been meeting since the mayor’s proposed budget was released on September 22.",
    },
    {
      kind: "hearing",
      date: "2026-10-06",
      status: "scheduled",
      label: "Public hearing on the proposed budget (announced by the Council)",
      doc: "council-2026-09-24",
      quote: "Public hearings October 6 Remote public comment begins at 1 p.m.",
    },
    {
      kind: "hearing",
      date: "2026-11-05",
      status: "scheduled",
      label: "Second public hearing on the proposed budget (announced by the Council)",
      doc: "council-2026-09-24",
      quote: "November 5 Remote public comment begins at 1 p.m.",
    },
    {
      kind: "committee_report",
      date: "2026-11-19",
      status: "held",
      label:
        "The Council's budget committee approves the 2027-2028 budget and sends it to the full Council",
      doc: "council-2026-11-19",
      quote:
        "November 19, 2026 November 20, 2026 By City Council News Releases The Seattle City Council’s budget committee, chaired by Councilmember Dan Strauss (District 6), approved the city’s 2027-2028 budget today.",
    },
    {
      kind: "adopted",
      date: "2026-11",
      status: "held",
      label:
        "The City Council passes the 2027 budget (the Council had set the final vote for November 20; the Mayor's statement of November 21 follows the vote)",
      doc: "mayor-2026-11-21",
      quote:
        "Mayor Katie Wilson released a statement following the Seattle City Council’s vote passage of the 2027 budget.",
    },
  ],
  2026: [
    {
      kind: "proposed_released",
      date: "2025-09-23",
      status: "held",
      label: "Mayor Harrell releases the 2026 Proposed Budget",
      doc: "council-2025-11-20",
      quote: "The mayor released his budget proposal on September 23.",
    },
    {
      kind: "hearing",
      date: "2025-10-07",
      status: "scheduled",
      label: "Public hearing on the proposed budget (announced with the proposal)",
      doc: "mayor-2025-09-23",
      quote: "scheduled public hearings on Tuesday, October 7 and Thursday, November 6.",
    },
    {
      kind: "hearing",
      date: "2025-11-06",
      status: "scheduled",
      label: "Second public hearing on the proposed budget (announced with the proposal)",
      doc: "mayor-2025-09-23",
      quote: "scheduled public hearings on Tuesday, October 7 and Thursday, November 6.",
    },
    {
      kind: "committee_report",
      date: "2025-11-20",
      status: "held",
      label: "The Council's Select Budget Committee amends and passes the 2026 budget",
      doc: "council-2025-11-20",
      quote: "it was amended and passed by the Council’s Select Budget Committee on November 20.",
    },
    {
      kind: "adopted",
      date: "2025-11",
      status: "held",
      label:
        "The City Council adopts the 2026 budget (the Mayor's release planned the final vote for November 21; a Council release of November 21 calls the budget adopted)",
      doc: "council-2025-11-21",
      quote:
        "announced a number of critical public safety priorities included as part of Seattle’s 2026 budget, adopted by the City Council.",
    },
  ],
  2025: [
    {
      kind: "proposed_released",
      date: "2024-09-24",
      status: "held",
      label: "Mayor Harrell releases the 2025-2026 Proposed Budget",
      doc: "mayor-2024-09-24",
      quote:
        "Mayor Harrell Announces 2025-2026 Budget Proposal by Callie Craighead on September 24, 2024",
    },
    {
      kind: "hearing",
      date: "2024-10-16",
      status: "scheduled",
      label: "Public hearing on the proposed budget (announced with the proposal)",
      doc: "mayor-2024-09-24",
      quote: "public hearings on the budget occur Wednesday, October 16 and Tuesday, November 12.",
    },
    {
      kind: "hearing",
      date: "2024-11-12",
      status: "scheduled",
      label: "Second public hearing on the proposed budget (announced with the proposal)",
      doc: "mayor-2024-09-24",
      quote: "public hearings on the budget occur Wednesday, October 16 and Tuesday, November 12.",
    },
    {
      kind: "committee_report",
      date: "2024-11-19",
      status: "held",
      label:
        "The Council's Select Budget Committee approves the 2025-2026 budget and sends it to the full Council",
      doc: "council-2024-11-19",
      quote:
        "November 19, 2024 November 19, 2024 By City Council News Releases Today, the City Council’s Select Budget Committee, chaired by Councilmember Dan Strauss (District 6), approved the City’s 2025-2026 budget package",
    },
    {
      kind: "adopted",
      date: "2024-11-21",
      status: "held",
      label:
        "The City Council passes the 2025-2026 budget (announced by the Budget Chair on November 21, 2024, the day the committee had set for the final vote)",
      doc: "council-2024-11-21",
      quote:
        "November 21, 2024 November 21, 2024 By City Council News Releases Councilmember Dan Strauss (District 6), Chair of the Select Budget Committee , announced the passage of the City of Seattle’s 2025-2026 budget",
    },
  ],
  2024: [
    {
      kind: "proposed_released",
      date: "2023-09-26",
      status: "held",
      label: "Mayor Harrell releases the 2024 Proposed Budget (mid-biennial adjustments)",
      doc: "mayor-2023-09-26",
      quote:
        "Mayor Harrell Announces 2024 Budget Proposal by Jamie Housen on September 26, 2023 Seattle – Today, Mayor Bruce Harrell announced his 2024 proposed budget",
    },
    {
      kind: "committee_report",
      date: "2023-11-20",
      status: "held",
      label: "The Council's Select Budget Committee passes the 2024 budget, 8-1",
      doc: "council-2023-11-20",
      quote:
        "November 20, 2023 November 20, 2023 By City Council News Releases Budget Chair, Councilmember Teresa Mosqueda (Position 8, Citywide) celebrated the 8-1 passage of the 2024 Budget today by the Select Budget Committee.",
    },
    {
      kind: "adopted",
      date: "2023-11-21",
      status: "scheduled",
      label: "Final vote of the City Council on the 2024 budget (as scheduled by the Council)",
      doc: "council-2023-10-20",
      quote: "a final vote expected on November 21.",
    },
  ],
  2023: [
    {
      kind: "proposed_released",
      date: "2022-09-27",
      status: "held",
      label: "Mayor Harrell transmits the 2023-2024 Proposed Budget to the City Council",
      doc: "mayor-2022-09-27",
      quote:
        "Mayor Harrell Announces 2023-2024 Budget Proposal by Jamie Housen on September 27, 2022 Seattle – Today, Mayor Bruce Harrell delivered his first budget address and transmitted his 2023-2024 Proposed Budget to the Seattle City Council.",
    },
    {
      kind: "committee_report",
      date: "2022-11-21",
      status: "held",
      label: "The Council's budget committee votes on amendments to the balancing package",
      doc: "council-2022-11-21",
      quote: "Today, the Council voted on amendments to that package",
    },
    {
      kind: "adopted",
      date: "2022-11-29",
      status: "held",
      label: "The City Council gives final passage to the 2023-2024 budget",
      doc: "council-2022-11-29",
      quote:
        "issued the following press release after the City Council’s final passage of the 2023-2024 budget. “The budget passed by Council today",
    },
  ],
  2022: [
    {
      kind: "adopted",
      date: "2021-11-22",
      status: "scheduled",
      label:
        "Final vote of the full City Council on the 2022 budget (as scheduled by the Council after the Select Budget Committee's vote)",
      doc: "council-2021-11-22",
      quote:
        "the budget will be voted on at the Full City Council meeting the afternoon of Monday, November 22, 2021.",
    },
  ],
};

/** The dated steps of a cycle, each quote checked on its page. */
function eventsOf(ctx: PlaceContext, fy: number): BudgetEvent[] {
  return (EVENTS[fy] ?? []).map((ev) =>
    quotedEvent(ctx, {
      kind: ev.kind,
      date: ev.date,
      label: ev.label,
      status: ev.status,
      receipt: {
        doc: ev.doc,
        page: null,
        pageLabel: "news release (web page)",
        table: "News release",
        row: null,
        column: null,
        quote: ev.quote,
      },
    }),
  );
}

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "Not adopted in these files: the City Council passed the 2027 budget in November 2026, but the City Budget Office has not published the 2027 Adopted Budget book (its budget archive's newest adopted book was 2026 Adopted when read, 2026-12-12).",
  ],
  2022: [
    "The date the Mayor released the 2022 Proposed Budget is not recorded: the former Mayor's site (durkan.seattle.gov) now redirects to an archive, and no source reachable from the workspace gives the day.",
  ],
};

const PROCESS_NOTE =
  "Dates are from the Mayor's and the City Council's news releases. A date a release announced ahead (a public hearing, a final vote) is marked scheduled; a step a release reports is marked held, with only the month where the release does not give the day.";

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const order: Stage[] = ["proposed", "adopted"];
  const snapshots: BudgetSnapshot[] = [];
  for (const e of EDITIONS.filter((x) => x.fiscalYear === fy)) {
    snapshots.push(snapshot(ctx, e, fy));
    if (e.outYear) snapshots.push(snapshot(ctx, e, e.outYear));
  }
  snapshots.sort(
    (a, b) => a.fiscalYear - b.fiscalYear || order.indexOf(a.stage) - order.indexOf(b.stage),
  );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (January 1 to December 31, ${fy})`,
    cadence: "annual",
    events: eventsOf(ctx, fy),
    snapshots,
    notes: [PROCESS_NOTE, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022];

/**
 * pdfplumber reads some small figures of the Expenditure Summary with a space inside them ("2 0"
 * for 20 and "5 1" for 51 in the 2024 Adopted book), so those tables' figures may be confirmed by an
 * exact pdftotext -raw re-read of their row instead (lib/alternate-reading.ts).
 */
const ALTERNATES = EDITIONS.filter((e) => e.expenditure && !e.expenditure.source).flatMap((e) =>
  [
    "Expenditure Summary (in thousands of dollars)",
    ...(e.expenditure?.serviceAreaTables ?? []),
  ].map((table) => ({
    doc: docId(e, "expenditure"),
    table,
    method: "pdftotext-raw" as const,
    reason:
      'pdfplumber reads some small figures of the Expenditure Summary with a space inside them ("2 0" for 20 and "5 1" for 51 in the 2024 Adopted book)',
  })),
);

export const SEATTLE: PlaceBudgetSpec = {
  placeId: "5363000",
  placeName: "Seattle",
  fiscalYearStartMonth: 1,
  documents: [...EDITIONS.flatMap(editionDocuments), ...NEWS.map(newsDocument)],
  secondReadingAlternates: ALTERNATES,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Budget versus spending: the adopted budget is a plan of appropriations set before the year; Census counts what was spent.",
          "City-run utilities: Seattle City Light and Seattle Public Utilities (water, drainage and wastewater, solid waste) are in the all-funds budget and outside Census general expenditure (utility expenditure).",
          "Internal service departments: Finance and Administrative Services, Information Technology and Human Resources (including the City's self-insured health care fund) are budgeted in full and charge the departments they serve, whose budgets include those charges, so the same dollars are counted twice; Census counts each dollar once.",
          "Transfers between funds: the General Fund's transfers to other funds are budgeted in Finance General and again where the receiving fund spends them.",
          "Capital: the departments' capital appropriations in the year's budget differ from the capital outlay Census counts, which includes spending of earlier years' appropriations and bond proceeds.",
          "Pension funds: the firefighters' and police pension funds and the Employees' Retirement System's administration are in the budget; Census reports retirement benefits as insurance-trust expenditure, outside general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
