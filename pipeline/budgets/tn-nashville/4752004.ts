// Metropolitan Government of Nashville and Davidson County (placeId 4752004). Fiscal year July 1
// to June 30.
//
// What is read, and why:
// - Adopted: the budget ordinance as the Council adopted it, printed in Appendix 1 of each year's
//   Operating Budget Book on nashville.gov. The ordinance is a marked-up substitute of the Mayor's
//   recommended ordinance: where the Council changed a figure, its figure is underlined and the
//   Mayor's is printed below it struck through (ordinance.ts reads the marks with pdfplumber).
//   Four tables: the Summary of Appropriations in Appropriated Funds by District (the six budgetary
//   funds by fund, and the GSD General Fund by function), Schedule B (the GSD General Fund by
//   department and administrative account), and the Summary of Estimated Revenue (the GSD General
//   Fund's budgeted revenue estimate by source).
// - Proposed (the Mayor's recommended budget): the same ordinance rows, the struck-through figure
//   where the Council changed the line and the unchanged figure elsewhere; each is marked derived.
//   The recommended ordinance as filed is on nashville.legistar.com, which refuses this workspace
//   (HTTP 403). For FY 2027, the Finance Director's presentation of the recommended budget also
//   prints the recommended budget of every fund type ("Summary of Proposed Budget - All Funds").
// - Not read: the books' own financial schedules and department pages. They are not the adopted
//   budget: the FY 2022 book's title page calls it the Recommended Operating Budget, the FY 2027
//   book's Schedule 3 prints the Mayor's recommended GSD General Fund ($1,893,502,700, struck in
//   the adopted ordinance), and the FY 2023 book's prints neither stage's figure ($1,285,568,900).
//   Positions (FTE) are printed only there, so none are recorded. data.nashville.gov's "Metro
//   Budget to Actual" datasets are not read either: their "Budgeted" columns are the amended budget
//   at year end (FY 2024 GSD General Fund $1,636,150,900, against $1,490,780,400 adopted).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetReceipt,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  CODE,
  adoptedOf,
  figureAmount,
  readOrdinanceTable,
  recommendedOf,
  type OrdinanceRow,
  type OrdinanceTable,
  type OrdinanceTableSpec,
} from "./ordinance.ts";
import { itemAt, recordEntry } from "../../../shared/must.ts";

const PUBLISHER =
  "Metropolitan Government of Nashville and Davidson County, Department of Finance, Office of Management and Budget";
const TERMS = "Public record of the Metropolitan Government of Nashville and Davidson County";
const NASHVILLE = "https://www.nashville.gov";

interface Book {
  fiscalYear: number;
  /** The fiscal year as the book writes it: "2026-2027". */
  span: string;
  url: string;
  title: string;
  bill: string;
  revenuePage: number;
  summaryPage: number;
  /** Schedule B, General Fund Appropriations of the General Services District: first and last page. */
  scheduleB: [number, number];
  ordinancePage: number;
  calendarPage: number;
  filed: { date: string; quote: string };
  hearing: { date: string; quote: string };
  adopted: { date: string; quote: string; status: BudgetEvent["status"] };
}

