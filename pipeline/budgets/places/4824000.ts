// El Paso, Texas (city government). Fiscal year September 1 to August 31, named for the year it
// ends. Annual budget: the City Manager presents a preliminary budget in May, files the proposed
// budget with the City Clerk in July, and the Council adopts it in August after a public hearing.
// The adopted book prints every summary table this file reads, plus Schedule A and B (the Council's
// changes to the proposed budget), from which the proposed budget as filed is derived.
// Page numbers are PDF page indexes; in these books they equal the printed folios in FY 2027 and
// run three ahead of them in FY 2023 (pageLabel gives the printed folio).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, lineOf, printedFigure, quotedEvent, totalOf } from "../lib/build.ts";
import type { TableMeta } from "../lib/build.ts";
import { cellValue, parseLayoutTable, totalRowOf } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { changeByDepartment, parseScheduleA, parseScheduleB } from "./el-paso-changes.ts";

const PUBLISHER = "City of El Paso, Office of Management and Budget";
const TERMS =
  "Public record published by the City of El Paso, Texas; no license stated, reused as a public record with attribution";

const BOOK_27 = "fy2027-adopted-book";
const DECK_27 = "fy2027-preliminary-overview";
const BOOK_23 = "fy2023-adopted-book";

const DOCUMENTS: DocumentSpec[] = [
  {
    id: BOOK_27,
    title: "City of El Paso Fiscal Year 2027 Budget, Adopted by City Council August 18, 2026",
    publisher: PUBLISHER,
    url: "https://www.elpasotexas.gov/assets/Documents/CoEP/OMB/FY27-Budget/FY-2027-Adopted-Budget-Book-Final-Compressed.pdf",
    format: "pdf",
    file: "fy2027-adopted-budget-book.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: DECK_27,
    title: "FY 2027 Preliminary Budget Overview (City Manager, May 27, 2026)",
    publisher: PUBLISHER,
    url: "https://www.elpasotexas.gov/assets/Documents/CoEP/OMB/FY27-Budget/2026.05.27-FY-2027-City-Manager-Budget-Overview.pdf",
    format: "pdf",
    file: "fy2027-preliminary-budget-overview.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: BOOK_23,
    title: "City of El Paso Fiscal Year 2023 Budget, Adopted by City Council August 23, 2022",
    publisher: PUBLISHER,
    url: "https://www.elpasotexas.gov/assets/Documents/CoEP/OMB/FY23-Budget/FY-2023-Budget-Book-FINAL.pdf",
    format: "pdf",
    file: "fy2023-adopted-budget-book.pdf",
    coversYear: 2023,
    terms: TERMS,
  },
];

/** Renames that need judgment: the same agency printed two ways in one book. */
const ALIASES: Readonly<Record<string, string>> = {
  "Internal Audit Department": "Internal Audit",
  "Enterprise Risk and Safety Office": "Enterprise Risk and Safety",
  Tax: "Tax Office",
};

const BASIS = {
  spendingAll:
    "All funds in the budget as the book totals them: general, special revenue, grant, enterprise (airport, transit, bridges, environmental services), internal service, debt service and capital project funds, counting transfers between funds in each fund that spends them",
  spendingGeneral: "The general fund, including its transfers out to other funds",
  spendingOther: "Every fund except the general fund, as the book totals them",
  revenueAll:
    "Revenue and other sources of all funds as the book totals them, including transfers in from other funds; equal to all-funds spending (a balanced budget)",
  revenueGeneral: "General fund revenue, including transfers in and any use of fund balance",
  revenueOther: "Revenue of every fund except the general fund",
  fte: "Authorized full-time equivalent positions",
};

const KEY = {
  all: "book-all-funds",
  general: "general-fund",
  other: "book-other-funds",
  fte: "authorized-fte",
};

function meta(base: Omit<TableMeta, "aliases" | "precision"> & { precision?: number }): TableMeta {
  return { precision: 1, aliases: ALIASES, ...base };
}

const printed = (folio: number) => `printed page ${folio}`;

// ---- FY 2027 adopted ----

