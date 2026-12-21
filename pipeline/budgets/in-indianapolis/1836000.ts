// Consolidated City of Indianapolis and Marion County (1836000). The fiscal year is the calendar
// year. The Mayor introduces the budget ordinance to the City-County Council in August (the
// Office of Finance and Management's "Introduced" or "Proposed" budget); Council committees hold
// hearings, the full Council holds a public hearing in September or early October and adopts the
// budget in October. One budget covers every fund the Council appropriates for the City and for
// Marion County.
//
// Sources, read with curl and the honest User-Agent on 2026-12-13 (robots.txt read first for every
// host):
// - gis.indy.gov (the City's ArcGIS portal; robots.txt answers 404, so no rules): the Office of
//   Finance and Management's books, posted as portal items titled "<year> Proposed Budget" and
//   "<year> Adopted Budget" and downloaded from /portal/sharing/rest/content/items/<id>/data. The
//   portal's public search (title:budget) lists the books through 2025; no 2026 or 2027 book is
//   posted there.
// - data.indy.gov (ArcGIS Hub; robots.txt: Crawl-delay 60, Disallow /sites/, /admin/ and others):
//   one search request (/api/search/v1/, not disallowed) for 2026 budget items, which found none.
// - Not used, closed by robots.txt: indy.gov's pages are an empty shell filled from a GraphCMS API
//   (api-us-east-1-indy.graphcms.com), whose robots.txt reads "Disallow: /", and its documents are
//   kept on citybase-cms-prod.s3.amazonaws.com, whose robots.txt disallows every path for all
//   agents. Nothing was requested from either beyond robots.txt, so the Mayor's 2026 and 2027
//   proposals and the 2026 adopted budget (fy2026, fy2027) are not recorded.
// - Not used: the Indiana Gateway (gateway.ifionline.org; robots.txt answers 404) labels its budget
//   figures by edition (Form 4 "published" and "adopted" amounts), but serves them only as
//   statewide pipe-delimited files through an ASP.NET form post, by Indiana unit (the civil city,
//   the county and the special service districts separately) and line item, with no printed total
//   for the consolidated budget: every total would be this pipeline's own sum, so it is not used.
//
// What each book gives, the budget year's column only:
// - Budget by Department by Service: all council-appropriated funds by department, with the
//   grand total "Total - All Departments & Agencies" (or "/Agencies"). Group subtotals are skipped.
// - Statement of Fund Balance: appropriations by fund for the City and for Marion County, the
//   grand total "TOTAL CITY/COUNTY FUNDS" (same basis as the department table, so the two totals
//   must agree); and the City's general operating funds down to "Subtotal General Operating",
//   recorded as the general fund (see GENERAL_BASIS).
// - Revenues and Expenses by Function: the "Sources" table, all council-appropriated funds,
//   recorded as "Budgeted revenue estimate (...)" under the lead's ruling.
// - Full Time Equivalents (FTE): budgeted FTE by department, City and County, with a grand total.
//
// The stage comes from each document's edition (the portal's "Proposed Budget" and "Adopted
// Budget" items; the proposed books call themselves the "Introduced" budget), never from a column.
// Where a book's column names the other stage, the table is left out and the snapshot's notes say
// so: the 2023 adopted book's Statement of Fund Balance and FTE table are headed "Introduced", and
// the 2025 proposed book's Statement of Fund Balance is headed "Adopted". The 2024 proposed book's
// Statement of Fund Balance is headed "Introduced" for the City and "OFM-Target" for the County, so
// it is left out as well. The introduced books' "<year> Introduced Appropriations" column needs the
// stage alias in ./aliases.ts ("Appropriations" alone reads as adopted), recorded with the table's
// heading ("Statement of Fund Balance: 2022 Introduced Appropriations").
//
// Also left out, each snapshot's notes say why: the 2023 proposed book's funds by fund (a row with
// seven figures for eight columns; it has no department table as text, so its all-funds total is the
// Uses table by service area); the 2024 proposed book's FTE (a label run into its figure); the 2021
// FTE (no grand total); and the 2025 adopted revenue estimate (neither pdfplumber nor the pdftotext
// -raw re-read can confirm the table's total; see docs/budgets-requests.md).
//
// Dates come from the "Budget Preparation Calendar" in each adopted book (dates announced in the
// calendar, recorded as scheduled; the year is the calendar year before the budget year) and the
// City-County Council's roll call on the budget ordinance printed in the 2022, 2023 and 2025 adopted
// books (held).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { LayoutTableSpec } from "../lib/layout.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { must } from "../../../shared/must.ts";