const BOOKS: Book[] = [
  {
    fiscalYear: 2027,
    span: "2026-2027",
    url: `${NASHVILLE}/sites/default/files/2026-11/FY2027_OperatingBudgetBook_sm.pdf?ct=1794234920`,
    title:
      "FY2026-2027 Operating Budget Book, with the adopted budget ordinance (Substitute BL2026-1377) in Appendix 1",
    bill: "Substitute BL2026-1377",
    revenuePage: 589,
    summaryPage: 590,
    scheduleB: [598, 603],
    ordinancePage: 585,
    calendarPage: 36,
    filed: {
      date: "2026-05-01",
      quote: "May 1 Operating Budget Ordinance and Tax Levy filed by Mayor.",
    },
    hearing: {
      date: "2026-06-02",
      quote:
        "June 2 Public hearing and Second reading of the Operating Budget and CIB by the Council.",
    },
    adopted: {
      date: "2026-06-16",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council adopted a June 16 Substitute Operating Budget Ordinance",
      status: "held",
    },
  },
  {
    fiscalYear: 2026,
    span: "2025-2026",
    url: `${NASHVILLE}/sites/default/files/2025-09/FY2026_Operating_BudgetBook.pdf?ct=1757357113`,
    title:
      "FY 2025-2026 Operating Budget Book, with the adopted budget ordinance (Substitute BL2025-833) in Appendix 1",
    bill: "Substitute BL2025-833",
    revenuePage: 570,
    summaryPage: 570,
    scheduleB: [578, 583],
    ordinancePage: 567,
    calendarPage: 34,
    filed: {
      date: "2025-05-01",
      quote: "Operating Budget Ordinance and Tax Levy filed by Mayor. May 1",
    },
    hearing: {
      date: "2025-06-03",
      quote:
        "June 3 Public hearing and Second reading of the Operating Budget and CIB by the Council.",
    },
    adopted: {
      date: "2025-06-17",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council adopted a June 17 Substitute Operating Budget Ordinance",
      status: "held",
    },
  },
  {
    fiscalYear: 2025,
    span: "2024-2025",
    url: `${NASHVILLE}/sites/default/files/2024-10/2024_2025_Operating_Budget_Book.pdf`,
    title:
      "FY 2024-2025 Operating Budget Book, with the adopted budget ordinance (Substitute BL2024-373) in Appendix 1",
    bill: "Substitute BL2024-373",
    revenuePage: 556,
    summaryPage: 557,
    scheduleB: [565, 572],
    ordinancePage: 551,
    calendarPage: 36,
    filed: {
      date: "2024-05-01",
      quote: "Operating Budget Ordinance and Tax Levy filed by Mayor. May 1",
    },
    hearing: {
      date: "2024-06-04",
      quote:
        "June 4 Public hearing and Second reading of the Operating Budget and CIB by the Council.",
    },
    adopted: {
      date: "2024-06-18",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council adopted a June 18 Substitute Operating Budget Ordinance",
      status: "held",
    },
  },
  {
    fiscalYear: 2024,
    span: "2023-2024",
    url: `${NASHVILLE}/sites/default/files/2024-04/FY24_OperatingBudgetBook.pdf?ct=1712329347`,
    title:
      "FY 2023-2024 Operating Budget Book, with the adopted budget ordinance (Substitute BL2023-1867)",
    bill: "Substitute BL2023-1867",
    revenuePage: 83,
    summaryPage: 84,
    scheduleB: [92, 99],
    ordinancePage: 79,
    calendarPage: 49,
    filed: {
      date: "2023-05-01",
      quote: "Operating Budget Ordinance and Tax Levy filed by Mayor. May 1",
    },
    hearing: {
      date: "2023-06-06",
      quote:
        "June 6 Public hearing and Second reading of the Operating Budget and CIB by the Council.",
    },
    adopted: {
      date: "2023-06-20",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council adopted a June 20 Substitute Operating Budget Ordinance",
      status: "held",
    },
  },
  {
    fiscalYear: 2023,
    span: "2022-2023",
    url: `${NASHVILLE}/sites/default/files/2022-09/FY23_OperatingBudgetBook_linked.pdf?ct=1663254208`,
    title:
      "FY 2022-2023 Operating Budget Book, with the adopted budget ordinance (Substitute BL2022-1248)",
    bill: "Substitute BL2022-1248",
    revenuePage: 78,
    summaryPage: 79,
    scheduleB: [87, 92],
    ordinancePage: 74,
    calendarPage: 43,
    filed: {
      date: "2022-04-29",
      quote:
        "Operating Budget Ordinance and Tax Levy filed by Mayor. April 29 Finance Director gives Budget Presentation",
    },
    hearing: {
      date: "2022-06-07",
      quote:
        "June 7 Public hearing and Second reading of the Operating Budget and CIB by the Council.",
    },
    adopted: {
      date: "2022-06-21",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council adopted a June 21 Substitute Operating Budget Ordinance",
      status: "held",
    },
  },
  {
    fiscalYear: 2022,
    span: "2021-2022",
    url: `${NASHVILLE}/sites/default/files/2021-11/FY-2022-Operating-Budget-Book-linked.pdf?ct=1637354354`,
    title: "FY22 Operating Budget, with the adopted budget ordinance (Substitute BL2021-736)",
    bill: "Substitute BL2021-736",
    revenuePage: 73,
    summaryPage: 74,
    scheduleB: [82, 85],
    ordinancePage: 69,
    calendarPage: 39,
    filed: {
      date: "2021-04-30",
      quote: "April 30 Operating Budget Ordinance and Tax Levy filed by Mayor.",
    },
    hearing: { date: "2021-06-01", quote: "June 1 Public hearing on Budget and CIB." },
    adopted: {
      date: "2021-06-15",
      quote:
        "Third and final reading of the Operating Budget Ordinance; the Council is scheduled to adopt a Substitute Operating Budget Ordinance (with changes to the Mayor’s June 15 Recommended Budget)",
      status: "scheduled",
    },
  },
];

