// Salt Lake City, Utah (4967000). The fiscal year runs July 1 to June 30 and is named for the year
// it ends: FY 2026-27 is fiscal 2027. Under Utah's Uniform Fiscal Procedures Act for cities the
// Mayor presents a recommended (tentative) budget to the City Council in May; the Council holds
// public hearings and adopts the budget in June. In a year with a property tax increase, the final
// budget and tax rate are adopted again in August after the truth-in-taxation hearing. The Finance
// Department's Budget Division publishes both books on the City's budget page (./documents.ts):
// the Mayor's Recommended Budget and the Council-adopted Capital and Operating Budget.
//
// What each book gives (./books.ts reads the tables):
// - The Capital and Operating Budget table ("Annual Fiscal Period <yyyy-yy>"): every fund's revenue
//   and every department's expenses by fund, in whole dollars, with the budget year's column
//   headed "ADOPTED BUDGET FY <yyyy-yy>" or "(MAYOR'S) RECOMMENDED BUDGET FY <yyyy-yy>". Read:
//   the expenses by department and fund to TOTAL EXPENSE BUDGET (all funds; increases to fund
//   balance left out), each fund's revenue total to TOTAL REVENUE BUDGET, and the General Fund's
//   revenue by source to SUBTOTAL GENERAL FUND REVENUES (fund balance used left out). Revenue is
//   recorded as "Budgeted revenue estimate (...)" under the lead's revenue ruling.
// - The Budget-in-Brief's General Fund Expenditures by department, with its total.
// - The Staffing Document Summary: General Fund positions (FTE) by department, the General Fund
//   total and TOTAL POSITIONS (all funds).
//
// The stage comes from the book's edition (`editionStage`): the City's link column ("Mayor's Rec
// Budget" or "Council Adopted Budget") and the cover ("Mayor's Recommended Budget" or "Capital and
// Operating Budget"). The column headers read must then name that same stage, or none.
//
// Not read, and why: the FY 2022-23 Mayor's Recommended Budget (its fonts cannot be read, see
// documents.ts); department figures inside the department sections (the summaries cover them);
// the CIP books (capital is in the Capital Projects Fund row of the operating budget); the Library
// Fund, which the City adopts separately; the Budget-in-Brief's "Citywide Expenditures" by fund
// type, which restates TOTAL EXPENSE BUDGET rounded differently (FY 2027 adopted: $2,085,767,590
// against $2,085,767,599). Utah's state transparency site (transparent.utah.gov; its robots.txt
// disallows nothing) is a JavaScript application: a plain download returns only its empty page,
// with no documented data download, so whether it labels a budget's edition could not be
// confirmed, and it is not used.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  dollars,
  fte,
  readBriefTable,
  readCapitalOperating,
  readStaffingSummary,
  type CapitalOperating,
  type PageText,
  type Printed,
} from "./books.ts";
import { BOOKS, bookFor, type BudgetBook } from "./documents.ts";
import { itemAt, must } from "../../../shared/must.ts";

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

/** Renames that need judgment: none so far (names are kept as each book prints them). */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  spending: {
    key: "slc-expense-budget",
    text: "TOTAL EXPENSE BUDGET of the Capital and Operating Budget: the appropriations of every fund in the City's budget by department (the General Fund; the Airport, Public Utilities, Golf, Refuse and other enterprise funds; the internal service funds; special revenue, debt service and capital projects funds; the Community Reinvestment Agency, formerly the Redevelopment Agency), without the increases to fund balance the table also lists. Transfers between funds and internal service charges are counted in the paying and the receiving fund. The Library Fund, adopted separately, is not included",
  },
  generalSpending: {
    key: "slc-general-fund-expenditures",
    text: "General Fund expenditures by department, as the book's General Fund Expenditures table (Budget-in-Brief) prints them, Non Departmental (transfers to other funds, debt service and other citywide items) included",
  },
  revenue: {
    key: "slc-revenue-budget",
    text: "Budgeted revenue estimate (Capital and Operating Budget: TOTAL REVENUE BUDGET): each fund's revenue for the year, including transfers in from other funds, bond and debt proceeds and internal service charges, without the use of fund balance. An estimate, not actual collections",
  },
  generalRevenue: {
    key: "slc-general-fund-revenue",
    text: "Budgeted revenue estimate (Capital and Operating Budget: SUBTOTAL GENERAL FUND REVENUES): the General Fund's revenue by source, including interfund transfers in, without the fund balance or cash reserves used to balance the budget. From FY 2026 the General Fund is shown with the Funding Our Future sales tax fund (FC 100 & 780). An estimate, not actual collections",
  },
  positions: {
    key: "slc-staffing-document",
    text: "Positions (full-time equivalents) in the Staffing Document Summary, which the Council adopts with the budget",
  },
} as const;

