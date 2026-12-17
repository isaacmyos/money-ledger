// The City of Cheyenne, Wyoming (5613900). The fiscal year runs July 1 to June 30 and is named for
// the year it ends: FY 2026-27 is fiscal 2027. The Mayor sends the budget to the City Council on
// May 1; the Council (the Governing Body) holds work sessions, three readings of the budget
// ordinance and a public hearing, and adopts the budget in June (W.S. 16-4-109 and 16-4-111). The
// City Treasurer posts one book a year on cheyennecity.org, each linked as "FY<yyyy>-Adopted
// Budget" (./documents.ts).
//
// What each book gives, in whole dollars: "EXPENDITURE BY FUND SUMMARY" (later "BUDGET BY FUND"):
// every fund's budget and the total of all funds; "GENERAL FUND DEPARTMENT SUMMARY" (later
// "GENERAL FUND BUDGET BY DEPARTMENT"): General Fund revenue by category and expenditure by
// department; and staffing summaries (FTE) for the General Fund and the other funds. Revenue is
// recorded as "Budgeted revenue estimate (<table>)".
//
// The stage. The FY 2021, 2022 and 2023 books are the adopted edition: every page is footed
// "City of Cheyenne's ADOPTED ... BUDGET" and the budget year's column is headed "<yyyy> Adopted
// Budget". From FY 2024 on, the books the City posts as adopted (covers "ADOPTED BUDGET", footers
// "ADOPTED FISCAL YEAR <yyyy> BUDGET" in FY 2024 and 2025) head the budget year's column "<yyyy>
// Proposed Budget", and the FY 2026 and 2027 books open with the Mayor's message presenting "our
// recommended balanced budget". A heading that contradicts its book is no ground for a stage, in
// either direction. So each adopted budget is read from the next year's book, column "<yyyy>
// Adopted Budget" (role prior_year_restated, as the lead ruled for Billings and Des Moines), and
// the place file requires the year's own book to print the same totals (restatementNote).
//
// Recorded: FY 2023, 2024 and 2025, adopted. The FY 2021 and 2022 books, the FY 2023 book's own
// pages and the FY 2027 book (FY 2026's restatement) cannot pass the second reading, and FY 2027 has
// no restatement yet (LATER_YEARS_NOTE; the requests log).
//
// Not recorded, and why: the Mayor's proposals (the May 1 editions are not posted; the Council's
// packets are on cheyenne.granicus.com, whose robots.txt disallows every agent); all-funds revenue
// (no all-funds revenue summary is printed); positions (the later books' staffing summaries head
// their columns by year alone); the Capital Improvement Plan's five-year totals.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, totalOf } from "../lib/build.ts";
import { cellValue, parseLayoutTable, totalRowOf, type LayoutTableSpec } from "../lib/layout.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { BOOKS, DOCUMENTS, bookFor, type CheyenneBook } from "./documents.ts";

/** Renames that need judgment: none (names are kept as each book prints them). */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  allSpending: {
    key: "cheyenne-all-funds",
    text: "All City funds in the book's expenditure by fund summary: the General Fund, the special revenue funds (Weed and Pest, Youth Alternatives, Recreation Programs, CDBG, grants, transportation planning, transit, juvenile justice), the capital project funds (the voter-approved one percent and specific purpose option sales taxes, development impact fees, youth activities, golf), the proprietary funds (solid waste, civic center, ice and events center, fleet maintenance, surface water mitigation), the cemetery perpetual care fund and, from FY 2025, the self-insurance fund. Transfers between funds count in both the paying and the receiving fund, and the fleet and self-insurance funds budget again what the departments pay them. The Board of Public Utilities (water and sewer) is not in this summary",
  },
  generalSpending: {
    key: "cheyenne-general-fund",
    text: "The General Fund, including its transfers to other funds: the General Fund line of the expenditure by fund summary, which equals the General Fund department summary's total",
  },
  generalRevenue: {
    key: "cheyenne-general-fund-revenue",
    text: "Budgeted revenue estimate of the General Fund, including transfers in and the transfer from reserves the budget uses to balance, as the General Fund department summary prints it",
  },
  generalPositions: {
    key: "cheyenne-general-fund-fte",
    text: "Full-time equivalent positions budgeted in the General Fund, as the General Fund staffing summary prints them",
  },
  otherPositions: {
    key: "cheyenne-other-funds-fte",
    text: "Full-time equivalent positions budgeted in the other City funds, as the other funds staffing summary prints them",
  },
  allPositions: {
    key: "cheyenne-all-funds-fte",
    text: "Full-time equivalent positions budgeted in all City funds (the staffing summary's Total City Staffing)",
  },
} as const;

