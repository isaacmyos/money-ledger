// Fargo, North Dakota (city government). Fiscal year = calendar year. The Budget Team (the Mayor,
// City Administrator, Finance and Human Resources) prepares the preliminary budget in the summer
// (since 2025 presented at a July budget workshop); the Board of City Commissioners approves a
// preliminary budget in August, holds the public hearing in September and approves the final budget
// by October 7 (NDCC 40-40).
//
// What is read:
// - Adopted: the Approved Budget books for 2019 to 2022 (PDFs on download.fargond.gov): the Summary
//   of All Budgeted Funds (all budgeted funds and the General Fund, spending by function and by fund
//   group, revenue by source), and for 2019 to 2021 the General Fund Revenue Analysis by Source and
//   Expenditures by Object, whose columns are headed "<year> Approved Budget".
// - Proposed: the 2027 Budget Workshop binder's "Preliminary City of Fargo General Fund 101"
//   (General Fund revenue by source and expense by object), the Budget Team's proposal of July 2026.
// The stage comes from the edition (each book's title and the binder's cover memo); the summary's
// columns are fund names and name no stage, so each figure's column is recorded as
// "<edition>, <table>: <column>".
//
// Not read (see the notes): the 2023 to 2027 approved books exist only as ClearGov web books whose
// tables the browser computes from POST queries (no GET document or PDF holds them); the 2018 and
// earlier books print the summary across two pages with no row labels on the second.
import type { BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  bookTable,
  firstFigure,
  fundTable,
  totalIn,
  type FundHeader,
  type ReadSpec,
} from "./books.ts";
import { ACFR_2022, BINDER_2027, BUDGET_PAGE, DOCUMENTS, bookFor } from "./documents.ts";

export { DOCUMENTS };

const SUMMARY = "Summary of All Budgeted Funds";
const SUMMARY_PAGE = 13;

const READ = {
  revenues: {
    start: /^\s*Revenues & Transfers In\s*$/,
    end: /^Total Revenues & Transfers In$/,
    columns: 7,
  },
  uses: { start: /^\s*Financial Uses:\s*$/, end: /^Total Financial Uses$/, columns: 7 },
  gfRevenue: {
    start: /^\s*Revenue Source\s+Budget\s+Budget\s+Change\s+Change\s*$/,
    end: /^Totals$/,
    columns: 4,
  },
  gfObject: (columns: number): ReadSpec => ({
    start: /^\s*Expense Category\s+Budget\b/,
    end: /^Totals$/,
    columns,
    skip: /^(Major|Minor) Cost Categories$/,
  }),
} satisfies Record<string, ReadSpec | ((n: number) => ReadSpec)>;

const F = (top: string, bottom: string): FundHeader => ({ top, bottom });
/** Fund columns as 2019 to 2021 print them. */
const FUNDS_2019: FundHeader[] = [
  F("General", "Fund"),
  F("Debt", "Service"),
  F("Special", "Revenue"),
  F("Water", "Utility"),
  F("Non Major", "Utilities"),
  F("Pension", "Funds"),
];
/** 2022 prints Special Revenue before Debt Service. */
const FUNDS_2022: FundHeader[] = [
  F("General", "Fund"),
  F("Special", "Revenue"),
  F("Debt", "Service"),
  F("Water", "Utility"),
  F("Non Major", "Utilities"),
  F("Pension", "Funds"),
];

interface YearSpec {
  fiscalYear: number;
  funds: FundHeader[];
  /** The General Fund analysis pages, where their budget-year column says "Approved". */
  analysis: {
    revenuePage: number;
    objectPage: number;
    objectTitle: string;
    objectColumns: number;
    /** 0-based column of "<year> Approved Budget" in the object table. */
    objectColumn: number;
  } | null;
}