const PUBLISHER = "City of Indianapolis and Marion County, Office of Finance and Management";
const TERMS =
  "Public record published by the City of Indianapolis on its ArcGIS portal (gis.indy.gov); no license stated, reused as a public record with attribution";
const PORTAL = "https://gis.indy.gov/portal/sharing/rest/content/items";

// ---- documents ----

interface Book {
  id: string;
  year: number;
  stage: BudgetStage;
  title: string;
  url: string;
}

const book = (year: number, stage: BudgetStage, item: string): Book => ({
  id: `${year}-${stage}-book`,
  year,
  stage,
  title: `${year} ${stage === "proposed" ? "Proposed" : "Adopted"} Budget, Consolidated City of Indianapolis and Marion County`,
  url: `${PORTAL}/${item}/data`,
});

const P2025 = book(2025, "proposed", "48003c4af7ec48f2a7f3392140d1864f");
const A2025 = book(2025, "adopted", "40c3bd8edaf647538c5128c243f561ff");
const P2024 = book(2024, "proposed", "0be2e806783d4b0e9cd82c65ddf90a64");
const A2024 = book(2024, "adopted", "264eeb4b160242bcb89e77ac1244f4f7");
const P2023 = book(2023, "proposed", "30862d82075945ac998187278079de7e");
const A2023 = book(2023, "adopted", "f8be6dba540c4418b88337d305f4bcaf");
const P2022 = book(2022, "proposed", "2a21eb8f241c4b46953f31d56bdb1640");
const A2022 = book(2022, "adopted", "9794adc53d3d447e997602340dbea140");
const P2021 = book(2021, "proposed", "bcdcf2e8a99f4562837749e00eb272b6");
const A2021 = book(2021, "adopted", "f7647d7560d84c079d94633667a96a01");

const BOOKS = [P2025, A2025, P2024, A2024, P2023, A2023, P2022, A2022, P2021, A2021];

const DOCUMENTS: DocumentSpec[] = BOOKS.map((b) => ({
  id: b.id,
  title: b.title,
  publisher: PUBLISHER,
  url: b.url,
  format: "pdf",
  file: `${b.year}-${b.stage}-book.pdf`,
  coversYear: b.year,
  terms: TERMS,
}));

// ---- bases ----

const ALL = "council-appropriated";
const ALL_BASIS =
  "Every fund the Indianapolis-Marion County City-County Council appropriates in the annual budget, for the City of Indianapolis and for Marion County: the general operating funds, special revenue (including federal and state grant) funds, debt service, capital, the police and fire pension trust funds and Marion County's Information Services internal service fund. Transfers between these funds are appropriated in both the paying and the receiving fund. Municipal corporations with their own budgets (the Health and Hospital Corporation, IndyGo, the Indianapolis Public Library, the Airport Authority, the Capital Improvement Board) and the wastewater and water utilities are not in it.";
const GENERAL = "city-general-operating";
const GENERAL_BASIS =
  "The City of Indianapolis's general operating funds as the Statement of Fund Balance groups them (\"Subtotal General Operating\"): Consolidated County, Transportation General, Parks General, Redevelopment General, Solid Waste Collection, Solid Waste Disposal, IFD General, IMPD General and Storm Water Management (and, in 2021, Metro Emergency Communications). The book calls these the City's general funds. Marion County's own general fund (County General) is not included; it is a line of the all-funds table by fund. Appropriations include each fund's transfers out.";
