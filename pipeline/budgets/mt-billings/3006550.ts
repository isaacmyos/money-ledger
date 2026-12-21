// The City of Billings, Montana (3006550). The fiscal year runs July 1 to June 30 and is named for
// the year it ends: FY 2026-27 is fiscal 2027. The City Administrator's preliminary budget goes to
// the City Council in May and June; the Council holds the public hearing on the budget and adopts
// it in late June. The Finance Department publishes one book a year, the "Operating Budget &
// 5-Year Capital Improvement Plan" (./documents.ts).
//
// What each book gives (./books.ts reads the pages), all in whole dollars:
// - SUMMARY ALL FUNDS OPERATING BUDGET, by fund type: TOTAL EXPENDITURES and TOTAL REVENUES of
//   the General, special revenue, debt service, capital projects, enterprise, internal service and
//   permanent funds;
// - the same summary for the whole City: revenue by class and expenditure by category, with
//   TOTAL REVENUES and TOTAL EXPENDITURES;
// - GENERAL OPERATING FUND SUMMARY: General Fund revenue by class and expenditure by category;
// - GENERAL OPERATING FUND, FUND 0100: General Fund expenditure by department.
// Revenue is recorded as "Budgeted revenue estimate (<table>)".
//
// The stage: the covers print no edition, the budget messages are adapted each year from the City
// Administrator's preliminary budget message (some keep "proposed" wording), and every General Fund
// page heads its budget-year column "APPROVED" whatever the edition. So no stage is taken from a
// column header. Each book's edition is read from when and how it was issued (documents.ts,
// `evidence`), and the place file requires the next year's book to restate the same totals as that
// year's approved budget (`restatementCheck`). The FY 2025 book's edition is not certain (it was
// produced two weeks before the hearing), so FY 2025's approved figures are read from the FY 2026
// book's restatement (role prior_year_restated) and the FY 2025 book is cited for its calendar only.
//
// Not recorded, and why: the City Administrator's preliminary (proposed) budgets, which are filed
// with the Council's agendas on destinyhosted.com, whose robots.txt disallows every agent, and are
// not posted on billingsmt.gov; positions (the books print each department's staffing as charts,
// with no citywide FTE table); all-funds spending by department (printed only as a chart); the
// Capital Improvement Plan's five-year project totals (a plan, not the year's appropriation).
import type {
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  FUND_TYPES,
  folio,
  pageTitle,
  readColumnTable,
  readFundTypeTotals,
  type ColumnTable,
  type Printed,
} from "./books.ts";
import { BOOKS, DOCUMENTS, bookFor } from "./documents.ts";
import { itemAt } from "../../../shared/must.ts";

type Book = (typeof BOOKS)[number];

/** Renames that need judgment: none (names are kept as each book prints them). */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  allSpending: {
    key: "billings-all-funds",
    text: "All budgeted City funds, as the book's Summary, All Funds, Operating Budget prints them: the General Fund and the special revenue (Public Safety, streets, storm sewer, library, tax increment and others), debt service, capital projects, enterprise (water, wastewater, solid waste, airport, transit, parking), internal service and permanent funds, with capital outlay and debt service. Interfund transfers count in both the paying and the receiving fund, and the internal service funds (fleet, information technology, health benefits, insurance, facilities, public works administration and engineering) budget again what the departments pay them. Fund balances are not spending",
  },
  generalSpending: {
    key: "billings-general-fund",
    text: "The General Fund (fund 0100), including its transfers out (the largest use of General Fund revenue, the book says, is the transfer to the Public Safety Fund; other transfers go to the library, planning and other funds), as the General Operating Fund pages print it",
  },
  allRevenue: {
    key: "billings-all-funds-revenue",
    text: "Budgeted revenue estimate of all budgeted City funds, including interfund transfers in and debt proceeds, as the Summary, All Funds, Operating Budget prints it; beginning fund balances and working capital are not included",
  },
  generalRevenue: {
    key: "billings-general-fund-revenue",
    text: "Budgeted revenue estimate of the General Fund (fund 0100), as the General Operating Fund Summary prints it; the beginning fund balance is not included",
  },
} as const;

const yy = (fiscalYear: number) => String(fiscalYear).slice(2);
const fyLabel = (fiscalYear: number) => `${fiscalYear - 1}-${yy(fiscalYear)}`;