function adopted2027(ctx: PlaceContext): BudgetSnapshot {
  const col = "FY 2027 ADOPTED";
  const deptLayout = {
    start: /DEPARTMENTS\s+ACTUAL\s+ACTUAL/,
    end: /^Grand Total$/,
    columns: 5,
  };
  const categoryLayout = {
    start: /ACTUAL\s+ACTUAL\s+ACTUAL\s+ADOPTED\s+ADOPTED\s+OUTLOOK/,
    end: /^TOTAL EXPENDITURES$/,
    columns: 6,
  };
  const allByDept = layoutTable(ctx, {
    ...meta({
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: KEY.all,
      doc: BOOK_27,
      page: 151,
      pageLabel: printed(151),
      title: "All Funds Expenditures Summary by Department",
    }),
    layout: deptLayout,
    column: 4,
    columnLabel: col,
  });
  const generalByDept = layoutTable(ctx, {
    ...meta({
      id: "spending-general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: KEY.general,
      doc: BOOK_27,
      page: 153,
      pageLabel: printed(153),
      title: "General Fund Expenditures Summary by Department",
    }),
    layout: deptLayout,
    column: 4,
    columnLabel: col,
  });
  const allByCategory = layoutTable(ctx, {
    ...meta({
      id: "spending-all-funds-by-category",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: KEY.all,
      doc: BOOK_27,
      page: 140,
      pageLabel: printed(140),
      title: "Expenditures by Category (all funds)",
    }),
    layout: categoryLayout,
    column: 4,
    columnLabel: col,
  });
  const generalByCategory = layoutTable(ctx, {
    ...meta({
      id: "spending-general-fund-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: KEY.general,
      doc: BOOK_27,
      page: 152,
      pageLabel: printed(152),
      title: "General Fund Expenditures Summary by Category",
    }),
    layout: categoryLayout,
    column: 4,
    columnLabel: col,
  });
  const allByFund = fundCategoryTable(ctx);
  const revenueAll = layoutTable(ctx, {
    ...meta({
      id: "revenue-all-funds-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: KEY.all,
      doc: BOOK_27,
      page: 114,
      pageLabel: printed(114),
      title: "Revenue by Source (all funds)",
    }),
    layout: {
      start: /Actual\s+Actual\s+Actual\s+Adopted\s+Adopted\s+Outlook/,
      end: /^TOTAL REVENUES$/,
      columns: 6,
    },
    column: 4,
    columnLabel: "FY 2027 Adopted",
  });
  const revenueGeneral = generalRevenue2027(ctx);
  const fteAll = fteTable(
    ctx,
    "all_funds",
    104,
    "FTE Positions and Changes by Department - All Funds",
  );
  const fteGeneral = fteTable(
    ctx,
    "general_fund",
    105,
    "FTE Positions and Changes by Department – General Fund",
  );
  return {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    stageLabel: "Adopted by City Council",
    role: "budget_year",
    columnLabel: col,
    totals: [
      totalOf(allByDept, BASIS.spendingAll),
      totalOf(generalByDept, BASIS.spendingGeneral),
      totalOf(revenueAll, BASIS.revenueAll),
      totalOf(revenueGeneral, BASIS.revenueGeneral),
      totalOf(fteAll, BASIS.fte),
      totalOf(fteGeneral, BASIS.fte),
    ],
    tables: [
      allByDept,
      generalByDept,
      allByFund,
      allByCategory,
      generalByCategory,
      revenueAll,
      revenueGeneral,
      fteAll,
      fteGeneral,
    ],
    notes: [
      "All-funds totals count a transfer between the City's funds in both funds, as the book does; the general fund's transfers out are spending of the general fund.",
      "The Capital Improvement Plan is appropriated by separate Council actions during the year; the adopted all-funds total holds only the capital project funds' annual budget.",
    ],
  };
}

const FUND_COLUMNS = [
  "GENERAL FUND",
  "CDBG",
  "DEBT SERVICE",
  "CAPITAL PROJECTS",
  "SPECIAL REVENUE",
  "ENTERPRISE",
  "INTERNAL SERVICE",
];

