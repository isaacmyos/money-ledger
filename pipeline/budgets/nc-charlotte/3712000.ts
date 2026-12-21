// City of Charlotte, North Carolina (3712000). The fiscal year runs July 1 to June 30. The City
// Manager presents the proposed budget to City Council in early May; Council holds a public
// hearing, a budget adjustments meeting and a straw votes meeting, and adopts the annual budget
// ordinance in late May or June (North Carolina law requires adoption by June 30). The Strategy and
// Budget Department publishes the City Manager's Proposed Budget book in May and the Adopted Budget
// book after adoption.
//
// Sources (www.charlottenc.gov, read with curl and the honest User-Agent on 2026-12-12; robots.txt
// has one "*" group of page-level Disallow rules, none for /files/ or the budget pages, no file-type
// rules and no crawl delay): the Strategy and Budget page links the adopted books for FY 2023 to
// 2027 and the proposed FY 2027 book; its archive pages (Archive-FY2022-Budget, Archive-FY2023-Budget)
// link the proposed and adopted books for FY 2022 and the proposed book for FY 2023. Read with
// ./books.ts. The inventory (data/inventory/3712000.json) found the site answering 403; on
// 2026-12-12 it served the pages and PDFs. A news release page (City-News/City-of-Charlotte-Adopts-
// Fiscal-Year-2026-Budget) answered with an Akamai bot challenge, so it was treated as blocked, not
// retried, and no further pages were requested; every figure and date here is from the books.
//
// What each book gives (every table's budget-year column only):
// - The budget summary in the City Manager's letter, "<Proposed|Adopted> FY <yyyy> Budget (Net of
//   Transfers)": all funds by fund, net of transfers, with subtotals the reader checks. Each adopted
//   book also reprints the City Manager's proposed budget letter with its own "Proposed FY <yyyy>
//   Budget (Net of Transfers)" table, which is the proposal for FY 2024 to 2026, whose proposed books
//   are no longer posted.
// - Summary of Expenditures, By Fund and Activity (net of transfers): the total column by fund. Its
//   total must equal the letter's (same basis key). The FY 2026 adopted page prints in a font whose
//   text pdftotext cannot decode (garbled characters), so FY 2026 uses the letter only.
// - Summary of Expenditures, General Fund Gross Expenditures: the General Fund by department.
// - Summary of Revenues, General Fund: line-item revenue, recorded as "Budgeted revenue estimate
//   (...)" under the lead's ruling; each heading's "Total" row is checked against its items.
// - Summary of Position Allocations by Fund: budgeted FTE, all funds and General Fund.
//
// The stage comes from each document's edition: the proposed books are the City Manager's Proposed
// Budget; the adopted books are the Adopted Budget (their budget ordinance or the Council agenda item
// adopting it is printed in the appendix). Column headers name the same stage ("FY 2027 Proposed",
// "FY 2027 Adopted"), except the position tables' "FY <yyyy> Budget FTEs" and the By Fund table's
// "FY <yyyy> Total", which name no stage and rely on the document title.
//
// Not recorded, and why:
// - FY 2024 General Fund by department: in the adopted FY 2024 book the budget-year column is headed
//   "FY 2024 Proposed1,2,3" although its total ($833,606,000) is the adopted General Fund; a
//   proposed-labeled column is not read as adopted. The adopted General Fund appears in the letter
//   table.
// - FY 2026 By Fund and Activity (garbled text, above). FY 2026's budget ordinance pages are also
//   garbled; its adoption date comes from the City Clerk's certification, which is readable.
// - Tables pdfplumber cannot read back (the second reading): the FY 2022 and FY 2023 revenue tables,
//   the FY 2024 adopted book's By Fund, revenue and position tables, FY 2026's all-funds positions,
//   and FY 2027 adopted By Fund (its edited Pay-As-You-Go row). See docs/budgets-requests.md.
// - FY 2027 proposed General Fund by department: its department figures add up to $1,042,100,000,
//   $500,000 short of its printed total. FY 2023's letters misprint one subtotal (see
//   FY2023_CAPITAL_SUBTOTAL); its lines and total add up and are recorded.
// Each snapshot's notes say what is left out of it.
// - Capital Investment Plan years after the budget year (a plan, not appropriated), and the open-data
//   Budget Report layer (FY 2018 to 2023, which does not say whether its amounts are adopted or
//   actual, so it labels no edition).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  bookRows,
  bookTable,
  folio,
  rowValue,
  type BookRow,
  type BookTableMeta,
  type RowTableSpec,
} from "./books.ts";
import { firstOf, itemAt } from "../../../shared/must.ts";

