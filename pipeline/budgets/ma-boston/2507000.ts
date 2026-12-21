// City of Boston, Massachusetts (2507000). The fiscal year runs from July 1 to June 30. Under the
// City Charter the Mayor files the recommended operating budget with the City Council by the second
// Wednesday in April; the Council's Committee on Ways and Means holds hearings from April to June
// and the Council acts on the budget by the second Wednesday in June. Since the 2021 charter
// amendment (Ballot Question 1) the Council may amend the appropriation orders within the Mayor's
// total, the Mayor may return them with further amendments within seven days, and the Council may
// override those. The Office of Budget Management publishes the adopted budget book (Volume I,
// Budget Overview, chapter by chapter) in the fall.
//
// Sources (www.boston.gov and content.boston.gov, read with curl; both serve the same Drupal
// robots.txt, which disallows only admin, search, user and core paths, and sets no crawl delay):
// - The adopted budget books for FY 2022 to FY 2027 (Volume I chapters): Table 1, the Budget
//   Summary (general fund revenues and expenditures, printed in millions), and the General Fund
//   Appropriations by Cabinet & Department table (whole dollars, read by word position, see
//   ./books.ts), from the Operating Budget chapter; the Revenue Detail table's grand total (whole dollars), from the Revenue
//   Estimates and Analysis chapter; and the budget calendar and approval steps, from the Executive
//   Summary chapter.
// - The Office of Budget Management's overview decks of the Mayor's recommended budgets for FY 2026
//   ("Overview: FY26 Recommended Annual Operating Budget", April 17, 2025) and FY 2027 ("Overview:
//   FY27 Recommended Annual Operating Budget", April 14, 2026), presented to the City Council's
//   Committee on Ways and Means and posted with its hearing materials: general fund revenue by
//   type, appropriations and fixed costs, in whole millions.
// - The City's news release of April 10, 2025 on the filing of the FY 2026 recommended budget.
// Read with ./books.ts.
//
// The stage comes from each document's edition: the books are listed on the Budget Office's page
// under "Fiscal Year <year> Adopted Budget" and describe the budget as adopted; the decks are titled
// "Recommended". The books' budget-year columns are headed "FY27 Budget" and the decks' "FY27 ($M)",
// which name no stage, so each figure's stage is the document title's.
//
// Not recorded, and why:
// - Recommended budgets before FY 2026: the recommended books are no longer posted (the Budget
//   Office's page lists the adopted editions only); the FY 2025 Council budget review page posts no
//   overview deck; the FY 2024 page asks for a login (not attempted); the FY 2023 page's "Mayor's
//   Budget Proposal" (docket 0480) is a scanned appropriation order with no text layer.
// - Departments for FY 2024: the book's department table does not add up to its grand total (see
//   the FY 2024 snapshot's notes).
// - Positions: the FTE table's budget-year column is headed "1/1/27 PROJECTED" (a projection of
//   January 1 staffing, not a budget column).
// - All funds: Table 7, "All Funds Budgets", adds the departments' external (grant) funds and capital
//   budget to their general fund appropriations but leaves out the general fund's fixed costs and
//   central appropriations, so its total ($4.87 billion in FY 2027) is less than the general fund
//   budget ($4.94 billion). No all-funds total on the general fund's basis is printed.
// - data.boston.gov's operating-budget and revenue-budget datasets hold only the current adopted
//   edition (FY 2027, "fy27-adopted-operating-open-data.csv"); the books are read instead.
import { readFileSync } from "node:fs";
import type { BudgetEvent, BudgetSnapshot, BudgetTotal } from "../../../schema/budgets.ts";
import { totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  departmentTable,
  quotedBookEvent,
  rowFigure,
  summaryTable,
  type DepartmentPageBounds,
  type SummaryTableSpec,
} from "./books.ts";
import { fileURLToPath } from "node:url";
import { validatePlaceFile } from "../../../schema/validate.ts";
import { parseJsonText } from "../../../shared/read-json.ts";
import { itemAt } from "../../../shared/must.ts";

const OBM = "City of Boston, Office of Budget Management";
const TERMS =
  "Public record published by the City of Boston on boston.gov; no license stated, reused as a public record with attribution";
const FILES = "https://www.boston.gov/sites/default/files/file";
const CONTENT = "https://content.boston.gov/sites/default/files/file";

type Year = 2022 | 2023 | 2024 | 2025 | 2026 | 2027;

const opsId = (y: Year) => `fy${y}-adopted-operating-budget`;
const revId = (y: Year) => `fy${y}-adopted-revenue-estimates`;
const execId = (y: Year) => `fy${y}-adopted-executive-summary`;
const deckId = (y: Year) => `fy${y}-recommended-overview`;
const NEWS_2026 = "fy2026-filing-news-release";