/** The fund category summary prints funds as columns; its total-expenditures row is the split by fund. */
function fundCategoryTable(ctx: PlaceContext): BudgetTable {
  const rows = parseLayoutTable(ctx.pageText(BOOK_27, 160), {
    start: /FUND\s+CDBG\s+SERVICE\s+PROJECTS\s+REVENUE\s+ENTERPRISE\s+SERVICE\s+ALL FUNDS/,
    end: /^TOTAL EXPENDITURES$/,
    columns: 8,
  });
  const total = totalRowOf(rows);
  const m = meta({
    id: "spending-all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: KEY.all,
    doc: BOOK_27,
    page: 160,
    pageLabel: printed(160),
    title: "FY 2027 Adopted Fund Category Summary",
  });
  const lines: BudgetLine[] = FUND_COLUMNS.map((fund, i) => {
    const amount = cellValue(total, i);
    if (amount === null) throw new Error(`fund summary: ${fund} prints a dash`);
    return { ...lineOf(m, fund, amount, fund), receipt: cell(m, total.label, fund) };
  });
  const all = cellValue(total, 7);
  if (all === null) throw new Error("fund summary: no all-funds total");
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: 1,
    title: m.title,
    total: { amount: all, receipt: cell(m, total.label, "ALL FUNDS") },
    lines,
  };
}

function cell(m: TableMeta, row: string, column: string): BudgetCite {
  return { doc: m.doc, page: m.page, pageLabel: m.pageLabel, table: m.title, row, column };
}

function generalRevenue2027(ctx: PlaceContext): BudgetTable {
  return layoutTable(ctx, {
    ...meta({
      id: "revenue-general-fund-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: KEY.general,
      doc: BOOK_27,
      page: 102,
      pageLabel: printed(102),
      title: "Five Year Adopted General Fund Budget Comparison",
    }),
    layout: {
      start: /CLASSIFICATION\s+Adopted\s+Adopted/,
      end: /^TOTAL REVENUES$/,
      columns: 6,
      footnotes: true,
    },
    column: 4,
    columnLabel: "FY 2027 Adopted",
  });
}

function fteTable(
  ctx: PlaceContext,
  scope: "all_funds" | "general_fund",
  page: number,
  title: string,
): BudgetTable {
  return layoutTable(ctx, {
    ...meta({
      id: `positions-${scope.replace("_", "-")}-by-department`,
      measure: "positions",
      scope,
      dimension: "department",
      basisKey: KEY.fte,
      doc: BOOK_27,
      page,
      pageLabel: printed(page),
      title,
      precision: 0.01,
    }),
    layout: {
      start: /^\s*Department\s+FY 2025/,
      end: /^FTE Grand Total$/,
      columns: 4,
      footnotes: true,
    },
    column: 2,
    columnLabel: "Adopted FY 2027",
  });
}

// ---- FY 2027 proposed, as filed (adopted minus Schedule A and B) ----

const SCHEDULE_A = "Schedule A - Revenues and Expenditures Changes to the Proposed Budget FY 2027";
const SCHEDULE_B = "Schedule B - Staffing Table Changes to the Proposed Budget FY 2027";
const CHANGE_COLUMN = "Increase / (Decrease)";

/** General fund revenue accounts in Schedule A, by the revenue source line they belong to. */
const ACCOUNT_SOURCE: Readonly<Record<string, string>> = { "401010": "PROPERTY TAXES" };

function scheduleCite(page: number, row: string | null, table = SCHEDULE_A): BudgetCite {
  return {
    doc: BOOK_27,
    page,
    pageLabel: printed(page),
    table,
    row,
    column: table === SCHEDULE_A ? CHANGE_COLUMN : "FTE",
  };
}

/**
 * The proposed figure for each adopted line: the adopted figure minus the Council's change. Lines
 * with no change keep the adopted figure, still marked derived (the proposed book is not read).
 */