const PUBLISHER = "City of Charlotte, Strategy and Budget Department";
const TERMS =
  "Public record published by the City of Charlotte on charlottenc.gov; no license stated, reused as a public record with attribution";
const FILES = "https://www.charlottenc.gov/files/sharedassets/city";

interface Book {
  id: string;
  year: number;
  stage: BudgetStage;
  title: string;
  url: string;
}

const book = (year: number, stage: BudgetStage, path: string): Book => ({
  id: `fy${year}-${stage}-book`,
  year,
  stage,
  title:
    stage === "proposed"
      ? `City of Charlotte Proposed FY ${year} Budget`
      : `City of Charlotte FY ${year} Adopted Budget`,
  url: `${FILES}/${path}`,
});

const BUDGET = "v/1/city-government/departments/documents/budget";
const P2027 = book(2027, "proposed", `${BUDGET}/fy2027/fy-2027-proposed-budget.pdf`);
const A2027 = book(
  2027,
  "adopted",
  "v/2/city-government/departments/documents/budget/fy2027/adopted-fy-2027-budget-print.pdf",
);
const A2026 = book(
  2026,
  "adopted",
  "v/3/city-government/departments/documents/budget/fy2026/adopted-fy2026-budget.pdf",
);
const A2025 = book(2025, "adopted", `${BUDGET}/fy2025/fy-2025-adopted-budget-book.pdf`);
const A2024 = book(
  2024,
  "adopted",
  "v/2/city-government/departments/documents/budget/fy2024/fy24-adopted-budget-final.pdf",
);
const A2023 = book(2023, "adopted", "v/1/city-government/documents/adopted-fy-2023-budget.pdf");
const P2023 = book(2023, "proposed", `${BUDGET}/fy2023-workshops/proposed-fy-2023-budget.pdf`);
const A2022 = book(2022, "adopted", `${BUDGET}/archive-fy2022/fy_2022_adopted_budget.pdf`);
const P2022 = book(2022, "proposed", `${BUDGET}/archive-fy2022/proposed_fy_2022_budget.pdf`);

const BOOKS = [P2027, A2027, A2026, A2025, A2024, A2023, P2023, A2022, P2022];

const DOCUMENTS: DocumentSpec[] = BOOKS.map((b) => ({
  id: b.id,
  title: b.title,
  publisher: PUBLISHER,
  url: b.url,
  format: "pdf",
  file: `fy${b.year}-${b.stage}-book.pdf`,
  coversYear: b.year,
  terms: TERMS,
}));

// ---- bases ----

const NET = "net-of-transfers";
const NET_BASIS =
  "All funds the City appropriates (General Fund, General Capital Investment Plan, Pay-As-You-Go, debt service, Aviation, Charlotte Area Transit System, Charlotte Water, Storm Water, special revenue and internal service funds), net of transfers between funds as the book presents it: the operating budget plus the year's capital appropriations";
const GF_NET = "general-fund-net-of-transfers";
const GF_NET_BASIS =
  "General Fund net of its reimbursements and transfers to other funds, as the City Manager's letter's budget summary presents it (its General Fund subtotal)";
const GF_GROSS = "general-fund-gross";
const GF_GROSS_BASIS =
  "General Fund gross expenditures, including its transfers to other funds (the General Fund as appropriated)";
const GF_REVENUE_BASIS =
  "General Fund budgeted revenues, including transfers and intragovernmental revenues from other funds (the book's line-item General Fund revenue)";
const FTE = "budgeted-fte";
const FTE_ALL_BASIS =
  "Budgeted full-time-equivalent positions, all funds (General Fund, enterprise, internal service and special revenue funds)";
const FTE_GF_BASIS = "Budgeted full-time-equivalent positions in General Fund departments";

// ---- table specs ----

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The FY 2023 letters (proposed and adopted) print "Sub-Total Capital Investments $366,991,632",
 * but its three lines add up to $364,853,742; the lines add up to the printed Total All Funds
 * ($3,244,906,505), which also equals the By Fund and Activity total. The misprinted subtotal is
 * accepted at its printed figure and is not a line.
 */
const FY2023_CAPITAL_SUBTOTAL = { label: /^Sub-Total Capital Investments$/, printed: 366_991_632 };

