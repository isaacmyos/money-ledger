// City of Charleston, South Carolina (4513330). The fiscal year is the calendar year. The Mayor's
// draft General Fund and Enterprise Funds budget is presented to City Council in November, two
// weeks before the first reading of the budget ordinances; Council adopts the budget at the second
// and third readings in December, before the year begins. The Budget & Management Division posts
// the draft, the approved General Fund and Enterprise Funds budget, and the full budget book
// ("Official Budget Document") on its General Operating Budget Documents page. See ./documents.ts
// for the documents, the robots.txt reading and why two linked files are not used.
//
// What each document gives (the budget year's column only):
// - Draft (proposed), and the 2026 approved edition: the summary page, "Annual General Fund and
//   Enterprise Fund(s) Budgets (Summary)": General Fund revenue by source and expenditure by
//   function, Enterprise Funds revenue and expenditure by fund, each with its printed total. Revenue
//   is recorded as "Budgeted revenue estimate (...)" under the lead's ruling.
// - Budget book (adopted): the Comparative Expenditure Summary (every budgeted fund and the
//   citywide total; the General Fund by function to 2024, by expense category from 2025), the
//   Comparative Revenue Summary (the General Fund by source and every budgeted fund, budgeted
//   revenue estimates) and the Personnel Summary (budgeted FTE by department). The reader requires
//   every group to add up exactly to its printed subtotal.
// - Dates: the draft's cover date, and the book's Budget Message (first reading, adoption) and
//   title page (the fiscal year's start).
//
// The stage comes from each document's edition (./documents.ts): the cover "DRAFT BUDGET" is the
// proposal, "approved budget" and the book "Final Adoption by City Council" are adopted. Column
// headers are checked to agree ("FY 2027 Proposed", "FY 2026 Adopted"); the book's "<yyyy> BUDGET"
// names no stage and relies on the document title; the 2020 to 2023 drafts print no column header
// (./aliases.ts).
//
// Not recorded, and why:
// - Spending by department: the book prints each department's budget on its own page and no table
//   of all departments with a total; FTE by department are recorded.
// - FY 2022 adopted: the book's Comparative Revenue and Expenditure Summaries and its Personnel
//   Summary are images; the Comparative Expenditure Detail's General Fund, Enterprise Funds and
//   Special Revenue Funds totals and its citywide total, and the Comparative Revenue Detail's
//   General Fund total, are text and are recorded.
// - FY 2024 FTE: the Personnel Summary is an image.
// - Proposals for FY 2021, 2024 and 2026: not posted (the 2021 draft "as amended" is not the
//   proposal; ./documents.ts). The books say the adopted budget equalled the proposal in 2023 to
//   2026; each snapshot keeps its own document's figures.
// - The special revenue funds' proposals (no draft prints them), the Capital Improvement Plan (a
//   five-year plan funded outside the operating budget) and the Summary of Financial Sources and
//   Uses (in thousands, the same totals by function).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  bookRows,
  folio,
  headerYears,
  pagedTable,
  requireSum,
  rowOn,
  rowsTable,
  type BookRow,
} from "./books.ts";
import { DOC, DOCUMENTS, PLACE_ID } from "./documents.ts";
import { recordEntry } from "../../../shared/must.ts";

// ---- bases ----

const FUNDS = "budget-funds";
const FUNDS_BASIS =
  "Every fund the budget book presents: the General Fund, the Enterprise Funds (Angel Oak, City Market, Joseph P. Riley, Jr. Ballpark, Municipal Golf Course, Old Slave Mart Museum, Parking Facilities) and the Special Revenue Funds (Hospitality Fee, Municipal and State Accommodations Tax, Stormwater Utility Fee), as the Comparative Expenditure Summary totals them. Transfers between these funds are counted in the fund that transfers and again in the fund that spends. Capital project, grant and other funds outside these are not included";
const FUNDS_REVENUE_BASIS =
  "Revenue and other financial sources of every fund the budget book presents (General Fund, Enterprise Funds, Special Revenue Funds), as the Comparative Revenue Summary totals them, including transfers in from other funds and budgeted use of fund balance";
const GF = "general-fund";
const GF_BASIS =
  "General Fund expenditures and financial uses, including transfers out to other funds and debt service";