const adoptedTitle = (y: Year) => `Fiscal Year ${y} Adopted Budget`;

function book(y: Year, id: string, chapter: string, url: string, note = ""): DocumentSpec {
  return {
    id,
    title: `City of Boston ${adoptedTitle(y)}, Volume I: ${chapter}${note}`,
    publisher: OBM,
    url,
    format: "pdf",
    file: `${id}.pdf`,
    coversYear: y,
    terms: TERMS,
  };
}

const DOCUMENTS: DocumentSpec[] = [
  book(2027, opsId(2027), "Operating Budget", `${FILES}/2026/10/FY27_Operating%20Budget_1.pdf`),
  book(
    2027,
    revId(2027),
    "Revenue Estimates and Analysis",
    `${FILES}/2026/10/FY27_Revenue%20Estimates%20and%20Analysis_0.pdf`,
  ),
  book(2027, execId(2027), "Executive Summary", `${FILES}/2026/10/FY27_Executive%20Summary_0.pdf`),
  book(2026, opsId(2026), "Operating Budget", `${FILES}/2025/11/Operating%20Budget.pdf`),
  book(
    2026,
    revId(2026),
    "Revenue Estimates and Analysis",
    `${FILES}/2025/11/Revenue%20Estimates%20and%20Analysis.pdf`,
  ),
  book(2026, execId(2026), "Executive Summary", `${FILES}/2025/11/Executive%20Summary.pdf`),
  book(
    2025,
    opsId(2025),
    "Operating Budget",
    `${CONTENT}/2024/10/2-Volume%201%20-%20Operating%20Budget.pdf`,
  ),
  book(
    2025,
    revId(2025),
    "Revenue Estimates and Analysis",
    `${CONTENT}/2024/10/3-Volume%201%20-%20Revenue%20Estimates%20and%20Analysis.pdf`,
  ),
  book(
    2025,
    execId(2025),
    "Executive Summary",
    `${CONTENT}/2024/10/1A-Volume%201%20-%20Executive%20Summary.pdf`,
  ),
  book(
    2024,
    opsId(2024),
    "Operating Budget",
    `${CONTENT}/2023/09/2-Volume%201%20-%20Operating%20Budget.pdf`,
  ),
  book(
    2024,
    revId(2024),
    "Revenue Estimates and Analysis",
    `${CONTENT}/2023/09/3-Volume%201%20-%20Revenue%20Estimates%20and%20Analysis.pdf`,
  ),
  book(
    2024,
    execId(2024),
    "Executive Summary",
    `${CONTENT}/2023/09/1A-Volume%201%20-%20Executive%20Summary.pdf`,
  ),
  book(
    2023,
    opsId(2023),
    "Operating Budget",
    `${CONTENT}/2023/03/2-Volume%201%20-%20Operating%20Budget%20REVISED%202.14.23_0.pdf`,
    " (chapter file marked revised February 14, 2023)",
  ),
  book(
    2023,
    execId(2023),
    "Executive Summary",
    `${FILES}/2022/10/1A-Volume%201%20-%20Executive%20Summary.pdf`,
  ),
  book(
    2022,
    opsId(2022),
    "Operating Budget",
    `${FILES}/2021/10/2-Volume%201%20-%20Operating%20Budget_0.pdf`,
  ),
  book(
    2022,
    revId(2022),
    "Revenue Estimates and Analysis",
    `${FILES}/2021/10/3-Volume%201%20-%20Revenue%20Estimates%20and%20Analysis_0.pdf`,
  ),
  {
    id: deckId(2027),
    title:
      "Overview: FY27 Recommended Annual Operating Budget (City of Boston Finance Cabinet, April 14, 2026)",
    publisher: "City of Boston, Finance Cabinet",
    url: `${FILES}/2026/04/4.14.26%20FY27%20Budget%20Overview%20Hearing.pdf`,
    format: "pdf",
    file: `${deckId(2027)}.pdf`,
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: deckId(2026),
    title:
      "Overview: FY26 Recommended Annual Operating Budget (Office of Budget Management, April 17, 2025)",
    publisher: OBM,
    url: `${FILES}/2025/04/4.17.25%20FY26%20Budget%20Overview%20Hearing%20FINAL.pdf`,
    format: "pdf",
    file: `${deckId(2026)}.pdf`,
    coversYear: 2026,
    terms: TERMS,
  },
  {
    id: NEWS_2026,
    title:
      "Mayor Michelle Wu Files FY26 Budget That Prioritizes Delivery Of City Services, Continued Fiscal Responsibility (news release, April 10, 2025)",
    publisher: "City of Boston, Budget",
    url: "https://www.boston.gov/news/mayor-michelle-wu-files-fy26-budget-prioritizes-delivery-city-services-continued-fiscal",
    format: "html",
    file: `${NEWS_2026}.html`,
    coversYear: 2026,
    terms: TERMS,
  },
];