function proposedFrom(
  adopted: BudgetTable,
  changes: Map<string, number>,
  changePages: Map<string, number>,
  table: string,
  what: string,
): BudgetTable {
  const used = new Set<string>();
  const lines = adopted.lines.map((line): BudgetLine => {
    const match = [...changes.keys()].find((d) => normalizeLabel(d, ALIASES).key === line.key);
    const change = match ? (changes.get(match) ?? 0) : 0;
    if (match) used.add(match);
    const page = (match && changePages.get(match)) || 797;
    return {
      ...line,
      amount: line.amount - change,
      receipt: {
        ...scheduleCite(page, match ?? null, table),
        derived: {
          method: match
            ? `proposed = adopted minus the Council's change to ${what} for this line in ${table}`
            : `proposed = adopted: ${table} lists no change to ${what} for this line`,
          inputs: match ? [line.receipt, scheduleCite(page, match, table)] : [line.receipt],
        },
      },
    };
  });
  const unused = [...changes.keys()].filter((d) => !used.has(d) && changes.get(d) !== 0);
  if (unused.length > 0)
    throw new Error(
      `${adopted.id}: changes for lines not in the adopted table: ${unused.join(", ")}`,
    );
  return { ...adopted, lines };
}

function proposed2027(ctx: PlaceContext, adopted: BudgetSnapshot): BudgetSnapshot {
  const schedule = parseScheduleA([
    { page: 797, text: ctx.pageText(BOOK_27, 797) },
    { page: 798, text: ctx.pageText(BOOK_27, 798) },
  ]);
  const pages = new Map(schedule.changes.map((c) => [c.department, c.page]));
  const table = (id: string) => {
    const t = adopted.tables.find((x) => x.id === id);
    if (!t) throw new Error(`no adopted table ${id}`);
    return t;
  };
  const beginning = (match: RegExp, row: string): BudgetValue =>
    printedFigure(ctx, {
      doc: BOOK_27,
      page: 797,
      pageLabel: printed(797),
      table: SCHEDULE_A,
      row,
      column: "Beginning Proposed",
      match,
    });
  const allSpending = beginning(
    /Beginning Proposed All Funds Revenues\/Expenditures/,
    "Beginning Proposed All Funds Revenues/Expenditures",
  );
  const gfSpending = beginning(
    /Beginning Proposed General Fund Expenditures/,
    "Beginning Proposed General Fund Expenditures",
  );
  const otherSpending = beginning(
    /Beginning Proposed Non-General Fund Expenditures/,
    "Beginning Proposed Non-General Fund Expenditures",
  );
  const gfRevenue = beginning(
    /Beginning Proposed General Fund Revenue\s/,
    "Beginning Proposed General Fund Revenue",
  );
  const otherRevenue = beginning(
    /Beginning Proposed Non-General Fund Revenue\s/,
    "Beginning Proposed Non-General Fund Revenue",
  );
  const fteTotal = printedFigure(ctx, {
    doc: BOOK_27,
    page: 799,
    pageLabel: printed(799),
    table: SCHEDULE_B,
    row: "BEGINNING PROPOSED ALL FUNDS FTE's",
    column: "Beginning Proposed",
    match: /BEGINNING PROPOSED ALL FUNDS FTE/,
  });

  const allDept = proposedFrom(
    table("spending-all-funds-by-department"),
    changeByDepartment(schedule, ["gf-spending", "other-spending"]),
    pages,
    SCHEDULE_A,
    "expenditures",
  );
  const gfDept = proposedFrom(
    table("spending-general-fund-by-department"),
    changeByDepartment(schedule, ["gf-spending"]),
    pages,
    SCHEDULE_A,
    "general fund expenditures",
  );
  const sourceChanges = new Map<string, number>();
  for (const c of schedule.changes.filter((x) => x.section === "gf-revenue")) {
    const source = ACCOUNT_SOURCE[c.account];
    if (!source) throw new Error(`Schedule A: no revenue source for account ${c.account}`);
    sourceChanges.set(source, (sourceChanges.get(source) ?? 0) + c.amount);
  }
  const gfRevenueBySource = proposedFrom(
    table("revenue-general-fund-by-source"),
    sourceChanges,
    new Map([...sourceChanges.keys()].map((s) => [s, 797])),
    SCHEDULE_A,
    "general fund revenue",
  );
  const staffing = parseScheduleB(ctx.pageText(BOOK_27, 799));
  const fteChanges = new Map<string, number>();
  for (const c of staffing.changes)
    fteChanges.set(c.department, (fteChanges.get(c.department) ?? 0) + c.fte);
  const fteAll = proposedFrom(
    table("positions-all-funds-by-department"),
    fteChanges,
    new Map([...fteChanges.keys()].map((d) => [d, 799])),
    SCHEDULE_B,
    "positions",
  );

  const withTotal = (t: BudgetTable, total: BudgetValue): BudgetTable => ({
    ...t,
    id: t.id,
    lines: t.lines.map((l) => ({ ...l, amount: round2(l.amount, t.precision) })),
    total,
  });
  const tables = [
    withTotal(allDept, allSpending),
    withTotal(gfDept, gfSpending),
    withTotal(gfRevenueBySource, gfRevenue),
    withTotal(fteAll, fteTotal),
  ];
  const total = (
    measure: BudgetTotal["measure"],
    scope: BudgetTotal["scope"],
    basisKey: string,
    basis: string,
    value: BudgetValue,
  ): BudgetTotal => ({ measure, scope, basisKey, basis, value });
  return {
    id: "fy2027-proposed",
    fiscalYear: 2027,
    stage: "proposed",
    stageLabel: "City Manager's Proposed Budget, filed with the City Clerk July 17, 2026",
    role: "budget_year",
    columnLabel: "Beginning Proposed",
    totals: [
      total("spending", "all_funds", KEY.all, BASIS.spendingAll, allSpending),
      total("spending", "general_fund", KEY.general, BASIS.spendingGeneral, gfSpending),
      total("spending", "non_general_fund", KEY.other, BASIS.spendingOther, otherSpending),
      total("revenue", "all_funds", KEY.all, BASIS.revenueAll, allSpending),
      total("revenue", "general_fund", KEY.general, BASIS.revenueGeneral, gfRevenue),
      total("revenue", "non_general_fund", KEY.other, BASIS.revenueOther, otherRevenue),
      total("positions", "all_funds", KEY.fte, BASIS.fte, fteTotal),
    ],
    tables,
    notes: [
      "The proposed budget as filed is not read from its own book: its totals are printed in Schedule A and B of the adopted book, and each department's proposed figure is the adopted figure minus the change Schedule A lists for it.",
      "Schedule A prints one figure for proposed all-funds revenues and expenditures together; it is used for both.",
      "Proposed general-fund positions by department are not given: Schedule B does not say which fund pays for the positions it changes.",
    ],
  };
}

