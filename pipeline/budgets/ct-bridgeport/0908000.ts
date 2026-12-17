// City of Bridgeport, Connecticut (0908000). The fiscal year runs July 1 to June 30 and is named
// for the year it ends: FY 2026-2027 (fiscal 2027) is July 1, 2026 to June 30, 2027. Under the
// City Charter (Chapter 8, Section 5(c)) the Mayor presents a proposed General Fund budget to the
// City Council by the fourth Monday in March (early April in earlier years); the Council's Budget
// and Appropriations Committee holds department meetings and public hearings, votes its changes
// and reports the budget to the Council, which adopts it in May.
//
// Source: the Office of Policy and Management's budget books on bridgeportct.gov ("General Fund
// and Capital Budget Documents"), the Mayor's Proposed and the Adopted Annual Operating Budget for
// FY 2022 to FY 2027, and the Budget and Appropriations Committee's minutes of its special budget
// meetings and hearings (FY 2024 to FY 2027). Downloaded with ./prefetch.ts; www.bridgeportct.gov's
// robots.txt allows /sites/default/files/ and sets no Crawl-delay.
//
// Scope: the books are the General Fund budget, and "of these funds, only the General Fund is
// subject to appropriation" (Fund Structure page). Special revenue (grant) funds, including the
// Board of Education's grants, the WPCA enterprise fund, capital projects, the debt service fund
// and the internal service fund are not appropriated in them and no all-funds total is printed, so
// every figure here is General Fund (`general_fund`) and there is no Census comparison.
//
// Stage comes from the edition: the Mayor's Proposed book is the proposal, the Adopted book the
// adoption. Only the budget year's column is read: "FY27 MAYOR PROPOSED BUDGET" in the proposed
// book, "FY27 COUNCIL ADOPTED BUDGET" in the adopted one. The adopted book also prints the Mayor's
// proposed column; it is never read as a figure, only used to confirm that the proposed book's
// total is the one the Council started from.
//
// Tables (each book's Budget Summary): appropriations by agency category (function codes 01-10)
// and by appropriation type (character codes 01-06), whose totals must agree; budgeted revenue
// estimates by category; FTE by division (the personnel summary). In the adopted books for FY 2022
// to FY 2025 the personnel summary lists every department with nested division subtotals, so only
// its printed total is recorded (lines would count positions twice). The FY 2027 proposed book
// prints no personnel summary.
//
// Dates: the adopted book's Acknowledgments (adoption, start of the fiscal year); the budget
// timetable (the Charter deadline for the Mayor's proposal, recorded as scheduled: no book or
// minutes give the day it was presented); the Committee's minutes (public hearings on the
// operating and Board of Education budgets, and the Committee's vote reporting the budget to the
// Council). Hearings on the Capital Plan alone are not recorded. Minutes for FY 2022 and FY 2023
// are not on the Committee's pages.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { bookTable, pageLabelOf, totalFigure, type BookTableSpec, type RowSpec } from "./books.ts";
import { DOCUMENTS } from "./documents.ts";

type Stage = BudgetSnapshot["stage"];

/** Where one table is printed and which column holds the budget year. */
interface TableAt {
  page: number;
  rows: RowSpec;
  column: number;
  columnLabel: string;
  headerLines: number;
  /** The table's title as printed (revenue tables differ by book). */
  title?: string;
}

interface Book {
  id: string;
  fiscalYear: number;
  stage: Stage;
  stageLabel: string;
  agency: TableAt;
  appropriation: TableAt;
  revenue: TableAt;
  /** FTE by division with lines, or only the printed total (`totalOnly`). */
  positions?: TableAt & { totalOnly?: boolean };
  /** Adopted books: the Mayor's proposed column of the agency table, to confirm the proposal's total. */
  proposedColumn?: number;
}

const TOTAL = /^TOTALS?$/;
const PERCENT_ROWS = /^% OF TOTAL EMPLOYEES/;

/** Function codes 01-10 of the agency table. */
const AGENCY_NAMES: Readonly<Record<string, string>> = {
  Oped: "OPED (Planning and Economic Development)",
  "Other Boe": "Other BOE",
  "Debt / Other Uses": "Debt/Other Uses",
  "Health and Social Service": "Health and Social Services",
};

/** Character codes 01-06 of the appropriation table. */
const APPROPRIATION_NAMES: Readonly<Record<string, string>> = {
  "Other Personnel Serv": "Other Personnel Services",
};