// ---- bases ----

const BASIS = {
  operating: "general-fund-operating-budget",
  appropriations: "general-fund-appropriations",
  fixedCosts: "general-fund-fixed-costs",
  revenue: "general-fund-revenue",
  departmental: "general-fund-departmental-appropriations",
} as const;

const OPERATING_BASIS =
  "The City's general fund operating budget: appropriations (City departments and central appropriations, the Boston Public Health Commission, the Boston Public Schools, the collective bargaining reserve and other post-employment benefits) plus fixed costs (pensions, debt service, charter school tuition and other state assessments, the MBTA assessment, the Suffolk County Sheriff and the reserve). The book says the City's entire operating budget is funded through the general fund; external (grant) funds and the capital budget are outside this figure.";
const DEPARTMENTAL_BASIS =
  "General fund appropriations by cabinet and department, as the book's department table prints them: City departments (with central appropriations such as health insurance, Medicare and the execution of courts listed as departments), the Boston Public Health Commission and the Boston Public Schools. The collective bargaining reserve, other post-employment benefits and the fixed costs (pensions, debt service, state assessments) are not in it, so its total is less than the operating budget.";
const APPROPRIATIONS_BASIS =
  "General fund appropriations: City departments, other central funds (health insurance and other central appropriations), the Boston Public Health Commission, the Boston Public Schools, the collective bargaining reserve and other post-employment benefits. Fixed costs are not included.";
const FIXED_BASIS =
  "General fund fixed costs: pensions, debt service, charter school tuition, the MBTA and other state assessments, the Suffolk County Sheriff and the reserve.";
const REVENUE_BASIS =
  "Budgeted revenue estimate of the general fund: recurring revenue (property tax net of the overlay reserve for abatements, excises, fines, payments in lieu of taxes, interest on investments, Chapter 121A payments, departmental revenue, licenses and permits, penalties and interest, available funds and state aid) plus non-recurring revenue (budgetary fund balance and, in FY 2022 and FY 2023, federal American Rescue Plan revenue replacement). An estimate, not actual collections.";

// ---- names ----

/**
 * The Budget Summary marks three rows with footnote (2); the name drops the marker. The department
 * tables print a few names more than one way across the years.
 */
const ALIASES: Readonly<Record<string, string>> = {
  "City Appropriations (2)": "City Appropriations",
  "Boston Public Health Commission (2)": "Boston Public Health Commission",
  "Boston School Department (2)": "Boston School Department",
  "Human Right Commission": "Human Rights Commission",
  OPAT: "Office of Police Accountability and Transparency",
  "Pensions and Annuities – City": "Pensions and Annuities - City",
};

// ---- adopted: Table 1, the Budget Summary ----

interface AdoptedBook {
  year: Year;
  /** PDF page of Table 1 in the Operating Budget chapter, and its printed folio. */
  page: number;
  folio: number;
  /** The table's title as printed. */
  title: string;
  /** The budget year's column header, as printed. */
  column: string;
  /** Printed unit of the figures: 0.01 million (FY 2022) or 0.1 million. */
  precision: number;
  labelBelow?: boolean;
  /** The Revenue Detail grand total (whole dollars): PDF page and folio. */
  revenueDetail?: { page: number; folio: number; title: string };
  /** Why the department table is not recorded, where it is not. */
  departmentsOmitted?: string;
  /** The General Fund Appropriations by Cabinet & Department table. */
  departments?: {
    title: string;
    column: string;
    pages: (Omit<DepartmentPageBounds, "pageLabel"> & { folio: number })[];
    /** FY 2022 to FY 2025: labels start on the row's line and wrap below it. */
    wrapBelow?: boolean;
    unlabeledSubtotals?: boolean;
  };
}

/** The letter-spaced footer ("O p e r a t i n g  B u d g e t  2 7") printed over the FY 2022 to 2025 tables. */
const FOOTER_TOPS = [714.75];