const bookId = (fy: number) => `book-fy${fy}`;
const PRESENTATION_27 = "recommended-presentation-fy2027";

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map((b) => ({
    id: bookId(b.fiscalYear),
    title: b.title,
    publisher: PUBLISHER,
    url: b.url,
    format: "pdf" as const,
    file: `fy${b.fiscalYear}-operating-budget-book.pdf`,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  {
    id: PRESENTATION_27,
    title:
      "Financial Update and FY2027 Recommended Budget (Finance Director's presentation, May 6, 2026)",
    publisher: PUBLISHER,
    url: `${NASHVILLE}/sites/default/files/2026-05/FY2027_Budget_Presentation.pdf?ct=1778109562`,
    format: "pdf",
    file: "fy2027-recommended-budget-presentation.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
];

/** Page footers of the ordinance pages: a rule, "Page 6 of 29", "21 of 42", the web address. */
const FOOTER = /^_{20,}|^Page \d+ of \d+$|^\d+ of \d+$|^www\.nashville\.gov/;

const TABLES = {
  fund: "Summary Of Appropriations In Appropriated Funds By District",
  revenue: "Summary Of Estimated Revenue And Fund Balances To Support Appropriations",
  scheduleB: "Section I: General Services District, Schedule B: General Fund Appropriations",
};

const COLUMNS = {
  byFund: "Appropriation by Function and/or Fund",
  gsd: "General Services District",
  scheduleB: "Department or Function Total",
  revenue: "General Fund",
};

const BASES = {
  budgetary: {
    key: "budgetary-funds",
    text: "Appropriations of Metro's six budgetary (tax-supported) funds in the budget ordinance: the General Services District (GSD) and Urban Services District (USD) general funds, the GSD, USD and schools debt service funds, and the schools operating fund. Appropriations counted in both districts (interdistrict transfers) are counted once; transfers between the funds (from the GSD General Fund to debt service, or from the schools fund to the GSD General Fund) are counted in each. Special revenue, grant, internal service and enterprise funds (Water and Sewer, the Music City Center), appropriated in Schedule D, are not included.",
  },
  gsdFunctions: {
    key: "gsd-general-fund-summary",
    text: "GSD General Fund appropriations by function, as the ordinance's summary totals them: departments' expenditures plus any transfer or fund balance restoration and budget sustainability reserve the ordinance appropriates from the fund.",
  },
  gsdDepartments: {
    key: "gsd-general-fund-expenditures",
    text: "GSD General Fund expenditures appropriated by department and administrative account (Schedule B), to its total of General Fund expenditures of the General Services District; reserves the ordinance sets aside after that total are not included.",
  },
  gsdRevenue: {
    key: "gsd-general-fund-sources",
    text: "Revenues the budget estimates for the GSD General Fund, with transfers in from other funds and the fund balance appropriated, which together support its appropriations.",
  },
  allFundTypes: {
    key: "all-fund-types",
    text: "Every fund type's budget, as the Finance Director's presentation totals it: the general operating, schools operating and tax-supported debt service funds (including fund balance restoration or use and the budget sustainability reserve), special revenue, internal service, enterprise and Water and Sewer funds. Includes all transfers between funds.",
  },
};

/** Fund lines of the summary of appropriations: the three subtotals the summary prints. */
const FUND_ROWS = /^(GENERAL FUNDS TOTAL|DEBT SERVICE FUNDS|SCHOOL OPERATING FUND)$/;
const FUND_ALIASES = { "General Funds Total": "General Funds (GSD and USD)" };
const PRESENTATION_ALIASES = {
  "General Operating**": "General Operating",
  "MNPS Operating**": "MNPS Operating",
  "Tax Supported Debt Service**": "Tax Supported Debt Service",
};

type Stage = "adopted" | "proposed";

interface Read {
  meta: TableMeta;
  column: string;
  table: OrdinanceTable;
  /** Which rows are the table's lines. */
  lines: (row: OrdinanceRow) => boolean;
}

const ordinancePageLabel = (page: number) => `PDF page ${page} (Appendix 1, the budget ordinance)`;

function citeOf(read: Read, row: OrdinanceRow): BudgetCite {
  return {
    doc: read.meta.doc,
    page: row.page,
    pageLabel: ordinancePageLabel(row.page),
    table: read.meta.title,
    row: row.label,
    column: read.column,
  };
}

function recommendedReceipt(read: Read, row: OrdinanceRow, bill: string): BudgetReceipt {
  const cite = citeOf(read, row);
  const method =
    row.struckValue !== null
      ? `proposed = the Mayor's recommended figure, which the ${bill} ordinance as adopted prints struck through under the Council's figure`
      : `proposed = the figure the ${bill} ordinance as adopted prints with no change marked (the Council underlines what it changed and strikes through the Mayor's recommended figure)`;
  return { ...cite, derived: { method, inputs: [cite] } };
}

/** A table at one stage: the adopted figures, or the Mayor's recommended ones. */
function stageTable(read: Read, stage: Stage, bill: string): BudgetTable {
  const amountOf = stage === "adopted" ? adoptedOf : recommendedOf;
  const lines: BudgetLine[] = [];
  for (const row of read.table.rows.filter(read.lines)) {
    const amount = amountOf(row);
    if (amount === null || amount === 0) continue;
    const { name, key } = normalizeLabel(row.label, read.meta.aliases);
    const receipt = stage === "adopted" ? citeOf(read, row) : recommendedReceipt(read, row, bill);
    lines.push({ key, name, original: row.label, amount, receipt });
  }
  const totalRow = read.table.total;
  const amount = amountOf(totalRow);
  if (amount === null) throw new Error(`${read.meta.id}: no ${stage} total`);
  const total: BudgetValue = {
    amount,
    receipt:
      stage === "adopted" ? citeOf(read, totalRow) : recommendedReceipt(read, totalRow, bill),
  };
  const m = read.meta;
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total,
    lines,
  };
}

function readTable(
  ctx: PlaceContext,
  book: Book,
  meta: Omit<TableMeta, "doc" | "page" | "pageLabel" | "precision">,
  column: string,
  spec: OrdinanceTableSpec,
  lines: (row: OrdinanceRow) => boolean,
): Read {
  const doc = bookId(book.fiscalYear);
  const where = `${doc} ${meta.id}`;
  const table = readOrdinanceTable(ctx.doc(doc).absPath, spec, where);
  const pageLabel = ordinancePageLabel(itemAt(spec.pages, 0));
  return {
    meta: { ...meta, doc, page: itemAt(spec.pages, 0), pageLabel, precision: 1 },
    column,
    table,
    lines,
  };
}

function ordinanceTables(ctx: PlaceContext, book: Book): Read[] {
  const [firstB, lastB] = book.scheduleB;
  const scheduleBPages = Array.from({ length: lastB - firstB + 1 }, (_, i) => firstB + i);
  const summary = (column: number): OrdinanceTableSpec => ({
    pages: [book.summaryPage],
    start: /^Function\s+District\b/,
    stop: FOOTER,
    end: column < 0 ? /^TOTAL APPROPRIATIONS BY DISTRICT$/ : /^GENERAL FUNDS TOTAL$/,
    column,
  });
  return [
    readTable(
      ctx,
      book,
      {
        id: "budgetary-funds-by-fund",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASES.budgetary.key,
        title: TABLES.fund,
        aliases: FUND_ALIASES,
      },
      COLUMNS.byFund,
      summary(-1),
      (row) => FUND_ROWS.test(row.label),
    ),
    readTable(
      ctx,
      book,
      {
        id: "gsd-general-fund-by-function",
        measure: "spending",
        scope: "general_fund",
        dimension: "category",
        basisKey: BASES.gsdFunctions.key,
        title: `${TABLES.fund}: General Funds by function`,
      },
      COLUMNS.gsd,
      summary(0),
      (row) => row.label !== "",
    ),
    readTable(
      ctx,
      book,
      {
        id: "gsd-general-fund-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASES.gsdDepartments.key,
        title: TABLES.scheduleB,
      },
      COLUMNS.scheduleB,
      {
        pages: scheduleBPages,
        start: /^_?Number\b/,
        stop: FOOTER,
        end: /^TOTAL GENERAL FUND EXPENDITURES OF THE GENERAL SERVICES DISTRICT$/,
        column: -1,
        labelsBefore: -1,
      },
      (row) => CODE.test(row.label.split(" ")[0] ?? ""),
    ),
    readTable(
      ctx,
      book,
      {
        id: "gsd-general-fund-revenue",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: BASES.gsdRevenue.key,
        title: `Budgeted revenue estimate (${TABLES.revenue}: General Services District, General Fund)`,
      },
      COLUMNS.revenue,
      {
        pages: [book.revenuePage],
        start: /^Revenue Source Or Description\b/,
        stop: /^Summary Of Appropriations|^_{20,}/,
        end: /^Total Available for GSD Appropriations$/,
        column: 0,
      },
      (row) => row.label !== "" && !/^Subtotal$/.test(row.label),
    ),
  ];
}

const BASIS_OF: Record<string, string> = {
  [BASES.budgetary.key]: BASES.budgetary.text,
  [BASES.gsdFunctions.key]: BASES.gsdFunctions.text,
  [BASES.gsdDepartments.key]: BASES.gsdDepartments.text,
  [BASES.gsdRevenue.key]: BASES.gsdRevenue.text,
  [BASES.allFundTypes.key]: BASES.allFundTypes.text,
};

const totalsOf = (tables: BudgetTable[]): BudgetTotal[] =>
  tables.map((t) => totalOf(t, recordEntry(BASIS_OF, t.basisKey)));

/**
 * FY 2027 only: the Finance Director's presentation of the recommended budget, slide 21, "Summary of
 * Proposed Budget - All Funds", column "2027 Recommended". Each row's last figure is the 2027 one
 * (the 2026 column prints one figure with stray spaces, "11 3,514, 100", so rows are read from the
 * right).
 */
function presentationTable(ctx: PlaceContext): BudgetTable {
  const page = 21;
  const title = "FY2027 Recommended Budget: Summary of Proposed Budget – All Funds";
  const column = "2027 Recommended";
  const meta: TableMeta = {
    id: "all-funds-by-fund-type",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASES.allFundTypes.key,
    precision: 1,
    doc: PRESENTATION_27,
    page,
    pageLabel: "slide 21",
    title,
    aliases: PRESENTATION_ALIASES,
  };
  const text = ctx.pageText(PRESENTATION_27, page).split("\n");
  const header = text.findIndex((l) => /Funds\s+2026 Current Budget\s+2027 Recommended/.test(l));
  if (header < 0) throw new Error(`${PRESENTATION_27} p${page}: column header not found`);
  const lines: BudgetLine[] = [];
  let total: BudgetValue | null = null;
  for (const raw of text.slice(header + 1)) {
    const words = raw
      .trim()
      .split(/\s+/)
      .filter((w) => w !== "");
    if (words.length === 0) continue;
    const first = words.findIndex((w) => /^\$?\d/.test(w));
    if (first <= 0) break;
    const label = words.slice(0, first).join(" ");
    const amount = figureAmount(itemAt(words, -1));
    if (amount === null) throw new Error(`${PRESENTATION_27}: ${label} prints no 2027 figure`);
    if (/^Total\*?$/.test(label)) {
      total = {
        amount,
        receipt: {
          doc: PRESENTATION_27,
          page,
          pageLabel: "slide 21",
          table: title,
          row: label,
          column,
        },
      };
      break;
    }
    lines.push(lineOf(meta, label, amount, column));
  }
  if (!total) throw new Error(`${PRESENTATION_27} p${page}: no Total row`);
  return {
    id: meta.id,
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: meta.basisKey,
    precision: 1,
    title,
    total,
    lines,
  };
}

function events(ctx: PlaceContext, book: Book): BudgetEvent[] {
  const doc = bookId(book.fiscalYear);
  const calendar = (quote: string) => ({
    doc,
    page: book.calendarPage,
    pageLabel: `PDF page ${book.calendarPage} (the operating budget calendar)`,
    table: `The FY ${book.fiscalYear} Operating Budget calendar`,
    row: null,
    column: null,
    quote,
  });
  const fy = book.fiscalYear;
  return [
    quotedEvent(ctx, {
      kind: "proposed_filed",
      date: book.filed.date,
      label:
        "The Mayor files the recommended operating budget ordinance and tax levy with the Council",
      status: "scheduled",
      receipt: calendar(book.filed.quote),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: book.hearing.date,
      label: "Council public hearing and second reading of the operating budget",
      status: "scheduled",
      receipt: calendar(book.hearing.quote),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: book.adopted.date,
      label: "Council adopts the substitute operating budget ordinance on third reading",
      status: book.adopted.status,
      receipt: calendar(book.adopted.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${fy - 1}-07-01`,
      label: `Fiscal year ${fy} begins`,
      status: "held",
      receipt: {
        doc,
        page: book.ordinancePage,
        pageLabel: ordinancePageLabel(book.ordinancePage),
        table: `${book.bill}: The Budget Ordinance for Fiscal Year ${fy}, Article I`,
        row: null,
        column: null,
        quote: `fiscal year beginning July 1, ${fy - 1} and ending June 30, ${fy}`,
      },
    }),
  ];
}

function cycle(ctx: PlaceContext, book: Book): CycleDraft {
  const fy = book.fiscalYear;
  const reads = ordinanceTables(ctx, book);
  const adoptedTables = reads.map((r) => stageTable(r, "adopted", book.bill));
  const proposedTables = reads.map((r) => stageTable(r, "proposed", book.bill));
  if (fy === 2027) proposedTables.push(presentationTable(ctx));
  const changed = reads.reduce(
    (n, r) => n + r.table.rows.filter((row) => row.struckValue !== null || row.labelAdded).length,
    0,
  );
  const adopted: BudgetSnapshot = {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Adopted (Council's substitute budget ordinance)",
    role: "budget_year",
    columnLabel: COLUMNS.byFund,
    totals: totalsOf(adoptedTables),
    tables: adoptedTables,
    notes: [
      `The budget ordinance as the Council adopted it (${book.bill}), printed in Appendix 1 of the Operating Budget Book. Where the Council changed the Mayor's recommended figure the ordinance underlines the new figure and prints the Mayor's below it, struck through; these figures are the unstruck ones.`,
      "Revenue is the budget's estimate of the GSD General Fund's revenues, transfers in and fund balance appropriated (a budgeted revenue estimate, not collections).",
      "Departments are the General Fund of the General Services District only, as Schedule B lists them: departments and the Administrative accounts (codes 1001...), with rows the Council added under the code TBD. Other funds' appropriations (Schedule D) and the Urban Services District's General Fund are not split by department here.",
    ],
  };
  const proposed: BudgetSnapshot = {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "Mayor's Recommended",
    role: "budget_year",
    columnLabel:
      fy === 2027
        ? "2027 Recommended"
        : "Mayor's recommended figures (struck through where the Council changed them)",
    totals: totalsOf(proposedTables),
    tables: proposedTables,
    notes: [
      `Read from the adopted ordinance (${book.bill}): where the Council changed a line, the Mayor's recommended figure it struck through; elsewhere the figure it left unchanged. Rows the Council added are not part of the recommended budget and rows it deleted are. Every figure is marked derived and cites the ordinance line it was read from. The recommended ordinance as filed is on nashville.legistar.com, which refuses requests from this workspace (HTTP 403).`,
      `${changed} row(s) of the four tables read carry a change by the Council.`,
      ...(fy === 2027
        ? [
            "The all-fund-types total ($6,265,167,000) and its lines are from the Finance Director's presentation of the recommended budget (slide 21), on its own basis; the presentation's tax-supported funds ($1,959,073,100 general operating, $1,448,228,500 schools operating, $441,319,300 debt service) equal the struck-through figures of the adopted ordinance's summary.",
          ]
        : []),
    ],
  };
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, book),
    snapshots: [proposed, adopted],
    notes: [
      `Metro Nashville's operating budget for fiscal year ${book.span}: the Mayor files a recommended budget ordinance by May 1 and the Council adopts a substitute ordinance by June 30 (if it does not, the Mayor's recommended budget takes effect). Both stages are read from the adopted ordinance in Appendix 1 of the Operating Budget Book.`,
      "The book's financial schedules and department pages are not read: they are not the adopted budget (the FY 2022 book's title page calls it the Recommended Operating Budget; the FY 2027 book's Schedule 3 prints the recommended GSD General Fund total, $1,893,502,700). Positions (FTE) are printed only there, so none are recorded.",
      "The calendar's dates for filing and the public hearing are from the book's operating budget calendar, which lists them as scheduled.",
      "data.nashville.gov's Metro Budget to Actual Expenses and Revenues datasets are not read: their Budgeted columns are the budget as amended through the year (FY 2024 GSD General Fund $1,636,150,900, against $1,490,780,400 adopted).",
    ],
  };
}

export const NASHVILLE_DAVIDSON: PlaceBudgetSpec = {
  placeId: "4752004",
  placeName: "Nashville",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => BOOKS.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget total covers the six budgetary (tax-supported) funds only. Census counts the government's spending from every fund, including special revenue and grant funds (federal and state grants, the hotel occupancy tax funds, the Barnes Fund), which the ordinance appropriates separately in Schedule D and which are not in this total.",
          "Metro Nashville Public Schools is in both: the schools operating and debt service funds are budgetary funds here, and Census counts the school system as part of the consolidated government's spending.",
          "Water and Sewer, the District Energy System and other enterprise funds are outside both: Census general expenditure leaves out utilities, and they are not budgetary funds.",
          "Transfers between the budgetary funds (the GSD General Fund's transfers to debt service, $74,510,200 in FY 2024's summary) are counted twice in the budget and once by Census.",
          "Capital projects financed with bonds are appropriated in the Capital Improvements Budget and capital project funds, not the operating budget; Census counts their spending.",
          "The budget is the plan adopted in June 2023; Census counts what was spent in fiscal 2024, after supplemental appropriations during the year.",
        ],
      },
    ],
    unavailable: null,
  },
};