const YEARS: YearSpec[] = [
  {
    fiscalYear: 2022,
    funds: FUNDS_2022,
    // The 2022 book heads these pages' budget-year column "2022 Proposed Budget": not read.
    analysis: null,
  },
  {
    fiscalYear: 2021,
    funds: FUNDS_2019,
    analysis: {
      revenuePage: 30,
      objectPage: 33,
      objectTitle: "General Fund Expenditures by Object",
      objectColumns: 5,
      objectColumn: 1,
    },
  },
  {
    fiscalYear: 2020,
    funds: FUNDS_2019,
    analysis: {
      revenuePage: 29,
      objectPage: 32,
      objectTitle: "General Fund Expenditures by Object",
      objectColumns: 6,
      objectColumn: 2,
    },
  },
  {
    fiscalYear: 2019,
    funds: FUNDS_2019,
    analysis: {
      revenuePage: 29,
      objectPage: 32,
      objectTitle: "General Fund Expenditures by Category",
      objectColumns: 6,
      objectColumn: 2,
    },
  },
];

/**
 * Where the next year's book restates a year's approved General Fund (column 0, "<year> Approved
 * Budget"): its revenue analysis and expenditure table pages and their figure counts.
 */
const RESTATED_IN: Record<
  number,
  { book: number; revenuePage: number; objectPage: number; objectColumns: number }
> = {
  2019: { book: 2020, revenuePage: 29, objectPage: 32, objectColumns: 6 },
  2020: { book: 2021, revenuePage: 30, objectPage: 33, objectColumns: 5 },
  2021: { book: 2022, revenuePage: 29, objectPage: 32, objectColumns: 5 },
};

const KEY = { all: "all-budgeted-funds", general: "general-fund" };

const BASIS = {
  spendingAll:
    "Total Financial Uses of all budgeted funds (Summary of All Budgeted Funds, Consolidated Totals): the General Fund, Special Revenue, Debt Service, Water Utility, Non Major Utilities (wastewater, storm sewer, solid waste, street lighting, forestry, vector control, Southeast Cass, FARGODOME and others) and Pension Trust funds, including transfers out to other funds (counted again where the receiving fund spends them) and debt service; capital project funds are not budgeted under NDCC 40-40",
  spendingGeneral:
    "General Fund Total Financial Uses, including transfers out to other funds (Summary of All Budgeted Funds)",
  revenueAll:
    "Total Revenues & Transfers In of all budgeted funds (Summary of All Budgeted Funds, Consolidated Totals), including transfers in and pension contributions",
  revenueGeneral: "General Fund Total Revenues & Transfers In, including transfers in",
};

const revenueTitle = (table: string) => `Budgeted revenue estimate (${table})`;