const ADOPTED: Record<Year, AdoptedBook> = {
  2027: {
    year: 2027,
    page: 4,
    folio: 37,
    title: "Table 1: Budget Summary",
    column: "FY27 Budget",
    precision: 100_000,
    revenueDetail: { page: 23, folio: 108, title: "Table 1: Revenue Detail" },
    departments: {
      title: "Table 4: General Fund Appropriations by Cabinet & Department",
      column: "FY27 BUDGET",
      pages: [
        { page: 14, folio: 47, bottom: 745 },
        { page: 15, folio: 48, bottom: 745 },
        { page: 16, folio: 49, bottom: 745 },
        { page: 17, folio: 50, bottom: 745 },
      ],
    },
  },
  2026: {
    year: 2026,
    page: 4,
    folio: 32,
    title: "Table 1: Budget Summary",
    column: "FY26 Budget",
    precision: 100_000,
    revenueDetail: { page: 24, folio: 104, title: "Table 1: Revenue Detail" },
    departments: {
      title: "Table 5: General Fund Appropriations by Cabinet & Department",
      column: "FY26 BUDGET",
      pages: [
        { page: 15, folio: 43, bottom: 745 },
        { page: 16, folio: 44, bottom: 745, top: 55, deptX: 145 },
        { page: 17, folio: 45, bottom: 745, top: 55, deptX: 145 },
        { page: 18, folio: 46, bottom: 180, top: 55, deptX: 145 },
      ],
      unlabeledSubtotals: true,
    },
  },
  2025: {
    year: 2025,
    page: 2,
    folio: 22,
    title: "Budget Summary (Table 1)",
    column: "FY25 Budget",
    precision: 100_000,
    labelBelow: true,
    revenueDetail: { page: 16, folio: 78, title: "Revenue Detail" },
    departments: {
      title: "Table 5 - General Fund Appropriations by Cabinet & Department",
      column: "FY25 Budget",
      pages: [{ page: 11, folio: 31, bottom: 785, excludeTops: FOOTER_TOPS }],
      wrapBelow: true,
    },
  },
  2024: {
    year: 2024,
    page: 2,
    folio: 22,
    title: "Budget Summary (Table 1)",
    column: "FY24 Budget",
    precision: 100_000,
    revenueDetail: { page: 17, folio: 81, title: "Revenue Detail" },
    departmentsOmitted:
      "The FY 2024 book's department table (Table 5, General Fund Appropriations by Cabinet & Department, printed page 31) is not recorded: its department lines in the FY24 Budget column add up to $3,132,487,999, $200 more than its printed grand total of $3,132,487,799 (the Human Services cabinet's five lines add up to $104,501,665 against a printed cabinet total of $104,501,466), so the table fails the sum check. Its Operations cabinet total also prints 9,307,074 where its lines add up to 59,307,074.",
  },
  2023: {
    year: 2023,
    page: 2,
    folio: 22,
    title: "Budget Summary (Table 1)",
    column: "FY23 Budget",
    precision: 100_000,
    departments: {
      title: "General Fund Appropriations by Cabinet & Department",
      column: "FY23 Budget",
      pages: [{ page: 11, folio: 31, bottom: 760, excludeTops: FOOTER_TOPS }],
      wrapBelow: true,
    },
  },
  2022: {
    year: 2022,
    page: 2,
    folio: 18,
    title: "Budget Summary (Table 1)",
    column: "FY22 Budget",
    precision: 10_000,
    revenueDetail: { page: 15, folio: 69, title: "Revenue Detail" },
    departments: {
      title: "General Fund Appropriations by Cabinet & Department",
      column: "FY22 Appropriation",
      pages: [{ page: 11, folio: 27, bottom: 712, excludeTops: FOOTER_TOPS }],
      wrapBelow: true,
    },
  },
};

const MILLIONS_NOTE = (b: AdoptedBook) =>
  b.year >= 2026
    ? `The Budget Summary's header reads "(in thousands of dollars)", but its figures are in millions: the FY ${b.year} total of ${b.year === 2027 ? "4,942.4" : "4,838.3"} is the $${b.year === 2027 ? "4.9" : "4.8"} billion budget the chapter describes, and the Revenue Estimates chapter prints the same total in whole dollars. Figures are read as millions (to the printed tenth of a million).`
    : `The Budget Summary prints no unit; its figures are in millions (the chapter describes the budget in billions, and the Revenue Estimates chapter prints the revenue total in whole dollars). Figures are read as millions (to the printed ${b.precision === 10_000 ? "hundredth" : "tenth"} of a million).`;