const fyLabel = (fiscalYear: number) => `${fiscalYear - 1}-${String(fiscalYear).slice(2)}`;
const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

/** Where one adopted snapshot is read. */
interface SnapshotSpec {
  fiscalYear: number;
  role: BudgetSnapshot["role"];
  book: CheyenneBook;
  stageLabel: string;
  /** 0-based column of the by-fund and General Fund pages (actual, actual, prior adopted, budget year, change). */
  column: 2 | 3;
  /** Read the General Fund department summary (false: the General Fund line of the by-fund summary). */
  departments: boolean;
  /** 0-based column of the staffing pages, and how many figures their rows print; null: not read. */
  positions: { column: number; columns: number } | null;
  notes: string[];
}

function restated(fiscalYear: number, why: string, departments = true): SnapshotSpec {
  const book = bookFor(fiscalYear + 1);
  return {
    fiscalYear,
    role: "prior_year_restated",
    book,
    stageLabel: `Adopted budget, as restated in the City's FY ${fyLabel(fiscalYear + 1)} budget book ("${fiscalYear} Adopted Budget" column)`,
    column: 2,
    departments,
    positions: null,
    notes: [
      `Read from the FY ${fyLabel(fiscalYear + 1)} book's "${fiscalYear} Adopted Budget" column, not from the FY ${fyLabel(fiscalYear)} book itself. ${why}`,
      `Positions are not recorded for FY ${fyLabel(fiscalYear)}: the later books' staffing summaries head their columns by year alone, with no stage.`,
    ],
  };
}

const proposedHeading = (fiscalYear: number) =>
  `The City posts the FY ${fyLabel(fiscalYear)} book as "${bookFor(fiscalYear).linkText}" and its cover and page footers say adopted, but it heads the budget year's column "${fiscalYear} Proposed Budget", so its own columns cannot say which stage they are.`;

const SPECS: SnapshotSpec[] = [
  restated(2025, proposedHeading(2025)),
  restated(2024, proposedHeading(2024)),
  restated(
    2023,
    'The FY 2022-23 book is the adopted edition (every page footed "City of Cheyenne\'s ADOPTED FISCAL YEAR 2023 BUDGET", columns headed "2023 Adopted Budget") and prints the same totals, but its pages cannot pass the second reading: pdfplumber reads them one character at a time, and the pdftotext -raw re-read puts each figure after a "$" on a line of its own. The FY 2023-24 book\'s General Fund department summary lists divisions over two pages, so the General Fund total is that book\'s General Fund line in the expenditure by fund summary.',
    false,
  ),
];

// ------------------------------------------------------------------------------------------------
// Layouts
// ------------------------------------------------------------------------------------------------

export const BY_FUND: LayoutTableSpec = {
  // The header's last line: "FUND  Actuals  Actuals  Budget  Budget  ..." (no "FUND" from FY 2026).
  start: /^\s*(FUND\s+)?Actuals\s+Actuals\s+Budget\s+Budget\b/,
  end: /^(TOTAL EXPENDITURES|ALL FUND EXPENDITURES)$/,
  columns: 5,
  // Fund-type headings and their subtotals ("Total", "Total Special Revenue Funds").
  skip: /^\s*(Total\b|(SPECIAL REVENUE|CAPITAL PROJECT|PROPRIETARY|PERMENANT|PERMANENT|PERPETUAL|FIDUCIARY)( FUNDS)?\s*$)/,
};

