// City of Dallas, Texas (4819000). The fiscal year runs October 1 to September 30 and is named for
// the year it ends: FY 2026-27 is fiscal 2027. Dallas plans two years at a time (a biennial budget
// of a budget year and a planned year), but under state law the City Council adopts an annual
// budget: the City Manager presents the recommended budget in August, the Council amends it and
// adopts it on first reading in early September and on second reading in mid to late September,
// with the tax rate, before the year begins on October 1. So each cycle is annual; the planned
// second year is not recorded (it is neither proposed nor adopted as that year's budget, and the
// next year's book replaces it).
//
// Adopted: the Annual Operating and Capital Budget book of each year, from the Financial
// Transparency site's Annual-Budget library (dallascityhall.com). Each book prints the same
// summaries this file reads, in the budget year's column ("FY 2026-27 Budget"; the column names
// no stage, so the book's title decides):
// - the Biennial Budget Overview table: the total budget by fund (operating funds, additional
//   resources and capital), with the total operating and the total budget;
// - the total and General Fund budget by foundational pillar or strategic priority (from FY 2023;
//   the FY 2025 book prints no such table, and the FY 2021 and 2022 books none in this form);
// - Expenses by Department, General Fund section, with the General Fund total;
// - Full Time Equivalents and Positions, General Fund section, and the grand total of FTE for the
//   operating funds (printed from FY 2023);
// - General Fund Revenues by source;
// - Projected Changes in Fund Balance, budgeted revenues of each operating fund (the city's
//   all-funds revenue statement).
// The Expenses by Department table prints enterprise and internal service departments as two more
// sections with their own totals but no total across all funds, and the schema records a
// department table only with a total of its own scope, so those sections are not recorded.
//
// Proposed: the City Manager's recommended budget as published in a document still online: the
// briefings to the City Council of August 11, 2020 (FY 2021) and August 10, 2021 (FY 2022) and the
// FY 2024-25 Proposed Budget in Brief (FY 2025), each of which prints the Budget Overview table by
// fund in a "Proposed" column. The recommended budget books of other years are not posted (the
// library keeps only adopted books; its "FY 2025-26 Proposed Budget" folder is empty, the
// Budget-Development-Briefings list links only video recordings of the 2024, 2025 and 2026
// workshops, and the City Council's Legistar site, where briefings are attached, answers the
// workspace with HTTP 403).
//
// Not used: Dallas OpenData's Operating Budget (e2fs-y4nb) and Revenue Budget (rtn4-pmj9)
// datasets. Their only budget column is BUDCURR, "Current Budget", refreshed monthly with the
// year's amendments, for budget years 2026 and 2027 only; it is neither edition (for FY 2026 it
// is the amended budget), so no stage can be read from it.
//
// Dates: the adoption date from each book's title page ("As Approved on September 16, 2026"), and
// the steps of the Budget Process Calendar printed in each adopted book (recommended budget
// presented, the public hearing on the budget after it, adoption on first reading, start of the
// fiscal year). The calendar sets the dates out ahead, so they are recorded as scheduled; only
// adoption is recorded as held. The calendar's hearing notice and earlier spring hearings precede
// the City Manager's recommendation and are not recorded (the timeline runs from the proposal).
//
// Tables are read from the words' positions on the page (./books.ts): the books set long labels
// in narrow cells, wrapped around their figures.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { boxFigure, boxTable, type BoxTableSpec } from "./books.ts";
import { capture, itemAt } from "../../../shared/must.ts";

const PUBLISHER = "City of Dallas, Budget and Management Services";
const TERMS =
  "Public record published by the City of Dallas, Texas on dallascityhall.com; no license stated, reused as a public record with attribution";
const LIBRARY = "https://dallascityhall.com/departments/budget/financialtransparency/AnnualBudget/";

type Stage = BudgetSnapshot["stage"];

// ---- the adopted books ----

interface PageTable {
  page: number;
  /** The lowest line of the column header. */
  start: RegExp;
  end: RegExp;
  /** A later page the table continues on (General Fund departments, FTE). */
  next?: number;
  cellGap?: number;
  /** Subtotal rows inside the table, left out so the lines add up once. */
  skip?: RegExp;
}