function adoptedSnapshot(ctx: PlaceContext, b: AdoptedBook): BudgetSnapshot {
  const doc = opsId(b.year);
  const base = {
    doc,
    page: b.page,
    pageLabel: `Operating Budget chapter, printed page ${b.folio}`,
    columns: 4,
    column: 3,
    columnLabel: b.column,
    scale: 1_000_000,
    precision: b.precision,
    scope: "general_fund",
    aliases: ALIASES,
    ...(b.labelBelow ? { labelBelow: true } : {}),
  } as const;
  const spending = summaryTable(ctx, {
    ...base,
    id: "spending-general-fund-by-category",
    measure: "spending",
    dimension: "category",
    basisKey: BASIS.operating,
    title: `${b.title}: Expenditures`,
    start: /^\s*EXPENDITURES\s*$/,
    end: /^Total Expenditures$/,
    skipLabels: /^Total (Appropriations|Fixed Costs)$/,
  } satisfies SummaryTableSpec);
  const revenue = summaryTable(ctx, {
    ...base,
    id: "revenue-general-fund-by-source",
    measure: "revenue",
    dimension: "source",
    basisKey: BASIS.revenue,
    title: `Budgeted revenue estimate (${b.title}: Revenues)`,
    start: /^\s*REVENUES \(1\)\s*$/,
    end: /^Total Revenues$/,
    skipLabels: /^Total Recurring Revenue$/,
  } satisfies SummaryTableSpec);
  const d = b.departments;
  const departments =
    d &&
    departmentTable(ctx, {
      id: "spending-general-fund-by-department",
      doc,
      page: itemAt(d.pages, 0).page,
      pageLabel: `Operating Budget chapter, printed page ${itemAt(d.pages, 0).folio}`,
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.departmental,
      precision: 1,
      aliases: ALIASES,
      title: d.title,
      pages: d.pages.map(({ folio, ...p }) => ({
        ...p,
        pageLabel: `Operating Budget chapter, printed page ${folio}`,
      })),
      columns: 5,
      column: 3,
      columnLabel: d.column,
      subtotal: /^(TOTAL|Total)$/,
      end: /^(GRAND TOTAL|Grand Total|Gra nd Total)$/,
      mergeSplitRows: true,
      ...(d.wrapBelow ? { wrapBelow: true } : {}),
      ...(d.unlabeledSubtotals ? { unlabeledSubtotals: true } : {}),
    });
  const revenueTotal: BudgetTotal = b.revenueDetail
    ? {
        measure: "revenue",
        scope: "general_fund",
        basisKey: BASIS.revenue,
        basis: REVENUE_BASIS,
        value: rowFigure(ctx, {
          doc: revId(b.year),
          page: b.revenueDetail.page,
          pageLabel: `Revenue Estimates and Analysis chapter, printed page ${b.revenueDetail.folio}`,
          table: `Budgeted revenue estimate (${b.revenueDetail.title})`,
          row: "GRAND TOTAL",
          match: /^GRAND TOTAL$/,
          column: b.column,
          columns: 4,
          index: 3,
        }),
      }
    : totalOf(revenue, REVENUE_BASIS);
  const notes = [
    MILLIONS_NOTE(b),
    "The general fund is the City's whole operating budget (the book: the City's entire budget is funded through the general fund). External (grant) funds, about half a billion dollars a year, and the capital budget are budgeted outside it and are not recorded here.",
  ];
  if (b.revenueDetail)
    notes.push(
      `The revenue total is the Revenue Detail table's grand total in whole dollars (Revenue Estimates and Analysis chapter, printed page ${b.revenueDetail.folio}); the Budget Summary's revenue lines, in millions, add up to it within their rounding.`,
    );
  if (b.departmentsOmitted) notes.push(b.departmentsOmitted);
  if (b.year === 2023)
    notes.push(
      'In this book\'s FY23 Budget column "Interest On Investments" prints 51.1 and "Payments in Lieu of Taxes" 3.0; the FY 2024 book restates the FY 2023 budget as 3.0 and 51.1, so the two figures appear to be transposed here. They are recorded as this book prints them; their sum is unaffected. The revenue total is the Budget Summary\'s, because the Revenue Detail table\'s last page heads the budget-year column "FY22 Budget".',
    );
  if (b.year === 2023)
    notes.push(
      'The Operating Budget chapter read is the file the Budget Office posts for the FY 2023 adopted budget, "2-Volume 1 - Operating Budget REVISED 2.14.23".',
    );
  return {
    id: `fy${b.year}-adopted`,
    fiscalYear: b.year,
    stage: "adopted",
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: `${adoptedTitle(b.year)}: ${b.column}`,
    totals: [
      totalOf(spending, OPERATING_BASIS),
      ...(departments ? [totalOf(departments, DEPARTMENTAL_BASIS)] : []),
      revenueTotal,
    ],
    tables: [spending, ...(departments ? [departments] : []), revenue],
    notes,
  };
}

// ---- proposed: the overview deck of the Mayor's recommended budget ----

interface Deck {
  year: 2026 | 2027;
  column: string;
  revenue: { slide: number; start: RegExp; end: RegExp; title: string; continuesAbove?: RegExp };
  appropriations: { slide: number; start: RegExp; title: string };
  fixed: { slide: number; start: RegExp; title: string };
}