const GF_REVENUE_BASIS =
  "General Fund revenues and financial sources, including transfers in from other funds (among them the Enterprise Funds' surplus) and budgeted use of fund balance (reserves)";
const ENT = "enterprise-funds";
const ENT_BASIS =
  "The six Enterprise Funds the General Fund and Enterprise Funds budget ordinance appropriates (Angel Oak, City Market, Joseph P. Riley, Jr. Ballpark, Municipal Golf Course, Old Slave Mart Museum, Parking Facilities), as the summary page totals them";
const ENT_REVENUE_BASIS =
  "Revenue of the six Enterprise Funds, as the summary page totals it, including transfers in";
const FTE = "budgeted-fte";
const FTE_BASIS =
  "Budgeted full-time equivalent positions of every department in the funds the book presents (Personnel Summary)";

const SECTIONS = /^(GENERAL FUND|ENTERPRISE FUNDS?|SPECIAL REVENUE FUNDS?)$/i;
const BOOK_HEADER = /ACTUAL\s+(20\d\d\s+)?BUDGET\s+(20\d\d\s+)?ESTIMATE\s+(20\d\d\s+)?BUDGET\s*$/i;
const BUDGET_YEAR_COLUMN = 3;

const FUND_ALIASES = {
  "General Fund Total": "General Fund",
  "Enterprise Funds Total": "Enterprise Funds",
  "Special Revenue Funds Total": "Special Revenue Funds",
} as const;

const bookId = (fy: number) => `fy${fy}-book-adopted`;
const operatingId = (fy: number, stage: BudgetStage) => `fy${fy}-operating-${stage}`;

function requireYears(ctx: PlaceContext, doc: string, page: number, fy: number, after?: RegExp) {
  const years = headerYears(ctx.pageText(doc, page), BOOK_HEADER, after);
  const want = [fy - 2, fy - 1, fy - 1, fy];
  if (years.join() !== want.join())
    throw new Error(
      `${doc} p${page}: columns are ${years.join(", ")}, expected ${want.join(", ")}`,
    );
}

// ---- the budget book (adopted) ----

interface BookPages {
  fy: number;
  /** Comparative Revenue Summary; null where it is an image. */
  revenue: number | null;
  /** Comparative Expenditure Summary; null where it is an image. */
  expenditure: number | null;
  /** Personnel Summary; null where it is an image. */
  personnel: number | null;
}

const BOOK_PAGES: Record<number, BookPages> = {
  2026: { fy: 2026, revenue: 111, expenditure: 140, personnel: 88 },
  2025: { fy: 2025, revenue: 105, expenditure: 133, personnel: 84 },
  2024: { fy: 2024, revenue: 108, expenditure: 134, personnel: null },
  2023: { fy: 2023, revenue: 108, expenditure: 134, personnel: 86 },
  2022: { fy: 2022, revenue: null, expenditure: null, personnel: null },
  2021: { fy: 2021, revenue: 114, expenditure: 143, personnel: 94 },
  2020: { fy: 2020, revenue: 109, expenditure: 135, personnel: 87 },
};

interface Summary {
  gfRows: BookRow[];
  gfTotal: BookRow;
  fundRows: BookRow[];
  total: BookRow;
}

/** A comparative summary: the General Fund's rows and total, every fund's row, the citywide total. */
function readSummary(ctx: PlaceContext, doc: string, page: number, fy: number): Summary {
  requireYears(ctx, doc, page, fy);
  const rows = bookRows(ctx.pageText(doc, page), {
    start: BOOK_HEADER,
    end: /^(CITYWIDE )?TOTAL$/i,
    columns: 4,
    sections: SECTIONS,
  });
  const total = rows.at(-1);
  if (!total) throw new Error(`${doc} p${page}: no rows`);
  const isSubtotal = (r: BookRow) => /TOTAL$/i.test(r.label);
  const group = (section: RegExp) => {
    const inGroup = rows.slice(0, -1).filter((r) => r.section !== null && section.test(r.section));
    const sub = inGroup.filter(isSubtotal);
    const only = sub[0];
    if (sub.length !== 1 || !only)
      throw new Error(`${doc} p${page}: ${section} has no one subtotal`);
    const items = inGroup.filter((r) => !isSubtotal(r));
    requireSum(`${doc} p${page} ${only.label}`, items, only, BUDGET_YEAR_COLUMN);
    return { items, subtotal: only };
  };
  const gf = group(/^GENERAL FUND$/i);
  const ent = group(/^ENTERPRISE FUNDS?$/i);
  const srf = group(/^SPECIAL REVENUE FUNDS?$/i);
  if (rows.length !== gf.items.length + ent.items.length + srf.items.length + 4)
    throw new Error(`${doc} p${page}: rows outside the three fund groups`);
  requireSum(`${doc} p${page} ${total.label}`, [gf.subtotal, ent.subtotal, srf.subtotal], total, 3);
  return {
    gfRows: gf.items,
    gfTotal: gf.subtotal,
    fundRows: [gf.subtotal, ...ent.items, ...srf.items],
    total,
  };
}