/**
 * Revenue categories. The books print the categories in code order (11 Licenses/Permits to 23
 * Shared Revenue, then 81, 89, 92, 95 and 97), spelled differently from book to book; books before
 * FY 2026 print no codes, and some print two rows under one name. The second such row is the later
 * code: confirmed against the FY 2026 and FY 2027 books, which print the codes and the same
 * prior-year figures (for example 95 RENTS/LEASES, FY 2023 actuals $33,566; 89 INTERGOVERNMENTAL
 * RE, FY 2024 budget $2,711,680; 92, FY 2025 budget $20,659,279). Each category gets one name
 * across the years: the codes 89, 92, 95 and 97 repeat the names of 15, 18, 21 and 23 and are
 * named with their code. A plural "Payments in Lieu of Taxes" is code 92 in every book, a singular
 * "Intergovernmental Revenue" code 89; the singular "Payment in Lieu of Taxes" is code 18 where it
 * is the first such row and code 92 where it is the second (or printed with 92).
 */
const C89 = "Intergovernmental Revenue (category 89)";
const C92 = "Payments in Lieu of Taxes (category 92)";
const C95 = "Rents/Leases (category 95)";
const C97 = "Shared Revenues (category 97)";
const REVENUE_CODE_NAMES: Readonly<Record<string, string>> = {
  "18": "Payment in Lieu of Taxes",
  "89": C89,
  "92": C92,
  "95": C95,
  "97": C97,
};
const REVENUE_NAMES: Readonly<Record<string, string>> = {
  "Licenses /Permits": "Licenses/Permits",
  "Charges for Services": "Charge for Services",
  "Fines and Penalties": "Fines/Penalties",
  "Intergovernmental Revenues": "Intergovernmental",
  "Non Business License": "Non-Business Licenses and Permits",
  "Non Business Licenses": "Non-Business Licenses and Permits",
  "Pymnt in Lieu of Tax": "Payment in Lieu of Taxes",
  "Pymnt in Lieu of Taxes": "Payment in Lieu of Taxes",
  "Property Taxes": "Property Tax",
  Reimbursesments: "Reimbursements",
  "Rents and Leases": "Rents/Leases",
  "Sale of Properties": "Sale of Property",
  "Sale of City Properties": "Sale of Property",
  "Sale of City Owned Property": "Sale of Property",
  "Shared Revenues": "Shared Revenue",
  "Business Licenses/Pe": "Business Licenses/Permits",
  "Fees, Fines, Forfeit": "Fees, Fines, Forfeitures",
  "Intergovernmental Re": C89,
  "Intergovernmental Revenue": C89,
  "Payments in Lieu Of": C92,
  "Payments in Lieu of": C92,
  "Payments in Lieu of Taxes": C92,
};
const REVENUE_REPEATS: Readonly<Record<string, string>> = {
  Intergovernmental: C89,
  "Intergovernmental Revenues": C89,
  "Payment in Lieu of Taxes": C92,
  "Rents/Leases": C95,
  "Rents and Leases": C95,
  "Shared Revenues": C97,
};

/** The personnel summary's divisions, named as the FY 2022 to FY 2026 summaries print them. */
const DIVISION_NAMES: Readonly<Record<string, string>> = {
  "General Government and Finance Divisions": "General Government",
  "Public Safety Divisions": "Public Safety",
  "Public Facilities - All Divisions": "Public Facilities",
  "Planning and Economic Development Div.": "Planning and Development",
  "Health and Social Services Divisions": "Health and Social Services",
  "Bridgeport Public Library": "Libraries",
  "Total: Public Facilities": "Public Facilities",
  "Total: HEALTH and SOCIAL SERVICES": "Health and Social Services",
};

// ---- the books -------------------------------------------------------------------------------

/** FY 2026 and FY 2027 books: upper-case headers, codes printed on every row. */
const coded = (
  page: { agency: number; appropriation: number; revenue: number },
  columnLabel: string,
): Pick<Book, "agency" | "appropriation" | "revenue"> => ({
  agency: {
    page: page.agency,
    rows: {
      start: /^\s*FUNC DESCRIPTION\s+ACTUALS/,
      end: /^(Total Expenditures|TOTALS)$/,
      columns: 6,
    },
    column: 4,
    columnLabel,
    headerLines: 3,
  },
  appropriation: {
    page: page.appropriation,
    rows: {
      start: /^\s*CODE APPROPRIATION\s+ACTUALS/,
      end: /^(Total Expenditures|TOTALS)$/,
      columns: 6,
    },
    column: 4,
    columnLabel,
    headerLines: 3,
  },
  revenue: {
    page: page.revenue,
    rows: {
      start: /^\s*CODE DESCRIPTION\s+ACTUALS/,
      end: /^(Total Revenue|TOTAL REVENUE)$/,
      columns: 6,
      wrapAfter: /^PERMITS$/,
    },
    column: 4,
    columnLabel,
    headerLines: 3,
    title: "Revenue Summary by Category Type",
  },
});