const DECKS: Deck[] = [
  {
    year: 2027,
    column: "FY27 ($M)",
    revenue: {
      slide: 9,
      start: /^\s*\(\$M\)\s+\(\$M\)/,
      end: /^Total$/,
      title: "FY27 General Fund Revenue - $4.9B Total",
    },
    appropriations: {
      slide: 16,
      start: /^\s*Appropriation Categories\s+FY26 \(\$M\)/,
      title: "Appropriations",
    },
    fixed: { slide: 17, start: /^\s*\(\$M\)\s*$/, title: "Fixed Costs" },
  },
  {
    year: 2026,
    column: "FY26 ($M)",
    revenue: {
      slide: 8,
      start: /^\s*\(\$M\)\s+\(\$M\)/,
      end: /^Revenue Total$/,
      title: "FY26 General Fund Revenue - $4.8B Total",
      continuesAbove: /^interest on City funds\)$/,
    },
    appropriations: { slide: 15, start: /^\s*\(\$M\)\s+\(\$M\)/, title: "Appropriations" },
    fixed: { slide: 16, start: /^\s*\(\$M\)\s+\(\$M\)/, title: "Fixed Costs" },
  },
];

function proposedSnapshot(ctx: PlaceContext, d: Deck): BudgetSnapshot {
  const doc = deckId(d.year);
  const base = {
    doc,
    columnLabel: d.column,
    scale: 1_000_000,
    precision: 1_000_000,
    scope: "general_fund",
    measure: "spending",
    dimension: "category",
  } as const;
  const appropriations = summaryTable(ctx, {
    ...base,
    id: "spending-general-fund-appropriations",
    page: d.appropriations.slide,
    pageLabel: `slide ${d.appropriations.slide}`,
    basisKey: BASIS.appropriations,
    title: d.appropriations.title,
    start: d.appropriations.start,
    end: /^Appropriations Total$/,
    columns: 4,
    column: 1,
  });
  const fixed = summaryTable(ctx, {
    ...base,
    id: "spending-general-fund-fixed-costs",
    page: d.fixed.slide,
    pageLabel: `slide ${d.fixed.slide}`,
    basisKey: BASIS.fixedCosts,
    title: d.fixed.title,
    start: d.fixed.start,
    end: /^Fixed Costs Total$/,
    columns: 4,
    column: 1,
  });
  const revenue = summaryTable(ctx, {
    ...base,
    id: "revenue-general-fund-by-type",
    measure: "revenue",
    dimension: "source",
    page: d.revenue.slide,
    pageLabel: `slide ${d.revenue.slide}`,
    basisKey: BASIS.revenue,
    title: `Budgeted revenue estimate (${d.revenue.title})`,
    start: d.revenue.start,
    end: d.revenue.end,
    columns: 5,
    column: 1,
    ...(d.revenue.continuesAbove ? { continuesAbove: d.revenue.continuesAbove } : {}),
  });
  const operating: BudgetTotal = {
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS.operating,
    basis: OPERATING_BASIS,
    value: {
      amount: appropriations.total.amount + fixed.total.amount,
      receipt: {
        doc,
        page: d.appropriations.slide,
        pageLabel: `slides ${d.appropriations.slide} and ${d.fixed.slide}`,
        table: `${d.appropriations.title}; ${d.fixed.title}`,
        row: "Appropriations Total + Fixed Costs Total",
        column: d.column,
        derived: {
          method:
            'proposed operating budget = the recommended budget\'s Appropriations Total plus its Fixed Costs Total, both printed in the deck (the deck prints the sum only as a rounded title, "$4.9B")',
          inputs: [appropriations.total.receipt, fixed.total.receipt],
        },
      },
    },
  };
  return {
    id: `fy${d.year}-proposed`,
    fiscalYear: d.year,
    stage: "proposed",
    stageLabel: "Mayor's Recommended Budget",
    role: "budget_year",
    columnLabel: `Overview: FY${String(d.year).slice(2)} Recommended Annual Operating Budget: ${d.column}`,
    totals: [
      operating,
      totalOf(appropriations, APPROPRIATIONS_BASIS),
      totalOf(fixed, FIXED_BASIS),
      totalOf(revenue, REVENUE_BASIS),
    ],
    tables: [appropriations, fixed, revenue],
    notes: [
      "Read from the Office of Budget Management's overview deck of the Mayor's recommended budget, presented to the City Council's Committee on Ways and Means; the recommended budget book itself is no longer posted. The deck prints whole millions of dollars.",
      'The deck groups the budget differently from the adopted book\'s Budget Summary: "City Departments" and "Other Central Funds" together are the book\'s "City Appropriations".',
    ],
  };
}