function bookMeta(
  ctx: PlaceContext,
  fy: number,
  page: number,
  m: Omit<TableMeta, "doc" | "page" | "pageLabel" | "precision"> & { precision?: number },
): TableMeta {
  const doc = bookId(fy);
  return { precision: 1, ...m, doc, page, pageLabel: folio(ctx, doc, page) };
}

function bookTables(ctx: PlaceContext, b: BookPages): BudgetTable[] {
  const doc = bookId(b.fy);
  const column = `${b.fy} BUDGET`;
  const tables: BudgetTable[] = [];
  if (b.expenditure !== null) {
    const s = readSummary(ctx, doc, b.expenditure, b.fy);
    tables.push(
      rowsTable(
        bookMeta(ctx, b.fy, b.expenditure, {
          id: "spending-by-fund",
          measure: "spending",
          scope: "all_funds",
          dimension: "fund",
          basisKey: FUNDS,
          title: "Comparative Expenditure Summary",
          aliases: FUND_ALIASES,
        }),
        s.fundRows,
        s.total,
        BUDGET_YEAR_COLUMN,
        column,
      ),
      rowsTable(
        bookMeta(ctx, b.fy, b.expenditure, {
          id: "general-fund-spending",
          measure: "spending",
          scope: "general_fund",
          dimension: "category",
          basisKey: GF,
          title: "Comparative Expenditure Summary: General Fund",
        }),
        s.gfRows,
        s.gfTotal,
        BUDGET_YEAR_COLUMN,
        column,
      ),
    );
  }
  if (b.revenue !== null) {
    const s = readSummary(ctx, doc, b.revenue, b.fy);
    tables.push(
      rowsTable(
        bookMeta(ctx, b.fy, b.revenue, {
          id: "revenue-by-fund",
          measure: "revenue",
          scope: "all_funds",
          dimension: "fund",
          basisKey: FUNDS,
          title: "Budgeted revenue estimate (Comparative Revenue Summary)",
          aliases: FUND_ALIASES,
        }),
        s.fundRows,
        s.total,
        BUDGET_YEAR_COLUMN,
        column,
      ),
      rowsTable(
        bookMeta(ctx, b.fy, b.revenue, {
          id: "general-fund-revenue",
          measure: "revenue",
          scope: "general_fund",
          dimension: "source",
          basisKey: GF,
          title: "Budgeted revenue estimate (Comparative Revenue Summary: General Fund)",
        }),
        s.gfRows,
        s.gfTotal,
        BUDGET_YEAR_COLUMN,
        column,
      ),
    );
  }
  if (b.personnel !== null) {
    const text = ctx.pageText(doc, b.personnel);
    const start = /Actual\s+Budget\s+Estimate\s+Budget\s*$/i;
    const years = headerYears(text, start);
    if (years.join() !== [b.fy - 2, b.fy - 1, b.fy - 1, b.fy].join())
      throw new Error(`${doc} p${b.personnel}: personnel columns are ${years.join(", ")}`);
    const rows = bookRows(text, { start, end: /^TOTAL$/, columns: 4 });
    const total = rows.at(-1);
    if (!total) throw new Error(`${doc} p${b.personnel}: no rows`);
    requireSum(`${doc} p${b.personnel} FTE`, rows.slice(0, -1), total, BUDGET_YEAR_COLUMN);
    tables.push(
      rowsTable(
        bookMeta(ctx, b.fy, b.personnel, {
          id: "fte-by-department",
          measure: "positions",
          scope: "all_funds",
          dimension: "department",
          basisKey: FTE,
          precision: 0.01,
          title: "Personnel Summary",
        }),
        rows.slice(0, -1),
        total,
        BUDGET_YEAR_COLUMN,
        `${b.fy} Budget`,
      ),
    );
  }
  return tables;
}