function approvedSnapshot(ctx: PlaceContext, y: YearSpec): BudgetSnapshot {
  const book = bookFor(y.fiscalYear);
  const col = (column: string) => `${book.edition}, ${SUMMARY}: ${column}`;
  const consolidated = col("Consolidated Totals");
  const general = col("General Fund");
  const base = { page: SUMMARY_PAGE };
  const allByFunction = bookTable(ctx, book.id, {
    ...base,
    id: "spending-all-funds-by-function",
    title: `${SUMMARY}: Financial Uses`,
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: KEY.all,
    read: READ.uses,
    column: 6,
    columnLabel: consolidated,
  });
  const allByFund = fundTable(ctx, book.id, {
    ...base,
    id: "spending-all-funds-by-fund",
    title: `${SUMMARY}: Total Financial Uses by fund group`,
    measure: "spending",
    scope: "all_funds",
    basisKey: KEY.all,
    read: READ.uses,
    funds: y.funds,
    columnOf: col,
  });
  const gfByFunction = bookTable(ctx, book.id, {
    ...base,
    id: "spending-general-fund-by-function",
    title: `${SUMMARY}: Financial Uses`,
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: KEY.general,
    read: READ.uses,
    column: 0,
    columnLabel: general,
  });
  const revAll = bookTable(ctx, book.id, {
    ...base,
    id: "revenue-all-funds-by-source",
    title: revenueTitle(`${SUMMARY}: Revenues & Transfers In`),
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: KEY.all,
    read: READ.revenues,
    column: 6,
    columnLabel: consolidated,
  });
  const revGeneral = bookTable(ctx, book.id, {
    ...base,
    id: "revenue-general-fund-by-source",
    title: revenueTitle(`${SUMMARY}: Revenues & Transfers In`),
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: KEY.general,
    read: READ.revenues,
    column: 0,
    columnLabel: general,
  });
  const tables: BudgetTable[] = [allByFunction, allByFund, gfByFunction, revAll, revGeneral];
  const approvedColumn = `${y.fiscalYear} Approved Budget`;
  if (y.analysis) {
    const a = y.analysis;
    tables.push(
      bookTable(ctx, book.id, {
        id: "spending-general-fund-by-object",
        title: a.objectTitle,
        measure: "spending",
        scope: "general_fund",
        dimension: "category",
        basisKey: KEY.general,
        page: a.objectPage,
        read: READ.gfObject(a.objectColumns),
        column: a.objectColumn,
        columnLabel: approvedColumn,
      }),
      bookTable(ctx, book.id, {
        id: "revenue-general-fund-by-source-analysis",
        title: revenueTitle("General Fund Revenue Analysis by Source"),
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: KEY.general,
        page: a.revenuePage,
        read: READ.gfRevenue,
        column: 1,
        columnLabel: approvedColumn,
      }),
    );
  }
  requireAdoptedEdition(ctx, y.fiscalYear, revGeneral.total.amount, gfByFunction.total.amount);
  return {
    id: `fy${y.fiscalYear}-adopted`,
    fiscalYear: y.fiscalYear,
    stage: "adopted",
    stageLabel: `${y.fiscalYear} Approved Budget (Board of City Commissioners)`,
    role: "budget_year",
    columnLabel: consolidated,
    totals: [
      totalOf(allByFunction, BASIS.spendingAll),
      totalOf(gfByFunction, BASIS.spendingGeneral),
      totalOf(revAll, BASIS.revenueAll),
      totalOf(revGeneral, BASIS.revenueGeneral),
    ],
    tables,
    notes: [
      `The stage comes from the edition: the book's cover and table of contents say "${y.fiscalYear} Approved Budget". The Summary of All Budgeted Funds heads its columns with fund names, so each figure's column is recorded as "${book.edition}, ${SUMMARY}: <column>".`,
      ...(y.analysis === null
        ? [
            'The book\'s General Fund Revenue Analysis, Expenditure Analysis and departmental pages head the budget year "2022 Proposed Budget", although the book is the approved budget; a column naming the other stage is not used, so this year has the Summary of All Budgeted Funds only. The Mayor\'s message in the book also still reads as the proposal ("being presented for your review and consideration").',
            "The book is confirmed to be the adopted budget: its General Fund totals ($104,520,893 of revenues and transfers in, and of financial uses) equal the Original Budget in the 2022 ACFR's General Fund budget-and-actual statement (total revenues, transfers in and sale of capital assets; total expenditures and transfers out), which the place file requires.",
          ]
        : [
            `The book's General Fund totals equal the "${y.fiscalYear} Approved Budget" column of the ${RESTATED_IN[y.fiscalYear]?.book} Approved Budget, which the place file requires.`,
          ]),
      ...(y.fiscalYear === 2019
        ? [
            "The 2019 book's Mayor's message still opens \"The City of Fargo's 2019 Preliminary Budget is being presented\"; its tables are headed \"2019 Approved Budget\" and its totals equal the 2020 book's restated 2019 approved budget.",
          ]
        : []),
      "The General Fund's Unallocated line is negative (budgeted savings), as printed.",
      "Positions are not recorded: the book prints only the personnel requests added for the year, not a count of positions.",
    ],
  };
}

/**
 * The approved book is the adopted budget, not the proposal under another title: its General Fund
 * totals must equal what a later document prints as that year's adopted budget.
 */
function requireAdoptedEdition(
  ctx: PlaceContext,
  fiscalYear: number,
  gfRevenue: number,
  gfUses: number,
): void {
  const mismatch = (what: string, here: number, there: number, where: string) => {
    if (here !== there)
      throw new Error(
        `${fiscalYear} Approved Budget: General Fund ${what} ${here} differs from ${there} in ${where}`,
      );
  };
  const later = RESTATED_IN[fiscalYear];
  if (later) {
    const doc = bookFor(later.book).id;
    mismatch(
      "revenues",
      gfRevenue,
      totalIn(ctx, doc, later.revenuePage, READ.gfRevenue, 0),
      `the ${later.book} book`,
    );
    mismatch(
      "uses",
      gfUses,
      totalIn(ctx, doc, later.objectPage, READ.gfObject(later.objectColumns), 0),
      `the ${later.book} book`,
    );
    return;
  }
  if (fiscalYear === 2022) {
    const page = ctx.pageText(ACFR_2022.id, ACFR_PAGE);
    if (!page.includes("Budget and Actual") || !page.includes("Year Ended December 31, 2022"))
      throw new Error("2022 ACFR: the General Fund budget-and-actual statement is not on its page");
    const revenue =
      firstFigure(page, /^Total revenues$/) +
      firstFigure(page, /^Transfers in$/) +
      firstFigure(page, /^Sale of capital assets$/);
    const uses = firstFigure(page, /^Total expenditures$/) - firstFigure(page, /^Transfers out$/);
    mismatch("revenues", gfRevenue, revenue, "the 2022 ACFR's Original Budget");
    mismatch("uses", gfUses, uses, "the 2022 ACFR's Original Budget");
    return;
  }
  throw new Error(`no later document confirms the ${fiscalYear} Approved Budget`);
}