const letterSpec = (header: string): RowTableSpec => ({
  start: new RegExp(`^\\s*${escape(header)}\\s*$`),
  end: /^Total All Funds$/,
  kind: "money",
  figures: "last",
  subtotal: /^Sub-?Total\b/i,
  ...(header.includes("FY 2023") ? { misprintedSubtotals: [FY2023_CAPITAL_SUBTOTAL] } : {}),
});

const BY_FUND_SPEC: RowTableSpec = {
  start: /^\s*Fund \/ Activity\s+Operating\s+Change\s+Capital\s+Change\s+Total\s+Change\s*$/,
  end: /^Total Budget$/,
  kind: "money",
  figures: "last",
  footnotes: true,
};

const GF_SPEC: RowTableSpec = {
  start: /^\s*Department\s+Actual\s+Actual\s+(Budget|Adopted)\s+(Proposed|Adopted)\S*\s+Change\s*$/,
  end: /^Total General Fund Expenditures$/,
  kind: "money",
  figures: 4,
  column: 3,
  footnotes: true,
};

const REVENUE_SPEC: RowTableSpec = {
  start: /^\s*Actual\s+Actual\s+(Adopted|Budget)\s+(Proposed|Adopted)\s+FY \d{4}\s*$/,
  end: /^Total General Fund Revenues$/,
  kind: "money",
  figures: 4,
  column: 3,
  footnotes: "glued",
  headings: true,
  subtotal: /^Total$/,
  skip: /^Total (Transfers and|Other Revenues$)/,
  short: true,
};

const POSITIONS_SPEC: RowTableSpec = {
  start: /FTEs?\s+Change\s*$/,
  end: /^Total All Funds$/,
  kind: "fte",
  figures: 5,
  column: 3,
  footnotes: true,
  figureFootnotes: true,
  subtotal:
    /^Total (General Fund|Enterprise Funds|Internal Services? Funds|Special Revenue Funds)$/,
};

// ---- what each book holds ----