export const GF_REVENUE: LayoutTableSpec = {
  start: /^\s*REVENUE:/,
  end: /^TOTAL REVENUE$/,
  columns: 5,
};

export const GF_EXPENDITURE: LayoutTableSpec = {
  start: /^\s*EXPENDITURES:\s*$/,
  end: /^TOTAL EXPENDITURES$/,
  columns: 5,
};

const positionsLayout = (columns: number, general: boolean, end?: RegExp): LayoutTableSpec => ({
  start: general ? /^\s*(General Fund )?Division\s+Equivalent\b/ : /^\s*Other Funds\s+Equivalent\b/,
  end: end ?? (general ? /^Total$/ : /^Total Other Funds Staffing$/),
  columns,
});

/** The printed page number: the books' folios equal the PDF page index; this confirms it. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  const folio = /(?:Page\s+)?(\d+)$/.exec(last)?.[1];
  if (folio !== String(page))
    throw new Error(`${doc} p${page}: printed page "${last}" is not ${page}`);
  return `printed page ${page}`;
}

/** The title printed at the top of the page ("EXPENDITURE BY FUND SUMMARY", "BUDGET BY FUND"). */
function pageTitle(ctx: PlaceContext, doc: string, page: number, image?: string): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const head: string[] = [];
  for (const l of lines) {
    // Stop at the spaced-out banner some books print under the title ("G E N E R A L F U N D").
    if (!/^[A-Z][A-Z &-]+$/.test(l) || /\b[A-Z] [A-Z] [A-Z]\b/.test(l)) break;
    head.push(l);
  }
  if (head.length === 0 && image !== undefined) return image;
  if (head.length === 0) throw new Error(`${doc} p${page}: no printed title`);
  if (image !== undefined) throw new Error(`${doc} p${page}: the title is in the text after all`);
  return head.join(" ");
}

const columnHeader = (fiscalYear: number, stage: "Adopted" | "Proposed") =>
  `${fiscalYear} ${stage} Budget`;

// ------------------------------------------------------------------------------------------------
// Reading
// ------------------------------------------------------------------------------------------------

interface Read {
  byFund: BudgetTable;
  gfRevenue: BudgetTable;
  /** The General Fund department summary; null where it is not read. */
  gfSpending: BudgetTable | null;
  /** The General Fund's spending total. */
  gfTotal: BudgetValue;
}

function readBook(
  ctx: PlaceContext,
  book: CheyenneBook,
  fiscalYear: number,
  column: number,
  label: string,
  departments: boolean,
): Read {
  const doc = book.id;
  const fundPage = book.pages.byFund;
  const gfPage = book.pages.generalFund;
  const fundTitle = pageTitle(ctx, doc, fundPage, book.pages.imageTitles?.byFund);
  const gfTitle = pageTitle(ctx, doc, gfPage, book.pages.imageTitles?.generalFund);
  const common = { doc, precision: 1, aliases: ALIASES, column, columnLabel: label };
  const byFund = layoutTable(ctx, {
    ...common,
    id: "spending-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.allSpending.key,
    page: fundPage,
    pageLabel: pageLabel(ctx, doc, fundPage),
    title: fundTitle,
    layout: BY_FUND,
  });
  const gfMeta = { ...common, page: gfPage, pageLabel: pageLabel(ctx, doc, gfPage) };
  const gfRevenue = layoutTable(ctx, {
    ...gfMeta,
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.generalRevenue.key,
    title: `Budgeted revenue estimate (${gfTitle}: REVENUE)`,
    layout: GF_REVENUE,
  });
  // The General Fund line of the by-fund summary (and, where read, the department summary's
  // total, which must equal it).
  const gfLine = byFund.lines.find((l) => l.key === "general-fund");
  if (!gfLine)
    throw new Error(`${doc} FY ${fiscalYear}: the by-fund summary has no General Fund line`);
  if (!departments)
    return {
      byFund,
      gfRevenue,
      gfSpending: null,
      gfTotal: { amount: gfLine.amount, receipt: gfLine.receipt },
    };
  const gfSpending = layoutTable(ctx, {
    ...gfMeta,
    id: "general-fund-spending-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.generalSpending.key,
    title: `${gfTitle}: EXPENDITURES`,
    layout: GF_EXPENDITURE,
  });
  if (gfLine.amount !== gfSpending.total.amount)
    throw new Error(
      `${doc} FY ${fiscalYear}: the by-fund summary's General Fund (${gfLine.amount}) is not the department summary's total (${gfSpending.total.amount})`,
    );
  return { byFund, gfRevenue, gfSpending, gfTotal: gfSpending.total };
}