/** Which columns of a book's summary pages hold one snapshot's year. */
interface SnapshotSpec {
  fiscalYear: number;
  role: BudgetSnapshot["role"];
  book: Book;
  stageLabel: string;
  /** 0-based columns of the all-funds summary, the General Fund summary and the fund 0100 page. */
  allFunds: number;
  generalSummary: number;
  generalFund: number;
  /** The fund-type page shows only the budget year. */
  fundTypes: boolean;
  notes: string[];
}

function budgetYear(fiscalYear: number): SnapshotSpec {
  const book = bookFor(fiscalYear);
  if (book.evidence === null) throw new Error(`${book.id}: its edition is not established`);
  return {
    fiscalYear,
    role: "budget_year",
    book,
    stageLabel: "Approved budget (adopted by the City Council)",
    allFunds: 0,
    generalSummary: 0,
    generalFund: 4,
    fundTypes: true,
    notes: [`Edition: ${book.evidence}`],
  };
}

function restated(fiscalYear: number, why: string): SnapshotSpec {
  const book = bookFor(fiscalYear + 1);
  if (book.evidence === null) throw new Error(`${book.id}: its edition is not established`);
  return {
    fiscalYear,
    role: "prior_year_restated",
    book,
    stageLabel: `Approved budget (as the FY ${fyLabel(fiscalYear + 1)} book restates it)`,
    allFunds: 1,
    generalSummary: 1,
    generalFund: 2,
    fundTypes: false,
    notes: [why],
  };
}

const SPECS: SnapshotSpec[] = [
  budgetYear(2027),
  budgetYear(2026),
  restated(
    2025,
    'The FY 2025 book on the City\'s page is not read for figures: its budget message is dated June 10, 2024 and speaks of "this proposed balanced budget", and the file was produced on June 11, 2024, two weeks before the public hearing and adoption set for June 24, 2024, though its pages are footed "FY25 Adopted Budget Overview". The approved FY 2025 figures are read from the FY 2026 book, whose General Fund summary heads the year\'s column "APPROVED BUDGET FY 25" and whose all-funds summary heads it "BUDGET FY 25" (the year\'s budget, before amendments, against the FY 2026 budget). The departments are read from the FY 2026 book\'s General Fund page, column "BUDGET FY 25", whose total equals the approved General Fund budget.',
  ),
  budgetYear(2024),
  budgetYear(2023),
  budgetYear(2022),
];

/**
 * Differences between a book's budget-year totals and the next book's restatement of them,
 * declared and checked exactly; any other difference stops the place.
 */
const RESTATEMENT_DIFFERENCES: Record<
  number,
  Partial<Record<"allSpending" | "allRevenue" | "generalSpending" | "generalRevenue", number>>
> = {
  // The FY 2027 book restates FY 2026's Operation & Maintenance $300 lower and its revenue
  // $1,477,558 lower (special assessments $1,677,378 lower, taxes $200,000 higher, and other small
  // changes); the General Fund is the same.
  2026: { allSpending: 421_972_827, allRevenue: 434_656_148 },
};

interface Pages {
  fundTypes: ReturnType<typeof readFundTypeTotals> | null;
  allFunds: ColumnTable;
  generalSummary: ColumnTable;
  generalFund: ColumnTable;
}

function readPages(ctx: PlaceContext, book: Book, fundTypes: boolean): Pages {
  const text = (page: number) => ({ page, text: ctx.pageText(book.id, page) });
  return {
    fundTypes: fundTypes ? readFundTypeTotals(text(book.pages.fundTypes)) : null,
    allFunds: readColumnTable(text(book.pages.allFunds)),
    generalSummary: readColumnTable(text(book.pages.generalSummary)),
    generalFund: readColumnTable(text(book.pages.generalFund)),
  };
}

const amountOf = (p: Printed | undefined, what: string): number => {
  if (p?.amount === null || p?.amount === undefined) throw new Error(`${what} prints no figure`);
  return p.amount;
};