const STAGE_WORD: Record<BudgetStage, RegExp> = {
  proposed: /recommend/i,
  adopted: /adopt/i,
};

/**
 * The stage of a book, from its edition. The cover reads "Mayor's Recommended Budget" or "Capital
 * and Operating Budget" (the adopted book), with the fiscal year; where the cover is an image
 * (FY 2022), the first page with text is the table of contents, headed the same way. The heading
 * must name the book's edition and year, and the edition's name must name its stage.
 */
export function editionStage(ctx: PlaceContext, b: BudgetBook): BudgetStage {
  let heading = "";
  for (let p = 1; p <= 4 && heading === ""; p++)
    heading = ctx.pageText(b.id, p).replace(/\s+/g, " ").trim();
  heading = heading.split(/TABLE OF CONTENTS/i)[0]?.trim() ?? "";
  const fy = `${b.fiscalYear - 1}[-–]${String(b.fiscalYear).slice(2)}`;
  const proposed = new RegExp(`^MAYOR[’']?S RECOMMENDED BUDGET FISCAL YEAR ${fy}$`, "i");
  const adopted = new RegExp(`^CAPITAL AND OPERATING BUDGET FISCAL YEAR ${fy}$`, "i");
  const stage: BudgetStage | null = proposed.test(heading)
    ? "proposed"
    : adopted.test(heading)
      ? "adopted"
      : null;
  if (stage !== b.stage)
    throw new Error(`${b.id}: the cover reads "${heading.slice(0, 80)}", not the ${b.edition}`);
  if (!STAGE_WORD[b.stage].test(b.edition))
    throw new Error(`${b.id}: the edition "${b.edition}" does not name the ${b.stage} stage`);
  return stage;
}

/** A column header must name the book's stage, or no stage at all. */
function checkColumn(b: BudgetBook, column: string): void {
  const other: BudgetStage = b.stage === "proposed" ? "adopted" : "proposed";
  if (STAGE_WORD[other].test(column))
    throw new Error(`${b.id}: column "${column}" names the ${other} stage in the ${b.edition}`);
}