/** All-funds and General Fund totals of a book's column, for the restatement comparisons. */
function headline(ctx: PlaceContext, book: CheyenneBook, column: number) {
  const fund = parseLayoutTable(ctx.pageText(book.id, book.pages.byFund), BY_FUND);
  const gf = fund.filter((r) => r.label === "GENERAL FUND");
  const value = (n: number | null, what: string) => {
    if (n === null) throw new Error(`${book.id}: ${what} prints a dash`);
    return n;
  };
  if (gf.length !== 1 || gf[0] === undefined)
    throw new Error(`${book.id}: the by-fund summary has ${gf.length} GENERAL FUND rows`);
  return {
    all: value(cellValue(totalRowOf(fund), column), "the all-funds total"),
    general: value(cellValue(gf[0], column), "the General Fund line"),
  };
}

/**
 * Differences of a dollar between a book's figure and the next book's restatement of it are the
 * books' rounding (FY 2021 all funds $103,432,750 against $103,432,751; FY 2022 General Fund
 * $53,893,219 against $53,893,220; FY 2026 all funds $154,874,481 against $154,874,480). Any larger
 * difference stops the place.
 */
const ROUNDING = 1;

function compareTotals(
  a: { all: number; general: number },
  b: { all: number; general: number },
  what: string,
): void {
  for (const k of ["all", "general"] as const)
    if (Math.abs(a[k] - b[k]) > ROUNDING)
      throw new Error(
        `${what}: ${k === "all" ? "all funds" : "General Fund"} ${a[k]} against ${b[k]}`,
      );
}

/** The restatement comparison, for the snapshot's notes; throws when the totals differ. */
function restatementNote(ctx: PlaceContext, s: SnapshotSpec): string {
  if (s.role === "budget_year") {
    const next = BOOKS.find((b) => b.fiscalYear === s.fiscalYear + 1);
    if (!next) return "No later book restates this year's adopted budget yet.";
    const ours = headline(ctx, s.book, 3);
    const theirs = headline(ctx, next, 2);
    compareTotals(ours, theirs, `FY ${s.fiscalYear} against the FY ${next.fiscalYear} book`);
    return `The FY ${fyLabel(next.fiscalYear)} book restates the same totals in its "${s.fiscalYear} Adopted Budget" column (all funds ${dollars(theirs.all)}, General Fund ${dollars(theirs.general)}).`;
  }
  const own = bookFor(s.fiscalYear);
  const theirs = headline(ctx, own, 3);
  const ours = headline(ctx, s.book, 2);
  compareTotals(ours, theirs, `FY ${s.fiscalYear} restated against its own book`);
  return `The FY ${fyLabel(s.fiscalYear)} book's own "${s.fiscalYear} Proposed Budget" column prints the same totals (all funds ${dollars(theirs.all)}, General Fund ${dollars(theirs.general)}): the book the City posts as adopted carries the adopted figures under a "Proposed" heading, so the Mayor's proposal as filed on May 1 is not recorded.`;
}