function round2(value: number, precision: number): number {
  return precision >= 1 ? Math.round(value) : Number(value.toFixed(2));
}

// ---- FY 2027 preliminary (City Manager's overview deck, May 27, 2026) ----

function preliminary2027(ctx: PlaceContext): BudgetSnapshot {
  const col = "FY 2027 Preliminary";
  const byFund = layoutTable(ctx, {
    ...meta({
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: KEY.all,
      doc: DECK_27,
      page: 18,
      pageLabel: "slide 18",
      title: "FY 2027 Preliminary Budget",
    }),
    layout: { start: /Adopted\s+Preliminary\s+Variance/, end: /^Total$/, columns: 3 },
    column: 1,
    columnLabel: col,
  });
  const revenueGeneral = layoutTable(ctx, {
    ...meta({
      id: "revenue-general-fund-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: KEY.general,
      doc: DECK_27,
      page: 20,
      pageLabel: "slide 20",
      title: "FY 2027 General Fund Revenue",
    }),
    layout: {
      start: /ADOPTED\s+PRELIMINARY\s+VARIANCE/,
      end: /^Total \(unlabeled\)$/,
      columns: 3,
      trailingText: true,
      unlabeledTotal: "Total (unlabeled)",
    },
    column: 1,
    columnLabel: "FY 2027 PRELIMINARY",
  });
  const line = (key: string) => {
    const found = byFund.lines.find((l) => l.key === key);
    if (!found) throw new Error(`preliminary: no ${key} line`);
    return { amount: found.amount, receipt: found.receipt };
  };
  return {
    id: "fy2027-preliminary",
    fiscalYear: 2027,
    stage: "proposed",
    stageLabel: "City Manager's Preliminary Budget (budget workshops, May 27, 2026)",
    role: "budget_year",
    columnLabel: col,
    totals: [
      totalOf(byFund, BASIS.spendingAll),
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: KEY.general,
        basis: BASIS.spendingGeneral,
        value: line("general-fund"),
      },
      {
        measure: "spending",
        scope: "non_general_fund",
        basisKey: KEY.other,
        basis: BASIS.spendingOther,
        value: line("non-general-fund"),
      },
      totalOf(revenueGeneral, BASIS.revenueGeneral),
    ],
    tables: [byFund, revenueGeneral],
    notes: [
      "The preliminary budget came before the proposed budget filed on July 17, 2026; its all-funds total differs from the filed proposal's, while the general fund is the same.",
    ],
  };
}