/** Totals of a book's budget year (column 0) or prior year (column 1). */
function headline(pages: Pages, column: 0 | 1) {
  return {
    allSpending: amountOf(pages.allFunds.expenditures.total[column], "all-funds spending"),
    allRevenue: amountOf(pages.allFunds.revenues.total[column], "all-funds revenue"),
    generalSpending: amountOf(
      pages.generalSummary.expenditures.total[column],
      "General Fund spending",
    ),
    generalRevenue: amountOf(pages.generalSummary.revenues.total[column], "General Fund revenue"),
  };
}

/** The next approved book must restate the year's totals (or differ only as declared). */
function restatementCheck(ctx: PlaceContext, s: SnapshotSpec, own: Pages): string | null {
  const next = BOOKS.find((b) => b.fiscalYear === s.fiscalYear + 1 && b.evidence !== null);
  if (!next) return null;
  const theirs = headline(readPages(ctx, next, false), 1);
  const ours = headline(own, 0);
  const declared = RESTATEMENT_DIFFERENCES[s.fiscalYear] ?? {};
  const differences: string[] = [];
  for (const k of Object.keys(ours) as (keyof typeof ours)[]) {
    const expected = declared[k] ?? ours[k];
    if (theirs[k] !== expected)
      throw new Error(
        `FY ${s.fiscalYear} ${k}: the FY ${next.fiscalYear} book restates ${theirs[k]}, expected ${expected}`,
      );
    if (declared[k] !== undefined)
      differences.push(
        `${k === "allSpending" ? "all-funds spending" : "all-funds revenue"} $${theirs[k].toLocaleString("en-US")} against $${ours[k].toLocaleString("en-US")} here`,
      );
  }
  return differences.length === 0
    ? `The FY ${fyLabel(next.fiscalYear)} book restates the same all-funds and General Fund totals as the year's approved budget.`
    : `The FY ${fyLabel(next.fiscalYear)} book restates the year's approved General Fund totals unchanged and differs on ${differences.join(" and ")}; the figures are recorded as this book prints them.`;
}

function lineOf(
  s: SnapshotSpec,
  page: number,
  table: string,
  p: Printed,
  original: string,
  column: string,
  ctx: PlaceContext,
): BudgetLine | null {
  if (p.amount === null || p.amount === 0) return null; // a dash or blank: none that year
  const { name: tidy, key } = normalizeLabel(original, ALIASES);
  return {
    key,
    name: tidy,
    original,
    amount: p.amount,
    receipt: {
      doc: s.book.id,
      page,
      pageLabel: folio(ctx.pageText(s.book.id, page), page),
      table,
      row: p.label,
      column,
    },
  };
}

interface TableInput {
  id: string;
  measure: "spending" | "revenue";
  scope: "all_funds" | "general_fund";
  dimension: BudgetTable["dimension"];
  basisKey: string;
  title: string;
  /** The printed table title (receipts). */
  printed: string;
  /** `original`: the line's name as printed where it is not the row label (a fund type's column header). */
  lines: { page: number; printed: Printed; column: string; original?: string }[];
  total: { page: number; printed: Printed; column: string };
}