function positionsOf(
  ctx: PlaceContext,
  s: SnapshotSpec,
  label: string,
): { tables: BudgetTable[]; totals: BudgetTotal[] } {
  if (!s.positions) return { tables: [], totals: [] };
  const { column, columns } = s.positions;
  const doc = s.book.id;
  const gp = s.book.pages.generalPositions;
  const op = s.book.pages.otherPositions;
  if (gp === undefined || op === undefined) throw new Error(`${doc}: no staffing pages`);
  const columnLabel = `${label} Full-Time Equivalent`;
  // The staffing summaries print FTE to tenths.
  const common = { doc, precision: 0.1, aliases: ALIASES, column, columnLabel };
  const general = layoutTable(ctx, {
    ...common,
    id: "positions-general-fund-by-division",
    measure: "positions",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.generalPositions.key,
    page: gp,
    pageLabel: pageLabel(ctx, doc, gp),
    title: pageTitle(ctx, doc, gp),
    layout: positionsLayout(columns, true),
  });
  const otherTitle = pageTitle(ctx, doc, op);
  const otherLabel = pageLabel(ctx, doc, op);
  const other = layoutTable(ctx, {
    ...common,
    id: "positions-other-funds-by-fund",
    measure: "positions",
    scope: "non_general_fund",
    dimension: "fund",
    basisKey: BASIS.otherPositions.key,
    page: op,
    pageLabel: otherLabel,
    title: otherTitle,
    layout: positionsLayout(columns, false),
  });
  // "Total City Staffing", the line under the other funds' total.
  const rows = parseLayoutTable(
    ctx.pageText(doc, op),
    positionsLayout(columns, false, /^Total City Staffing$/),
  );
  const row = totalRowOf(rows);
  const amount = cellValue(row, column);
  if (amount === null) throw new Error(`${doc} p${op}: Total City Staffing prints a dash`);
  const all: BudgetValue = {
    amount,
    receipt: {
      doc,
      page: op,
      pageLabel: otherLabel,
      table: otherTitle,
      row: row.label,
      column: columnLabel,
    },
  };
  return {
    tables: [general, other],
    totals: [
      totalOf(general, BASIS.generalPositions.text),
      totalOf(other, BASIS.otherPositions.text),
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: BASIS.allPositions.key,
        basis: BASIS.allPositions.text,
        value: all,
      },
    ],
  };
}

function snapshotOf(ctx: PlaceContext, s: SnapshotSpec): BudgetSnapshot {
  const label = columnHeader(s.fiscalYear, "Adopted");
  const read = readBook(ctx, s.book, s.fiscalYear, s.column, label, s.departments);
  const gfTotal: BudgetTotal = {
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS.generalSpending.key,
    basis: BASIS.generalSpending.text,
    value: read.gfTotal,
  };
  const positions = positionsOf(ctx, s, String(s.fiscalYear));
  return {
    id: `fy${s.fiscalYear}-adopted`,
    fiscalYear: s.fiscalYear,
    stage: "adopted",
    stageLabel: s.stageLabel,
    role: s.role,
    columnLabel: label,
    totals: [
      totalOf(read.byFund, BASIS.allSpending.text),
      gfTotal,
      totalOf(read.gfRevenue, BASIS.generalRevenue.text),
      ...positions.totals,
    ],
    tables: [
      read.byFund,
      ...(read.gfSpending ? [read.gfSpending] : []),
      read.gfRevenue,
      ...positions.tables,
    ],
    notes: [...s.notes, restatementNote(ctx, s)],
  };
}

// ------------------------------------------------------------------------------------------------
// Dates: each year's own book's budget calendar. The calendar prints no year: it is the year the
// fiscal year starts in. Every date is as scheduled; no document read confirms the day held.
// ------------------------------------------------------------------------------------------------