function events2027(ctx: PlaceContext): BudgetEvent[] {
  const resolution = (quote: string) => ({
    doc: BOOK_27,
    page: 782,
    pageLabel: printed(782),
    table: "Fiscal Year 2027 Budget Resolution",
    row: null,
    column: null,
    quote,
  });
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: "2026-05-27",
      label: "City Manager presents the preliminary budget at budget workshops",
      status: "scheduled",
      receipt: {
        doc: DECK_27,
        page: 39,
        pageLabel: "slide 39",
        table: "Next Steps",
        row: null,
        column: null,
        quote: "May 27-28 – Budget Workshops (City Manager and Departmental presentations)",
      },
    }),
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: "2026-07-17",
      label: "City Manager files the proposed budget with the City Clerk",
      status: "held",
      receipt: resolution(
        "on July 17, 2026, the City Manager of the City of El Paso filed the Fiscal Year 2027 (FY 2027) Proposed Budget of the City of El Paso with the City Clerk",
      ),
    }),
    quotedEvent(ctx, {
      kind: "notice_published",
      date: "2026-08-07",
      label: "Notice of the budget public hearing published",
      status: "held",
      receipt: resolution("on August 7, 2026, the City published notice in the El Paso Times"),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: "2026-08-17",
      label: "City Council public hearing on the proposed budget",
      status: "held",
      receipt: resolution("said public hearing was held on August 17, 2026, by the City Council"),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: "2026-08-18",
      label: "City Council adopts the FY 2027 budget",
      status: "held",
      receipt: {
        doc: BOOK_27,
        page: 3,
        pageLabel: printed(3),
        table: "Title page",
        row: null,
        column: null,
        quote: "Adopted by City Council August 18, 2026",
      },
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: "2026-09-01",
      label: "Fiscal year 2027 begins",
      status: "held",
      receipt: resolution("which begins on September 1, 2026 and ends on August 31, 2027"),
    }),
  ];
}

function cycle2027(ctx: PlaceContext): CycleDraft {
  const adopted = adopted2027(ctx);
  return {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027 (September 1, 2026 to August 31, 2027)",
    cadence: "annual",
    events: events2027(ctx),
    snapshots: [preliminary2027(ctx), proposed2027(ctx, adopted), adopted],
    notes: [
      "Two versions came before adoption: the City Manager's preliminary budget (May) and the proposed budget filed with the City Clerk (July 17). The Council's changes to the filed proposal are listed in Schedule A and B of the adopted book.",
      "The book also prints an FY 2028 outlook; it is a projection, not a proposal, and is not recorded.",
    ],
  };
}

// ---- FY 2023 adopted ----

