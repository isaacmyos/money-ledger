// City of Philadelphia, Pennsylvania (4260000). The fiscal year runs July 1 to June 30. The Mayor
// submits the operating budget to City Council in March (April in 2021), Council's Committee of the
// Whole holds hearings in March to May, and Council passes the operating budget ordinance in June.
//
// Sources (curl with the shared User-Agent; nothing used Chrome):
// - The Mayor's Operating Budget in Brief for FY 2022 to FY 2027, "As Proposed to the Council"
//   (Office of Budget and Program Evaluation), as City Council's budget center pages link them:
//   phlcouncil.com re-hosts five of them, www.phila.gov/media/ hosts FY 2025's (./documents.ts).
// - City Council's news release on each year's final passage, and its budget center page (hearing
//   schedule), on phlcouncil.com.
// robots.txt: phlcouncil.com allows every path and sets "Crawl-delay: 10" (downloads are spaced
// eleven seconds apart, ./prefetch.ts); www.phila.gov answers robots.txt with a 404 (no rules).
//
// What is read (./books.ts), all from the Budget in Brief:
// - Proposed (the book's own year): the Summary of Operating Budget for all funds (Table I) and
//   the General Fund (Table IA), column "FY <y> BUDGET", in thousands: revenues by category
//   (labeled "Budgeted revenue estimate (...)") and obligations / appropriations by class; and the
//   General Fund Obligation History by department, column "Fiscal Year <y> Proposed Budget".
// - Adopted (the year before the book's): the same Table I and IA, column "FISCAL <y-1> ORIGINAL
//   BUDGET", and, where the book prints it (FY 2026 and FY 2027 books), the Obligation History's
//   "Fiscal Year <y-1> Adopted Obligations". The original budget is the budget as Council adopted
//   it; where both are printed the place file requires the two General Fund totals to be equal.
//   Role prior_year_restated: the adopted editions cannot be read (below).
//
// The stage comes from each document's edition, never from a column heading alone: the Budget in
// Brief is the Mayor's proposal ("As Proposed to the Council"), so its budget-year column is
// recorded as "<edition>, Summary of Operating Budget: FY <y> Budget". Its "Original Budget"
// column restates the adopted budget; that column is read through ./aliases.ts (for review).
//
// Not recorded, and why:
// - Adopted editions: phila.gov's financial-reports page lists its documents only through a
//   script that calls api.phila.gov/phila/document-finder/v1/151831, which answered the
//   workspace with a CloudFront 403 (x-powered-by: Jarvus Gatekeeper); under the bot-block rule it
//   was not requested again. phila.gov's REST API (wp-json) answered 502, its sitemap.xml dates
//   from 2018, and Council's legislation (phila.legistar.com, the adopted ordinances) answers an
//   Akamai 403, so no adopted book or ordinance could be found.
// - FY 2027 adopted: Council passed it on June 11, 2026 (the event is recorded); the book that
//   will restate it (FY 2028 proposed) is not out.
// - FY 2022 proposed, by department: the FY 2022 book heads the budget year's Obligation History
//   column "Fiscal Year 2022 Adopted Budget" although the book is the proposal (its total equals
//   Table IA's FY 2022 budget, which the place file requires); a column that names the other stage
//   is not used, so FY 2022 proposed has the General Fund by class only.
// - Adopted by department for FY 2022 to 2024: the FY 2023 to 2025 books print no adopted column
//   in the Obligation History.
// - Positions: the Budget in Brief prints no FTE or position counts.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { historyTable, pageLabelOf, summaryTables, type SummaryColumn } from "./books.ts";
import { DOCUMENTS } from "./documents.ts";