const REVENUE_BASIS =
  "Budgeted revenue estimate: the sources the budget expects for all council-appropriated funds of the City and Marion County (taxes, intergovernmental revenue, charges, fines, interest and other receipts), as the book's Revenues and Expenses by Function table prints them. An estimate adopted with the budget, not money collected.";
const FTE = "budgeted-fte";
const FTE_BASIS =
  "Budgeted full-time equivalent positions of every City department and Marion County agency, as the book's Full Time Equivalents (FTE) table totals them.";

const FUND_TITLE = "Statement of Fund Balance: Appropriations, Levies, and Miscellaneous Revenue";
const GENERAL_TITLE =
  "Statement of Fund Balance, City of Indianapolis: general operating funds (Subtotal General Operating)";
const FTE_TITLE = "Full Time Equivalents (FTE)";

// ---- pages ----

/** "printed page N" where the page prints its number on its last line; otherwise the PDF page. */
function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "");
  const folio = /^\s*(\d{1,3})\s*$/.exec(lines.at(-1) ?? "");
  return folio ? `printed page ${folio[1]}` : `PDF page ${page} (the page prints no page number)`;
}

/** A lone page number at the foot of a page. */
const FOLIO = /^\s{30,}\d{1,3}\s*$/;
/** A line with no figure at all: a group heading, a note, a heading repeated on the next page. */
const NO_FIGURES = /^[^\d]*$/;

// ---- tables ----

export const DEPARTMENT_SPEC: LayoutTableSpec = {
  start: /(Revised|Final)\s+(Introduced|Adopted)\s*$/,
  end: /^Total - All Departments ?(\/|&) ?Agencies$/,
  columns: 5,
  // Group headings (no figures), group subtotals (indented "... Total" rows), page numbers.
  skip: new RegExp(
    `${NO_FIGURES.source}|^\\s+(?!Total - All)\\S.*\\bTotal\\s+[\\d$(]|${FOLIO.source}`,
  ),
};

const FUND_SKIP = new RegExp(
  `${NO_FIGURES.source}|Subtotal|TOTAL CITY OF INDIANAPOLIS FUNDS|TOTAL MARION COUNTY FUNDS|${FOLIO.source}`,
);
const FUND_START = /^\s*Balance\s+(Fund )?Balance\s+Appropriations/;

export const FUND_SPEC: LayoutTableSpec = {
  start: FUND_START,
  end: /^TOTAL CITY\/COUNTY FUNDS$/,
  columns: 8,
  skip: FUND_SKIP,
};

export const REVENUE_SPEC: LayoutTableSpec = {
  start: /Actual.*\b20\d\d (Introduced|Adopted)\s*$/,
  end: /^Total$/,
  columns: 5,
  skip: NO_FIGURES,
};

interface At {
  page: number;
  /** The column header as printed (its lines joined). */
  column: string;
}

interface BookPages {
  book: Book;
  /** Budget by Department by Service: its pages, the header repeated on each. */
  departments?: { pages: number[]; column: string };
  /** Statement of Fund Balance: the City page and the Marion County page. */
  funds?: { city: number; county: number; column: string };
  /** Statement of Fund Balance, City page: the general operating funds. */
  general?: At;
  /** Revenues and Expenses by Function: the Uses table (by service area). */
  uses?: At;
  revenue?: At;
  /** columns: figures per row; index: the budget year's (0-based); precision: 0.1 or 0.01 FTE. */
  positions?: At & { columns: number; index: number; precision: number };
  notes: string[];
}

function meta(
  ctx: PlaceContext,
  b: Book,
  page: number,
  m: Omit<TableMeta, "doc" | "page" | "pageLabel">,
): TableMeta {
  return { ...m, doc: b.id, page, pageLabel: pageLabel(ctx, b.id, page) };
}

const later = (ctx: PlaceContext, b: Book, pages: number[]) =>
  pages.map((page) => ({ page, pageLabel: pageLabel(ctx, b.id, page) }));

function departmentTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.departments, "p.departments");
  const [first, ...rest] = at.pages;
  return layoutTable(ctx, {
    ...meta(ctx, b, must(first, "first"), {
      id: "all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: ALL,
      precision: 1,
      title: `${b.year} Budget by Department by Service`,
    }),
    layout: DEPARTMENT_SPEC,
    column: 4,
    columnLabel: at.column,
    continuedOn: later(ctx, b, rest),
  });
}

function fundTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.funds, "p.funds");
  return layoutTable(ctx, {
    ...meta(ctx, b, at.city, {
      id: "all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: ALL,
      precision: 1,
      title: FUND_TITLE,
    }),
    layout: FUND_SPEC,
    column: 2,
    columnLabel: at.column,
    continuedOn: later(ctx, b, [at.county]),
  });
}

function generalTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.general, "p.general");
  return layoutTable(ctx, {
    ...meta(ctx, b, at.page, {
      id: "city-general-operating-funds",
      measure: "spending",
      scope: "general_fund",
      dimension: "fund",
      basisKey: GENERAL,
      precision: 1,
      title: GENERAL_TITLE,
    }),
    layout: {
      start: FUND_START,
      end: /^Subtotal General Operating$/,
      columns: 8,
      skip: NO_FIGURES,
    },
    column: 2,
    columnLabel: at.column,
  });
}

function usesTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.uses, "p.uses");
  return layoutTable(ctx, {
    ...meta(ctx, b, at.page, {
      id: "all-funds-by-service-area",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: ALL,
      precision: 1,
      title: "Revenues and Expenses by Function: Uses",
    }),
    layout: { start: /^\s*Uses \(b\)\s*$/, end: /^Total$/, columns: 5 },
    column: 4,
    columnLabel: at.column,
  });
}

function revenueTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.revenue, "p.revenue");
  return layoutTable(ctx, {
    ...meta(ctx, b, at.page, {
      id: "all-funds-revenue-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: ALL,
      precision: 1,
      title: "Budgeted revenue estimate (Revenues and Expenses by Function: Sources)",
    }),
    layout: REVENUE_SPEC,
    column: 4,
    columnLabel: at.column,
  });
}

/** The FTE table: department rows with a note after the figures; subtotals and notes skipped. */
export function positionsSpec(columns: number): LayoutTableSpec {
  return {
    start: /^\s*Adopted\s+(Adopted|Introduced)\b/,
    end: /^TOTAL$/,
    columns,
    trailingText: true,
    // Group headings, subtotals, notes printed on their own lines, page numbers.
    skip: new RegExp(`${NO_FIGURES.source}|Subtotal|EXECUTIVE TOTAL|^\\s{30,}\\S|${FOLIO.source}`),
  };
}

function positionsTable(ctx: PlaceContext, p: BookPages): BudgetTable {
  const b = p.book;
  const at = must(p.positions, "p.positions");
  return layoutTable(ctx, {
    ...meta(ctx, b, at.page, {
      id: "positions-by-department",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: FTE,
      precision: at.precision,
      title: FTE_TITLE,
    }),
    layout: positionsSpec(at.columns),
    column: at.index,
    columnLabel: at.column,
  });
}

// ---- snapshots ----