// ---- events ----

function eventsFor(ctx: PlaceContext, year: Year): BudgetEvent[] {
  const exec = (page: number, folio: number) => ({
    doc: execId(year),
    page,
    pageLabel: `Executive Summary chapter, printed page ${folio}`,
    table: "New City Council Budget Approval Powers",
    row: null,
    column: null,
  });
  const ev = (e: Parameters<typeof quotedBookEvent>[1]) => quotedBookEvent(ctx, e);
  switch (year) {
    case 2027:
      return [
        ev({
          kind: "proposed_filed",
          date: "2026-04-08",
          label: "Mayor files the FY 2027 recommended budget with the City Council",
          status: "held",
          receipt: { ...exec(4, 13), quote: "April 8th, 2026 –The Mayor submitted the" },
        }),
        ev({
          kind: "floor_vote",
          date: "2026-06-10",
          label:
            "City Council passes an amended operating budget (the Mayor returned it with further revisions on June 17)",
          status: "held",
          receipt: {
            ...exec(4, 13),
            quote: "June 10th, 2026 -The City Council passed an amended",
          },
        }),
        ev({
          kind: "adopted",
          date: "2026-06",
          label:
            "FY 2027 budget adopted (no Council override votes on the Mayor's June 17 revisions)",
          status: "held",
          receipt: {
            ...exec(4, 13),
            quote: "With no council override votes taken, the FY27 Adopted",
          },
        }),
        ev({
          kind: "fiscal_year_start",
          date: "2026-07-01",
          label: "FY 2027 begins",
          status: "held",
          receipt: { ...exec(4, 13), quote: "July 1, 2026- The FY27 annual operating budget" },
        }),
      ];
    case 2026:
      return [
        ev({
          kind: "proposed_filed",
          date: "2025-04-10",
          label: "Mayor files the FY 2026 recommended budget (City news release of April 10, 2025)",
          status: "held",
          receipt: {
            doc: NEWS_2026,
            page: null,
            pageLabel: "news release, April 10, 2025",
            table: "news release",
            row: null,
            column: null,
            quote: "Mayor Michelle Wu today filed her Fiscal Year 2026 annual operating budget",
          },
        }),
        ev({
          kind: "floor_vote",
          date: "2025-06-04",
          label: "City Council acts on the budget, with amendments totaling $7.9 million",
          status: "held",
          receipt: {
            ...exec(3, 10),
            quote: "June 4, 2025 - The City Council took action on the annual operating budget.",
          },
        }),
        ev({
          kind: "adopted",
          date: "2025-06-10",
          label: "Mayor approves the Council's budget rather than returning it with amendments",
          status: "held",
          receipt: {
            ...exec(3, 10),
            quote:
              "June 10, 2025 - Within the seven-day statutory requirement, the Mayor opted to approve",
          },
        }),
        ev({
          kind: "fiscal_year_start",
          date: "2025-07-01",
          label: "FY 2026 begins",
          status: "held",
          receipt: {
            ...exec(4, 11),
            table: "New City Council Budget Approval Powers",
            quote: "July 1, 2025 - the FY26 annual operating budget is in place",
          },
        }),
      ];
    case 2025:
      return [
        ev({
          kind: "proposed_filed",
          date: "2024-04-10",
          label: "Mayor submits the FY 2025 operating budget",
          status: "held",
          receipt: { ...exec(2, 14), quote: "weeks following the April 10, 2024." },
        }),
        ev({
          kind: "floor_vote",
          date: "2024-06-05",
          label: "City Council adopts the FY 2025 budget with amendments",
          status: "held",
          receipt: { ...exec(2, 14), quote: "June 5, 2024 - the City Council adopted" },
        }),
        ev({
          kind: "adopted",
          date: "2024-06-26",
          label:
            "City Council override votes on the Mayor's June 12 amendments; budget final ($3.8 million in changes within the Mayor's total)",
          status: "held",
          receipt: { ...exec(2, 14), quote: "June 26, 2024 the City Council" },
        }),
        ev({
          kind: "fiscal_year_start",
          date: "2024-07-01",
          label: "FY 2025 begins",
          status: "held",
          receipt: { ...exec(2, 14), quote: "July 1, 2024 - the FY25 annual" },
        }),
      ];
    case 2024:
      return [
        ev({
          kind: "proposed_filed",
          date: "2023-04-12",
          label: "Mayor submits the FY 2024 operating budget",
          status: "held",
          receipt: { ...exec(3, 13), quote: "weeks following the April 12, 2023 FY24" },
        }),
        ev({
          kind: "floor_vote",
          date: "2023-06-14",
          label: "City Council approves an amended FY 2024 budget",
          status: "held",
          receipt: { ...exec(3, 13), quote: "June 14, 2023 - the City Council" },
        }),
        ev({
          kind: "adopted",
          date: "2023-06-28",
          label:
            "City Council override votes on the Mayor's June 16 amendments (one passed); budget final",
          status: "held",
          receipt: { ...exec(3, 13), quote: "June 28, 2023 – the City Council took a" },
        }),
        ev({
          kind: "fiscal_year_start",
          date: "2023-07-01",
          label: "FY 2024 begins",
          status: "held",
          receipt: { ...exec(3, 13), quote: "July 1, 2023 - the FY24 operating" },
        }),
      ];
    case 2023:
      return [
        ev({
          kind: "proposed_filed",
          date: "2022-04",
          label: "Mayor submits the FY 2023 recommended budget",
          status: "held",
          receipt: {
            ...exec(4, 16),
            table: "The FY23 Budget",
            quote: "increased $6.8 million from the April 2022",
          },
        }),
        ev({
          kind: "adopted",
          date: "2022-06",
          label: "FY 2023 budget adopted",
          status: "held",
          receipt: {
            ...exec(4, 16),
            table: "The FY23 Budget",
            quote: "submission to the final adoption in June 2022.",
          },
        }),
      ];
    case 2022:
      return [];
  }
}