interface Book {
  fiscalYear: number;
  /** "As Proposed to the Council - March 2026". */
  edition: string;
  tableI: number;
  tableIA: number;
  history: number[];
  /** Figures per Obligation History row, and its column-name line. */
  historyColumns: number;
  historyHeader: RegExp;
  /** The budget year's column in the Obligation History; null where it is not headed Proposed. */
  proposedColumn: number | null;
  /** The budget-year column, read only to require its total to equal Table IA's. */
  budgetYearColumn: number;
  /** The current year's "Adopted Obligations" column, where printed. */
  adoptedColumn: number | null;
  /** The ordinance page with the Mayor's submission, and the page with the July 1 clause. */
  ordinance: number;
  submitted: { date: string; quote: string };
  fiscalYearClause: number;
}

const OLD_HEADER = /Actual\s+Increase\/\s+Estimated\s+Increase\/\s+Proposed\s*$/;

const BOOKS: Book[] = [
  {
    fiscalYear: 2027,
    edition: "As Proposed to the Council - March 2026",
    tableI: 79,
    tableIA: 17,
    history: [81, 82, 83, 84, 85, 86, 87, 88],
    historyColumns: 7,
    historyHeader:
      /Actual\s+Increase\/\s+Adopted\s+Increase\/\s+Estimated\s+Increase\/\s+Proposed\s*$/,
    proposedColumn: 6,
    budgetYearColumn: 6,
    adoptedColumn: 2,
    ordinance: 90,
    submitted: {
      date: "2026-03-12",
      quote: "The Mayor on March 12, 2026, submitted to Council her operating budget message",
    },
    fiscalYearClause: 119,
  },
  {
    fiscalYear: 2026,
    edition: "As Proposed to the Council - March 2025",
    tableI: 76,
    tableIA: 17,
    history: [78, 79, 80, 81, 82, 83, 84],
    historyColumns: 6,
    historyHeader: /Actual\s+Adopted\s+Increase\/\s+Estimated\s+Increase\/\s+Proposed\s*$/,
    proposedColumn: 5,
    budgetYearColumn: 5,
    adoptedColumn: 1,
    ordinance: 86,
    submitted: {
      date: "2025-03-13",
      quote: "The Mayor on March 13, 2025, submitted to Council her operating budget message",
    },
    fiscalYearClause: 114,
  },
  {
    fiscalYear: 2025,
    edition: "As Proposed to the Council - March 2024",
    tableI: 75,
    tableIA: 17,
    history: [77, 78, 79, 80, 81, 82, 83],
    historyColumns: 5,
    historyHeader: OLD_HEADER,
    proposedColumn: 4,
    budgetYearColumn: 4,
    adoptedColumn: null,
    ordinance: 85,
    submitted: {
      date: "2024-03-14",
      quote: "The Mayor on March 14, 2024, submitted to Council her operating budget message",
    },
    fiscalYearClause: 113,
  },
  {
    fiscalYear: 2024,
    edition: "As Proposed to the Council - March 2023",
    tableI: 77,
    tableIA: 19,
    history: [79, 80, 81, 82, 83, 84, 85],
    historyColumns: 5,
    historyHeader: OLD_HEADER,
    proposedColumn: 4,
    budgetYearColumn: 4,
    adoptedColumn: null,
    ordinance: 87,
    submitted: {
      date: "2023-03-02",
      quote: "The Mayor on March 2, 2023, submitted to Council his operating budget message",
    },
    fiscalYearClause: 115,
  },
  {
    fiscalYear: 2023,
    edition: "As Proposed to the Council - March 2022",
    tableI: 70,
    tableIA: 18,
    history: [72, 73, 74, 75, 76, 77, 78],
    historyColumns: 5,
    historyHeader: OLD_HEADER,
    proposedColumn: 4,
    budgetYearColumn: 4,
    adoptedColumn: null,
    ordinance: 80,
    submitted: {
      date: "2022-03-31",
      quote: "The Mayor on March 31, 2022, submitted to Council his operating budget message",
    },
    fiscalYearClause: 107,
  },
  {
    fiscalYear: 2022,
    edition: "As Proposed to the Council - April 2021",
    tableI: 68,
    tableIA: 17,
    history: [70, 71, 72, 73, 74, 75, 76],
    historyColumns: 5,
    historyHeader: /Actual\s+Increase\/\s+Estimated\s+Increase\/\s+Adopted\s*$/,
    proposedColumn: null,
    budgetYearColumn: 4,
    adoptedColumn: null,
    ordinance: 78,
    submitted: {
      date: "2021-04-15",
      quote: "The Mayor on April 15, 2021 submitted to Council his operating budget message",
    },
    fiscalYearClause: 105,
  },
];