const BASIS_OF: Record<string, string> = {
  "spending-by-fund": FUNDS_BASIS,
  "general-fund-spending": GF_BASIS,
  "revenue-by-fund": FUNDS_REVENUE_BASIS,
  "general-fund-revenue": GF_REVENUE_BASIS,
  "fte-by-department": FTE_BASIS,
};

function adoptedSnapshot(
  ctx: PlaceContext,
  b: BookPages,
  notes: string[],
  extra: BudgetTable[] = [],
): BudgetSnapshot {
  const tables = bookTables(ctx, b);
  const totals = tables.map((t) => {
    const basis = BASIS_OF[t.id];
    if (!basis) throw new Error(`no basis for ${t.id}`);
    return totalOf(t, basis);
  });
  return {
    id: `fy${b.fy}-adopted`,
    fiscalYear: b.fy,
    stage: "adopted",
    stageLabel: "Approved Budget (adopted by City Council)",
    role: "budget_year",
    columnLabel: `${DOC(bookId(b.fy)).title}: ${b.fy} BUDGET`,
    totals,
    tables: [...tables, ...extra],
    notes,
  };
}

/**
 * FY 2022: the comparative summaries are images, so the Comparative Expenditure Detail's fund
 * totals (text) are read: General Fund on one page, the Enterprise and Special Revenue Funds and
 * the citywide total on the next; and the Comparative Revenue Detail's General Fund total.
 */
function adopted2022(ctx: PlaceContext): BudgetSnapshot {
  const fy = 2022;
  const doc = bookId(fy);
  const column = `${fy} BUDGET`;
  const at = (page: number, label: RegExp) => {
    requireYears(ctx, doc, page, fy);
    return {
      row: rowOn(ctx.pageText(doc, page), label, 4),
      page,
      pageLabel: folio(ctx, doc, page),
    };
  };
  const gf = at(136, /^GENERAL FUND TOTAL$/);
  const ent = at(137, /^ENTERPRISE FUNDS TOTAL$/);
  const srf = at(137, /^SPECIAL REVENUE FUNDS TOTAL$/);
  const all = at(137, /^CITYWIDE TOTAL$/);
  requireSum(`${doc} citywide`, [gf.row, ent.row, srf.row], all.row, BUDGET_YEAR_COLUMN);
  const byFundType = pagedTable(
    {
      id: "spending-by-fund-type",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: FUNDS,
      precision: 1,
      doc,
      title: "Comparative Expenditure Detail (fund totals)",
      aliases: FUND_ALIASES,
    },
    [gf, ent, srf],
    all,
    BUDGET_YEAR_COLUMN,
    column,
  );
  const gfValue = (x: typeof gf, title: string) => ({
    amount: amountOf(x.row, BUDGET_YEAR_COLUMN),
    receipt: { doc, page: x.page, pageLabel: x.pageLabel, table: title, row: x.row.label, column },
  });
  const revenue = at(112, /^GENERAL FUND TOTAL$/);
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Approved Budget (adopted by City Council)",
    role: "budget_year",
    columnLabel: `${DOC(doc).title}: ${fy} BUDGET`,
    totals: [
      totalOf(byFundType, FUNDS_BASIS),
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: GF,
        basis: GF_BASIS,
        value: gfValue(gf, "Comparative Expenditure Detail"),
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: GF,
        basis: GF_REVENUE_BASIS,
        value: gfValue(revenue, "Budgeted revenue estimate (Comparative Revenue Detail)"),
      },
    ],
    tables: [byFundType],
    notes: [
      "The 2022 book's Comparative Revenue Summary, Comparative Expenditure Summary and Personnel Summary are printed as images, so spending by fund, revenue by source and FTE are not recorded. Spending is recorded from the Comparative Expenditure Detail's fund totals (General Fund, Enterprise Funds, Special Revenue Funds, citywide), the General Fund's revenue from the Comparative Revenue Detail's General Fund total.",
    ],
  };
}