interface BookPages {
  book: Book;
  /** The budget summary in the City Manager's letter (this edition's). */
  letter: { page: number; header: string };
  byFund?: { page: number; column: string };
  gf?: { page: number; column: string };
  revenue?: { pages: number[]; column: string; unconfirmed?: boolean };
  positions?: { page: number; column: string; generalFundOnly?: boolean };
  /** Why a table this book prints is not recorded. */
  notes?: string[];
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const PAGES: BookPages[] = [
  {
    book: P2027,
    letter: { page: 15, header: "Proposed FY 2027 Budget (Net of Transfers)" },
    byFund: { page: 68, column: "FY 2027 Total" },
    revenue: { pages: range(63, 67), column: "FY 2027 Proposed" },
    positions: { page: 74, column: "FY 2027 Budget FTEs" },
    notes: [
      "General Fund by department is not recorded for the proposal: in the book's General Fund Gross Expenditures table (printed page 13) the \"FY 2027 Proposed\" department figures add up to $1,042,100,000, while the table's printed total, the letter's General Fund and the revenue table's total are $1,042,600,000. The $500,000 cannot be placed in a department without guessing. The adopted book's table adds up.",
    ],
  },
  {
    book: A2027,
    letter: { page: 15, header: "Adopted FY 2027 Budget (Net of Transfers)" },
    notes: [
      "The By Fund and Activity table (printed page 12) is not recorded: its Pay-As-You-Go row was edited for adoption, and pdfplumber reads only the first digit of that row's figures, so the second reading cannot confirm it. The letter table prints the same all-funds total ($4,488,493,763) and the same Pay-As-You-Go figure ($72,839,926).",
    ],
    gf: { page: 71, column: "FY 2027 Adopted" },
    revenue: { pages: range(65, 69), column: "FY 2027 Adopted" },
    positions: { page: 76, column: "FY 2027 Budget FTEs" },
  },
  {
    book: A2026,
    letter: { page: 15, header: "Adopted FY 2026 Budget (Net of Transfers)" },
    gf: { page: 59, column: "FY 2026 Adopted" },
    revenue: { pages: range(53, 57), column: "FY 2026 Adopted" },
    positions: { page: 64, column: "FY 2026 Budget Total FTEs", generalFundOnly: true },
    notes: [
      "Positions are recorded for the General Fund only: on the position table's page pdfplumber merges the Total All Funds row with the row above it, so the second reading cannot confirm the all-funds total (9,036.25 FTE as pdftotext reads it).",
    ],
  },
  {
    book: A2025,
    letter: { page: 15, header: "Adopted FY 2025 Budget (Net of Transfers)" },
    byFund: { page: 64, column: "FY 2025 Total" },
    gf: { page: 65, column: "FY 2025 Adopted" },
    revenue: { pages: range(59, 63), column: "FY 2025 Adopted" },
    positions: { page: 70, column: "FY 2025 Budget Total FTEs" },
  },
  {
    book: A2024,
    letter: { page: 5, header: "Adopted FY 2024 Budget (Net of Transfers)" },
    notes: [
      'Only the letter table is recorded from this book. On its By Fund and Activity page (printed page 42) and revenue pages (printed pages 38 to 41), pdfplumber\'s default line grouping merges neighbouring rows whose baselines differ slightly ("TotPael nalties ..."), so the second reading cannot confirm their figures (it can with a tighter grouping; see docs/budgets-requests.md). On the position table (printed page 36), pdfplumber reads Communication & Marketing\'s "37.00" as "3 .00".',
    ],
  },
  {
    book: A2023,
    letter: { page: 13, header: "Adopted FY 2023 Budget (Net of Transfers)" },
    byFund: { page: 60, column: "FY 2023 Total" },
    gf: { page: 61, column: "FY 2023 Adopted" },
    revenue: { pages: range(56, 59), column: "FY 2023 Adopted", unconfirmed: true },
    positions: { page: 54, column: "FY 2023 Adopted Total FTEs" },
  },
  {
    book: P2023,
    letter: { page: 10, header: "Proposed FY 2023 Budget (Net of Transfers)" },
    byFund: { page: 55, column: "FY 2023 Total" },
    gf: { page: 56, column: "FY 2023 Proposed" },
    revenue: { pages: range(51, 54), column: "FY 2023 Proposed", unconfirmed: true },
    positions: { page: 49, column: "FY 2023 Proposed Total FTEs" },
  },
  {
    book: A2022,
    letter: { page: 7, header: "Adopted FY 2022 Budget (Net of Transfers)" },
    byFund: { page: 58, column: "FY 2022 Total" },
    gf: { page: 59, column: "FY 2022 Adopted" },
    revenue: { pages: range(54, 57), column: "FY 2022 Adopted", unconfirmed: true },
    positions: { page: 52, column: "FY 2022 Adopted Total FTEs" },
  },
  {
    book: P2022,
    letter: { page: 5, header: "Proposed FY 2022 Budget (Net of Transfers)" },
    byFund: { page: 54, column: "FY 2022 Total" },
    gf: { page: 55, column: "FY 2022 Proposed" },
    revenue: { pages: range(50, 53), column: "FY 2022 Proposed", unconfirmed: true },
    positions: { page: 48, column: "FY 2022 Proposed Total FTEs" },
  },
];

/** The proposed budget letters the adopted books reprint, for years whose proposed book is not posted. */
const REPRINTED_PROPOSALS: { book: Book; page: number; header: string; date: string }[] = [
  {
    book: A2026,
    page: 17,
    header: "Proposed FY 2026 Budget (Net of Transfers)",
    date: "May 5, 2025",
  },
  {
    book: A2025,
    page: 19,
    header: "Proposed FY 2025 Budget (Net of Transfers)",
    date: "May 6, 2024",
  },
  {
    book: A2024,
    page: 18,
    header: "Proposed FY 2024 Budget (Net of Transfers)",
    date: "May 1, 2023",
  },
];

// ---- tables ----

function letterMeta(b: Book, page: number, header: string): BookTableMeta {
  return {
    id: "all-funds-by-fund-letter",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: NET,
    precision: 1,
    doc: b.id,
    pages: [page],
    title: header,
    columnLabel: header,
    spec: letterSpec(header),
    aliases: LETTER_ALIASES,
  };
}

function letterTable(ctx: PlaceContext, b: Book, page: number, header: string): BudgetTable {
  return bookTable(ctx, letterMeta(b, page, header));
}

function byFundMeta(b: Book, at: { page: number; column: string }): BookTableMeta {
  return {
    id: "all-funds-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: NET,
    precision: 1,
    doc: b.id,
    pages: [at.page],
    title: "Summary of Expenditures: By Fund and Activity (Net of Transfers)",
    columnLabel: at.column,
    spec: BY_FUND_SPEC,
  };
}

/** The General Fund net of transfers: the letter table's "Sub-total General Fund" row. */
function generalFundNet(ctx: PlaceContext, meta: BookTableMeta): BudgetTotal {
  const rows = bookRows(ctx, meta).filter((r: BookRow) =>
    /^Sub-?total General Fund$/i.test(r.clean),
  );
  const row = rows[0];
  if (rows.length !== 1 || !row)
    throw new Error(`${meta.doc}: ${rows.length} General Fund subtotals`);
  return {
    measure: "spending",
    scope: "general_fund",
    basisKey: GF_NET,
    basis: GF_NET_BASIS,
    value: rowValue(meta, row),
  };
}

function gfTable(ctx: PlaceContext, b: Book, at: { page: number; column: string }): BudgetTable {
  return bookTable(ctx, {
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: GF_GROSS,
    precision: 1,
    doc: b.id,
    pages: [at.page],
    title: "Summary of Expenditures: General Fund Gross Expenditures",
    columnLabel: at.column,
    spec: GF_SPEC,
    aliases: DEPARTMENT_ALIASES,
  });
}

function revenueTable(
  ctx: PlaceContext,
  b: Book,
  at: { pages: number[]; column: string },
): BudgetTable {
  return bookTable(ctx, {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: GF_GROSS,
    precision: 1,
    doc: b.id,
    pages: at.pages,
    title: "Budgeted revenue estimate (Summary of Revenues: General Fund)",
    columnLabel: at.column,
    spec: REVENUE_SPEC,
  });
}

function positionTables(
  ctx: PlaceContext,
  b: Book,
  at: { page: number; column: string },
): [BudgetTable, BudgetTable] {
  const meta = (id: string, scope: "all_funds" | "general_fund"): BookTableMeta => ({
    id,
    measure: "positions",
    scope,
    dimension: "department",
    basisKey: FTE,
    precision: 0.01,
    doc: b.id,
    pages: [at.page],
    title: "Summary of Position Allocations by Fund",
    columnLabel: at.column,
    spec: POSITIONS_SPEC,
    aliases: DEPARTMENT_ALIASES,
  });
  const all = bookTable(ctx, meta("positions-all-funds", "all_funds"));
  // The General Fund departments are the rows above the "Total General Fund" subtotal.
  const general = bookTable(
    ctx,
    meta("positions-general-fund", "general_fund"),
    (r, i, rows) => {
      const end = rows.findIndex((x) => x.clean === "Total General Fund");
      return r.role === "item" && i < end;
    },
    (rows) => {
      const row = rows.find((x) => x.clean === "Total General Fund");
      if (!row) throw new Error(`${b.id}: no Total General Fund row in the position table`);
      return row;
    },
  );
  return [all, general];
}

/** One department printed two ways across the books ("&" is already "and" after tidying). */
const DEPARTMENT_ALIASES: Readonly<Record<string, string>> = {
  "City Attorney's Office": "City Attorney",
  "City Manager's Office": "City Manager",
  "Planning Design and Development": "Planning, Design, and Development",
  "Planning, Design and Development": "Planning, Design, and Development",
};

/** The letter table prints one line with two capitalizations. */
const LETTER_ALIASES: Readonly<Record<string, string>> = {
  "Reimbursements and transfers to other Funds": "Reimbursements and transfers to Other Funds",
};

// ---- snapshots ----

function bookSnapshot(ctx: PlaceContext, p: BookPages): BudgetSnapshot {
  const b = p.book;
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const notes: string[] = [];

  const letter = letterTable(ctx, b, p.letter.page, p.letter.header);
  tables.push(letter);
  totals.push(totalOf(letter, NET_BASIS));
  totals.push(generalFundNet(ctx, letterMeta(b, p.letter.page, p.letter.header)));
  if (p.byFund) tables.push(bookTable(ctx, byFundMeta(b, p.byFund)));
  let column = p.letter.header;
  if (p.gf) {
    const gf = gfTable(ctx, b, p.gf);
    tables.push(gf);
    totals.push(totalOf(gf, GF_GROSS_BASIS));
    column = p.gf.column;
  }
  if (p.revenue?.unconfirmed)
    notes.push(
      "The General Fund revenue table (Summary of Revenues) is not recorded: on its pages pdfplumber's default line grouping merges neighbouring rows whose baselines differ slightly, so the second reading cannot confirm its figures (see docs/budgets-requests.md).",
    );
  else if (p.revenue) {
    const revenue = revenueTable(ctx, b, p.revenue);
    tables.push(revenue);
    totals.push(totalOf(revenue, GF_REVENUE_BASIS));
    if (!p.gf) column = p.revenue.column;
    notes.push(
      "Revenue is the budget's revenue estimate for the General Fund (Summary of Revenues), not money collected.",
    );
  }
  if (p.positions) {
    const [all, general] = positionTables(ctx, b, p.positions);
    if (!p.positions.generalFundOnly) {
      tables.push(all);
      totals.push(totalOf(all, FTE_ALL_BASIS));
    }
    tables.push(general);
    totals.push(totalOf(general, FTE_GF_BASIS));
  }
  notes.push(
    "All-funds spending is net of transfers between funds, as the book presents it: transfers are appropriated in both funds, and the book removes the duplicate. It includes the year's capital appropriations (General Capital Investment Plan, Aviation, CATS, Charlotte Water and Storm Water capital).",
  );
  if (b.year === 2023)
    notes.push(
      "The letter table prints Sub-Total Capital Investments as $366,991,632, but its three lines (General Capital Investment Plan, General Capital Debt Service, Pay-As-You-Go Funds) add up to $364,853,742. The lines add up to the printed Total All Funds, $3,244,906,505, which the By Fund and Activity table also prints; the subtotal is not recorded.",
    );
  notes.push(...(p.notes ?? []));
  if (b === A2026)
    notes.push(
      "The book's By Fund and Activity table prints in a font pdftotext cannot decode, so the all-funds table is the City Manager's letter's budget summary only.",
    );
  if (b === A2024)
    notes.push(
      `The book's General Fund Gross Expenditures table heads its budget-year column "FY ${b.year} Proposed1,2,3" inside the adopted book, so it is not read as the adopted General Fund by department. The adopted General Fund ($833,606,000) is the letter table's "General Fund" line.`,
    );
  return {
    id: `fy${b.year}-${b.stage}`,
    fiscalYear: b.year,
    stage: b.stage,
    stageLabel: b.stage === "proposed" ? "City Manager's Proposed Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes,
  };
}

function reprintedProposal(
  ctx: PlaceContext,
  r: (typeof REPRINTED_PROPOSALS)[number],
): BudgetSnapshot {
  const meta = letterMeta(r.book, r.page, r.header);
  const letter = bookTable(ctx, meta);
  return {
    id: `fy${r.book.year}-proposed`,
    fiscalYear: r.book.year,
    stage: "proposed",
    stageLabel: `City Manager's Proposed Budget (budget letter of ${r.date})`,
    role: "budget_year",
    columnLabel: r.header,
    totals: [totalOf(letter, NET_BASIS), generalFundNet(ctx, meta)],
    tables: [letter],
    notes: [
      `The City Manager's proposed FY ${r.book.year} budget book is no longer posted on charlottenc.gov. The adopted FY ${r.book.year} book reprints the City Manager's proposed budget letter of ${r.date}, whose table "${r.header}" is the proposal; only that table is recorded.`,
      "All-funds spending is net of transfers between funds, as the letter presents it, and includes the year's capital appropriations.",
    ],
  };
}

// ---- events ----

/** The printed page number where the page has one, else the PDF page. */
function printedPage(ctx: PlaceContext, doc: string, page: number): string {
  try {
    return folio(ctx, doc, page);
  } catch {
    return `PDF page ${page}`;
  }
}

function event(
  ctx: PlaceContext,
  b: Book,
  page: number,
  e: { kind: BudgetEvent["kind"]; date: string; label: string; quote: string; table: string },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: e.kind,
    date: e.date,
    label: e.label,
    status: "held",
    receipt: {
      doc: b.id,
      page,
      pageLabel: printedPage(ctx, b.id, page),
      table: e.table,
      row: null,
      column: null,
      quote: e.quote,
    },
  });
}