const bookOf = (fiscalYear: number): Book | undefined =>
  BOOKS.find((b) => b.fiscalYear === fiscalYear);
const docOf = (b: Book) => `fy${b.fiscalYear}-proposed`;

// ---- bases -----------------------------------------------------------------------------------

const ALL_FUNDS_BASIS =
  "Obligations / appropriations of all the City's operating funds as the Summary of Operating Budget (Table I) adds them: the General Fund, Water, Water Residual, Aviation, Grants Revenue, HealthChoices Behavioral Health, Community Development, Housing Trust, Budget Stabilization, the County Liquid Fuels, Special Gasoline, Hotel Room Rental and Car Rental tax funds, the Acute Care Hospital Assessment fund and, in later years, the Philadelphia County Demolition and Transportation funds. Payments from one fund to another are counted in both funds (line 17, Payments to Other Funds), and the total includes the reserve appropriations the table prints under Advances and Miscellaneous Payments (line 19). The capital budget is a separate ordinance and is not included.";
const GENERAL_FUND_BASIS =
  "General Fund obligations / appropriations, including its payments to other funds and its reserve appropriations under Advances and Miscellaneous Payments: the Summary of Operating Budget for the General Fund (Table IA) and the General Fund Obligation History by department print the same total.";
const ALL_FUNDS_REVENUE_BASIS =
  "Budgeted revenue estimate of all the City's operating funds by category (taxes, locally generated non-tax revenue, revenue from other governments, revenue from other funds of the City), as Table I prints it (Total - Revenue): fund balance and other sources are not included, and revenue one fund receives from another is counted again. An estimate, not actual collections.";
const GENERAL_FUND_REVENUE_BASIS =
  "Budgeted revenue estimate of the General Fund by category (taxes, locally generated non-tax revenue, revenue from other governments, including the PICA City Account, and revenue from other funds of the City), as Table IA prints it (Total - Revenue); fund balance is not included. An estimate, not actual collections.";

// ---- snapshots -------------------------------------------------------------------------------

interface Read {
  tables: BudgetTable[];
  totals: BudgetTotal[];
}

function summaries(
  ctx: PlaceContext,
  book: Book,
  column: SummaryColumn,
  columnLabel: string,
): Read & { generalFundTotal: number } {
  const all = summaryTables({
    ctx,
    doc: docOf(book),
    page: book.tableI,
    scope: "all_funds",
    budgetYear: book.fiscalYear,
    column,
    columnLabel,
    title: "Summary of Operating Budget, All Funds (Table I)",
    basisKey: "all-operating-funds",
  });
  const general = summaryTables({
    ctx,
    doc: docOf(book),
    page: book.tableIA,
    scope: "general_fund",
    budgetYear: book.fiscalYear,
    column,
    columnLabel,
    title: "Summary of Operating Budget, General Fund (Table IA)",
    basisKey: "general-fund",
  });
  return {
    tables: [all.spending, all.revenue, general.spending, general.revenue],
    totals: [
      totalOf(all.spending, ALL_FUNDS_BASIS),
      totalOf(all.revenue, ALL_FUNDS_REVENUE_BASIS),
      totalOf(general.revenue, GENERAL_FUND_REVENUE_BASIS),
    ],
    generalFundTotal: general.spending.total.amount,
  };
}

function history(ctx: PlaceContext, book: Book, column: number, columnLabel: string): BudgetTable {
  return historyTable({
    ctx,
    doc: docOf(book),
    pages: book.history,
    columns: book.historyColumns,
    header: book.historyHeader,
    column,
    columnLabel,
    basisKey: "general-fund",
  });
}