interface Book {
  fiscalYear: number;
  /** "2026-27" */
  years: string;
  url: string;
  file: string;
  /** The title page (adoption date). */
  titlePage: number;
  adopted: string;
  /** The column header of the budget year, as printed in the Biennial Budget Overview table. */
  column: string;
  /** The column header of the budget year in the General Fund revenue table. */
  revenueColumn: string;
  overview: PageTable;
  /** The total and General Fund budget by pillar or strategic priority, one page with both. */
  pillar?: {
    page: number;
    dimension: "Foundational Pillar" | "Strategic Priority";
    /** Where a label wraps below its figures at the row spacing (FY 2024). */
    cellGap?: number;
  };
  departments: PageTable;
  fte: PageTable;
  fteGrandTotal?: { page: number; cellGap?: number };
  revenue: PageTable;
  fundBalance: { page: number };
  calendar: [number, number];
  events: { proposal: string; hearing: string; firstReading: string };
}

const OVERVIEW_END = /^(Total Budget|Total Operating & Capital Budget)$/;
const OVERVIEW_SUBTOTALS = /^Total (Operating|Capital) Budget$/;
const GF_TOTAL = /^(General Fund Total|Total General Fund)$/;
/** Section headings printed just above a table's first row, never part of a label. */
const HEADINGS =
  /^(General Fund|GENERAL FUND|Enterprise Funds|ENTERPRISE FUNDS|Internal Service (&|and) Other Funds|INTERNAL SERVICE FUNDS|OTHER REVENUE FUNDS|Management Services?|FTEs Positions)$/;