interface Calendar {
  /** "May 1 Budget to City Council" (the FY 2021 book: "Budget to Council"). */
  filed: string;
  notice: { day: number; quote: string };
  hearing: { day: number; quote: string };
}

const CALENDAR: Record<number, Calendar> = {
  2026: {
    filed: "May 1 Budget to City Council",
    notice: { day: 31, quote: "May 31 Notice of hearing published in newspaper with budget" },
    hearing: { day: 9, quote: "June 9 City Council Meeting – Public Hearing and 3rd Reading" },
  },
  2025: {
    filed: "May 1 Budget to City Council",
    notice: { day: 1, quote: "June 1 Notice of hearing published in newspaper with" },
    hearing: { day: 10, quote: "June 10 City Council Meeting – Public Hearing and 3rd" },
  },
  2024: {
    filed: "May 1 Budget to City Council",
    notice: { day: 27, quote: "May 27 Notice of hearing published in newspaper with" },
    hearing: { day: 12, quote: "June 12 City Council Meeting – Public Hearing and 3rd Read-" },
  },
  2023: {
    filed: "May 1 Budget to City Council",
    notice: {
      day: 28,
      quote: "May 28 Notice of hearing published in newspaper with budget summary",
    },
    hearing: { day: 13, quote: "June 13 City Council Meeting – Public Hearing and 3rd Reading" },
  },
  2022: {
    filed: "May 1 Budget to City Council",
    notice: {
      day: 29,
      quote: "May 29 Notice of hearing published in newspaper with budget summary",
    },
    hearing: { day: 14, quote: "June 14 City Council Meeting – Public Hearing and 3rd Reading" },
  },
  2021: {
    filed: "May 1 Budget to Council",
    notice: {
      day: 30,
      quote: "May 30 Notice of hearing published in newspaper with budget summary",
    },
    hearing: { day: 8, quote: "June 8 City Council Meeting – Public Hearing and 3rd Reading" },
  },
};

function eventsFor(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const book = bookFor(fiscalYear);
  const c = CALENDAR[fiscalYear];
  if (!c) throw new Error(`No calendar for FY ${fiscalYear}`);
  const year = fiscalYear - 1;
  const page = book.pages.calendar;
  const cite = (quote: string) => ({
    doc: book.id,
    page,
    pageLabel: pageLabel(ctx, book.id, page),
    table: "Budget process calendar",
    row: null,
    column: null,
    quote,
  });
  const noticeMonth = c.notice.day >= 20 ? 5 : 6;
  const monthName = (m: number) => (m === 5 ? "May" : "June");
  const iso = (m: number, d: number) =>
    `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const hearingWords = `June ${c.hearing.day}, ${year}`;
  return [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: iso(5, 1),
      label: `The Mayor's budget goes to the City Council (budget calendar, May 1, ${year})`,
      status: "scheduled",
      receipt: cite(c.filed),
    }),
    quotedEvent(ctx, {
      kind: "notice_published",
      date: iso(noticeMonth, c.notice.day),
      label: `Notice of the budget hearing published in the newspaper with a budget summary (budget calendar, ${monthName(noticeMonth)} ${c.notice.day}, ${year})`,
      status: "scheduled",
      receipt: cite(c.notice.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: iso(6, c.hearing.day),
      label: `City Council public hearing on the budget (budget calendar, ${hearingWords})`,
      status: "scheduled",
      receipt: cite(c.hearing.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: iso(6, c.hearing.day),
      label: `Third reading of the budget ordinance, when the Governing Body adopts the budget (budget calendar, ${hearingWords})`,
      status: "scheduled",
      receipt: cite(c.hearing.quote),
    }),
  ];
}

const CYCLE_NOTE =
  "The Mayor's proposed budget, sent to the City Council on May 1, is not recorded: the City posts only the book it labels adopted, and the Council's agenda packets are on cheyenne.granicus.com, whose robots.txt disallows every agent. The dates are the book's budget calendar, as scheduled; no document read confirms the day the Council held the hearing and adopted the budget.";