/** The General Fund total: from the department table where there is one, else from Table IA. */
function generalFundTotal(read: Read, departments: BudgetTable | null): BudgetTotal {
  const byClass = read.tables.find((t) => t.id === "general-fund-by-class");
  if (!byClass) throw new Error("no General Fund table");
  if (departments && departments.total.amount !== byClass.total.amount)
    throw new Error(
      `General Fund by department (${departments.total.amount}) and Table IA (${byClass.total.amount}) differ`,
    );
  return totalOf(departments ?? byClass, GENERAL_FUND_BASIS);
}

const SOURCE_NOTE = (book: Book) =>
  `From the Mayor's Operating Budget in Brief for Fiscal Year ${book.fiscalYear} (${book.edition}). Positions are not recorded: the Budget in Brief prints no FTE or position counts.`;

function proposedSnapshot(ctx: PlaceContext, book: Book): BudgetSnapshot {
  const y = book.fiscalYear;
  const columnLabel = `Fiscal ${y} Operating Budget ${book.edition}, Summary of Operating Budget: FY ${y} Budget`;
  const read = summaries(ctx, book, 3, columnLabel);
  const notes = [SOURCE_NOTE(book)];
  // The Obligation History's budget-year column adds to Table IA's budget-year total in every book.
  const budgetYear = history(ctx, book, book.budgetYearColumn, "check");
  if (budgetYear.total.amount !== read.generalFundTotal)
    throw new Error(`FY ${y}: Obligation History budget year differs from Table IA`);
  let departments: BudgetTable | null = null;
  if (book.proposedColumn !== null) {
    departments = history(ctx, book, book.proposedColumn, `Fiscal Year ${y} Proposed Budget`);
  } else {
    notes.push(
      `General Fund by department is not recorded: this proposed book heads the budget year's Obligation History column "Fiscal Year ${y} Adopted Budget", a column that names the other stage (its total equals Table IA's FY ${y} budget). The General Fund is recorded by class from Table IA.`,
    );
  }
  return {
    id: `fy${y}-proposed`,
    fiscalYear: y,
    stage: "proposed",
    stageLabel: `Mayor's Proposed Operating Budget (${book.edition})`,
    role: "budget_year",
    columnLabel,
    totals: [...read.totals, generalFundTotal(read, departments)],
    tables: departments ? [...read.tables, departments] : read.tables,
    notes,
  };
}

function adoptedSnapshot(ctx: PlaceContext, next: Book): BudgetSnapshot {
  const y = next.fiscalYear - 1;
  const columnLabel = `Summary of Operating Budget, Fiscal Years ${y - 1}, ${y}, and ${y + 1}: Fiscal ${y} Original Budget`;
  const read = summaries(ctx, next, 1, columnLabel);
  const notes = [
    `Adopted by City Council, as restated in the next year's book: the "Fiscal ${y} Original Budget" column of the Summary of Operating Budget in the Mayor's Operating Budget in Brief for Fiscal Year ${next.fiscalYear} (${next.edition}). The original budget is the year's budget as Council adopted it, before transfers during the year. The adopted edition itself could not be read: phila.gov lists its budget documents only through api.phila.gov, which answered with a CloudFront 403, and Council's legislation site (phila.legistar.com) with an Akamai 403.`,
    `Positions are not recorded: the Budget in Brief prints no FTE or position counts.`,
  ];
  let departments: BudgetTable | null = null;
  if (next.adoptedColumn !== null) {
    departments = history(ctx, next, next.adoptedColumn, `Fiscal Year ${y} Adopted Obligations`);
    if (departments.total.amount !== read.generalFundTotal)
      throw new Error(`FY ${y}: Adopted Obligations differ from Table IA's original budget`);
    notes.push(
      `The same book's General Fund Obligation History prints "Fiscal Year ${y} Adopted Obligations" by department; its total equals Table IA's Fiscal ${y} original budget to the dollar.`,
    );
  } else {
    notes.push(
      `General Fund by department is not recorded: the FY ${next.fiscalYear} book's Obligation History prints no adopted column. The General Fund is recorded by class from Table IA.`,
    );
  }
  return {
    id: `fy${y}-adopted`,
    fiscalYear: y,
    stage: "adopted",
    stageLabel: `Adopted by City Council (original budget, restated in the FY ${next.fiscalYear} Budget in Brief)`,
    role: "prior_year_restated",
    columnLabel,
    totals: [...read.totals, generalFundTotal(read, departments)],
    tables: departments ? [...read.tables, departments] : read.tables,
    notes,
  };
}