/** The printed page number, from the page's footer ("46  Capital and Operating Budget", "B-12"). */
export function folio(text: string, page: number): string {
  const lines = text
    .split("\n")
    .filter((l) => l.trim() !== "")
    .slice(-4);
  for (const l of lines.reverse()) {
    const lead =
      /^\s*(\d{1,3})\s{2,}(Capital and Operating Budget|Mayor[’']s Recommended Budget)/.exec(l);
    if (lead) return `printed page ${lead[1]}`;
    const trail = /(Capital and Operating Budget|Recommended Budget)\s.*\s(\d{1,3})\s*$/.exec(l);
    if (trail && !/FISCAL YEAR \d{4}-\d\d\s*$/.test(l)) return `printed page ${trail[2]}`;
    const letter = /^\s*([A-Z]-\d{1,3})\s*$/.exec(l);
    if (letter) return `printed page ${letter[1]}`;
  }
  return `PDF page ${page}`;
}

function cite(
  ctx: PlaceContext,
  b: BudgetBook,
  page: number,
  table: string,
  row: string | null,
  column: string | null,
): BudgetCite {
  return {
    doc: b.id,
    page,
    pageLabel: folio(ctx.pageText(b.id, page), page),
    table,
    row,
    column,
  };
}

function line(
  ctx: PlaceContext,
  b: BudgetBook,
  page: number,
  table: string,
  original: string,
  name: string,
  amount: number,
  column: string,
): BudgetLine {
  const { name: tidy, key } = normalizeLabel(name, ALIASES);
  return {
    key,
    name: tidy,
    original,
    amount,
    receipt: cite(ctx, b, page, table, original, column),
  };
}

function whole(b: BudgetBook, p: { label: string; figure: string; amount: number }): number {
  if (!Number.isInteger(p.amount))
    throw new Error(`${b.id}: "${p.label}" prints ${p.figure}, not whole dollars`);
  return p.amount;
}

function pagesOf(ctx: PlaceContext, b: BudgetBook, [first, last]: [number, number]): PageText[] {
  const pages: PageText[] = [];
  for (let p = first; p <= last; p++) pages.push({ page: p, text: ctx.pageText(b.id, p) });
  return pages;
}

/** The table's title as printed above its first page's column header. */
function coTitle(pages: PageText[]): string {
  const lines = itemAt(pages, 0)
    .text.split("\n")
    .map((l) => l.trim());
  const at = lines.findIndex((l) => /^ANNUAL FISCAL PERIOD 20\d\d-\d\d$/.test(l));
  const above = lines[at - 1];
  if (
    at < 1 ||
    !above ||
    !/^(CAPITAL AND OPERATING BUDGET|MAYOR'S RECOMMENDED BUDGET)$/.test(above)
  )
    throw new Error(`p${pages[0]?.page}: no Capital and Operating Budget title`);
  return `${above}, ${lines[at]}`;
}

interface Built {
  totals: BudgetTotal[];
  tables: BudgetTable[];
  notes: string[];
  column: string;
}

function table(
  meta: Omit<BudgetTable, "total" | "lines">,
  total: BudgetTable["total"],
  lines: BudgetLine[],
): BudgetTable {
  return { ...meta, total, lines };
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

function capitalOperatingFigures(ctx: PlaceContext, b: BudgetBook, out: Built): CapitalOperating {
  if (!b.capitalOperating) throw new Error(`${b.id}: no Capital and Operating Budget pages`);
  const pages = pagesOf(ctx, b, b.capitalOperating);
  const co = readCapitalOperating(pages, b.totalErrata ?? []);
  checkColumn(b, co.column);
  if (!STAGE_WORD[b.stage].test(co.column))
    throw new Error(`${b.id}: the column "${co.column}" does not name the ${b.edition}`);
  if (!co.column.endsWith(`FY ${b.fiscalYear - 1}-${String(b.fiscalYear).slice(2)}`))
    throw new Error(`${b.id}: the column "${co.column}" is not FY ${b.fiscalYear}`);
  out.column = co.column;
  const title = coTitle(pages);

  // Spending, all funds, by department and fund.
  const usesTitle = `${title}: Expenses and Other Uses`;
  const expenseLines = co.expenses
    .filter((e) => e.amount !== 0)
    .map((e) => {
      const dept = normalizeLabel(e.department).name;
      const fund = normalizeLabel(e.fund).name;
      return line(
        ctx,
        b,
        e.page,
        usesTitle,
        `${e.department} / ${e.fund}`,
        `${dept}: ${fund}`,
        whole(b, { label: e.fund, figure: String(e.amount), amount: e.amount }),
        co.column,
      );
    });
  const spending = table(
    {
      id: "spending-by-department-and-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS.spending.key,
      precision: 1,
      title: usesTitle,
    },
    {
      amount: whole(b, co.expenseTotal),
      receipt: cite(ctx, b, co.expenseTotal.page, usesTitle, co.expenseTotal.label, co.column),
    },
    expenseLines,
  );
  out.tables.push(spending);
  out.totals.push(totalOf(spending, BASIS.spending.text));

  // Revenue, General Fund, by source.
  const gfTitle = `Budgeted revenue estimate (${title}: Revenue and Other Sources, General Fund)`;
  const gfLines = co.generalRevenue
    .filter((r) => r.amount !== 0)
    .map((r) => line(ctx, b, r.page, gfTitle, r.label, r.label, whole(b, r), co.column));
  const gfRevenue = table(
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: BASIS.generalRevenue.key,
      precision: 1,
      title: gfTitle,
    },
    {
      amount: whole(b, co.generalRevenueTotal),
      receipt: cite(
        ctx,
        b,
        co.generalRevenueTotal.page,
        gfTitle,
        co.generalRevenueTotal.label,
        co.column,
      ),
    },
    gfLines,
  );
  out.tables.push(gfRevenue);
  out.totals.push(totalOf(gfRevenue, BASIS.generalRevenue.text));

  // Revenue, all funds, by fund (each fund's revenue total).
  if (Number.isInteger(co.revenueTotal.amount)) {
    const fundTitle = `Budgeted revenue estimate (${title}: Revenue and Other Sources, revenue by fund)`;
    const fundLines = co.fundRevenues
      .filter((r) => r.amount !== 0)
      .map((r) => line(ctx, b, r.page, fundTitle, r.label, r.fund, whole(b, r), co.column));
    const revenue = table(
      {
        id: "revenue-by-fund",
        measure: "revenue",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.revenue.key,
        precision: 1,
        title: fundTitle,
      },
      {
        amount: co.revenueTotal.amount,
        receipt: cite(ctx, b, co.revenueTotal.page, fundTitle, co.revenueTotal.label, co.column),
      },
      fundLines,
    );
    out.tables.push(revenue);
    out.totals.push(totalOf(revenue, BASIS.revenue.text));
  } else if (!b.notes.some((n) => n.includes(co.revenueTotal.figure)))
    throw new Error(`${b.id}: TOTAL REVENUE BUDGET prints ${co.revenueTotal.figure}, with cents`);
  for (const e of b.totalErrata ?? []) out.notes.push(e.note);
  return co;
}

function generalFundFigures(
  ctx: PlaceContext,
  b: BudgetBook,
  co: CapitalOperating,
  out: Built,
): void {
  let lines: BudgetLine[];
  let total: BudgetTable["total"];
  let title: string;
  if (b.generalBrief) {
    const g = b.generalBrief;
    checkColumn(b, g.columnLabel);
    const page = { page: g.page, text: ctx.pageText(b.id, g.page) };
    const head = page.text.replace(/\s+/g, " ");
    const yy = String(b.fiscalYear).slice(2);
    const words = g.columnLabel.split(" ");
    if (!words.every((w) => head.includes(w)) || !g.columnLabel.startsWith(`FY ${yy} `))
      throw new Error(`${b.id}: the column "${g.columnLabel}" is not on page ${g.page}`);
    const t = readBriefTable(page, {
      title: /General Fund Expenditures/i,
      start: /Budget|Exp/,
      end: /^Total$/,
      columns: g.columns,
    });
    title = "General Fund Expenditures";
    lines = t.rows.flatMap((r) => {
      const v = dollars(itemAt(r.figures, g.column), `${b.id} ${r.label}`);
      return v === null || v === 0
        ? []
        : [line(ctx, b, r.page, title, r.label, r.label, v, g.columnLabel)];
    });
    const amount = dollars(itemAt(t.total.figures, g.column), `${b.id} Total`);
    if (amount === null) throw new Error(`${b.id}: the General Fund total prints a dash`);
    total = { amount, receipt: cite(ctx, b, t.total.page, title, t.total.label, g.columnLabel) };
  } else {
    // FY 2022 proposed: the Capital and Operating Budget's totals by fund type.
    const g = co.generalByFundType;
    if (!g) throw new Error(`${b.id}: no TOTAL GENERAL FUND: under the totals by fund type`);
    title = `${coTitle(pagesOf(ctx, b, must(b.capitalOperating, "the Capital and Operating Budget pages")))}: Governmental Fund Type, TOTAL GENERAL FUND:`;
    lines = g.rows
      .filter((r: Printed) => r.amount !== 0)
      .map((r) => line(ctx, b, r.page, title, r.label, r.label, whole(b, r), co.column));
    total = {
      amount: whole(b, g.total),
      receipt: cite(ctx, b, g.total.page, title, g.total.label, co.column),
    };
  }
  const gf = table(
    {
      id: "general-fund-spending-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.generalSpending.key,
      precision: 1,
      title,
    },
    total,
    lines,
  );
  out.tables.push(gf);
  out.totals.push(totalOf(gf, BASIS.generalSpending.text));
}

function positionFigures(ctx: PlaceContext, b: BudgetBook, out: Built): void {
  const s = b.staffing;
  if (!s) return;
  checkColumn(b, s.columnLabel);
  const page = { page: s.page, text: ctx.pageText(b.id, s.page) };
  if (!/STAFFING DOCUMENT|Staffing Document/.test(page.text))
    throw new Error(`${b.id}: page ${s.page} is not the Staffing Document Summary`);
  const head = page.text.replace(/\s+/g, " ");
  if (!s.columnLabel.split(" ").every((w) => head.includes(w)))
    throw new Error(`${b.id}: the column "${s.columnLabel}" is not on page ${s.page}`);
  const summary = readStaffingSummary(page);
  const title = "Staffing Document Summary";
  const value = (figure: string, label: string) => {
    const v = fte(figure);
    if (v === null) throw new Error(`${b.id}: "${label}" prints a dash`);
    return v;
  };
  const lines = summary.general
    .map((r) => ({ r, v: fte(itemAt(r.figures, 2)) }))
    .filter(({ v }) => v !== null && v !== 0)
    .map(({ r, v }) => line(ctx, b, r.page, title, r.label, r.label, v as number, s.columnLabel));
  const gf = table(
    {
      id: "general-fund-positions-by-department",
      measure: "positions",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.positions.key,
      precision: 0.01,
      title,
    },
    {
      amount: value(itemAt(summary.generalTotal.figures, 2), "GENERAL FUND TOTAL"),
      receipt: cite(ctx, b, s.page, title, summary.generalTotal.label, s.columnLabel),
    },
    lines,
  );
  // The table's lines must add up even where only its totals are kept.
  const sum = lines.reduce((acc, l) => acc + l.amount, 0);
  if (Math.abs(sum - gf.total.amount) > 0.005 * (lines.length + 1))
    throw new Error(
      `${b.id}: General Fund positions add up to ${sum}, the total is ${gf.total.amount}`,
    );
  if (s.totalsOnly) out.notes.push(s.totalsOnly);
  else out.tables.push(gf);
  out.totals.push(totalOf(gf, BASIS.positions.text));
  out.totals.push({
    measure: "positions",
    scope: "all_funds",
    basisKey: BASIS.positions.key,
    basis: `${BASIS.positions.text}: TOTAL POSITIONS, every fund and the Community Reinvestment Agency`,
    value: {
      amount: value(itemAt(summary.total.figures, 2), "TOTAL POSITIONS"),
      receipt: cite(ctx, b, s.page, title, summary.total.label, s.columnLabel),
    },
  });
}

function snapshotOf(ctx: PlaceContext, b: BudgetBook): BudgetSnapshot {
  const stage = editionStage(ctx, b);
  const out: Built = { totals: [], tables: [], notes: [...b.notes], column: "" };
  const co = capitalOperatingFigures(ctx, b, out);
  generalFundFigures(ctx, b, co, out);
  positionFigures(ctx, b, out);
  return {
    id: `fy${b.fiscalYear}-${stage}`,
    fiscalYear: b.fiscalYear,
    stage,
    stageLabel: b.edition,
    role: "budget_year",
    columnLabel: out.column,
    totals: out.totals,
    tables: out.tables,
    notes: out.notes,
  };
}

// ------------------------------------------------------------------------------------------------
// Dates
// ------------------------------------------------------------------------------------------------

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  page: number;
  quote: string;
  table: string;
}

const MESSAGE = "Message from the City Council";
const PROCESS = "Historical Budget Development Process";

/** Each year's dates, all from the adopted book: the Council's message and the budget process page. */
const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_filed",
      date: "2026-05",
      label: "Mayor's recommended budget presented to the City Council",
      page: 144,
      quote: "In May, the budget was presented to the City Council for review",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2026-05-19",
      label: "Public hearing",
      page: 144,
      quote: "public hearings were held on May 19th, and June 2nd",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2026-06-02",
      label: "Public hearing",
      page: 144,
      quote: "public hearings were held on May 19th, and June 2nd",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2026-06-16",
      label: "City Council adopted the budget",
      page: 8,
      quote: "On June 16, 2026, the Council adopted",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2026-07-01",
      label: "Fiscal year 2026-27 begins",
      page: 144,
      quote: "fiscal year beginning July 1, 2026",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2026-08-11",
      label: "Final budget and tax rate adopted after the truth-in-taxation hearing",
      page: 144,
      quote:
        "On August 11th, the final budget and tax rate were adopted, following the required truth-in-taxation public hearing",
      table: PROCESS,
    },
  ],
  2026: [
    {
      kind: "adopted",
      date: "2025-06-10",
      label: "City Council adopted the budget",
      page: 8,
      quote: "On June 10, 2025, the Council adopted",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2025-07-01",
      label: "Fiscal year 2025-26 begins",
      page: 8,
      quote: "for Fiscal Year 2025-26, which began July 1",
      table: MESSAGE,
    },
  ],
  2025: [
    {
      kind: "adopted",
      date: "2024-06-11",
      label: "City Council adopted the budget",
      page: 8,
      quote: "On June 11, 2024, the Council adopted",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2024-07-01",
      label: "Fiscal year 2024-25 begins",
      page: 8,
      quote: "for Fiscal Year 2024-25, which began July 1",
      table: MESSAGE,
    },
  ],
  2024: [
    {
      kind: "proposed_filed",
      date: "2023-05",
      label: "Mayor's recommended budget presented to the City Council",
      page: 151,
      quote: "In May, the budget was presented to the City Council for review",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2023-05-09",
      label: "Public hearing",
      page: 151,
      quote: "public hearings were held on May 9th, 16th and 30th",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2023-05-16",
      label: "Public hearing",
      page: 151,
      quote: "public hearings were held on May 9th, 16th and 30th",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2023-05-30",
      label: "Public hearing",
      page: 151,
      quote: "public hearings were held on May 9th, 16th and 30th",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2023-06-13",
      label: "City Council adopted the budget",
      page: 8,
      quote: "On June 13, 2023, the Council adopted the City's $1.85 billion annual budget",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2023-07-01",
      label: "Fiscal year 2023-24 begins",
      page: 151,
      quote: "fiscal year beginning July 1, 2023",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2023-09-01",
      label: "Final budget and tax rate adopted after the truth-in-taxation hearing",
      page: 151,
      quote:
        "On September 1st, the final budget and tax rate were adopted, following the required truth-in-taxation public hearing",
      table: PROCESS,
    },
  ],
  2023: [
    {
      kind: "proposed_filed",
      date: "2022-05",
      label: "Mayor's recommended budget presented to the City Council",
      page: 138,
      quote: "In May, the budget was presented to the City Council for review",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2022-06-14",
      label: "City Council adopted the budget",
      page: 8,
      quote: "On June 14, 2022, the Council approved the City's $1.5 billion operating budget",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2022-07-01",
      label: "Fiscal year 2022-23 begins",
      page: 138,
      quote: "fiscal year beginning July 1, 2022",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2022-08-29",
      label: "Final budget and tax rate adopted after the truth-in-taxation hearing",
      page: 138,
      quote:
        "On August 29 , the final budget and tax rate were adopted, following the required truth-in-taxation public hearing",
      table: PROCESS,
    },
  ],
  2022: [
    {
      kind: "proposed_filed",
      date: "2021-05",
      label: "Mayor's recommended budget presented to the City Council",
      page: 116,
      quote: "In May, the budget was presented to the City Council for review",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2021-05-11",
      label: "Public hearing",
      page: 116,
      quote: "public hearings were held on May 11th, 18th and June 1st",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2021-05-18",
      label: "Public hearing",
      page: 116,
      quote: "public hearings were held on May 11th, 18th and June 1st",
      table: PROCESS,
    },
    {
      kind: "hearing",
      date: "2021-06-01",
      label: "Public hearing",
      page: 116,
      quote: "public hearings were held on May 11th, 18th and June 1st",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2021-06-21",
      label: "City Council adopted the budget",
      page: 10,
      quote: "On June 21, 2021, the Council approved the City's $367 million operating budget",
      table: MESSAGE,
    },
    {
      kind: "fiscal_year_start",
      date: "2021-07-01",
      label: "Fiscal year 2021-22 begins",
      page: 116,
      quote: "fiscal year beginning July 1, 2021",
      table: PROCESS,
    },
    {
      kind: "adopted",
      date: "2021-08-17",
      label: "Final budget and tax rate adopted after the truth-in-taxation hearing",
      page: 116,
      quote:
        "On August 17 , the final budget and tax rate were adopted, following the required truth-in-taxation public hearing",
      table: PROCESS,
    },
  ],
};

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "FY 2027 moves the CRA-related property tax that earlier General Fund budgets counted ($21,352,101 in FY 2026) to a new Property Tax Pass Through Fund (\"CRA Tax Increment - Move to new Pass through Fund\" in the adopted book's General Fund revenue key changes), budgeted at $66,965,765 under the Department of Finance. FY 2027's General Fund figures leave it out; FY 2026's include it.",
  ],
  2026: [
    "The FY 2025-26 adopted book prints no budget process dates other than the Council's adoption; the Mayor's recommendation and the hearings are not dated in either book.",
  ],
  2025: [
    "The FY 2024-25 adopted book prints no budget process dates other than the Council's adoption; the Mayor's recommendation and the hearings are not dated in either book.",
  ],
  2024: [],
  2023: [
    'The FY 2022-23 adopted book says public hearings "were held on May 10th, 17th and/or 31st"; since it does not say which were held, no hearing is recorded.',
  ],
  2022: [],
};