// ---- Census, for scale ----

/** Census's latest year for Boston (data/places/2507000.json). */
const CENSUS_YEAR = 2024;

/**
 * A scale note, not a cross-check record (the shared cross-check takes an all-funds total, which
 * Boston's books do not print): the adopted general fund operating budget against Census general
 * expenditure for the same year, both read from their files.
 */
function censusScaleNote(adopted: BudgetSnapshot): string {
  const path = fileURLToPath(new URL("../../../data/places/2507000.json", import.meta.url));
  const place = validatePlaceFile(parseJsonText(readFileSync(path, "utf8"), path), path);
  const total = place.records.find(
    (r) => r.fiscalYear === CENSUS_YEAR && r.basis === "census_general",
  )?.spending.total;
  const census = total?.kind === "value" ? total.amount : undefined;
  const budget = adopted.totals.find((t) => t.basisKey === BASIS.operating)?.value.amount;
  if (census === undefined || budget === undefined)
    throw new Error("Census scale note: missing figure");
  const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
  return `For scale only (not a Census cross-check record): the FY ${CENSUS_YEAR} adopted general fund operating budget, ${usd(budget)}, against Census general expenditure for FY ${CENSUS_YEAR}, ${usd(census)}, a ratio of ${(Math.round((budget / census) * 1000) / 1000).toFixed(3)}. Census also counts spending from external (grant) funds and capital funds, which Boston budgets outside the general fund, and counts what was spent rather than what was budgeted.`;
}

// ---- cycles ----

function cycle(ctx: PlaceContext, year: Year): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const deck = DECKS.find((d) => d.year === year);
  if (deck) snapshots.push(proposedSnapshot(ctx, deck));
  snapshots.push(adoptedSnapshot(ctx, ADOPTED[year]));
  const notes = [
    "Boston's budget is the general fund operating budget. The adopted figures are the Budget Summary's categories (the whole operating budget) and the department table (departmental appropriations, a narrower basis); positions and an all-funds total are not recorded (see the place file).",
  ];
  if (!deck)
    notes.push(
      "No proposed snapshot: the Mayor's recommended budget for this year is no longer posted in a readable form (see the place file).",
    );
  if (year === CENSUS_YEAR) notes.push(censusScaleNote(itemAt(snapshots, -1)));
  if (year === 2022)
    notes.push(
      "No dated events: the FY 2022 book's Executive Summary does not give the filing and adoption dates.",
    );
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (July 1, ${year - 1} to June 30, ${year})`,
    cadence: "annual",
    events: eventsFor(ctx, year),
    snapshots,
    notes,
  };
}

const YEARS: Year[] = [2027, 2026, 2025, 2024, 2023, 2022];

export const BOSTON: PlaceBudgetSpec = {
  placeId: "2507000",
  placeName: "Boston",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for Boston is FY 2024, but Boston's books print no all-funds total to compare: the budget is the general fund operating budget, and the book's only all-funds table (Table 7, All Funds Budgets) adds departmental external funds and capital to departmental appropriations while leaving out the general fund's fixed costs and central appropriations, so it is smaller than the general fund. The cross-check takes an all-funds total only; the FY 2024 cycle's notes give the general fund's ratio to Census general expenditure for scale, and docs/budgets-requests.md asks whether such places should get a general-fund comparison.",
  },
};