const BOOKS: Book[] = [
  {
    fiscalYear: 2027,
    years: "2026-27",
    url: `${LIBRARY}0.%20Complete%20FY%202026-27%20Adopted%20Budget.pdf`,
    file: "fy2027-adopted-budget.pdf",
    titlePage: 2,
    adopted: "2026-09-16",
    column: "FY 2026-27 Budget",
    revenueColumn: "FY 2026-27 Budget",
    overview: { page: 14, start: /Budget\s+Amended\s+Budget\s+Planned/, end: OVERVIEW_END },
    pillar: { page: 17, dimension: "Foundational Pillar" },
    departments: { page: 60, start: /Budget\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fte: { page: 62, next: 63, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL },
    fteGrandTotal: { page: 64 },
    revenue: { page: 87, start: /Amended\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 498 },
    calendar: [758, 759],
    events: {
      proposal:
        "August 11 City Council Budget Workshop: City Manager presents recommended FY 2026-27 and FY 2027-28 biennial budget to City Council",
      hearing: "August 25 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 2 City Council discusses amendments to the budget and adopts FY 2026-27 Operating, Capital, and Grants and Trusts budget on first reading",
    },
  },
  {
    fiscalYear: 2026,
    years: "2025-26",
    url: `${LIBRARY}FY%202025-26%20Adopted%20Annual%20Operating%20and%20Capital%20Budget.pdf`,
    file: "fy2026-adopted-budget.pdf",
    titlePage: 2,
    adopted: "2025-09-17",
    column: "FY 2025-26 Budget",
    revenueColumn: "FY 2025-26 Budget",
    overview: { page: 16, start: /Budget\s+Amended\s+Budget\s+Planned/, end: OVERVIEW_END },
    pillar: { page: 18, dimension: "Foundational Pillar" },
    departments: {
      page: 60,
      next: 61,
      start: /Budget\s+Forecast\s+Budget\s+Planned/,
      end: GF_TOTAL,
    },
    fte: { page: 62, next: 63, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL },
    fteGrandTotal: { page: 64 },
    revenue: { page: 80, start: /Amended\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 470 },
    calendar: [744, 745],
    events: {
      proposal:
        "August 12 City Council Budget Workshop: City Manager presents recommended FY 2025-26 and FY 2026-27 biennial budget to City Council",
      hearing: "August 27 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 3 City Council discusses amendments to the budget and adopts FY 2025-26 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
  {
    fiscalYear: 2025,
    years: "2024-25",
    url: `${LIBRARY}Complete%20FY%202024-25%20Adopted%20Annual%20Operating%20and%20Capital%20Budget%20-%20Website%20Disclaimer%209.22.25.pdf`,
    file: "fy2025-adopted-budget.pdf",
    titlePage: 2,
    adopted: "2024-09-18",
    column: "FY 2024-25 Budget",
    revenueColumn: "FY 2024-25 Budget",
    overview: {
      page: 15,
      start: /Budget\s+Amended\s+Budget\s+Planned/,
      end: OVERVIEW_END,
      cellGap: 14,
    },
    // This book sets wrapped labels 13.2 points apart and rows about 14.3.
    departments: {
      page: 66,
      next: 67,
      start: /Budget\s+Forecast\s+Budget\s+Planned/,
      end: GF_TOTAL,
      cellGap: 13.5,
    },
    fte: { page: 69, next: 70, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL, cellGap: 13.5 },
    fteGrandTotal: { page: 71, cellGap: 13.5 },
    revenue: { page: 92, start: /Amended\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 544 },
    calendar: [808, 809],
    events: {
      proposal:
        "August 13 City Council Budget Workshop: City Manager presents recommended FY 2024-25 and FY 2025-26 biennial budget to City Council",
      hearing: "August 28 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 4 City Council discusses amendments to the budget and adopts FY 2024-25 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
  {
    fiscalYear: 2024,
    years: "2023-24",
    url: `${LIBRARY}FY%202023-24%20Adopted%20Annual%20Operating%20and%20Capital%20Budget.pdf`,
    file: "fy2024-adopted-budget.pdf",
    titlePage: 3,
    adopted: "2023-09-20",
    column: "FY 2023-24 Budget",
    revenueColumn: "FY 2023-24 Budget",
    overview: {
      page: 15,
      start: /Budget\s+Amended\s+Budget\s+Planned/,
      end: OVERVIEW_END,
      cellGap: 13.5,
    },
    // "Management" is printed 14.4 points below "Government Performance & Financial" and 14.9
    // above the next row.
    pillar: { page: 17, dimension: "Strategic Priority", cellGap: 14.6 },
    departments: {
      page: 45,
      next: 46,
      start: /Budget\s+Forecast\s+Budget\s+Planned/,
      end: GF_TOTAL,
    },
    fte: { page: 48, next: 49, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL },
    fteGrandTotal: { page: 50 },
    revenue: { page: 71, start: /Amended\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 481 },
    calendar: [711, 712],
    events: {
      proposal:
        "August 8 City Council Budget Workshop: City Manager presents recommended FY 2023-24 and FY 2024-25 biennial budget to City Council",
      hearing: "August 23 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 6 City Council discusses amendments to the budget and adopts FY 2023-24 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
  {
    fiscalYear: 2023,
    years: "2022-23",
    url: `${LIBRARY}FY%2023%20Adopted%20Budget%20-%20paginated.pdf`,
    file: "fy2023-adopted-budget.pdf",
    titlePage: 3,
    adopted: "2022-09-28",
    column: "FY 2022-23 Budget",
    revenueColumn: "FY 2022-23 Budget",
    overview: {
      page: 15,
      start: /Budget\s+Amended\s+Budget\s+Planned/,
      end: OVERVIEW_END,
      cellGap: 13.5,
    },
    pillar: { page: 17, dimension: "Strategic Priority" },
    departments: { page: 59, start: /Budget\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fte: { page: 61, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL },
    fteGrandTotal: { page: 62 },
    revenue: { page: 81, start: /Amended\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 463 },
    calendar: [739, 740],
    events: {
      proposal:
        "August 9 City Council Budget Workshop: City Manager presents recommended FY 2022-23 and FY 2023-24 biennial budget to City Council",
      hearing: "August 24 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 7 City Council discusses amendments to the budget and adopts FY 2022-23 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
  {
    fiscalYear: 2022,
    years: "2021-22",
    url: `${LIBRARY}2122_00_Adopted-Budget.pdf`,
    file: "fy2022-adopted-budget.pdf",
    titlePage: 1,
    adopted: "2021-09-22",
    column: "FY 2021-22 Budget ($)",
    revenueColumn: "FY 2021-22 Budgeted",
    overview: { page: 11, start: /Budget \(\$\)\s+Amended/, end: OVERVIEW_END, cellGap: 13.5 },
    departments: { page: 59, start: /Budget\s+Forecast\s+Budget\s+Planned/, end: GF_TOTAL },
    fte: { page: 61, start: /Budget\s+Budget\s+Planned/, end: GF_TOTAL },
    revenue: { page: 63, start: /Budgeted\s+Forecast\s+Budgeted\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 453 },
    calendar: [755, 756],
    events: {
      proposal:
        "August 10 City Council Budget Workshop: City Manager presents recommended FY 2021-22 and FY 2022-23 biennial budget to City Council",
      hearing: "August 25 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 9 City Council discusses amendments to the budget and adopts FY 2021-22 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
  {
    fiscalYear: 2021,
    years: "2020-21",
    url: `${LIBRARY}2021-00-Adopted-Budget.pdf`,
    file: "fy2021-adopted-budget.pdf",
    titlePage: 1,
    adopted: "2020-09-23",
    column: "FY 2020-21 Budgeted ($)",
    revenueColumn: "FY 2020-21 Budgeted",
    overview: { page: 9, start: /Budgeted \(\$\)\s+Amended/, end: OVERVIEW_END, cellGap: 13.5 },
    // The FY 2020-21 book prints Management Services' subtotal above its offices.
    departments: {
      page: 43,
      start: /Budget\s+Forecast\s+Budget\s+Planned/,
      end: GF_TOTAL,
      skip: /^Management Services$/,
    },
    fte: {
      page: 45,
      start: /Budget\s+Budget\s+Planned/,
      end: GF_TOTAL,
      skip: /^Management Services$/,
    },
    revenue: { page: 47, start: /Budgeted\s+Forecast\s+Budgeted\s+Planned/, end: GF_TOTAL },
    fundBalance: { page: 417 },
    calendar: [583, 584],
    events: {
      proposal:
        "August 11 City Council Budget Workshop: City Manager presents recommended FY 2020-21 and FY 2021-22 biennial budget to City Council",
      hearing: "August 26 Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      firstReading:
        "September 9 City Council discuss amendments to the budget and adopts FY 2020-21 Operating, Capital, and Grants and Trusts Budget on first reading",
    },
  },
];

const bookId = (b: Book) => `adopted-fy${b.fiscalYear}`;
const bookTitle = (b: Book) =>
  `City of Dallas Adopted Annual Operating and Capital Budget, Fiscal Year ${b.years}`;

// ---- the proposed budgets ----

interface Proposal {
  fiscalYear: number;
  id: string;
  title: string;
  url: string;
  file: string;
  page: number;
  start: RegExp;
  /** The budget year's column header as printed. */
  column: string;
  stageLabel: string;
  x?: [number, number];
  lineTolerance?: number;
  pageLabel: string;
}

const PROPOSALS: Proposal[] = [
  {
    fiscalYear: 2025,
    id: "proposed-fy2025-budget-in-brief",
    title: "City of Dallas FY 2024-25 Proposed Budget in Brief",
    url: `${LIBRARY}Budget%20in%20Brief%20FY25%20Proposed.pdf`,
    file: "fy2025-proposed-budget-in-brief.pdf",
    page: 1,
    start: /^Adopted Amended Proposed Planned$/,
    column: "FY2024-25 Proposed",
    stageLabel: "City Manager's Proposed Budget",
    // The table is set beside the message and the list of elected officials.
    x: [495, 980],
    pageLabel: "page 1, Biennial Budget Plan",
  },
  {
    fiscalYear: 2022,
    id: "proposed-fy2022-briefing",
    title:
      "City Manager's Recommended Budget for FY 2021-22 & FY 2022-23, City Council Briefing (August 10, 2021)",
    url: "https://dallascityhall.com/departments/budget/financialtransparency/DCH%20Documents/budget_briefing_081021.pdf",
    file: "fy2022-recommended-budget-briefing.pdf",
    page: 5,
    start: /Expenditure\s+FY21 Adopted/,
    column: "FY22 Proposed",
    stageLabel: "City Manager's Recommended Budget",
    lineTolerance: 4,
    pageLabel: "slide 5, Budget Overview",
  },
  {
    fiscalYear: 2021,
    id: "proposed-fy2021-briefing",
    title:
      "City Manager's Recommended Budget for FY 2020-21 & FY 2021-22, City Council Briefing (August 11, 2020)",
    url: "https://dallascityhall.com/departments/budget/financialtransparency/DCH%20Documents/Recommended-Budget-FY2021-2122_Briefing_081120.pdf",
    file: "fy2021-recommended-budget-briefing.pdf",
    page: 6,
    start: /Expenditure\s+FY20 Adopted/,
    column: "FY21 Proposed",
    stageLabel: "City Manager's Recommended Budget",
    lineTolerance: 4,
    pageLabel: "slide 6, Budget Overview",
  },
];

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map((b) => ({
    id: bookId(b),
    title: bookTitle(b),
    publisher: PUBLISHER,
    url: b.url,
    format: "pdf" as const,
    file: b.file,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  ...PROPOSALS.map((p) => ({
    id: p.id,
    title: p.title,
    publisher: PUBLISHER,
    url: p.url,
    format: "pdf" as const,
    file: p.file,
    coversYear: p.fiscalYear,
    terms: TERMS,
  })),
];

/**
 * Names printed short: the FY 2021-22 book prints "Office of Environmental Quality and" on its
 * Expenses by Department page (the FTE page prints the office's whole name).
 */
const ALIASES: Readonly<Record<string, string>> = {
  "Office of Environmental Quality and": "Office of Environmental Quality and Sustainability",
};

// ---- receipts ----

/** How a reader finds the page: the folio printed at its foot, or else the PDF page. */
function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const folio = lines.at(-1) ?? "";
  return /^\d{1,4}$/.test(folio) ? `printed page ${folio}` : `PDF page ${page}`;
}

const BASIS = {
  total: "total-budget",
  operating: "operating-budget",
  general: "general-fund",
  gfRevenue: "general-fund-revenue",
  fundRevenue: "operating-funds-revenue",
  fte: "fte-operating-funds",
} as const;

const BASIS_TEXT = {
  total: (what: string) =>
    `Total budget in the ${what}: the operating budget (the General Fund, the enterprise funds, debt service and additional resources such as grants, trusts and other restricted funds) plus the capital budget (general purpose and enterprise capital), as the Biennial Budget Overview table adds them. Transfers between funds are counted in both funds; internal service funds are not in this total (their costs are charged to the departments that use them). An appropriation for the year, not spending.`,
  operating: (what: string) =>
    `Total operating budget in the ${what} (the Biennial Budget Overview's subtotal): the General Fund, the enterprise funds, debt service and additional resources, without the capital budget.`,
  general: (what: string) =>
    `General Fund budget in the ${what}, the City's main operating fund (police, fire, parks, libraries and other services paid for by property and sales taxes).`,
  gfRevenue: (what: string) =>
    `Budgeted revenue estimate of the General Fund in the ${what} (General Fund Revenues by source, including operating transfers in). An estimate, not actual collections.`,
  fundRevenue: (what: string) =>
    `Budgeted revenue estimate of the operating funds in the ${what} (Projected Changes in Fund Balance: the General Fund, enterprise, internal service and other revenue funds and debt service, "Total City Funds"). Capital, grant and trust funds are not in it; internal service funds' charges to other funds and transfers between funds are counted again in the funds that receive them. An estimate, not actual collections.`,
  fte: (what: string) =>
    `Full-time equivalent positions funded in the ${what}'s operating funds (regular, overtime and temporary FTE; each FTE is 2,080 hours), not counting positions paid from grants or other additional resources.`,
};

// ---- adopted snapshots ----

function adoptedSnapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const doc = bookId(b);
  const what = `Adopted Budget for FY ${b.years}`;
  const label = (page: number) => pageLabelOf(ctx, doc, page);
  const meta = (
    id: string,
    page: number,
    title: string,
    fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ): TableMeta => ({ id, doc, page, pageLabel: label(page), title, aliases: ALIASES, ...fields });
  const box = (t: PageTable, columns: number, extra: Partial<BoxTableSpec> = {}): BoxTableSpec => ({
    start: t.start,
    end: t.end,
    columns,
    ...(t.cellGap !== undefined ? { cellGap: t.cellGap } : {}),
    ...(t.skip !== undefined ? { skip: t.skip } : {}),
    headings: HEADINGS,
    ...extra,
  });
  const next = (t: PageTable) =>
    t.next !== undefined ? [{ page: t.next, pageLabel: label(t.next) }] : [];
  const money = { measure: "spending", precision: 1 } as const;

  const overview = boxTable(ctx, {
    ...meta("spending-all-funds-by-fund", b.overview.page, "Biennial Budget Overview", {
      ...money,
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.total,
    }),
    box: box(b.overview, 4, { skip: OVERVIEW_SUBTOTALS }),
    column: 2,
    columnLabel: b.column,
  });
  const operating = boxFigure(ctx, {
    doc,
    page: b.overview.page,
    pageLabel: label(b.overview.page),
    table: "Biennial Budget Overview",
    box: box(b.overview, 4),
    row: /^Total Operating Budget$/,
    column: 2,
    columnLabel: b.column,
  });
  const departments = boxTable(ctx, {
    ...meta(
      "spending-general-fund-by-department",
      b.departments.page,
      "Expenses by Department, General Fund",
      { ...money, scope: "general_fund", dimension: "department", basisKey: BASIS.general },
    ),
    box: box(b.departments, 4),
    continuedOn: next(b.departments),
    column: 2,
    columnLabel: `FY ${b.years} Budget`,
  });
  const tables: BudgetTable[] = [overview, departments];
  if (b.pillar) {
    const p = b.pillar;
    const word = p.dimension;
    tables.push(
      boxTable(ctx, {
        ...meta(
          `spending-all-funds-by-${word === "Strategic Priority" ? "strategic-priority" : "pillar"}`,
          p.page,
          `Total Budget by ${word}`,
          { ...money, scope: "all_funds", dimension: "category", basisKey: BASIS.total },
        ),
        box: {
          start: /All Funds\s+All Funds/,
          end: /^Total Budget$/,
          columns: 2,
          ...(p.cellGap !== undefined ? { cellGap: p.cellGap } : {}),
        },
        column: 0,
        columnLabel: `FY ${b.years} Budget All Funds`,
      }),
      boxTable(ctx, {
        ...meta(
          `spending-general-fund-by-${word === "Strategic Priority" ? "strategic-priority" : "pillar"}`,
          p.page,
          `General Fund Budget by ${word}`,
          { ...money, scope: "general_fund", dimension: "category", basisKey: BASIS.general },
        ),
        box: {
          start: /General Fund\s+General Fund/,
          end: /^Total Budget$/,
          columns: 2,
          ...(p.cellGap !== undefined ? { cellGap: p.cellGap } : {}),
        },
        column: 0,
        columnLabel: `FY ${b.years} Budget General Fund`,
      }),
    );
  }
  const gfRevenue = boxTable(ctx, {
    ...meta(
      "revenue-general-fund-by-source",
      b.revenue.page,
      "Budgeted revenue estimate (General Fund Revenues by source)",
      {
        measure: "revenue",
        precision: 1,
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS.gfRevenue,
      },
    ),
    box: box(b.revenue, 4),
    column: 2,
    columnLabel: b.revenueColumn,
  });
  const fundRevenue = boxTable(ctx, {
    ...meta(
      "revenue-operating-funds-by-fund",
      b.fundBalance.page,
      "Budgeted revenue estimate (Projected Changes in Fund Balance, budgeted revenues)",
      {
        measure: "revenue",
        precision: 1,
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.fundRevenue,
      },
    ),
    box: { start: /BALANCE\s+REVENUES/, end: /^TOTAL CITY FUNDS$/, columns: 4, headings: HEADINGS },
    column: 1,
    columnLabel: `FY ${b.years} BUDGETED REVENUES`,
  });
  const fte = boxTable(ctx, {
    ...meta(
      "positions-general-fund-by-department",
      b.fte.page,
      "Full Time Equivalents and Positions, General Fund (FTEs)",
      {
        measure: "positions",
        precision: 0.01,
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.fte,
      },
    ),
    box: box(b.fte, 6),
    continuedOn: next(b.fte),
    column: 1,
    columnLabel: `FTEs FY ${b.years} Budget`,
  });
  tables.push(gfRevenue, fundRevenue, fte);

  const totals: BudgetTotal[] = [
    totalOf(overview, BASIS_TEXT.total(what)),
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS.operating,
      basis: BASIS_TEXT.operating(what),
      value: operating,
    },
    totalOf(departments, BASIS_TEXT.general(what)),
    totalOf(gfRevenue, BASIS_TEXT.gfRevenue(what)),
    totalOf(fundRevenue, BASIS_TEXT.fundRevenue(what)),
    totalOf(fte, BASIS_TEXT.fte(what)),
  ];
  if (b.fteGrandTotal) {
    const page = b.fteGrandTotal.page;
    totals.push({
      measure: "positions",
      scope: "all_funds",
      basisKey: BASIS.fte,
      basis: BASIS_TEXT.fte(what),
      value: boxFigure(ctx, {
        doc,
        page,
        pageLabel: label(page),
        table: "Full Time Equivalents and Positions (FTEs)",
        box: {
          start: /Budget\s+Budget\s+Planned/,
          columns: 6,
          headings: HEADINGS,
          ...(b.fteGrandTotal.cellGap !== undefined ? { cellGap: b.fteGrandTotal.cellGap } : {}),
        },
        row: /^Grand Total$/,
        column: 1,
        columnLabel: `FTEs FY ${b.years} Budget`,
      }),
    });
  }
  const notes = [
    `Read from the City's Annual Operating and Capital Budget for FY ${b.years}, as adopted; every figure is from the budget year's column ("${b.column}" in the Biennial Budget Overview, "FY ${b.years} Budget" or "Budgeted" in the other tables), which names no stage; the book's title says it is the adopted budget.`,
    "The planned second year of Dallas's biennial budget is not recorded: the City Council adopts one year, and the next year's book replaces the plan.",
    "Spending by department is the General Fund's: the book's Expenses by Department table prints enterprise and internal service departments in sections with their own totals and no total across all funds.",
  ];
  if (!b.fteGrandTotal)
    notes.push(
      "The book prints no grand total of FTE across the operating funds, so only the General Fund's FTE are recorded.",
    );
  if (!b.pillar)
    notes.push(
      "The book prints no total budget by pillar or strategic priority in the form read here.",
    );
  if (b.fiscalYear === 2023)
    notes.push(
      "The total budget by strategic priority prints $4,505,107,152, one dollar more than the Biennial Budget Overview's $4,505,107,151 (rounding in the book); the overview's total is the snapshot's.",
    );
  return {
    id: `fy${b.fiscalYear}-adopted`,
    fiscalYear: b.fiscalYear,
    stage: "adopted",
    stageLabel: "Adopted Annual Operating and Capital Budget",
    role: "budget_year",
    columnLabel: `Adopted Budget FY ${b.years}: ${b.column}`,
    totals,
    tables,
    notes,
  };
}

// ---- proposed snapshots ----

function proposedSnapshot(ctx: PlaceContext, p: Proposal): BudgetSnapshot {
  const what = `${p.stageLabel} for FY ${BOOKS.find((b) => b.fiscalYear === p.fiscalYear)?.years ?? p.fiscalYear}`;
  const box: BoxTableSpec = {
    start: p.start,
    end: /^Total Budget$/,
    columns: 4,
    ...(p.x ? { x: p.x } : {}),
    ...(p.lineTolerance !== undefined ? { lineTolerance: p.lineTolerance } : {}),
  };
  const overview = boxTable(ctx, {
    id: "spending-all-funds-by-fund",
    doc: p.id,
    page: p.page,
    pageLabel: p.pageLabel,
    title: "Budget Overview by fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.total,
    precision: 1,
    box: { ...box, skip: OVERVIEW_SUBTOTALS },
    column: 2,
    columnLabel: p.column,
  });
  const figure = (row: RegExp) =>
    boxFigure(ctx, {
      doc: p.id,
      page: p.page,
      pageLabel: p.pageLabel,
      table: "Budget Overview by fund",
      box,
      row,
      column: 2,
      columnLabel: p.column,
    });
  const totals: BudgetTotal[] = [
    totalOf(overview, BASIS_TEXT.total(what)),
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS.operating,
      basis: BASIS_TEXT.operating(what),
      value: figure(/^Total Operating Budget$/),
    },
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS.general,
      basis: BASIS_TEXT.general(what),
      value: figure(/^General Fund$/),
    },
  ];
  return {
    id: `fy${p.fiscalYear}-proposed`,
    fiscalYear: p.fiscalYear,
    stage: "proposed",
    stageLabel: p.stageLabel,
    role: "budget_year",
    columnLabel: p.column,
    totals,
    tables: [overview],
    notes: [
      `Read from the "${p.title}", the only form of the City Manager's recommendation for this year still posted: its Budget Overview table by fund, column "${p.column}". It prints no department, revenue or FTE tables, so only the totals by fund are recorded.`,
    ],
  };
}

// ---- events ----

function bookEvents(ctx: PlaceContext, b: Book): BudgetEvent[] {
  const doc = bookId(b);
  const onCalendar = (quote: string): number => {
    const flat = (s: string) => s.replace(/\s+/g, " ").trim();
    const pages = b.calendar.filter((p) => flat(ctx.pageText(doc, p)).includes(flat(quote)));
    if (pages.length !== 1)
      throw new Error(`${doc}: "${quote.slice(0, 40)}..." is on ${pages.length} calendar pages`);
    return itemAt(pages, 0);
  };
  const calendar = (
    kind: BudgetEvent["kind"],
    date: string,
    eventLabel: string,
    quote: string,
  ): BudgetEvent => {
    const page = onCalendar(quote);
    return quotedEvent(ctx, {
      kind,
      date,
      label: eventLabel,
      status: "scheduled",
      receipt: {
        doc,
        page,
        pageLabel: pageLabelOf(ctx, doc, page),
        table: "Budget Process Calendar",
        row: null,
        column: null,
        quote,
      },
    });
  };
  const y = b.fiscalYear - 1;
  const dateOf = (quote: string) => {
    const m = /^(August|September|October) (\d{1,2}) /.exec(quote);
    if (!m) throw new Error(`no date at the start of "${quote}"`);
    const month = { August: "08", September: "09", October: "10" }[itemAt(m, 1)];
    return `${y}-${month}-${capture(m, 2).padStart(2, "0")}`;
  };
  const adoptedOn = new Date(`${b.adopted}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return [
    calendar(
      "proposed_released",
      dateOf(b.events.proposal),
      `The City Manager presents the recommended FY ${b.years} budget to the City Council at a budget workshop`,
      b.events.proposal,
    ),
    calendar(
      "hearing",
      dateOf(b.events.hearing),
      "Public hearing on the Operating, Capital, and Grants and Trusts Budget",
      b.events.hearing,
    ),
    calendar(
      "floor_vote",
      dateOf(b.events.firstReading),
      `The City Council adopts the FY ${b.years} budget on first reading`,
      b.events.firstReading,
    ),
    quotedEvent(ctx, {
      kind: "adopted",
      date: b.adopted,
      label: `The City Council adopts the FY ${b.years} budget on second reading`,
      status: "held",
      receipt: {
        doc,
        page: b.titlePage,
        pageLabel: "title page",
        table: "Title page",
        row: null,
        column: null,
        quote: `As Approved on ${adoptedOn} by:`,
      },
    }),
    calendar(
      "fiscal_year_start",
      `${y}-10-01`,
      `Fiscal year ${b.years} begins`,
      `October 1 FY ${b.years} begins`,
    ),
  ];
}

// ---- cycles ----

function cycle(ctx: PlaceContext, b: Book): CycleDraft {
  const order: Stage[] = ["proposed", "adopted"];
  const snapshots = [
    ...PROPOSALS.filter((p) => p.fiscalYear === b.fiscalYear).map((p) => proposedSnapshot(ctx, p)),
    adoptedSnapshot(ctx, b),
  ].sort((a, c) => order.indexOf(a.stage) - order.indexOf(c.stage));
  const notes = [
    "Dates other than adoption are from the Budget Process Calendar printed in the adopted book, which sets them out ahead; they are recorded as scheduled. The adoption date is from the book's title page.",
  ];
  if (!PROPOSALS.some((p) => p.fiscalYear === b.fiscalYear))
    notes.push(
      `No proposed snapshot: the City Manager's recommended budget for FY ${b.years} is not posted in a form that prints its figures (the budget library keeps only adopted books, the workshop is linked only as a video, and the City Council's Legistar site answers HTTP 403 to the workspace).`,
    );
  return {
    cycle: `fy${b.fiscalYear}`,
    cycleLabel: `Fiscal year ${b.years} (October 1, ${b.fiscalYear - 1} to September 30, ${b.fiscalYear})`,
    cadence: "annual",
    events: bookEvents(ctx, b),
    snapshots,
    notes,
  };
}

export const DALLAS: PlaceBudgetSpec = {
  placeId: "4819000",
  placeName: "Dallas",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  cycles: (ctx) => BOOKS.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Plan versus spending: the adopted budget is set before the year; Census counts what was spent during it.",
          "Water utility: Dallas Water Utilities' water operations are in the total budget; Census puts water supply with utilities, outside general expenditure (sewerage and storm drainage stay inside).",
          "Debt service: the budget's debt service funds include repayment of principal, which Census does not count as expenditure (it counts interest).",
          "Capital: the total budget includes the year's capital budget (general purpose and enterprise capital), while Census counts capital outlay as it is spent, including from bonds and grants budgeted in earlier years.",
          "Transfers between funds: a transfer (such as the General Fund's to other funds) is counted in both funds in the budget; Census counts each dollar once.",
          "Grants and trusts: additional resources are budgeted at the amounts the City expects to receive, a ceiling that multi-year and unspent grants make differ from the year's spending.",
        ],
      },
    ],
    unavailable: null,
  },
};