function eventsFor(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const b = bookFor(fiscalYear, "adopted");
  return (EVENTS[fiscalYear] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: "held",
      receipt: { ...cite(ctx, b, e.page, e.table, null, null), quote: e.quote },
    }),
  );
}

function cycleFor(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const books = BOOKS.filter((b) => b.fiscalYear === fiscalYear);
  const readable = books.filter((b) => b.capitalOperating !== null);
  const notes = [...(CYCLE_NOTES[fiscalYear] ?? [])];
  for (const b of books.filter((x) => x.capitalOperating === null)) notes.push(...b.notes);
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fiscalYear - 1}-${String(fiscalYear).slice(2)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: eventsFor(ctx, fiscalYear),
    snapshots: readable
      .sort((a, b) => (a.stage === "proposed" ? -1 : 1) - (b.stage === "proposed" ? -1 : 1))
      .map((b) => snapshotOf(ctx, b)),
    notes,
  };
}

const COMMON_DIFFERENCES = [
  "Plan against spending: the adopted budget is set before the year; Census counts what was spent.",
  "The budget's TOTAL EXPENSE BUDGET counts transfers between funds in both the paying and the receiving fund (the General Fund's transfers to the Capital Projects and Debt Service funds, for example), and internal service funds (fleet, information management, insurance and risk, governmental immunity) budget again what the departments pay them; Census counts each dollar once.",
  "The water utility (and the street lighting enterprise) is in the budget and outside Census general expenditure, which leaves out utility spending.",
  "The budget includes capital financed by bond and debt proceeds in the year it is appropriated (Airport and Public Utilities projects); Census counts capital outlay when it is spent.",
  "The Library Fund is adopted separately and is not in the budget's total.",
];