// ---- the General Fund and Enterprise Funds budget (draft = proposed; approved = adopted) ----

const OPERATING_PAGE: Record<string, number> = {
  "fy2027-operating-proposed": 10,
  "fy2026-operating-adopted": 10,
  "fy2025-operating-proposed": 9,
  "fy2023-operating-proposed": 9,
  "fy2022-operating-proposed": 9,
  "fy2020-operating-proposed": 9,
};

interface OperatingTables {
  column: string;
  gfRevenue: BudgetTable;
  gfSpending: BudgetTable;
  entRevenue: BudgetTable;
  entSpending: BudgetTable;
}

function readOperating(ctx: PlaceContext, fy: number, stage: BudgetStage): OperatingTables {
  const doc = operatingId(fy, stage);
  const page = OPERATING_PAGE[doc];
  if (page === undefined) throw new Error(`no summary page for ${doc}`);
  const text = ctx.pageText(doc, page);
  const title = DOC(doc).title;
  // The column: "FY <yyyy> Proposed|Adopted" where printed (it must agree with the edition),
  // else the summary's title with the year it covers.
  const header = /\b(FY (20\d\d) (Proposed|Adopted))\b/.exec(text);
  let column: string;
  let summary: string;
  if (header) {
    const word = stage === "proposed" ? "Proposed" : "Adopted";
    if (Number(header[2]) !== fy || header[3] !== word)
      throw new Error(`${doc}: the summary is headed "${header[1]}", expected "FY ${fy} ${word}"`);
    column = header[1] ?? "";
    summary = "Annual General Fund and Enterprise Fund Budgets";
    if (!text.includes(summary)) throw new Error(`${doc}: summary title not found`);
  } else {
    summary = "Annual General Fund and Enterprise Funds Budgets Summary";
    const covers = `for Fiscal Year Ending 12/31/${fy}`;
    if (!text.includes(summary) || !text.includes(covers))
      throw new Error(`${doc}: "${summary} ${covers}" not found`);
    column = `${title}: ${summary} ${covers}`;
  }
  const pageLabel = folio(ctx, doc, page);
  const GENERAL = /^\s*General Fund\s*$/;
  const ENTERPRISE = /^\s*Enterprise Funds\s*$/;
  const block = (after: RegExp, start: RegExp, end: RegExp) => {
    const rows = bookRows(text, { after, start, end, columns: 1 });
    const total = rows.at(-1);
    if (!total) throw new Error(`${doc}: empty block ${start}`);
    requireSum(`${doc} ${total.label}`, rows.slice(0, -1), total, 0);
    return { lines: rows.slice(0, -1), total };
  };
  const meta = (
    m: Pick<TableMeta, "id" | "measure" | "scope" | "dimension" | "basisKey" | "title">,
  ): TableMeta => ({ ...m, precision: 1, doc, page, pageLabel });
  const gfRev = block(GENERAL, /^\s*Revenues?\s*$/, /^Total Revenues? & Financial Sources$/);
  const gfExp = block(
    GENERAL,
    /^\s*Expenditures?\s*$/,
    /^Total (Expenditure & Financial Sources|Expenses)$/,
  );
  const entRev = block(ENTERPRISE, /^\s*Revenues?\s*$/, /^Total Revenues?$/);
  const entExp = block(
    ENTERPRISE,
    /^\s*(Expenditures?|Expenses)\s*$/,
    /^Total (Expenditures?|Expenses)$/,
  );
  return {
    column,
    gfRevenue: rowsTable(
      meta({
        id: "general-fund-revenue",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: GF,
        title: `Budgeted revenue estimate (${summary}: General Fund Revenue)`,
      }),
      gfRev.lines,
      gfRev.total,
      0,
      column,
    ),
    gfSpending: rowsTable(
      meta({
        id: "general-fund-spending-by-function",
        measure: "spending",
        scope: "general_fund",
        dimension: "category",
        basisKey: GF,
        title: `${summary}: General Fund Expenditure`,
      }),
      gfExp.lines,
      gfExp.total,
      0,
      column,
    ),
    entRevenue: rowsTable(
      meta({
        id: "enterprise-funds-revenue",
        measure: "revenue",
        scope: "non_general_fund",
        dimension: "fund",
        basisKey: ENT,
        title: `Budgeted revenue estimate (${summary}: Enterprise Funds Revenue)`,
      }),
      entRev.lines,
      entRev.total,
      0,
      column,
    ),
    entSpending: rowsTable(
      meta({
        id: "enterprise-funds-spending",
        measure: "spending",
        scope: "non_general_fund",
        dimension: "fund",
        basisKey: ENT,
        title: `${summary}: Enterprise Funds Expenditure`,
      }),
      entExp.lines,
      entExp.total,
      0,
      column,
    ),
  };
}