function tableOf(ctx: PlaceContext, s: SnapshotSpec, t: TableInput): BudgetTable {
  const lines = t.lines
    .map((l) =>
      lineOf(s, l.page, t.printed, l.printed, l.original ?? l.printed.label, l.column, ctx),
    )
    .filter((l): l is BudgetLine => l !== null);
  return {
    id: t.id,
    measure: t.measure,
    scope: t.scope,
    dimension: t.dimension,
    basisKey: t.basisKey,
    precision: 1,
    title: t.title,
    total: {
      amount: amountOf(t.total.printed, `${t.id} total`),
      receipt: {
        doc: s.book.id,
        page: t.total.page,
        pageLabel: folio(ctx.pageText(s.book.id, t.total.page), t.total.page),
        table: t.printed,
        row: t.total.printed.label,
        column: t.total.column,
      },
    },
    lines,
  };
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

function expectColumn(table: ColumnTable, index: number, label: string, what: string): string {
  if (table.columns[index] !== label)
    throw new Error(`${what}: column ${index} is "${table.columns[index]}", not "${label}"`);
  return label;
}

function snapshotOf(ctx: PlaceContext, s: SnapshotSpec): BudgetSnapshot {
  const id = `fy${s.fiscalYear}-adopted`;
  const pages = readPages(ctx, s.book, s.fundTypes);
  const y = yy(s.fiscalYear);
  const {
    fundTypes: ftPage,
    allFunds: afPage,
    generalSummary: gsPage,
    generalFund: gfPage,
  } = s.book.pages;
  const afColumn = expectColumn(pages.allFunds, s.allFunds, `BUDGET FY ${y}`, `${id} all funds`);
  const gsColumn = expectColumn(
    pages.generalSummary,
    s.generalSummary,
    `APPROVED BUDGET FY ${y}`,
    `${id} General Fund summary`,
  );
  const gfColumn = expectColumn(
    pages.generalFund,
    s.generalFund,
    s.role === "budget_year" ? `APPROVED FY ${y}` : `BUDGET FY ${y}`,
    `${id} fund 0100`,
  );
  const allTitle = pageTitle(ctx.pageText(s.book.id, afPage), 4);
  const gsTitle = pageTitle(ctx.pageText(s.book.id, gsPage), 4);
  const gfTitle = pageTitle(ctx.pageText(s.book.id, gfPage), 3);
  const rows = (table: ColumnTable["revenues"], col: number, page: number, column: string) =>
    table.rows.map((r) => ({ page, printed: itemAt(r, col), column }));
  const totalAt = (table: ColumnTable["revenues"], col: number, page: number, column: string) => ({
    page,
    printed: itemAt(table.total, col),
    column,
  });

  // Each fund type's figure is in the TOTAL row, under the fund type's column header.
  const byType = (printed: Printed[]) =>
    printed.map((p, k) => ({
      page: ftPage,
      printed: p,
      column: itemAt(FUND_TYPES, k),
      original: itemAt(FUND_TYPES, k),
    }));
  const tables: BudgetTable[] = [];
  const allCategory = tableOf(ctx, s, {
    id: `${id}-all-funds-by-category`,
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS.allSpending.key,
    title: `${allTitle}: EXPENDITURES`,
    printed: allTitle,
    lines: rows(pages.allFunds.expenditures, s.allFunds, afPage, afColumn),
    total: totalAt(pages.allFunds.expenditures, s.allFunds, afPage, afColumn),
  });
  tables.push(allCategory);
  if (pages.fundTypes) {
    const ftTitle = pageTitle(ctx.pageText(s.book.id, ftPage), 4);
    if (ftTitle !== allTitle) throw new Error(`${id}: fund-type page titled "${ftTitle}"`);
    const general = pages.fundTypes.expenditures[0]?.amount;
    if (general !== gsPageTotal(pages, s.generalSummary))
      throw new Error(`${id}: the fund-type page's General column is not the General Fund total`);
    tables.push(
      tableOf(ctx, s, {
        id: `${id}-all-funds-by-fund-type`,
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.allSpending.key,
        title: `${allTitle}: TOTAL EXPENDITURES by fund type`,
        printed: allTitle,
        lines: byType(pages.fundTypes.expenditures),
        total: totalAt(pages.allFunds.expenditures, s.allFunds, afPage, afColumn),
      }),
    );
  }
  const generalDepartments = tableOf(ctx, s, {
    id: `${id}-general-fund-by-department`,
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.generalSpending.key,
    title: `${gfTitle}: EXPENDITURES`,
    printed: gfTitle,
    lines: rows(pages.generalFund.expenditures, s.generalFund, gfPage, gfColumn),
    total: totalAt(pages.generalFund.expenditures, s.generalFund, gfPage, gfColumn),
  });
  const generalCategory = tableOf(ctx, s, {
    id: `${id}-general-fund-by-category`,
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS.generalSpending.key,
    title: `${gsTitle}: EXPENDITURES`,
    printed: gsTitle,
    lines: rows(pages.generalSummary.expenditures, s.generalSummary, gsPage, gsColumn),
    total: totalAt(pages.generalSummary.expenditures, s.generalSummary, gsPage, gsColumn),
  });
  tables.push(generalDepartments, generalCategory);
  // The General Fund's spending total is the summary's (the column named APPROVED BUDGET).
  const allRevenue = tableOf(ctx, s, {
    id: `${id}-all-funds-revenue-by-class`,
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: BASIS.allRevenue.key,
    title: `Budgeted revenue estimate (${allTitle}: REVENUES)`,
    printed: allTitle,
    lines: rows(pages.allFunds.revenues, s.allFunds, afPage, afColumn),
    total: totalAt(pages.allFunds.revenues, s.allFunds, afPage, afColumn),
  });
  tables.push(allRevenue);
  if (pages.fundTypes) {
    tables.push(
      tableOf(ctx, s, {
        id: `${id}-all-funds-revenue-by-fund-type`,
        measure: "revenue",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.allRevenue.key,
        title: `Budgeted revenue estimate (${allTitle}: TOTAL REVENUES by fund type)`,
        printed: allTitle,
        lines: byType(pages.fundTypes.revenues),
        total: totalAt(pages.allFunds.revenues, s.allFunds, afPage, afColumn),
      }),
    );
  }
  const generalRevenue = tableOf(ctx, s, {
    id: `${id}-general-fund-revenue-by-class`,
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.generalRevenue.key,
    title: `Budgeted revenue estimate (${gsTitle}: REVENUES)`,
    printed: gsTitle,
    lines: rows(pages.generalSummary.revenues, s.generalSummary, gsPage, gsColumn),
    total: totalAt(pages.generalSummary.revenues, s.generalSummary, gsPage, gsColumn),
  });
  tables.push(generalRevenue);

  const totals: BudgetTotal[] = [
    totalOf(allCategory, BASIS.allSpending.text),
    totalOf(generalCategory, BASIS.generalSpending.text),
    totalOf(allRevenue, BASIS.allRevenue.text),
    totalOf(generalRevenue, BASIS.generalRevenue.text),
  ];
  const notes = [...s.notes];
  if (s.role === "budget_year") {
    const restatement = restatementCheck(ctx, s, pages);
    notes.push(
      restatement ??
        "No later book on the City's page restates this year's approved budget yet, so its totals are not yet confirmed by a restatement.",
    );
  } else {
    // The FY 2025 book's own budget-year figures, for comparison only (none is recorded).
    const own = headline(readPages(ctx, bookFor(s.fiscalYear), false), 0);
    const here = headline(pages, 1);
    const same = (Object.keys(own) as (keyof typeof own)[]).every((k) => own[k] === here[k]);
    notes.push(
      same
        ? `These totals equal the FY ${fyLabel(s.fiscalYear)} book's own budget-year figures (all funds $${here.allSpending.toLocaleString("en-US")}, General Fund $${here.generalSpending.toLocaleString("en-US")}), so the approved budget is the one that book prints, whichever edition it is.`
        : `These totals differ from the FY ${fyLabel(s.fiscalYear)} book's own budget-year figures (all funds $${own.allSpending.toLocaleString("en-US")}, General Fund $${own.generalSpending.toLocaleString("en-US")}).`,
    );
  }
  return {
    id,
    fiscalYear: s.fiscalYear,
    stage: "adopted",
    stageLabel: s.stageLabel,
    role: s.role,
    columnLabel: gsColumn,
    totals,
    tables,
    notes,
  };
}

function gsPageTotal(pages: Pages, column: number): number | null {
  return pages.generalSummary.expenditures.total[column]?.amount ?? null;
}

// ------------------------------------------------------------------------------------------------
// Dates: each book's budget calendar (scheduled dates, no year printed: the calendar's year is the
// one the fiscal year starts in) and its budget message (the fiscal year's start).
// ------------------------------------------------------------------------------------------------

/** The days the calendar sets in June: the preliminary budget to the City Clerk, and the hearing and adoption. */
const CALENDAR: Record<number, { filed: number; adopted: number; dash: string }> = {
  2022: { filed: 10, adopted: 28, dash: "‐" },
  2023: { filed: 9, adopted: 28, dash: "‐" },
  2024: { filed: 9, adopted: 26, dash: "‐" },
  2025: { filed: 10, adopted: 24, dash: "‐" },
  2026: { filed: 9, adopted: 23, dash: "-" },
  2027: { filed: 9, adopted: 22, dash: "-" },
};

const YEAR_BOUNDS = ["June", "July"];
const inWords = (month: 0 | 1, day: number, year: number) =>
  `${YEAR_BOUNDS[month]} ${day}, ${year}`;

function eventsFor(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const book = bookFor(fiscalYear);
  const c = CALENDAR[fiscalYear];
  if (!c) throw new Error(`No calendar for FY ${fiscalYear}`);
  const year = fiscalYear - 1;
  const calendarPage = book.pages.calendar;
  const calendarLabel = folio(ctx.pageText(book.id, calendarPage), calendarPage);
  const table = `${fiscalYear} Budget Calendar for the City of Billings`;
  const cite = (page: number, pageLabel: string, t: string, quote: string) => ({
    doc: book.id,
    page,
    pageLabel,
    table: t,
    row: null,
    column: null,
    quote,
  });
  const iso = (month: 6 | 7, day: number) =>
    `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const hearingQuote = `Public Hearing on Budget and Fees/Assessments. Adopt Final Budget. Adopt Fees and ${c.adopted}${c.dash}Jun`;
  const messagePage = book.pages.message;
  return [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: iso(6, c.filed),
      label: `City Administrator's preliminary budget and the fee and assessment resolutions due to the City Clerk (budget calendar, ${inWords(0, c.filed, year)})`,
      status: "scheduled",
      receipt: cite(
        calendarPage,
        calendarLabel,
        table,
        `${c.filed}${c.dash}Jun Preliminary Budget and Fee/Assessment Resolutions to City Clerk`,
      ),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: iso(6, c.adopted),
      label: `City Council public hearing on the budget and fees and assessments (budget calendar, ${inWords(0, c.adopted, year)})`,
      status: "scheduled",
      receipt: cite(calendarPage, calendarLabel, table, hearingQuote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: iso(6, c.adopted),
      label: `City Council adopts the final budget (budget calendar, ${inWords(0, c.adopted, year)})`,
      status: "scheduled",
      receipt: cite(calendarPage, calendarLabel, table, hearingQuote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: iso(7, 1),
      label: `Fiscal year ${fyLabel(fiscalYear)} begins (${inWords(1, 1, year)})`,
      status: "held",
      receipt: cite(
        messagePage,
        folio(ctx.pageText(book.id, messagePage), messagePage),
        "Budget message",
        `The effective date of this budget is July 1, ${year}`,
      ),
    }),
  ];
}