const DIFFERENCES: Partial<Record<number, string[]>> = {
  2024: [
    ...COMMON_DIFFERENCES,
    "FY 2023-24 adopted: the Airport Fund budget is $520,438,997, Public Utilities' Water Utility Enterprise Fund $177,953,787 and the internal service funds $138,145,588 (TOTAL INTERNAL SERVICE FUNDS).",
    "Census's FY 2024 general expenditure for the City ($703,965,000) is half its FY 2023 figure ($1,413,771,000), so the ratio for 2024 is far above the earlier years'; the budget's own total moved from $1,589,733,740 (FY 2023) to $1,848,320,524 (FY 2024).",
  ],
  2023: [
    ...COMMON_DIFFERENCES,
    "FY 2022-23 adopted: the Airport Fund budget is $384,681,671, the Water Utility Enterprise Fund $132,752,815 and the internal service funds $118,806,965 (TOTAL INTERNAL SERVICE FUNDS).",
  ],
  2022: [
    ...COMMON_DIFFERENCES,
    "FY 2021-22 adopted: the Airport Fund budget is $706,792,500, the Water Utility Enterprise Fund $127,365,555 and the internal service funds $108,266,464 (TOTAL INTERNAL SERVICE FUNDS).",
  ],
};

export const SALT_LAKE_CITY: PlaceBudgetSpec = {
  placeId: "4967000",
  placeName: "Salt Lake City",
  fiscalYearStartMonth: 7,
  documents: BOOKS.filter((b) => b.capitalOperating !== null),
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycleFor(ctx, fy)),
  census: {
    comparisons: [2024, 2023, 2022].map((fy) => ({
      fiscalYear: fy,
      cycle: `fy${fy}`,
      snapshot: `fy${fy}-adopted`,
      differences: DIFFERENCES[fy] ?? [],
    })),
    unavailable: null,
  },
};