function proposedSnapshot(ctx: PlaceContext, fy: number, notes: string[]): BudgetSnapshot {
  const t = readOperating(ctx, fy, "proposed");
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "Draft Budget (presented to City Council before the first reading)",
    role: "budget_year",
    columnLabel: t.column,
    totals: [
      totalOf(t.gfSpending, GF_BASIS),
      totalOf(t.entSpending, ENT_BASIS),
      totalOf(t.gfRevenue, GF_REVENUE_BASIS),
      totalOf(t.entRevenue, ENT_REVENUE_BASIS),
    ],
    tables: [t.gfSpending, t.entSpending, t.gfRevenue, t.entRevenue],
    notes: [
      "The draft covers the General Fund and the six Enterprise Funds, which the City's budget ordinance appropriates; it prints no all-funds total, and the special revenue funds are budgeted outside it.",
      "General Fund revenue includes transfers in and budgeted reserves; where it is less than General Fund expenditure, the Enterprise Funds' surplus covers the difference (the summary prints the General Fund's deficit and the Enterprise Funds' equal surplus).",
      ...notes,
    ],
  };
}

// ---- events ----

function event(
  ctx: PlaceContext,
  doc: string,
  page: number,
  e: Pick<BudgetEvent, "kind" | "date" | "label"> & { table: string; quote: string },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: e.kind,
    date: e.date,
    label: e.label,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: folio(ctx, doc, page),
      table: e.table,
      row: null,
      column: null,
      quote: e.quote,
    },
  });
}

const draftCover = (ctx: PlaceContext, fy: number, date: string, quote: string) =>
  event(ctx, operatingId(fy, "proposed"), 1, {
    kind: "proposed_released",
    date,
    label: "The Mayor's draft budget for the General Fund and Enterprise Funds (cover date)",
    table: "Cover",
    quote,
  });

const firstReading = (ctx: PlaceContext, fy: number, page: number, date: string, quote: string) =>
  event(ctx, bookId(fy), page, {
    kind: "floor_vote",
    date,
    label: "City Council's first reading of the budget ordinances",
    table: "Budget Message",
    quote,
  });

const adoption = (ctx: PlaceContext, fy: number, page: number, date: string, quote: string) =>
  event(ctx, bookId(fy), page, {
    kind: "adopted",
    date,
    label: "City Council adopts the budget (second and third readings of the budget ordinances)",
    table: "Budget Message",
    quote,
  });

const yearStart = (ctx: PlaceContext, fy: number) =>
  event(ctx, bookId(fy), 2, {
    kind: "fiscal_year_start",
    date: `${fy}-01-01`,
    label: "Fiscal year begins",
    table: "Title page",
    quote: `For the fiscal year beginning January 1, ${fy}`,
  });

// ---- cycles ----

const label = (fy: number) => `Fiscal year ${fy} (January 1 to December 31, ${fy})`;

function cycle(
  fy: number,
  events: BudgetEvent[],
  snapshots: BudgetSnapshot[],
  notes: string[] = [],
): CycleDraft {
  return { cycle: `fy${fy}`, cycleLabel: label(fy), cadence: "annual", events, snapshots, notes };
}

const SAME_AS_PROPOSED = (fy: number, quote: string) =>
  `The ${fy} book's Budget Message: "${quote}"`;