function snapshot(ctx: PlaceContext, p: BookPages): BudgetSnapshot {
  const b = p.book;
  const tables: BudgetTable[] = [];
  const spending: BudgetSnapshot["totals"] = [];
  const others: BudgetSnapshot["totals"] = [];
  let column: string | null = null;
  if (p.departments) {
    const t = departmentTable(ctx, p);
    tables.push(t);
    spending.push(totalOf(t, ALL_BASIS));
    column = p.departments.column;
  }
  if (p.funds) {
    const t = fundTable(ctx, p);
    tables.push(t);
    if (spending.length === 0) spending.push(totalOf(t, ALL_BASIS));
    column ??= p.funds.column;
  }
  if (p.uses) {
    const t = usesTable(ctx, p);
    tables.push(t);
    if (spending.length === 0) spending.push(totalOf(t, ALL_BASIS));
    column ??= p.uses.column;
  }
  if (p.general) {
    const g = generalTable(ctx, p);
    tables.push(g);
    others.push(totalOf(g, GENERAL_BASIS));
  }
  if (p.revenue) {
    const t = revenueTable(ctx, p);
    tables.push(t);
    others.push(totalOf(t, REVENUE_BASIS));
  }
  if (p.positions) {
    const t = positionsTable(ctx, p);
    tables.push(t);
    others.push(totalOf(t, FTE_BASIS));
  }
  if (column === null) throw new Error(`${b.id}: no spending table`);
  return {
    id: `fy${b.year}-${b.stage}`,
    fiscalYear: b.year,
    stage: b.stage,
    stageLabel:
      b.stage === "proposed"
        ? "Introduced budget (the Mayor's proposal to the City-County Council)"
        : "Adopted budget (City-County Council)",
    role: "budget_year",
    columnLabel: column,
    totals: [...spending, ...others],
    tables,
    notes: [
      ...(p.revenue
        ? [
            "Revenue is the budget's revenue estimate for all council-appropriated funds (the Sources table of Revenues and Expenses by Function), not money collected.",
          ]
        : []),
      ...p.notes,
    ],
  };
}

// ---- events ----

const CALENDAR = "Budget Preparation Calendar";
const ROLL_CALL = "City-County Council Voting Record";

function introduced(ctx: PlaceContext, b: Book, page: number, date: string, quote: string) {
  return calendarEvent(ctx, b, page, {
    kind: "proposed_filed",
    date,
    label: "The Mayor introduces the budget ordinance to the City-County Council",
    quote,
  });
}

function publicHearing(ctx: PlaceContext, b: Book, page: number, date: string, quote: string) {
  return calendarEvent(ctx, b, page, {
    kind: "hearing",
    date,
    label: "Public hearing on the budget at the full City-County Council meeting",
    quote,
  });
}

function scheduledAdoption(ctx: PlaceContext, b: Book, page: number, date: string, quote: string) {
  return calendarEvent(ctx, b, page, {
    kind: "adopted",
    date,
    label: "The City-County Council votes to adopt the budget",
    quote,
  });
}

function calendarEvent(
  ctx: PlaceContext,
  b: Book,
  page: number,
  e: { kind: BudgetEvent["kind"]; date: string; label: string; quote: string },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: e.kind,
    date: e.date,
    label: e.label,
    status: "scheduled",
    receipt: {
      doc: b.id,
      page,
      pageLabel: pageLabel(ctx, b.id, page),
      table: CALENDAR,
      row: null,
      column: null,
      quote: e.quote,
    },
  });
}

function rollCall(ctx: PlaceContext, b: Book, page: number, date: string, quote: string) {
  return quotedEvent(ctx, {
    kind: "adopted",
    date,
    label: "The City-County Council adopts the budget ordinance (roll call)",
    status: "held",
    receipt: {
      doc: b.id,
      page,
      pageLabel: pageLabel(ctx, b.id, page),
      table: ROLL_CALL,
      row: null,
      column: null,
      quote,
    },
  });
}

// ---- cycles ----