/**
 * Why FY 2026 and FY 2027 are not recorded, on the latest recorded cycle. Kept here so the
 * reasoning sits with the code that would read those years.
 */
export const LATER_YEARS_NOTE = [
  'FY 2020-21 and 2021-22 are not recorded yet. Their books are the adopted edition (columns headed "2021 Adopted Budget" and "2022 Adopted Budget"), and so are the FY 2022-23 book\'s restatements of them, but those books\' pages cannot pass the second reading: pdfplumber reads them one character at a time, and the pdftotext -raw re-read puts each figure after a "$" on a line of its own. The request is in the requests log; nothing is recorded until the figures can be confirmed.',
  'FY 2025-26 is not recorded yet. Its adopted figures would be read from the FY 2026-27 book (column "2026 Adopted Budget", which restates the same totals as the FY 2025-26 book: all funds $154,874,480, General Fund $74,517,876), whose pages have the same second-reading problem.',
  'FY 2026-27 is not recorded either. Its only book, posted as "FY2027-Adopted Budget" (cover "2027 ADOPTED BUDGET", file produced June 8, 2026, the day of the public hearing and third reading), heads the budget year\'s column "2027 Proposed Budget" and opens with the Mayor\'s May 1 message presenting "our recommended balanced budget". It is not the May 1 proposal: the message gives General Fund revenues of $82,765,026, as does the book\'s own General Fund revenue detail (printed page 73), but its summaries print $83,765,026 (printed pages 48 and 62), with $3,071,857 rather than $2,071,857 from reserves; the City\'s quarterly report for July to September 2026 gives the General Fund budget as $83,765,026, "including $3,071,857 approved by the Governing Body for use from reserves". So the book looks like the adopted budget under stale "Proposed" headings, but a stage its headings contradict is not taken, and no later book restates it yet. The FY 2027-28 book\'s "2027 Adopted Budget" column will settle it.',
];

const YEARS = [2025, 2024, 2023] as const;

function cycleFor(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fyLabel(fiscalYear)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: eventsFor(ctx, fiscalYear),
    snapshots: SPECS.filter((s) => s.fiscalYear === fiscalYear).map((s) => snapshotOf(ctx, s)),
    notes: fiscalYear === YEARS[0] ? [CYCLE_NOTE, ...LATER_YEARS_NOTE] : [CYCLE_NOTE],
  };
}

const DIFFERENCES = [
  "Plan against spending: the adopted budget is set before the year; Census counts what was spent.",
  "Capital from earlier years: the specific purpose option tax (sixth-penny) and one percent sales tax funds budget little in a year (FY 2024: $498,837 for the specific purpose option tax), while projects approved and funded in earlier years are spent over several years; the books' actual columns show $18.2 million spent from the specific purpose option tax fund in FY 2024. Census counts that spending; the year's budget does not.",
  "The all-funds budget counts transfers between funds in both funds (the General Fund's transfers to the civic center, ice and events center, transit and self-insurance funds), and the fleet maintenance fund budgets again what the departments pay it; Census counts each dollar once.",
  "Water and sewer (the Board of Public Utilities) are outside the book's fund summary, and Census counts them as utility spending outside general expenditure, so they affect neither side.",
  "The self-insurance fund (employee health care) is not in the FY 2023 and 2024 all-funds summaries as adopted; it is added from FY 2025.",
  "The budget is below Census general expenditure (ratios of about 0.8) mainly because of the capital spent from earlier years' sales tax funds, above.",
];

export const CHEYENNE: PlaceBudgetSpec = {
  placeId: "5613900",
  placeName: "Cheyenne",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycleFor(ctx, fy)),
  census: {
    comparisons: [2024, 2023].map((fy) => ({
      fiscalYear: fy,
      cycle: `fy${fy}`,
      snapshot: `fy${fy}-adopted`,
      differences: DIFFERENCES,
    })),
    unavailable: null,
  },
};