function cycle2027(ctx: PlaceContext): CycleDraft {
  return cycle(
    2027,
    [draftCover(ctx, 2027, "2026-11-17", "november 17, 2026")],
    [proposedSnapshot(ctx, 2027, [])],
    [
      "City Council had not adopted the 2027 budget when this was read (2026-12-14): the General Operating Budget Documents page posts only the draft.",
    ],
  );
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  const fy = 2026;
  const op = readOperating(ctx, fy, "adopted");
  return cycle(
    fy,
    [
      firstReading(
        ctx,
        fy,
        23,
        "2025-12-02",
        "The first reading of the proposed budget took place on December 2, 2025",
      ),
      adoption(ctx, fy, 19, "2025-12-16", "adopted by City Council on December 16, 2025"),
    ],
    [
      adoptedSnapshot(
        ctx,
        recordEntry(BOOK_PAGES, 2026),
        [
          "From 2025 the book's Comparative Expenditure Summary prints the General Fund by expense category (personnel, fringe benefits, operating, capital, transfers out); the General Fund by function is from the 2026 Approved Budget's summary page (column \"FY 2026 Adopted\"), whose total equals the book's.",
          SAME_AS_PROPOSED(
            fy,
            "There were no changes to the total budget, therefore, the proposed budget and the adopted budget are the same for 2026.",
          ),
          "The 2026 draft is no longer posted (the page links the 2027 draft and the 2026 approved budget), so the 2026 proposal is not recorded.",
        ],
        [op.gfSpending],
      ),
    ],
  );
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  const fy = 2025;
  return cycle(
    fy,
    [
      draftCover(ctx, fy, "2024-11-19", "November 19, 2024"),
      firstReading(
        ctx,
        fy,
        21,
        "2024-12-03",
        "The first reading of the proposed budget took place on December 3, 2024",
      ),
      adoption(ctx, fy, 18, "2024-12-17", "adopted by City Council on December 17, 2024"),
    ],
    [
      proposedSnapshot(ctx, fy, [
        'Read from the file the City links as the "2025 General Fund-Enterprise Funds Approved Budget": its cover reads "2025 DRAFT BUDGET November 19, 2024" and its summary is headed "FY 2025 Proposed", so it is the proposal.',
      ]),
      adoptedSnapshot(ctx, recordEntry(BOOK_PAGES, 2025), [
        "From 2025 the book's Comparative Expenditure Summary prints the General Fund by expense category (personnel, fringe benefits, operating, capital, transfers out), not by function.",
        SAME_AS_PROPOSED(
          fy,
          "There were no changes to the approved budget, therefore, the proposed budget and the adopted budget are the same for 2025.",
        ),
      ]),
    ],
  );
}

function cycle2024(ctx: PlaceContext): CycleDraft {
  const fy = 2024;
  return cycle(
    fy,
    [
      firstReading(
        ctx,
        fy,
        22,
        "2023-12-05",
        "The first reading of the proposed budget took place on December 5, 2023",
      ),
      adoption(ctx, fy, 18, "2023-12-19", "adopted by City Council on December 19, 2023"),
      yearStart(ctx, fy),
    ],
    [
      adoptedSnapshot(ctx, recordEntry(BOOK_PAGES, 2024), [
        "The 2024 book's Personnel Summary is printed as an image, so FTE are not recorded.",
        SAME_AS_PROPOSED(
          fy,
          "There were no changes to the approved budget and so for 2024, the proposed budget and the adopted budget are the same.",
        ),
        "The 2024 draft is not posted, so the 2024 proposal is not recorded.",
      ]),
    ],
  );
}

function cycle2023(ctx: PlaceContext): CycleDraft {
  const fy = 2023;
  return cycle(
    fy,
    [
      draftCover(ctx, fy, "2022-11-22", "November 22, 2022"),
      firstReading(
        ctx,
        fy,
        22,
        "2022-12-06",
        "The first reading of the proposed budget took place on on December 6, 2022",
      ),
      adoption(ctx, fy, 18, "2022-12-20", "adopted by City Council on December 20, 2022"),
      yearStart(ctx, fy),
    ],
    [
      proposedSnapshot(ctx, fy, [
        'Read from the file the City links as the "2023 General Fund and Enterprise Funds Approved Budget": its cover reads "2023 DRAFT BUDGET November 22, 2022" and its pages "2023 DRAFT BUDGET", so it is the proposal.',
      ]),
      adoptedSnapshot(ctx, recordEntry(BOOK_PAGES, 2023), [
        SAME_AS_PROPOSED(
          fy,
          "There were no changes to the approved budget and so for 2023, the proposed budget and the adopted budget are the same.",
        ),
      ]),
    ],
  );
}