// ---- events ----------------------------------------------------------------------------------

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  doc: string;
  /** null for an HTML page. */
  page: number | null;
  quote: string;
}

const COUNCIL_EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "hearing",
      date: "2026-03-24",
      label:
        "First budget hearing of the Committee of the Whole (Five-Year Plan and Capital Program)",
      status: "scheduled",
      doc: "fy2027-council-budget-center",
      page: null,
      quote: "Tuesday, March 24 | Five-Year Plan & Capital Program",
    },
    {
      kind: "adopted",
      date: "2026-06-11",
      label: "City Council approves the FY 2027 operating budget",
      status: "held",
      doc: "fy2027-council-release",
      page: null,
      quote:
        "Philadelphia City Council approved a final $7.1 billion Operating Budget and a $6.98 billion Capital Budget for Fiscal Year 2027 (FY 2027) during the June 11 Council session",
    },
  ],
  2026: [
    {
      kind: "hearing",
      date: "2025-03-26",
      label: "First public testimony session of the budget hearings",
      status: "scheduled",
      doc: "fy2026-council-budget-center",
      page: null,
      quote: "Public Testimony Dates: Wednesday, March 26, 2025",
    },
    {
      kind: "adopted",
      date: "2025-06-12",
      label: "City Council passes the FY 2026 operating budget",
      status: "held",
      doc: "fy2026-council-release",
      page: null,
      quote:
        "All the Bills approved during the June 12 City Council session will go to Mayor Parker for her signature or possible veto",
    },
  ],
  2025: [
    {
      kind: "hearing",
      date: "2024-03-27",
      label: "First public testimony session of the budget hearings",
      status: "scheduled",
      doc: "fy2025-council-budget-center",
      page: null,
      quote: "Public Testimony Dates: Wednesday, March 27",
    },
    {
      kind: "adopted",
      date: "2024-06-13",
      label: "City Council approves the FY 2025 operating budget",
      status: "held",
      doc: "fy2025-council-release",
      page: null,
      quote:
        "PHILADELPHIA, PA (June 13, 2024) – Philadelphia City Council members overwhelmingly approved a $6.37 Billion Fiscal Year 2025 (FY’25) Operating Budget",
    },
  ],
  2024: [
    {
      kind: "hearing",
      date: "2023-04-18",
      label: "First public testimony session of the budget hearings",
      status: "scheduled",
      doc: "fy2024-council-budget-center",
      page: null,
      quote: "Testimony Dates: Tuesday, April 18",
    },
    {
      kind: "adopted",
      date: "2023-06-22",
      label: "City Council gives final approval to the FY 2024 budget",
      status: "held",
      doc: "fy2024-council-release",
      page: null,
      quote: "City Council today gave final approval to a $6.2 Billion city budget for Fiscal 2024",
    },
  ],
  2023: [
    {
      kind: "hearing",
      date: "2022-05-04",
      label: "First public testimony session of the budget hearings",
      status: "scheduled",
      doc: "fy2023-council-budget-center",
      page: null,
      quote: "Testimony Dates: Wednesday, May 4",
    },
    {
      kind: "adopted",
      date: "2022-06-23",
      label: "City Council passes the FY 2023 operating and capital budget",
      status: "held",
      doc: "fy2023-council-release",
      page: null,
      quote:
        "June 23, 2022 The FY23 Budget signals a post-pandemic society that puts Philly first PHILADELPHIA, PA — City Council passed the FY23 municipal operating and capital budget",
    },
  ],
  2022: [
    {
      kind: "hearing",
      date: "2021-05-05",
      label: "First public testimony session of the budget hearings",
      status: "scheduled",
      doc: "fy2022-council-budget-center",
      page: null,
      quote: "Testimony Dates: Wednesday, May 5",
    },
    {
      kind: "floor_vote",
      date: "2021-06-17",
      label: "City Council gives preliminary approval to the FY 2022 budget",
      status: "held",
      doc: "fy2022-council-release",
      page: null,
      quote:
        "June 17, 2021 PHILADELPHIA — City Council today gave its preliminary approval to a fiscal 2022 city budget",
    },
    {
      kind: "adopted",
      date: "2021-06-24",
      label: "Final passage of the FY 2022 budget",
      status: "scheduled",
      doc: "fy2022-council-release",
      page: null,
      quote: "Final passage of the budget is scheduled for June 24",
    },
  ],
};