const AGENDA = "City Council agenda item adopting the budget ordinance";
const ORDINANCE = "Budget Ordinance";

function proposed(
  ctx: PlaceContext,
  b: Book,
  page: number,
  date: string,
  quote: string,
  table = AGENDA,
) {
  return event(ctx, b, page, {
    kind: "proposed_released",
    date,
    label: "The City Manager presents the proposed budget to City Council",
    quote,
    table,
  });
}

function hearing(ctx: PlaceContext, b: Book, page: number, date: string, quote: string) {
  return event(ctx, b, page, {
    kind: "hearing",
    date,
    label: "Public hearing on the proposed budget",
    quote,
    table: AGENDA,
  });
}

function strawVotes(
  ctx: PlaceContext,
  b: Book,
  page: number,
  date: string,
  quote: string,
  table = AGENDA,
) {
  return event(ctx, b, page, {
    kind: "floor_vote",
    date,
    label: "City Council straw votes on adjustments to the proposed budget",
    quote,
    table,
  });
}

function adopted(
  ctx: PlaceContext,
  b: Book,
  page: number,
  date: string,
  quote: string,
  table = ORDINANCE,
) {
  return event(ctx, b, page, {
    kind: "adopted",
    date,
    label: "City Council adopts the budget ordinance",
    quote,
    table,
  });
}