function cycle2022(ctx: PlaceContext): CycleDraft {
  const fy = 2022;
  return cycle(
    fy,
    [
      draftCover(ctx, fy, "2021-11-23", "November 23, 2021"),
      firstReading(
        ctx,
        fy,
        22,
        "2021-12-07",
        "The first reading of the proposed budget took place on on December 7, 2021",
      ),
      adoption(ctx, fy, 19, "2021-12-21", "adopted by City Council on December 21, 2021"),
      yearStart(ctx, fy),
    ],
    [proposedSnapshot(ctx, fy, []), adopted2022(ctx)],
  );
}

function cycle2021(ctx: PlaceContext): CycleDraft {
  const fy = 2021;
  return cycle(
    fy,
    [
      event(ctx, bookId(fy), 21, {
        kind: "proposed_released",
        date: "2020-11-17",
        label: "Proposed budget presented to City Council",
        table: "Budget Message",
        quote: "A proposed budget was presented to Council on November 17, 2020",
      }),
      firstReading(ctx, fy, 21, "2020-12-01", "At the first reading on December 1, 2020"),
      adoption(
        ctx,
        fy,
        21,
        "2020-12-15",
        "The amended proposed budget was approved on December 15, 2020",
      ),
      yearStart(ctx, fy),
    ],
    [
      adoptedSnapshot(ctx, recordEntry(BOOK_PAGES, 2021), [
        "At the first reading on December 1, 2020 the Mayor proposed an amendment to the proposed budget (a smaller millage increase, among other changes); the budget as amended was approved on December 15, 2020 (title page: \"Final Adoption by City Council on December 15, 2020\"). The Budget Message's first sentence gives December 18, 2020; the title page's and the narrative's December 15 is used.",
        'The proposal as presented on November 17, 2020 is not posted (the "2021 Draft Budget Document" is the draft as amended), so it is not recorded.',
      ]),
    ],
  );
}

function cycle2020(ctx: PlaceContext): CycleDraft {
  const fy = 2020;
  return cycle(
    fy,
    [
      draftCover(ctx, fy, "2019-12-03", "december 3, 2019"),
      adoption(ctx, fy, 18, "2019-12-17", "adopted by City Council on December 17, 2019"),
      yearStart(ctx, fy),
    ],
    [
      proposedSnapshot(ctx, fy, []),
      adoptedSnapshot(ctx, recordEntry(BOOK_PAGES, 2020), [
        "The 2020 book's Comparative Summaries list the Charleston Visitor Center among the Enterprise Funds, with no 2020 budget.",
      ]),
    ],
  );
}

export const CHARLESTON_SC: PlaceBudgetSpec = {
  placeId: PLACE_ID,
  placeName: "Charleston",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => [
    cycle2027(ctx),
    cycle2026(ctx),
    cycle2025(ctx),
    cycle2024(ctx),
    cycle2023(ctx),
    cycle2022(ctx),
    cycle2021(ctx),
    cycle2020(ctx),
  ],
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "The budget counts transfers between its funds twice: the Hospitality Fee and Accommodations Tax funds' transfers to the General Fund, and the Enterprise Funds' surplus transferred to the General Fund, are budgeted in the fund that transfers and again where they are spent (the General Fund's 2023 budget counts $19,298,019 of transfers in); Census counts each dollar once.",
          "The budget's revenue and spending include budgeted use of fund balance and transfers to capital projects; Census counts the capital spending itself, when it is spent.",
          "Census general expenditure also counts the City's capital project funds (the Capital Improvement Plan's bond-, grant- and fee-financed projects, appropriated outside the annual budget), grant funds and other governmental funds, which the budget leaves out.",
          "The Parking Facilities Fund and the other Enterprise Funds are in the budget; Census counts parking facilities in general expenditure too.",
          "The budget is a plan made before the year; Census records spending after it.",
        ],
      },
    ],
    unavailable: null,
  },
};