const CYCLE_NOTE =
  "The City Administrator's preliminary budget is not recorded: it is filed with the City Council's agendas on destinyhosted.com, whose robots.txt disallows every agent, and it is not posted on billingsmt.gov. The dates are the book's budget calendar, as scheduled; no document read confirms the day the Council held the hearing and adopted the budget.";

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

function cycleFor(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const notes = [CYCLE_NOTE];
  if (fiscalYear === 2025)
    notes.push(
      "The FY 2025 book is cited for its budget calendar and the fiscal year's start only; its figures are recorded at neither stage (see the snapshot's notes).",
    );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fyLabel(fiscalYear)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: eventsFor(ctx, fiscalYear),
    snapshots: SPECS.filter((s) => s.fiscalYear === fiscalYear).map((s) => snapshotOf(ctx, s)),
    notes,
  };
}

const DIFFERENCES = [
  "Plan against spending: the approved budget is set before the year; Census counts what was spent.",
  "The all-funds budget counts interfund transfers in both funds (the General Fund's largest use is its transfer to the Public Safety Fund, which spends it again), and the internal service funds (fleet, information technology, health benefits, insurance, facilities, public works administration and engineering) budget again what the departments pay them; Census counts each dollar once.",
  "The water utility and MET Transit are in the budget; Census counts them as utility spending, outside general expenditure.",
  "The budget's debt service pays principal as well as interest; Census general expenditure counts interest on general debt and not principal repayment.",
  "The budget appropriates the year's capital projects in full, many funded by debt proceeds in the same year; Census counts capital outlay when it is spent. Capital is between about a quarter and a half of all-funds spending in FY 2022 to 2024 (the category table), and the enterprise and internal service funds together are about half of it (the fund-type table), which is why the ratio is well above 1.",
];

export const BILLINGS: PlaceBudgetSpec = {
  placeId: "3006550",
  placeName: "Billings",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycleFor(ctx, fy)),
  census: {
    comparisons: [2024, 2023, 2022].map((fy) => ({
      fiscalYear: fy,
      cycle: `fy${fy}`,
      snapshot: `fy${fy}-adopted`,
      differences: DIFFERENCES,
    })),
    unavailable: null,
  },
};