/** The 2022 ACFR's "Statement of Revenues, Expenditures, and Changes in Fund Balance - Budget and Actual, General Fund". */
const ACFR_PAGE = 43;

function approvedCycle(ctx: PlaceContext, y: YearSpec): CycleDraft {
  return {
    cycle: `fy${y.fiscalYear}`,
    cycleLabel: `Fiscal year ${y.fiscalYear} (calendar year ${y.fiscalYear})`,
    cadence: "annual",
    events: [],
    snapshots: [approvedSnapshot(ctx, y)],
    notes: [
      "The cycle's dates are not recorded: the book's budget development chart shows the steps by month only (preliminary budget filed with the Commission, Commission adoption of the preliminary budget, notice of hearings, public hearings, approval of the final budget by October 7).",
      `The Mayor's preliminary budget for ${y.fiscalYear} is not posted on fargond.gov, so the cycle has the approved budget only.`,
    ],
  };
}

// ---- 2027: the Budget Team's preliminary budget (workshop binder) ----

const BINDER_PAGE = 10;
const BINDER_TABLE = "Preliminary City of Fargo General Fund 101 (updated 7-14-2026)";
const BINDER_COLUMN = `${BINDER_TABLE}: 2027`;
const BINDER_ALIASES: Readonly<Record<string, string>> = {
  "Local Grant Reveneus": "Local Grant Revenues",
  "Tranfers In - All Other": "Transfers In - All Other",
  "Salary - 3% COLA #": "Salaries",
  "Benefits - Health at 10% increase ^": "Benefits",
};

function preliminary2027(ctx: PlaceContext): BudgetSnapshot {
  const doc = BINDER_2027.id;
  const revenue = bookTable(ctx, doc, {
    id: "revenue-general-fund-by-source",
    title: revenueTitle(`${BINDER_TABLE}: 101 Revenue`),
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "preliminary-general-fund",
    page: BINDER_PAGE,
    read: {
      start: /^\s*2027\s+2026\s+change\s*$/,
      end: /^TOTALS$/,
      columns: 3,
      skip: /^101 Revenue:$/,
    },
    column: 0,
    columnLabel: BINDER_COLUMN,
    aliases: BINDER_ALIASES,
  });
  const expense = bookTable(ctx, doc, {
    id: "spending-general-fund-by-object",
    title: `${BINDER_TABLE}: 101 Expense`,
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: "preliminary-general-fund",
    page: BINDER_PAGE,
    read: {
      start: /^\s*101 Expense:\s*$/,
      end: /^Total \(printed without a label\)$/,
      columns: 3,
      skip: /^(Personnel|Operating|PERSONNEL EXPENSE|OPERATING EXPENSE|CAPITAL EXPENSE)$/,
      unlabeledTotal: "Total (printed without a label)",
    },
    column: 0,
    columnLabel: BINDER_COLUMN,
    aliases: BINDER_ALIASES,
  });
  return {
    id: "fy2027-proposed",
    fiscalYear: 2027,
    stage: "proposed",
    stageLabel: "Preliminary 2027 Budget (the Budget Team's proposal, July 2026 Budget Workshop)",
    role: "budget_year",
    columnLabel: BINDER_COLUMN,
    totals: [
      totalOf(
        expense,
        "General Fund expense, personnel and operating (including transfers for debt service and other), as the preliminary budget's expense table totals it; the table then adds $1,686,072 to fund balance ('Incremental GF Incr - 25% to Fund Bal'), which is not spending",
      ),
      totalOf(revenue, "General Fund revenue by source, including transfers in"),
    ],
    tables: [revenue, expense],
    notes: [
      'The stage comes from the edition: the binder\'s cover memo of July 15, 2026 ("RE: City of Fargo Preliminary 2027 Budget") presents "the preliminary 2027 budget as proposed by the Budget team", and the table is headed "Preliminary City of Fargo General Fund 101". Its column is headed "2027", which names no stage.',
      "General Fund only: the binder prints no all-funds table as text (its other summary pages are images).",
      "The expense table's subtotals (Personnel Expense, Operating Expense) are left out of the lines, and its Capital Expense line prints dashes; its total row has no label.",
      'After the workshop the Budget Team made "a few minor changes"; the Commission approved the amended preliminary budget on August 3, 2026. That reconciliation is a scanned memo (budget_page_-_final_prelim_approved_information_and_cover_memo.pdf) and is not read.',
    ],
  };
}