function cycle2023(ctx: PlaceContext): CycleDraft {
  const col = "FY 2023 Adopted";
  const dept = (id: string, scope: "all_funds" | "general_fund", page: number, folio: number) =>
    layoutTable(ctx, {
      ...meta({
        id,
        measure: "spending",
        scope,
        dimension: "department",
        basisKey: scope === "all_funds" ? KEY.all : KEY.general,
        doc: BOOK_23,
        page,
        pageLabel: printed(folio),
        title:
          scope === "all_funds"
            ? "All Funds Expenditures Summary by Department"
            : "General Fund Expenditures Summary by Department",
      }),
      layout: { start: /^\s*Departments\s+FY 2019 Actual/, end: /^Grand Total$/, columns: 5 },
      column: 4,
      columnLabel: col,
    });
  const allDept = dept("spending-all-funds-by-department", "all_funds", 123, 120);
  const gfDept = dept("spending-general-fund-by-department", "general_fund", 126, 123);
  const revenueAll = layoutTable(ctx, {
    ...meta({
      id: "revenue-all-funds-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: KEY.all,
      doc: BOOK_23,
      page: 84,
      pageLabel: printed(81),
      title: "Revenue by Source (all funds)",
    }),
    layout: {
      start: /Actual\s+Actual\s+Actual\s+Adopted\s+Adopted/,
      end: /^TOTAL REVENUES$/,
      columns: 5,
    },
    column: 4,
    columnLabel: "FY 2023 Adopted",
  });
  const revenueGeneral = layoutTable(ctx, {
    ...meta({
      id: "revenue-general-fund-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: KEY.general,
      doc: BOOK_23,
      page: 107,
      pageLabel: printed(104),
      title: "General Fund Revenue Summary by Source",
    }),
    layout: {
      start: /Actual\s+Actual\s+Actual\s+Actual\s+Adopted\s+Adopted/,
      end: /^TOTAL REVENUES$/,
      columns: 6,
    },
    column: 5,
    columnLabel: "FY 2023 Adopted",
  });
  const fte = (scope: "all_funds" | "general_fund", page: number, folio: number, title: string) =>
    layoutTable(ctx, {
      ...meta({
        id: `positions-${scope.replace("_", "-")}-by-department`,
        measure: "positions",
        scope,
        dimension: "department",
        basisKey: KEY.fte,
        doc: BOOK_23,
        page,
        pageLabel: printed(folio),
        title,
        precision: 0.01,
      }),
      layout: {
        start: /^\s*Department\s+FY 2021/,
        end: /^FTE Grand Total$/,
        columns: 4,
        footnotes: true,
      },
      column: 2,
      columnLabel: "Adopted FY 2023",
    });
  const fteAll = fte("all_funds", 73, 70, "FTE Positions and Changes by Department, All Funds");
  const fteGeneral = fte(
    "general_fund",
    74,
    71,
    "FTE Positions and Changes by Department, General Fund",
  );
  const adopted: BudgetSnapshot = {
    id: "fy2023-adopted",
    fiscalYear: 2023,
    stage: "adopted",
    stageLabel: "Adopted by City Council",
    role: "budget_year",
    columnLabel: col,
    totals: [
      totalOf(allDept, BASIS.spendingAll),
      totalOf(gfDept, BASIS.spendingGeneral),
      totalOf(revenueAll, BASIS.revenueAll),
      totalOf(revenueGeneral, BASIS.revenueGeneral),
      totalOf(fteAll, BASIS.fte),
      totalOf(fteGeneral, BASIS.fte),
    ],
    tables: [allDept, gfDept, revenueAll, revenueGeneral, fteAll, fteGeneral],
    notes: [
      "Read for the cross-check with Census, whose latest year for El Paso is fiscal year 2023.",
    ],
  };
  return {
    cycle: "fy2023",
    cycleLabel: "Fiscal year 2023 (September 1, 2022 to August 31, 2023)",
    cadence: "annual",
    events: [
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2022-08-23",
        label: "City Council adopts the FY 2023 budget",
        status: "held",
        receipt: {
          doc: BOOK_23,
          page: 3,
          pageLabel: "title page",
          table: "Title page",
          row: null,
          column: null,
          quote: "Adopted by City Council August 23, 2022",
        },
      }),
    ],
    snapshots: [adopted],
    notes: ["Only the adopted budget is recorded for this cycle."],
  };
}

export const EL_PASO: PlaceBudgetSpec = {
  placeId: "4824000",
  placeName: "El Paso",
  fiscalYearStartMonth: 9,
  documents: DOCUMENTS,
  cycles: (ctx) => [cycle2027(ctx), cycle2023(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Plan versus spending: the adopted budget is set before the year; Census counts what was spent during it.",
          "Transfers: the book counts a transfer between the City's funds in both funds (operating transfers in were $120.8 million of FY 2023 adopted revenue); Census counts each dollar once.",
          "Internal service funds: health and workers' compensation self-insurance and fleet charges are budgeted again in the funds that pay them; Census leaves out this internal billing.",
          "Transit: Sun Metro is in the all-funds budget; Census puts transit with utilities, outside general expenditure.",
          "Capital: the Capital Improvement Plan is appropriated outside the annual budget (the book prints no adopted amount for it), while Census counts capital outlay as it is spent, including from bond proceeds and grants appropriated in earlier years.",
        ],
      },
    ],
    unavailable: null,
  },
};