function cycle(year: number, events: BudgetEvent[], snapshots: BudgetSnapshot[]): CycleDraft {
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (January 1 to December 31, ${year})`,
    cadence: "annual",
    events,
    snapshots,
    notes: [
      "Budget figures are the plan for the year (the Mayor's introduced budget and the budget the City-County Council adopted), not what was spent.",
      "One budget covers the Consolidated City of Indianapolis and Marion County: every fund the City-County Council appropriates for City departments and County agencies.",
      `Dates come from the Budget Preparation Calendar in the ${year} adopted book, which gives month and day; the year is ${year - 1}, the year the ${year} budget was prepared. Calendar dates are recorded as scheduled.`,
    ],
  };
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  return cycle(
    2025,
    [
      introduced(
        ctx,
        A2025,
        19,
        "2024-08-12",
        "August Budget Introduction The Mayor introduces the budget ordinance to the Council followed by a presentation from the 12th Controller.",
      ),
      publicHearing(
        ctx,
        A2025,
        20,
        "2024-09-23",
        "September Public Hearing 23rd Public hearing of the City/County budget at the full council meeting.",
      ),
      rollCall(
        ctx,
        A2025,
        186,
        "2024-10-07",
        "10/7/2024 7:54 PM Proposal: PROP-24 264 Ordinance: F.O. 6 (PASSED) Sponsor: OSILI, BROWN, LEWIS Action: Adopt",
      ),
    ],
    [
      snapshot(ctx, {
        book: P2025,
        departments: { pages: [62], column: "2025 Introduced" },
        revenue: { page: 16, column: "2025 Introduced" },
        positions: { page: 176, column: "2025 Introduced", columns: 4, index: 2, precision: 0.01 },
        notes: [
          "The book's Statement of Fund Balance heads its appropriation column \"2025 Adopted Appropriations\" in the proposed book, so it is not read as the proposal: spending by fund and the City's general operating funds are left out of this snapshot.",
        ],
      }),
      snapshot(ctx, {
        book: A2025,
        departments: { pages: [67], column: "2025 Adopted" },
        funds: {
          city: 26,
          county: 27,
          column: "Statement of Fund Balance: 2025 Adopted Appropriations",
        },
        general: { page: 26, column: "Statement of Fund Balance: 2025 Adopted Appropriations" },
        positions: { page: 183, column: "2025 Adopted", columns: 4, index: 2, precision: 0.01 },
        notes: [
          "The revenue estimate is left out: on its page (PDF page 22) pdfplumber reads every character spaced apart, and the pdftotext -raw re-read prints the Sources table's Total row with each year's figure on its own line, so the 2025 Adopted total ($1,650,989,860) cannot be confirmed by either second reading (see docs/budgets-requests.md).",
        ],
      }),
    ],
  );
}

function cycle2024(ctx: PlaceContext): CycleDraft {
  return cycle(
    2024,
    [
      introduced(
        ctx,
        A2024,
        20,
        "2023-08-14",
        "August Budget Introduction 14th The Mayor introduces the budget ordinance to the Council followed by a presentation from the Controller.",
      ),
      publicHearing(
        ctx,
        A2024,
        21,
        "2023-10-02",
        "October Public Hearing 2nd Public hearing of the City/County budget at the full council meeting.",
      ),
      scheduledAdoption(
        ctx,
        A2024,
        21,
        "2023-10-16",
        "Budget Adoption October The City-County Council requires a majority of its 25 members vote to adopt the City/County budget, 16th",
      ),
    ],
    [
      snapshot(ctx, {
        book: P2024,
        departments: { pages: [219], column: "2024 Introduced" },
        revenue: { page: 177, column: "2024 Introduced" },
        notes: [
          "Positions are left out: on the book's FTE page (PDF page 312) pdftotext prints the police department's row with no space between its label and its figure (\"Indianapolis Metropolitan Police Department2077.0\"), so the row cannot be read as printed.",
          "The book's Statement of Fund Balance heads the City's appropriation column \"Introduced Appropriations\" and Marion County's \"OFM-Target Appropriations\", so the table is not read as one proposal: spending by fund and the City's general operating funds are left out of this snapshot.",
        ],
      }),
      snapshot(ctx, {
        book: A2024,
        departments: { pages: [70], column: "2024 Adopted" },
        funds: {
          city: 27,
          county: 28,
          column: "Statement of Fund Balance: 2024 Adopted Appropriations",
        },
        general: { page: 27, column: "Statement of Fund Balance: 2024 Adopted Appropriations" },
        revenue: { page: 23, column: "2024 Adopted" },
        positions: { page: 172, column: "2024 Adopted", columns: 4, index: 2, precision: 0.01 },
        notes: [],
      }),
    ],
  );
}

function cycle2023(ctx: PlaceContext): CycleDraft {
  return cycle(
    2023,
    [
      introduced(
        ctx,
        A2023,
        20,
        "2022-08-08",
        "August Budget Introduction 8th The Mayor introduces the budget ordinance to the Council followed by a presentation from the Controller.",
      ),
      publicHearing(
        ctx,
        A2023,
        21,
        "2022-10-03",
        "October Public Hearing 3rd Public hearing of the City/County budget at the full council meeting.",
      ),
      rollCall(
        ctx,
        A2023,
        179,
        "2022-10-17",
        "10/17/2022 7:54 PM Proposal: PROP22- 289 Ordinance: F.O. 18 (PASSED) Sponsor: Osili,Adamson,Lewis Action: Adopt",
      ),
    ],
    [
      snapshot(ctx, {
        book: P2023,
        uses: { page: 15, column: "2023 Introduced" },
        general: { page: 19, column: "Statement of Fund Balance: 2023 Introduced Appropriations" },
        revenue: { page: 15, column: "2023 Introduced" },
        notes: [
          "The book prints no Budget by Department by Service table as text, so the all-funds spending total is the Uses table of Revenues and Expenses by Function (by service area). Its Statement of Fund Balance is not read by fund: the Marion County page prints Family & Children Services with seven figures for eight columns, so the row cannot be placed; the City page's general operating funds are read. The book prints no FTE table.",
        ],
      }),
      snapshot(ctx, {
        book: A2023,
        departments: { pages: [64], column: "2023 Budget Adopted" },
        revenue: { page: 23, column: "2023 Adopted" },
        notes: [
          "The book's Statement of Fund Balance and its FTE table head the budget-year column \"Introduced\" in the adopted book, so neither is read as adopted: spending by fund, the City's general operating funds and positions are left out of this snapshot.",
        ],
      }),
    ],
  );
}

function cycle2022(ctx: PlaceContext): CycleDraft {
  return cycle(
    2022,
    [
      introduced(
        ctx,
        A2022,
        22,
        "2021-08-09",
        "August 9th Budget Introduction The Mayor introduces the budget ordinance to the Council followed by a presentation from the Controller.",
      ),
      publicHearing(
        ctx,
        A2022,
        23,
        "2021-09-27",
        "September Public Hearing 27th Public hearing of the City/County budget at the full council meeting.",
      ),
      rollCall(
        ctx,
        A2022,
        166,
        "2021-10-18",
        "10/18/2021 7:47 PM Proposal: PROP21-267 Sponsor: Osili,Adamson,Lewis Ordinance: F.O. 22 (Passed) Action: Adopt",
      ),
    ],
    [
      snapshot(ctx, {
        book: P2022,
        departments: { pages: [63, 64], column: "2022 Budget Introduced" },
        funds: {
          city: 25,
          county: 26,
          column: "Statement of Fund Balance: 2022 Introduced Appropriations",
        },
        general: { page: 25, column: "Statement of Fund Balance: 2022 Introduced Appropriations" },
        revenue: { page: 22, column: "2022 Introduced" },
        notes: ["The book prints no FTE table with a grand total."],
      }),
      snapshot(ctx, {
        book: A2022,
        departments: { pages: [68, 69], column: "2022 Budget Adopted" },
        funds: {
          city: 28,
          county: 29,
          column: "Statement of Fund Balance: 2022 Adopted Appropriations",
        },
        general: { page: 28, column: "Statement of Fund Balance: 2022 Adopted Appropriations" },
        revenue: { page: 25, column: "2022 Adopted" },
        positions: { page: 163, column: "2022 Adopted", columns: 3, index: 2, precision: 0.01 },
        notes: [
          "The adopted totals equal the introduced totals: the adopted book prints the same all-funds appropriations ($1,353,767,739) and revenue estimate ($1,353,864,977) as the introduced book.",
        ],
      }),
    ],
  );
}

function cycle2021(ctx: PlaceContext): CycleDraft {
  return cycle(
    2021,
    [
      introduced(
        ctx,
        A2021,
        12,
        "2020-08-10",
        "August 10th Budget Introduction The Mayor introduces the budget ordinance to the Council followed by a presentation from the Controller.",
      ),
      publicHearing(
        ctx,
        A2021,
        13,
        "2020-09-28",
        "September Public Hearing 28th Public hearing of the City/County budget at the full council meeting.",
      ),
      scheduledAdoption(
        ctx,
        A2021,
        13,
        "2020-10-12",
        "October Budget Adoption 12th The City-County Council requires a majority of its 25 members vote to adopt the City/County budget",
      ),
    ],
    [
      snapshot(ctx, {
        book: P2021,
        departments: { pages: [50, 51], column: "2021 Budget Introduced" },
        funds: {
          city: 16,
          county: 17,
          column: "Statement of Fund Balance: 2021 Introduced Appropriations",
        },
        general: { page: 16, column: "Statement of Fund Balance: 2021 Introduced Appropriations" },
        revenue: { page: 14, column: "2021 Introduced" },
        notes: ["The book prints no FTE table."],
      }),
      snapshot(ctx, {
        book: A2021,
        departments: { pages: [56, 57], column: "2021 Budget Adopted" },
        funds: {
          city: 18,
          county: 19,
          column: "Statement of Fund Balance: 2021 Adopted Appropriations",
        },
        general: { page: 18, column: "Statement of Fund Balance: 2021 Adopted Appropriations" },
        revenue: { page: 15, column: "2021 Adopted" },
        notes: [
          "Positions are left out: the book's FTE table prints a total for the City and one for the County but no grand total.",
        ],
      }),
    ],
  );
}

export const INDIANAPOLIS: PlaceBudgetSpec = {
  placeId: "1836000",
  placeName: "Indianapolis",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  // Pages that pdfplumber reads one table cell per line with every character spaced apart
  // ("4 0 0 ,9 3 4 ,5 8 6"), so it confirms none of their figures, while pdftotext -raw prints each
  // row whole: the 2025 adopted book's Statement of Fund Balance (PDF pages 26 and 27) and the 2024
  // adopted book's FTE table (PDF page 172). Those tables are confirmed by the declared -raw re-read.
  secondReadingAlternates: [
    { doc: A2025.id, table: FUND_TITLE },
    { doc: A2025.id, table: GENERAL_TITLE },
    { doc: A2024.id, table: FTE_TITLE },
  ].map((t) => ({
    ...t,
    method: "pdftotext-raw" as const,
    reason:
      "pdfplumber reads this table's page one table cell per line with every character spaced apart, so it confirms none of its figures; pdftotext -raw prints each row whole",
  })),
  cycles: (ctx) => [cycle2025(ctx), cycle2024(ctx), cycle2023(ctx), cycle2022(ctx), cycle2021(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Census counts the Health and Hospital Corporation of Marion County (Eskenazi Health and the public health department) inside this government: $2.30 billion of hospital and $313 million of health spending in 2023. Its budget is its own and is not appropriated in the City-County budget.",
          "Census's general expenditure includes other municipal corporations and boards with their own budgets (such as the Capital Improvement Board, the Indianapolis Public Library and the Indianapolis Housing Agency) and capital spent from bonds and grants of earlier years; the City-County budget appropriates only the City's and Marion County's own funds.",
          "Census estimated 52 of the 66 items in its 2023 record for want of a survey response from the government, so its total is largely an estimate.",
          "The budget counts transfers between its funds in both funds (the Consolidated County fund's transfers to IMPD General and IFD General, the debt service and lease transfers) and the County's Information Services internal service fund, which charges the other agencies; Census counts each dollar once.",
          "The budget is a plan made before the year; Census records spending after it.",
        ],
      },
    ],
    unavailable: null,
  },
};