/** The personnel summary of proposed books FY 2022 to FY 2026: divisions, percent rows between. */
const divisions = (page: number, columns: number, columnLabel: string): TableAt => ({
  page,
  rows: {
    start: /^DEPARTMENTS\s+Total/,
    end: /^TOTAL: ALL CITY EMPLOYEES$/,
    columns,
    skip: new RegExp(`${PERCENT_ROWS.source}|^0\\.0$`),
  },
  column: columns - 2,
  columnLabel,
  headerLines: 1,
});

/** The adopted books' detailed personnel summary FY 2022 to FY 2025: only its total is read. */
const detailTotal = (page: number, columnLabel: string): TableAt & { totalOnly: true } => ({
  page,
  rows: {
    start: /^DEPARTMENTS\s+Total/,
    end: /^TOTAL: ALL CITY EMPLOYEES$/,
    columns: 8,
    skip: /^0\.0$/,
  },
  column: 6,
  columnLabel,
  headerLines: 1,
  totalOnly: true,
});

const BOOKS: Book[] = [
  {
    id: "fy2027-proposed",
    fiscalYear: 2027,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    ...coded({ agency: 17, appropriation: 18, revenue: 21 }, "FY27 MAYOR PROPOSED BUDGET"),
  },
  {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating Budget",
    ...coded({ agency: 31, appropriation: 32, revenue: 35 }, "FY27 COUNCIL ADOPTED BUDGET"),
    positions: {
      page: 38,
      rows: { start: /^\s*ALL DIVISIONS\s+FY21/, end: /^TOTAL EMPLOYEES$/, columns: 8 },
      column: 6,
      columnLabel: "FY27",
      headerLines: 0,
    },
    proposedColumn: 3,
  },
  {
    id: "fy2026-proposed",
    fiscalYear: 2026,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    agency: {
      page: 13,
      rows: { start: /^Function\s+Function Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2026 Mayor's Proposed Budget",
      headerLines: 2,
    },
    appropriation: {
      page: 13,
      rows: { start: /^Char Code Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2026 Mayor's Proposed Budget",
      headerLines: 2,
    },
    revenue: {
      page: 15,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2026 Mayor Proposed Budget",
      headerLines: 2,
      title: "Revenue Summary by Agency Type",
    },
    positions: divisions(16, 8, "FY25-26 Total"),
  },
  {
    id: "fy2026-adopted",
    fiscalYear: 2026,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating Budget",
    ...coded({ agency: 33, appropriation: 34, revenue: 36 }, "FY26 COUNCIL ADOPTED BUDGET"),
    positions: {
      page: 39,
      rows: { start: /^\s*ALL DIVISIONS\s+FY20/, end: /^TOTAL EMPLOYEES$/, columns: 8 },
      column: 6,
      columnLabel: "FY26",
      headerLines: 0,
    },
    proposedColumn: 3,
  },
  {
    id: "fy2025-proposed",
    fiscalYear: 2025,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    agency: {
      page: 13,
      rows: {
        start: /^\s*Actuals\s+Actuals\s+Budget\s+Budget\s+Budget\s+Mod\. Budget/,
        end: TOTAL,
        columns: 6,
      },
      column: 4,
      columnLabel: "FY 2025 Mayor Proposed Budget",
      headerLines: 2,
    },
    appropriation: {
      page: 13,
      rows: { start: /^Code\s+Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2025 Mayor Proposed Budget",
      headerLines: 2,
    },
    revenue: {
      page: 15,
      rows: { start: /^\s*Budget\s+Budget\s+Budget\s+Mod\. Budget/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2025 Mayor Proposed Budget",
      headerLines: 4,
      title: "Revenue Summary by Agency Type",
    },
    positions: divisions(16, 8, "FY24-25 Total"),
  },
  {
    id: "fy2025-adopted",
    fiscalYear: 2025,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating Budget",
    // Page 41 prints the same table in a text object pdfplumber cannot read (its characters are not upright);
    // the Three Year Comparative in the appendix is read instead.
    agency: {
      page: 592,
      rows: { start: /^\s*Function\s+Description\s+Actuals/, end: TOTAL, columns: 7 },
      column: 4,
      columnLabel: "FY25 Council Adopted Budget",
      headerLines: 3,
    },
    appropriation: {
      page: 41,
      rows: { start: /^Char Code Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2025 Council Adopted Budget",
      headerLines: 2,
    },
    // The Revenue Summary by Agency Type (page 43) prints the same figures in a text object
    // pdfplumber cannot read; Sources of Funds is read instead.
    revenue: {
      page: 49,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY25 Council Adopted Budget",
      headerLines: 2,
      title: "Sources of Funds",
    },
    positions: detailTotal(45, "FY 24-25 Total"),
    proposedColumn: 3,
  },
  {
    id: "fy2024-proposed",
    fiscalYear: 2024,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    agency: {
      page: 13,
      rows: { start: /^\s*Budget\s+Budget\s+Proposed\s+FY23 Budget/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY2024 Mayor Proposed",
      headerLines: 6,
    },
    appropriation: {
      page: 13,
      rows: { start: /^Code\s+Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY2024 Mayor Proposed",
      headerLines: 2,
    },
    revenue: {
      page: 15,
      rows: { start: /^\s*Type\s+Actuals\s+Actuals/, end: TOTAL, columns: 7 },
      column: 5,
      columnLabel: "FY2024 Mayor Proposed",
      headerLines: 2,
      title: "Revenue Summary by Agency Type",
    },
    positions: divisions(16, 8, "FY23-24 Total"),
  },
  {
    id: "fy2024-adopted",
    fiscalYear: 2024,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating Budget",
    // Page 41 prints the same table in a text object pdfplumber cannot read (its characters are not upright);
    // the Three Year Comparative in the appendix is read instead.
    agency: {
      page: 572,
      rows: { start: /^\s*Function\s+Description\s+Actuals/, end: TOTAL, columns: 7 },
      column: 4,
      columnLabel: "FY 2024 Adopted Budget",
      headerLines: 2,
    },
    appropriation: {
      page: 41,
      rows: { start: /^\s*Code\s+Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2024 Adopted Budget",
      headerLines: 2,
    },
    revenue: {
      page: 49,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2024 Adopted Budget",
      headerLines: 2,
      title: "Sources of Funds",
    },
    positions: detailTotal(45, "FY23-24 Total"),
    proposedColumn: 3,
  },
  {
    id: "fy2023-proposed",
    fiscalYear: 2023,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    agency: {
      page: 13,
      rows: { start: /^\s*Description\s+Actuals\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Proposed",
      headerLines: 1,
    },
    appropriation: {
      page: 13,
      rows: { start: /^\s*Code Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Mayor Proposed",
      headerLines: 2,
    },
    revenue: {
      page: 15,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Mayor Proposed",
      headerLines: 1,
      title: "Revenue Summary by Agency Type",
    },
    positions: divisions(16, 9, "FY 22-23 Total"),
  },
  {
    id: "fy2023-adopted",
    fiscalYear: 2023,
    stage: "adopted",
    stageLabel: "Adopted General Fund Budget",
    agency: {
      page: 25,
      rows: { start: /^\s*Function\s+Description\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Adopted Budget",
      headerLines: 2,
    },
    appropriation: {
      page: 25,
      rows: { start: /^\s*Code Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Adopted Budget",
      headerLines: 2,
    },
    revenue: {
      page: 33,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2023 Adopted Budget",
      headerLines: 2,
      title: "Sources of Funds",
    },
    positions: detailTotal(29, "FY 22-23 Total"),
    proposedColumn: 3,
  },
  {
    id: "fy2022-proposed",
    fiscalYear: 2022,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Annual Operating Budget",
    agency: {
      page: 13,
      rows: { start: /^\s*Budget\s+Budget\s+2021 Budget\s*$/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY2022 Mayor Proposed Budget",
      headerLines: 2,
    },
    appropriation: {
      page: 13,
      rows: { start: /^Code\s+Char Code Description/, end: /^TOTAL GENERAL FUND$/, columns: 6 },
      column: 4,
      columnLabel: "FY2022 Mayor Proposed Budget",
      headerLines: 3,
    },
    revenue: {
      page: 15,
      rows: { start: /^Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY22 Mayor Proposed",
      headerLines: 1,
      title: "Revenue Summary by Agency Type",
    },
    positions: divisions(16, 8, "FY 21-22 Total"),
  },
  {
    id: "fy2022-adopted",
    fiscalYear: 2022,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating Budget",
    agency: {
      page: 35,
      rows: { start: /^Function Description\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2022 Council Adopted",
      headerLines: 2,
    },
    appropriation: {
      page: 35,
      rows: { start: /^Code Char Code Description/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2022 Council Adopted",
      headerLines: 2,
    },
    revenue: {
      page: 43,
      rows: { start: /^Rev Cat\/Type\s+Actuals/, end: TOTAL, columns: 6 },
      column: 4,
      columnLabel: "FY 2022 Council Adopted",
      headerLines: 2,
      title: "Sources of Funds",
    },
    positions: detailTotal(39, "FY 21-22 Total"),
    proposedColumn: 3,
  },
];

// ---- bases -----------------------------------------------------------------------------------

const SPENDING_BASIS =
  "General Fund appropriations as the budget book prints them: City departments, the Board of Education's General Fund budget, debt service and other financing uses (including transfers to the internal service fund for health and workers' compensation). The General Fund is the only fund the City appropriates; special revenue (grant) funds, including the Board of Education's grants, the WPCA enterprise fund and capital projects are not in it.";
const REVENUE_BASIS =
  "Budgeted revenue estimate of the General Fund by revenue category, as the budget book prints it (property tax, state and federal aid and the other categories); the budget is balanced, so it equals General Fund appropriations. An estimate, not actual collections.";
const POSITIONS_BASIS =
  "Full-time equivalent positions of the City's General Fund departments, as the book's personnel summary counts them; Board of Education staff are not counted.";

// ---- reading ---------------------------------------------------------------------------------

function spec(
  ctx: PlaceContext,
  book: Book,
  at: TableAt,
  meta: Pick<BookTableSpec, "id" | "measure" | "dimension" | "basisKey" | "precision" | "title"> &
    Partial<BookTableSpec>,
): BookTableSpec {
  return {
    scope: "general_fund",
    doc: book.id,
    page: at.page,
    pageLabel: pageLabelOf(ctx, book.id, at.page),
    rows: at.rows,
    column: at.column,
    columnLabel: at.columnLabel,
    headerLines: at.headerLines,
    ...meta,
  };
}

function snapshotOf(ctx: PlaceContext, book: Book): BudgetSnapshot {
  const year = book.fiscalYear;
  const agency = bookTable(
    ctx,
    spec(ctx, book, book.agency, {
      id: "general-fund-by-agency-category",
      measure: "spending",
      dimension: "department",
      basisKey: "general-fund",
      precision: 1,
      title: "By Agency Category (General Fund)",
      codes: true,
      names: AGENCY_NAMES,
    }),
  );
  const appropriation = bookTable(
    ctx,
    spec(ctx, book, book.appropriation, {
      id: "general-fund-by-appropriation-type",
      measure: "spending",
      dimension: "category",
      basisKey: "general-fund",
      precision: 1,
      title: "By Appropriation Type (General Fund)",
      codes: true,
      names: APPROPRIATION_NAMES,
    }),
  );
  const revenue = bookTable(
    ctx,
    spec(ctx, book, book.revenue, {
      id: "general-fund-revenue-by-category",
      measure: "revenue",
      dimension: "source",
      basisKey: "general-fund",
      precision: 1,
      title: `Budgeted revenue estimate (${book.revenue.title})`,
      codes: true,
      names: REVENUE_NAMES,
      repeats: REVENUE_REPEATS,
      codeNames: REVENUE_CODE_NAMES,
    }),
  );
  const tables: BudgetTable[] = [agency, appropriation, revenue];
  const totals: BudgetTotal[] = [totalOf(agency, SPENDING_BASIS), totalOf(revenue, REVENUE_BASIS)];
  const notes: string[] = [];

  if (book.positions) {
    const p = book.positions;
    const positionsSpec = spec(ctx, book, p, {
      id: "positions-by-division",
      measure: "positions",
      dimension: "department",
      basisKey: "city-fte",
      precision: 0.01,
      title: "Personnel Summary: Total Full-Time Equivalents (FTE)",
      names: DIVISION_NAMES,
    });
    if (p.totalOnly) {
      totals.push({
        measure: "positions",
        scope: "general_fund",
        basisKey: "city-fte",
        basis: POSITIONS_BASIS,
        value: totalFigure(ctx, positionsSpec),
      });
      notes.push(
        "FTE: only the personnel summary's printed total (TOTAL: ALL CITY EMPLOYEES) is recorded; the summary lists every department with nested division subtotals, so its rows are not recorded as lines.",
      );
    } else {
      const positions = bookTable(ctx, positionsSpec);
      tables.push(positions);
      totals.push(totalOf(positions, POSITIONS_BASIS));
    }
  } else {
    notes.push("FTE: this book prints no personnel summary, so positions are not recorded.");
  }

  // The two spending tables print one total; the book is balanced.
  if (agency.total.amount !== appropriation.total.amount)
    throw new Error(`${book.id}: agency and appropriation totals differ`);
  if (agency.total.amount !== revenue.total.amount)
    throw new Error(`${book.id}: revenue and appropriation totals differ`);

  return {
    id: book.id,
    fiscalYear: year,
    stage: book.stage,
    stageLabel: book.stageLabel,
    role: "budget_year",
    columnLabel: book.agency.columnLabel,
    totals,
    tables,
    notes,
  };
}

/** The adopted book's Mayor's-proposed column total equals the proposed book's own total. */
function confirmProposal(ctx: PlaceContext, adopted: Book, proposed: BudgetSnapshot): void {
  if (adopted.proposedColumn === undefined) return;
  const table = bookTable(
    ctx,
    spec(
      ctx,
      adopted,
      { ...adopted.agency, column: adopted.proposedColumn, columnLabel: "Proposed" },
      {
        id: "check",
        measure: "spending",
        dimension: "department",
        basisKey: "check",
        precision: 1,
        title: "check",
        codes: true,
        names: AGENCY_NAMES,
      },
    ),
  );
  const total = proposed.totals.find((t) => t.measure === "spending")?.value.amount;
  if (table.total.amount !== total)
    throw new Error(
      `${adopted.id}: its Mayor's proposed column totals ${table.total.amount}, the proposed book ${total}`,
    );
}

// ---- dates -----------------------------------------------------------------------------------

interface EventAt {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  doc: string;
  page: number;
  pageLabel?: string;
  quote: string;
}

const MINUTES_TABLE = "Minutes of the Budget and Appropriations Committee";

const EVENTS: Record<number, EventAt[]> = {
  2027: [
    {
      kind: "proposed_filed",
      date: "2026-03-23",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2027-proposed",
      page: 15,
      quote:
        "March 23, 2026 (no later than) - Per City Charter, the Mayor submits his/her FY2027 Proposed General Fund Budget to the City Council.",
    },
    {
      kind: "hearing",
      date: "2026-04-21",
      label:
        "Budget and Appropriations Committee public hearing on the General Budget and Education",
      status: "held",
      doc: "fy2027-bac-minutes",
      page: 35,
      pageLabel: "PDF page 35 (public hearing of April 21, 2026)",
      quote: "BUDGET AND APPROPRIATIONS PUBLIC HEARING APRIL 21, 2026",
    },
    {
      kind: "committee_report",
      date: "2026-05-09",
      label:
        "Budget and Appropriations Committee approves the budget it reports to the City Council",
      status: "held",
      doc: "fy2027-bac-minutes",
      page: 134,
      pageLabel: "PDF page 134 (special meeting of May 9, 2026, page 13)",
      quote: "MOVED TO APPROVE THE TOTAL BUDGET OF $655,474,549 AS PRESENTED",
    },
    {
      kind: "adopted",
      date: "2026-05-12",
      label: "City Council adopts the FY 2026-2027 General Fund budget",
      status: "held",
      doc: "fy2027-adopted",
      page: 6,
      quote:
        "On May 12, 2026, the Bridgeport City Council adopted the Fiscal Year 2026-2027 General Fund Budget.",
    },
    {
      kind: "fiscal_year_start",
      date: "2026-07-01",
      label: "Fiscal year 2027 begins",
      status: "held",
      doc: "fy2027-adopted",
      page: 6,
      quote: "The adopted budget shall commence on July 1, 2026",
    },
  ],
  2026: [
    {
      kind: "proposed_filed",
      date: "2025-04-01",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2026-adopted",
      page: 31,
      quote:
        "April 1, 2025 (no later than) - Per City Charter, the Mayor submits his/her FY2026 Proposed General Fund Budget to the City Council.",
    },
    {
      kind: "hearing",
      date: "2025-05-01",
      label: "Budget and Appropriations Committee public hearing on the Board of Education budget",
      status: "held",
      doc: "fy2026-bac-minutes",
      page: 61,
      pageLabel: "PDF page 61 (public hearing of May 1, 2025)",
      quote: "BUDGET AND APPROPRIATIONS COMMITTEE PUBLIC HEARING MAY 1, 2025",
    },
    {
      kind: "committee_report",
      date: "2025-05-10",
      label:
        "Budget and Appropriations Committee approves the budget it reports to the City Council",
      status: "held",
      doc: "fy2026-bac-minutes",
      page: 97,
      pageLabel: "PDF page 97 (special meeting of May 10, 2025, page 11)",
      quote: "MOVED TO ACCEPT THE BUDGET APPROPRIATIONS COMMITTEE ADOPTED BUDGET",
    },
    {
      kind: "adopted",
      date: "2025-05",
      label:
        "City Council adopts the FY 2025-2026 General Fund budget (May 2025; the book prints two days)",
      status: "held",
      doc: "fy2026-adopted",
      page: 5,
      quote:
        "On May 19, 2025, the Bridgeport City Council adopted the Fiscal Year 2025-2026 General Fund Budget.",
    },
    {
      kind: "fiscal_year_start",
      date: "2025-07-01",
      label: "Fiscal year 2026 begins",
      status: "held",
      doc: "fy2026-adopted",
      page: 5,
      quote: "The adopted budget shall commence on July 1, 2025",
    },
  ],
  2025: [
    {
      kind: "proposed_filed",
      date: "2024-04-02",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2025-proposed",
      page: 12,
      quote:
        "April 2, 2024 Tuesday Per City Charter, Mayor submits Proposed (no later than) General Fund Budget to the City Council",
    },
    {
      kind: "hearing",
      date: "2024-04-29",
      label: "Budget and Appropriations Committee public hearing (Board of Education)",
      status: "held",
      doc: "fy2025-bac-minutes",
      page: 62,
      pageLabel: "PDF page 62 (public hearing of April 29, 2024)",
      quote: "BUDGET AND APPROPRIATIONS COMMITTEE PUBLIC HEARING APRIL 29, 2024",
    },
    {
      kind: "committee_report",
      date: "2024-05-10",
      label:
        "Budget and Appropriations Committee approves the budget it reports to the City Council",
      status: "held",
      doc: "fy2025-bac-minutes",
      page: 99,
      pageLabel: "PDF page 99 (special meeting of May 10, 2024, page 2)",
      quote: "MOVED TO APPROVE Vote E - Total Budget",
    },
    {
      kind: "adopted",
      date: "2024-05-13",
      label: "City Council adopts the FY 2024-2025 General Fund budget",
      status: "held",
      doc: "fy2025-adopted",
      page: 5,
      quote:
        "On May 13, 2024 the City Council adopted the fiscal year 2024-2025 General Fund budget for the City of Bridgeport.",
    },
    {
      kind: "fiscal_year_start",
      date: "2024-07-01",
      label: "Fiscal year 2025 begins",
      status: "held",
      doc: "fy2025-adopted",
      page: 5,
      quote: "The adopted budget shall commence on July 1, 2024",
    },
  ],
  2024: [
    {
      kind: "proposed_filed",
      date: "2023-04-04",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2024-proposed",
      page: 12,
      quote:
        "April 4, 2023 Tuesday Per City Charter, Mayor submits Proposed (no later than) General Fund Budget to the City Council",
    },
    {
      kind: "hearing",
      date: "2023-04-27",
      label: "Budget and Appropriations Committee public hearing (Board of Education)",
      status: "held",
      doc: "fy2024-bac-minutes",
      page: 83,
      pageLabel: "PDF page 83 (public hearing of April 27, 2023)",
      quote: "BUDGET AND APPROPRIATIONS COMMITTEE PUBLIC HEARING APRIL 27, 2023",
    },
    {
      kind: "hearing",
      date: "2023-05-04",
      label: "Budget and Appropriations Committee public hearing on the operating budget",
      status: "held",
      doc: "fy2024-bac-minutes",
      page: 106,
      pageLabel: "PDF page 106 (public hearing of May 4, 2023)",
      quote: "BUDGET AND APPROPRIATIONS COMMITTEE PUBLIC HEARING MAY 4, 2023",
    },
    {
      kind: "committee_report",
      date: "2023-05-06",
      label:
        "Budget and Appropriations Committee approves the budget it reports to the City Council",
      status: "held",
      doc: "fy2024-bac-minutes",
      page: 119,
      pageLabel: "PDF page 119 (special meeting of May 6, 2023, page 7)",
      quote: "MOVED TO APPROVE THE FY2024 BAC PROPOSED GENERAL FUND BUDGET A-E AS ADOPTED",
    },
    {
      kind: "adopted",
      date: "2023-05-15",
      label: "City Council adopts the FY 2023-2024 General Fund budget",
      status: "held",
      doc: "fy2024-adopted",
      page: 5,
      quote:
        "On May 15, 2023 the City Council adopted the fiscal year 2023-2024 General Fund budget for the City of Bridgeport.",
    },
    {
      kind: "fiscal_year_start",
      date: "2023-07-01",
      label: "Fiscal year 2024 begins",
      status: "held",
      doc: "fy2024-adopted",
      page: 5,
      quote: "The adopted budget shall commence on July 1, 2023",
    },
  ],
  2023: [
    {
      kind: "proposed_filed",
      date: "2022-04-05",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2023-proposed",
      page: 12,
      quote:
        "April 5, 2022 Tuesday Per City Charter, Mayor submits Proposed (no later than) General Fund Budget to the City Council",
    },
    {
      kind: "adopted",
      date: "2022-05-16",
      label: "City Council adopts the FY 2022-2023 General Fund budget",
      status: "held",
      doc: "fy2023-adopted",
      page: 5,
      quote:
        "On May 16, 2022 the City Council adopted the fiscal year 2022-2023 General Fund budget for the City of Bridgeport.",
    },
    {
      kind: "fiscal_year_start",
      date: "2022-07-01",
      label: "Fiscal year 2023 begins",
      status: "held",
      doc: "fy2023-adopted",
      page: 5,
      quote: "The adopted budget shall commence on July 1, 2022",
    },
  ],
  2022: [
    {
      kind: "proposed_filed",
      date: "2021-04-06",
      label: "Charter deadline for the Mayor to submit the proposed budget to the City Council",
      status: "scheduled",
      doc: "fy2022-proposed",
      page: 12,
      quote:
        "April 6, 2021 Tuesday Per City Charter, Mayor submits Proposed (no later than) General Fund Budget to the City Council",
    },
    {
      kind: "adopted",
      date: "2021-05-03",
      label: "City Council adopts the FY 2021-2022 General Fund budget",
      status: "held",
      doc: "fy2022-adopted",
      page: 5,
      quote:
        "On May 03, 2021 the City Council adopted the fiscal year 2021-2022 General Fund budget for the City of Bridgeport.",
    },
    {
      kind: "fiscal_year_start",
      date: "2021-07-01",
      label: "Fiscal year 2022 begins",
      status: "held",
      doc: "fy2022-adopted",
      page: 5,
      quote: "The adopted budget shall commence on July 1, 2021",
    },
  ],
};

function eventsOf(ctx: PlaceContext, year: number): BudgetEvent[] {
  return (EVENTS[year] ?? []).map((e) => {
    const isMinutes = e.doc.endsWith("-bac-minutes");
    return quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: e.pageLabel ?? pageLabelOf(ctx, e.doc, e.page),
        table: isMinutes
          ? MINUTES_TABLE
          : e.kind === "proposed_filed"
            ? "Budget Timetable"
            : "Acknowledgments",
        row: null,
        column: null,
        quote: e.quote,
      },
    });
  });
}

const CYCLE_NOTES: Record<number, string[]> = {
  2026: [
    "Adoption is dated to the month: the adopted book's Acknowledgments say the City Council adopted the budget on May 19, 2025, and its Budget Amendment Resolutions say the Committee's changes were ratified by the City Council vote on May 12, 2025.",
  ],
  2023: [
    "The adopted book prints the same figures in its FY 2023 Mayor Proposed and FY 2023 Adopted columns for every agency category, appropriation type and revenue category; both books are recorded as printed.",
    "The Budget and Appropriations Committee's minutes for this budget are not on the Committee's pages, so no hearing or committee dates are recorded.",
  ],
  2022: [
    "The Budget and Appropriations Committee's minutes for this budget are not on the Committee's pages, so no hearing or committee dates are recorded.",
  ],
};

function cycleOf(ctx: PlaceContext, year: number): CycleDraft {
  const books = BOOKS.filter((b) => b.fiscalYear === year);
  const snapshots = books.map((b) => snapshotOf(ctx, b));
  const adopted = books.find((b) => b.stage === "adopted");
  const proposed = snapshots.find((s) => s.stage === "proposed");
  if (adopted && proposed) confirmProposal(ctx, adopted, proposed);
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (July 1, ${year - 1} to June 30, ${year})`,
    cadence: "annual",
    events: eventsOf(ctx, year),
    snapshots,
    notes: [
      "General Fund only: the City appropriates no other fund, and the books print no all-funds total.",
      ...(CYCLE_NOTES[year] ?? []),
    ],
  };
}

/**
 * The FY 2025 proposed book sets its agency-category and revenue tables in a horizontally scaled
 * text object whose characters pdfplumber reads as not upright, splitting each
 * figure into single digits; `pdftotext -raw` prints every row whole, so those figures are
 * confirmed by the shared exact re-read (lib/alternate-reading.ts).
 */
const SCALED_TEXT =
  "pdfplumber reads this table's characters as not upright (a horizontally scaled text object) and splits every figure into single digits; pdftotext -raw prints each row whole.";
const ALTERNATES: PlaceBudgetSpec["secondReadingAlternates"] = [
  {
    doc: "fy2025-proposed",
    table: "By Agency Category (General Fund)",
    method: "pdftotext-raw",
    reason: SCALED_TEXT,
  },
  {
    doc: "fy2025-proposed",
    table: "Budgeted revenue estimate (Revenue Summary by Agency Type)",
    method: "pdftotext-raw",
    reason: SCALED_TEXT,
  },
];

export const BRIDGEPORT: PlaceBudgetSpec = {
  placeId: "0908000",
  placeName: "Bridgeport",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: ALTERNATES,
  cycles: (ctx) => [2027, 2026, 2025, 2024, 2023, 2022].map((year) => cycleOf(ctx, year)),
  census: {
    comparisons: [],
    unavailable:
      "Bridgeport's budget books adopt the General Fund only: \"of these funds, only the General Fund is subject to appropriation\" (Fund Structure). Special revenue funds (including the Board of Education's grants), the WPCA enterprise fund, capital projects and the internal service fund are not appropriated in them, and no all-funds total is printed, so there is no adopted all-funds budget for fiscal 2024 (Census's latest year) to set against Census general expenditure.",
  },
};