const memo = (quote: string) => ({
  doc: BINDER_2027.id,
  page: 1,
  pageLabel: "printed page 1 (cover memo)",
  table: "Cover memo",
  row: null,
  column: null,
  quote,
});

const budgetPage = (quote: string) => ({
  doc: BUDGET_PAGE.id,
  page: null,
  pageLabel: "City Budget web page",
  table: "City Budget web page",
  row: null,
  column: null,
  quote,
});

function cycle2027(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027 (calendar year 2027)",
    cadence: "annual",
    events: [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2026-07-15",
        label:
          "Budget Team sends the preliminary 2027 budget (workshop binder) to the City Commission",
        status: "held",
        receipt: memo("RE: City of Fargo Preliminary 2027 Budget DATE: July 15, 2026"),
      }),
      quotedEvent(ctx, {
        kind: "hearing",
        date: "2026-09-14",
        label: "Public hearing on the 2027 budget (Board of City Commissioners)",
        status: "held",
        receipt: budgetPage(
          "A 2027 Budget public hearing was held on September 14, 2026 during the Board of City Commission meeting.",
        ),
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2026-09-28",
        label: "City Commission approves the 2027 budget",
        status: "held",
        receipt: budgetPage(
          "the 2027 General Fund budget that was approved during the September 28, 2026 Board of City Commission meeting",
        ),
      }),
    ],
    snapshots: [preliminary2027(ctx)],
    notes: [
      'The approved 2027 budget is not recorded. Its book ("FY27 Final Budget Book", city-fargo-nd-budget-book.cleargov.com/21342) is a ClearGov web book whose tables the browser computes from POST queries to ClearGov\'s API; no GET document, spreadsheet or PDF holds them, and the Commission\'s September 28, 2026 agenda packet is scanned. The Mayor\'s message in that book gives the approved General Fund only rounded ("$148.3 million").',
      "The binder's cover memo says the Commission would be asked to approve a preliminary budget on August 3, 2026; that step is not an event kind and is not recorded.",
    ],
  };
}

export const FARGO: PlaceBudgetSpec = {
  placeId: "3825700",
  placeName: "Fargo",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => [cycle2027(ctx), ...YEARS.map((y) => approvedCycle(ctx, y))],
  census: {
    comparisons: [2022, 2021, 2020, 2019].map((fiscalYear) => ({
      fiscalYear,
      cycle: `fy${fiscalYear}`,
      snapshot: `fy${fiscalYear}-adopted`,
      differences: [
        "Capital project funds are not budgeted under NDCC 40-40 (the summary's own note), so the City's capital construction, much of it paid from special assessments, bonds and sales tax, is in Census's spending and not in the budget total.",
        "The budget counts transfers between funds twice (Transfers Out in the paying fund, again where the receiving fund spends them); Census counts each dollar once.",
        "The budget includes the Water Utility and the Non Major Utilities (wastewater, storm sewer, solid waste, street lighting and others) and the Pension Trust funds; Census general expenditure leaves out utilities and insurance trusts.",
        "Debt service in the budget includes early redemption of special assessment bonds from prepaid assessments; Census counts interest in general expenditure but not principal.",
        "The budget is the plan set before the year; Census records what was spent.",
      ],
    })),
    unavailable: null,
  },
};