function fiscalYearStart(ctx: PlaceContext, b: Book, page: number, quote: string) {
  return event(ctx, b, page, {
    kind: "fiscal_year_start",
    date: `${b.year - 1}-07-01`,
    label: `Fiscal year ${b.year} begins`,
    quote,
    table: ORDINANCE,
  });
}

// ---- cycles ----

function cycle(year: number, events: BudgetEvent[], snapshots: BudgetSnapshot[]): CycleDraft {
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (July 1, ${year - 1} to June 30, ${year})`,
    cadence: "annual",
    events,
    snapshots,
    notes: [
      "Budget figures are the City's plan for the year (the City Manager's proposal and the budget City Council adopted), not what was spent.",
    ],
  };
}

const pagesOf = (b: Book) => {
  const p = PAGES.find((x) => x.book === b);
  if (!p) throw new Error(`no pages for ${b.id}`);
  return p;
};

function cycle2027(ctx: PlaceContext): CycleDraft {
  return cycle(
    2027,
    [
      proposed(ctx, A2027, 540, "2026-05-04", "Proposed FY 2027 Budget presented on May 4, 2026"),
      hearing(
        ctx,
        A2027,
        540,
        "2026-05-11",
        "There was also a Public Hearing on the Proposed Budget on May 11",
      ),
      strawVotes(
        ctx,
        A2027,
        15,
        "2026-06-01",
        "budget adjustments from the June 1, 2026, Straw Votes meeting",
        "City Manager's Adopted Budget Letter",
      ),
      adopted(ctx, A2027, 551, "2026-06-08", "2026-2027 BUDGET ORDINANCE ADOPTED JUNE 8, 2026"),
      fiscalYearStart(ctx, A2027, 551, "beginning July 1, 2026, and ending June 30, 2027"),
    ],
    [bookSnapshot(ctx, pagesOf(P2027)), bookSnapshot(ctx, pagesOf(A2027))],
  );
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  return cycle(
    2026,
    [
      proposed(
        ctx,
        A2026,
        17,
        "2025-05-05",
        "May 5, 2025 Honorable Mayor and City Council",
        "City Manager's Proposed Budget Letter",
      ),
      strawVotes(
        ctx,
        A2026,
        15,
        "2025-06-02",
        "budget adjustments from the June 2, 2025, Straw Votes meeting",
        "City Manager's Adopted Budget Letter",
      ),
      adopted(
        ctx,
        A2026,
        535,
        "2025-06-09",
        "an Ordinance adopted by the City Council of the City of Charlotte, North Carolina, in regular session convened on the 9th day of June 2025",
        "Budget Ordinance, City Clerk's certification",
      ),
      fiscalYearStart(ctx, A2026, 520, "during the fiscal year beginning July 1, 2025"),
    ],
    [reprintedProposal(ctx, firstOf(REPRINTED_PROPOSALS)), bookSnapshot(ctx, pagesOf(A2026))],
  );
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  return cycle(
    2025,
    [
      proposed(
        ctx,
        A2025,
        544,
        "2024-05-06",
        "Budget presented on May 6, 2024, and subsequent City Council budget adjustments",
      ),
      hearing(ctx, A2025, 544, "2024-05-13", "a Public Hearing on the Proposed Budget on May 13"),
      strawVotes(ctx, A2025, 544, "2024-05-30", "a Straw Votes Meeting on May 30, 2024"),
      adopted(ctx, A2025, 555, "2024-06-10", "2024-2025 BUDGET ORDINANCE ADOPTED JUNE 10, 2024"),
      fiscalYearStart(
        ctx,
        A2025,
        556,
        "during the fiscal year beginning July 1, 2024, and ending on June 30, 2025",
      ),
    ],
    [reprintedProposal(ctx, itemAt(REPRINTED_PROPOSALS, 1)), bookSnapshot(ctx, pagesOf(A2025))],
  );
}

function cycle2024(ctx: PlaceContext): CycleDraft {
  return cycle(
    2024,
    [
      proposed(ctx, A2024, 529, "2023-05-01", "Proposed FY 2024 Budget presented on May 1, 2023"),
      hearing(
        ctx,
        A2024,
        529,
        "2023-05-08",
        "A Public Hearing on the Proposed Budget on May 8, 2023",
      ),
      strawVotes(
        ctx,
        A2024,
        6,
        "2023-05-22",
        "Nine adjustments to the proposed budget were approved by Council on May 22, 2023",
        "City Manager's Adopted Budget Letter",
      ),
      adopted(ctx, A2024, 540, "2023-06-12", "2023-2024 BUDGET ORDINANCE ADOPTED JUNE 12, 2023"),
      fiscalYearStart(
        ctx,
        A2024,
        541,
        "during the fiscal year beginning July 1, 2023, and ending on June 30, 2024",
      ),
    ],
    [reprintedProposal(ctx, itemAt(REPRINTED_PROPOSALS, 2)), bookSnapshot(ctx, pagesOf(A2024))],
  );
}

function cycle2023(ctx: PlaceContext): CycleDraft {
  return cycle(
    2023,
    [
      proposed(ctx, A2023, 497, "2022-05-02", "Proposed FY 2023 Budget presented on May 2, 2022"),
      hearing(
        ctx,
        A2023,
        498,
        "2022-05-09",
        "a Public Hearing on the Proposed Budget on May 9, 2022",
      ),
      strawVotes(
        ctx,
        A2023,
        498,
        "2022-05-25",
        "a Straw Votes meeting on Budget Adjustments on May 25, 2022",
      ),
      adopted(
        ctx,
        A2023,
        497,
        "2022-05-31",
        "Agenda Date: 5/31/2022 APPROVED BY CITY COUNCIL",
        AGENDA,
      ),
    ],
    [bookSnapshot(ctx, pagesOf(P2023)), bookSnapshot(ctx, pagesOf(A2023))],
  );
}

function cycle2022(ctx: PlaceContext): CycleDraft {
  return cycle(
    2022,
    [
      proposed(ctx, A2022, 461, "2021-05-03", "Proposed FY 2022 Budget presented on May 3, 2021"),
      hearing(
        ctx,
        A2022,
        462,
        "2021-05-10",
        "a Public Hearing on the Proposed Budget on May 10, 2021",
      ),
      strawVotes(
        ctx,
        A2022,
        462,
        "2021-05-26",
        "a Straw Votes meeting on Budget Adjustments on May 26, 2021",
      ),
      adopted(ctx, A2022, 473, "2021-06-14", "2021-2022 BUDGET ORDINANCE ADOPTED JUNE 14, 2021"),
      fiscalYearStart(
        ctx,
        A2022,
        474,
        "during the fiscal year beginning July 1, 2021, and ending on June 30, 2022",
      ),
    ],
    [bookSnapshot(ctx, pagesOf(P2022)), bookSnapshot(ctx, pagesOf(A2022))],
  );
}

export const CHARLOTTE: PlaceBudgetSpec = {
  placeId: "3712000",
  placeName: "Charlotte",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => [
    cycle2027(ctx),
    cycle2026(ctx),
    cycle2025(ctx),
    cycle2024(ctx),
    cycle2023(ctx),
    cycle2022(ctx),
  ],
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget includes Charlotte Water ($750.5 million in the FY 2024 letter table) and the Charlotte Area Transit System ($314.6 million); Census general expenditure leaves out water utility and transit spending.",
          "The budget appropriates capital when it is authorized (the General Capital Investment Plan, Aviation's and Charlotte Water's capital programs), often for projects built over several years; Census counts capital spending in the year it is spent.",
          "The budget is net of transfers between funds as the book presents it, but still includes internal service and employee health and life funds, which charge other funds; Census counts each dollar once.",
          "Aviation (Charlotte Douglas International Airport, $885.3 million in the FY 2024 letter table) is in both: Census counts airports in general expenditure.",
          "The budget is a plan made before the year; Census records spending after it.",
        ],
      },
    ],
    unavailable: null,
  },
};