function eventsFor(ctx: PlaceContext, book: Book): BudgetEvent[] {
  const y = book.fiscalYear;
  const doc = docOf(book);
  const specs: EventSpec[] = [
    {
      kind: "proposed_filed",
      date: book.submitted.date,
      label: `The Mayor submits the FY ${y} operating budget to City Council`,
      status: "held",
      doc,
      page: book.ordinance,
      quote: book.submitted.quote,
    },
    ...(COUNCIL_EVENTS[y] ?? []),
    {
      kind: "fiscal_year_start",
      date: `${y - 1}-07-01`,
      label: `Fiscal year ${y} begins`,
      status: "held",
      doc,
      page: book.fiscalYearClause,
      quote: `no service shall be rendered prior to July 1, ${y - 1}`,
    },
  ];
  return specs.map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: e.page === null ? "news release (web page)" : pageLabelOf(ctx, e.doc, e.page),
        table: e.page === null ? "news release" : "Operating budget ordinance (as proposed)",
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
}

// ---- cycles ----------------------------------------------------------------------------------

function cycleFor(ctx: PlaceContext, book: Book): CycleDraft {
  const y = book.fiscalYear;
  const snapshots: BudgetSnapshot[] = [proposedSnapshot(ctx, book)];
  const notes: string[] = [];
  const next = bookOf(y + 1);
  if (next) snapshots.push(adoptedSnapshot(ctx, next));
  else
    notes.push(
      `The adopted FY ${y} budget is not recorded: Council passed it (see the events), but no adopted edition can be read from the workspace and the book that restates it (the FY ${y + 1} proposal, due in March ${y}) is not out.`,
    );
  return {
    cycle: `fy${y}`,
    cycleLabel: `FY ${y} (July 1, ${y - 1} to June 30, ${y})`,
    cadence: "annual",
    events: eventsFor(ctx, book),
    snapshots,
    notes,
  };
}

export const PHILADELPHIA: PlaceBudgetSpec = {
  placeId: "4260000",
  placeName: "Philadelphia",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => BOOKS.map((b) => cycleFor(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is a plan set before the year (the original budget as adopted, restated in the FY 2025 Budget in Brief); Census counts what was spent.",
          "The budget counts payments from one City fund to another twice (Payments to Other Funds, in the all-funds table by class), and revenue from other funds of the City again in the receiving fund; Census counts each dollar once.",
          "The all-funds total includes reserve appropriations under Advances and Miscellaneous Payments (the last line before the total in the all-funds table by class): spending authority that is mostly not spent.",
          "The Water Fund and Water Residual Fund (the water and sewer utility) are in the budget; Census counts utilities outside general expenditure.",
          "Capital spending is appropriated in the separate capital budget and paid largely from bond proceeds; Census general expenditure includes capital outlay.",
        ],
      },
    ],
    unavailable: null,
  },
};
