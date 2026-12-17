// Oregon (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: the Legislature, in its long session in an odd-numbered year, adopts the budget for
// the biennium that begins July 1 (the 2025 session adopted the 2025-27 budget, fiscal 2026 and
// 2027), through one budget bill per agency and end-of-session omnibus bills. The Governor's
// Budget, prepared by the Department of Administrative Services' Chief Financial Office (DAS CFO),
// is published the December before. The Governor may veto items in appropriation bills.
//
// Every figure is a two-year figure. Oregon appropriates and budgets each agency for the biennium,
// and every source read prints biennial columns only ("2025-27 Legislatively Adopted", "2027-29
// Governor's Budget"); so each cycle is biennium-only (`snapshots` empty, every figure in the
// cycle's `biennium`, label "2025-27"), and no figure is split, halved or assigned to a fiscal year.
//
// Proposed: the Governor's Budget (DAS CFO).
// - 2027-29: the "Expenditures" section posted on DAS's Governor's Budget Details page: the
//   program-area summary (each "<program area> Total", column "2027-29 Governor's Budget"), all
//   funds and General Fund, and its "All Agencies" block by fund type. The Statewide Biennial
//   Budget Summary's (report BDV105) "Total 2027-29 Governor's Budget" row must agree with it; that
//   row is not recorded because pdfplumber joins its FTE to the all-funds figure.
// - 2025-27: the Governor's Budget book. Its statewide expenditure schedules are printed as
//   pictures (no text to read), so only the General Fund is recorded: "General Fund Summaries",
//   "LESS: EXPENDITURES" in the "2025-27 GOVERNOR'S BUDGET" column, and Schedule I (General Fund
//   revenues by major source, column "2025-27 Governor's Budget"), labeled "Budgeted revenue
//   estimate (...)".
// - 2023-25: the Governor's Budget book's All Funds Summary (expenditures by fund type, which
//   leaves out non-add expenditures, and revenues by major source for all funds, labeled
//   "Budgeted revenue estimate (...)"), column "2023-25 GOVERNOR'S BUDGET".
//
// Adopted: the Legislative Fiscal Office's (LFO) Budget Highlights for the biennium, its summary of
// the legislatively adopted budget (LAB): the Summary of Expenditures appendix, "STATE OF OREGON
// TOTAL EXPENDITURES" by fund type, column "<biennium> Legislatively Adopted"; and, from the LAB
// table at the front, the General Fund's "Projected Revenues" from the May revenue forecast the
// budget was balanced on, labeled "Budgeted revenue estimate (...)" (read through the alias in
// or/aliases.ts, for the lead's review: the table heads its revenue "May <year> Forecast
// Revenues"). For 2025-27 also LFO's July 2025 Budget Information Brief, "2025-27 Legislatively
// Adopted Budget by Program Area and Fund Type", all funds and General Fund.
//
// Vetoes (the lead's clarification): the Highlights state, for 2017-19, 2021-23 and 2023-25, that
// the adopted amounts reflect the Governor's veto actions, so nothing is subtracted, and each
// adopted snapshot quotes the statement. The 2025-27 Highlights mention no veto, and print the same
// totals as LFO's July brief, which said its figures waited on "final actions by the Governor on
// bills". The 2019-21 Highlights say the adopted budget "does not yet include line-item veto
// actions taken by the Governor in August 2019", and print no amounts for them; with no way to
// leave the vetoes out, 2019-21 is not recorded (no Governor's Budget book for it was found either).
//
// Dates: the end of the regular session, from the Highlights (and, for 2025, the brief's "On June
// 27, 2025, the Oregon Legislature adopted a 2025-27 budget"); for 2027-29, the Governor's
// Budget's release date as DAS's 2027-29 budget instructions schedule it ("December 1, 2026
// Governor's Recommended Budget (GRB) released"), recorded as scheduled: no source read here says
// the day it was released. No source read states a biennium's first day as a date, so the
// biennium start is not recorded as an event.
//
// Not recorded, and why:
// - Fiscal-year snapshots and the Census cross-check: there are no fiscal-year figures (above).
// - 2027-29 budgeted revenue: the revenue section (Governorbudget/revenue-section.pdf) answered
//   HTTP 200 with an empty body (Content-Length: 0) on 2026-12-13.
// - All-funds figures for the 2025-27 Governor's Budget: its All Funds Summary and Statewide
//   Biennial Budget Summary pages are pictures; no all-funds total is printed as text.
// - Governor's Budget books before 2023-25: not found under DAS's documents path
//   (/das/Financial/Documents/<biennium>_gb.pdf answers 404 for 2021-23 and 2019-21).
// - Positions: a two-year table records money only.
// - data.oregon.gov's "Budgeted Revenue" dataset (mwsa-rpk9): it names no edition (Governor's
//   Budget or adopted), so its stage could only come from a guess.
// - The legislatively approved budget (the adopted budget as later changed by the Emergency Board
//   and later sessions): it amends the adopted budget and is not recorded as adopted.
import type {
  BudgetBienniumSnapshot,
  BudgetCite,
  BudgetEvent,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { layoutTable, lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  headsAdoptedColumn,
  readProgramAreaTotals,
  readStatewideSummaryRow,
  rowFigures,
} from "./readers.ts";

const DAS = "Oregon Department of Administrative Services, Chief Financial Office";
const LFO = "Oregon Legislative Fiscal Office";
const DAS_TERMS =
  "Public record of the State of Oregon (Department of Administrative Services); the Governor's Budget states that its information is in the public domain and may be reprinted without permission";
const LFO_TERMS =
  "Public record of the State of Oregon (Legislative Fiscal Office); no license stated, reused as a public record with attribution";
const OREGON_GOV = "https://www.oregon.gov/das/Financial";
const LFO_DOCS = "https://www.oregonlegislature.gov/lfo/Documents";

/** All expenditures of every fund type, as DAS's ORBITS reports and LFO's appendix total them. */
const BASIS_TOTAL = "or-total-expenditures";

const TWO_YEAR_NOTE =
  "A two-year figure: Oregon budgets for the biennium as a whole. It is not a fiscal-year figure and is never split between the two years.";

const FUND_ALIASES: Readonly<Record<string, string>> = {
  "Nonlimited Other Funds": "Other Funds Nonlimited",
  "Nonlimited Federal Funds": "Federal Funds Nonlimited",
};

interface Biennium {
  /** The biennium's first fiscal year's start: 2025 for 2025-27. */
  start: number;
}
const label = (b: Biennium) => `${b.start}-${String(b.start + 2).slice(2)}`;

// --- Documents ----------------------------------------------------------------------------------

const DOCS = {
  gb2027: "gb-2027-29-expenditures",
  instructions2027: "budget-instructions-2027-29",
  gb2025: "gb-2025-27",
  gb2023: "gb-2023-25",
  brief2025: "lab-brief-2025-27",
  bh: (b: Biennium) => `budget-highlights-${label(b)}`,
};

/** LFO's Budget Highlights read here: the biennium, and where its tables are. */
interface Highlights {
  b: Biennium;
  /** The Summary of Expenditures page with "STATE OF OREGON TOTAL EXPENDITURES". */
  expenditures: { page: number; pageLabel: string };
  /** The LAB table's page, its revenue heading as printed, and the General Fund revenue row. */
  revenue: { page: number; pageLabel: string; heading: string; row: RegExp; rowLabel: string };
  /** The regular session's end, quoted from the Highlights. */
  session: { page: number; pageLabel: string; date: string; quote: string };
  /** The Highlights' statement on vetoes, quoted from the Summary of Expenditures' notes (null where they say nothing of vetoes). */
  veto: { page: number; pageLabel: string; quote: string } | null;
}

const HIGHLIGHTS: Highlights[] = [
  {
    b: { start: 2025 },
    expenditures: { page: 137, pageLabel: "page E-19" },
    revenue: {
      page: 8,
      pageLabel: "page 5",
      heading: "May 2025 Forecast Revenues (millions $)",
      row: /^Projected Revenues \(net of personal kicker\)$/,
      rowLabel: "Projected Revenues (net of personal kicker)",
    },
    session: {
      page: 5,
      pageLabel: "page 2",
      date: "2025-06-27",
      quote: "The session was completed on June 27, meeting the constitutional deadline.",
    },
    veto: null,
  },
  {
    b: { start: 2023 },
    expenditures: { page: 138, pageLabel: "page F-20" },
    revenue: {
      page: 8,
      pageLabel: "page 5",
      heading: "May 2023 Forecast Revenues (millions)",
      row: /^Projected Revenues \(net of personal kicker\)$/,
      rowLabel: "Projected Revenues (net of personal kicker)",
    },
    session: {
      page: 5,
      pageLabel: "page 2",
      date: "2023-06-25",
      quote: "The session was completed on June 25, meeting the constitutional deadline.",
    },
    veto: {
      page: 119,
      pageLabel: "page F-1",
      quote:
        "The 2023-25 legislatively adopted budget amounts reflect policy bill and line-item veto actions taken by the Governor in August 2023",
    },
  },
  {
    b: { start: 2021 },
    expenditures: { page: 237, pageLabel: "page E-19" },
    revenue: {
      page: 9,
      pageLabel: "page 6",
      heading: "May 2021 Forecast Revenues (millions)",
      row: /^Projected Revenues$/,
      rowLabel: "Projected Revenues",
    },
    session: {
      page: 5,
      pageLabel: "page 2",
      date: "2021-06-26",
      quote: "completed business on June 26th, meeting the constitutional deadline.",
    },
    veto: {
      page: 219,
      pageLabel: "page E-1",
      quote:
        "The 2021-23 legislatively adopted budget amounts reflect policy bill and line-item veto actions taken by the Governor in June and August 2021",
    },
  },
  {
    b: { start: 2017 },
    expenditures: { page: 181, pageLabel: "page E-19" },
    revenue: {
      page: 14,
      pageLabel: "page 8",
      heading: "May 2017 Forecast Revenues (millions)",
      row: /^Projected Revenues$/,
      rowLabel: "Projected Revenues",
    },
    session: {
      page: 8,
      pageLabel: "page 5",
      date: "2017-07-07",
      quote: "and completed business on July 7th, within the constitutionally required timeframes.",
    },
    veto: {
      page: 163,
      pageLabel: "page E-1",
      quote:
        "The 2017-19 legislatively adopted budget reflects veto actions taken by the Governor in August 2017.",
    },
  },
];

const highlightsDoc = (h: Highlights): DocumentSpec => ({
  id: DOCS.bh(h.b),
  title: `${label(h.b)} Budget Highlights: summary of the ${label(h.b)} legislatively adopted budget`,
  publisher: LFO,
  url: `${LFO_DOCS}/${label(h.b)}%20Budget%20Highlights.pdf`,
  format: "pdf",
  file: `${label(h.b)}-budget-highlights.pdf`,
  coversYear: h.b.start + 1,
  terms: LFO_TERMS,
});

const DOCUMENTS: DocumentSpec[] = [
  {
    id: DOCS.gb2027,
    title:
      "2027-29 Governor's Budget, Expenditures section: Statewide Biennial Budget Summary and expenditures by program area, agency and fund",
    publisher: DAS,
    url: `${OREGON_GOV}/Governorbudget/expenditure-section.pdf`,
    format: "pdf",
    file: "2027-29-governors-budget-expenditure-section.pdf",
    coversYear: 2028,
    terms: DAS_TERMS,
  },
  {
    id: DOCS.instructions2027,
    title: "2027-2029 Budget and Legislative Concepts Instructions (March 2026)",
    publisher: DAS,
    url: `${OREGON_GOV}/Documents/2027-29BudgetInstructions-FINAL.pdf`,
    format: "pdf",
    file: "2027-29-budget-instructions.pdf",
    coversYear: 2028,
    terms: DAS_TERMS,
  },
  {
    id: DOCS.gb2025,
    title: "2025-27 Governor's Budget, State of Oregon",
    publisher: DAS,
    url: `${OREGON_GOV}/Documents/2025-27_gb.pdf`,
    format: "pdf",
    file: "2025-27-governors-budget.pdf",
    coversYear: 2026,
    terms: DAS_TERMS,
  },
  {
    id: DOCS.gb2023,
    title: "2023-25 Governor's Budget, State of Oregon",
    publisher: DAS,
    url: `${OREGON_GOV}/Documents/2023-25_gb.pdf`,
    format: "pdf",
    file: "2023-25-governors-budget.pdf",
    coversYear: 2024,
    terms: DAS_TERMS,
  },
  {
    id: DOCS.brief2025,
    title: "Budget Information Brief 2025-2: 2025-27 Legislatively Adopted Budget",
    publisher: LFO,
    url: `${LFO_DOCS}/2025-2%20LAB%20Summary%202025-27.pdf`,
    format: "pdf",
    file: "2025-27-lab-budget-information-brief.pdf",
    coversYear: 2026,
    terms: LFO_TERMS,
  },
  ...HIGHLIGHTS.map(highlightsDoc),
];

// --- Helpers ------------------------------------------------------------------------------------

/** A table whose figures are printed in parentheses (deductions from resources), as positive spending. */
function asSpending(table: BudgetTable): BudgetTable {
  const flip = (amount: number, what: string) => {
    if (amount >= 0) throw new Error(`${table.id}: ${what} is not printed as a deduction`);
    return -amount;
  };
  return {
    ...table,
    total: { ...table.total, amount: flip(table.total.amount, "the total") },
    lines: table.lines.map((l) => ({ ...l, amount: flip(l.amount, l.original) })),
  };
}

function lineNamed(table: BudgetTable, name: string) {
  const found = table.lines.filter((l) => l.name === name);
  const line = found[0];
  if (found.length !== 1 || line === undefined)
    throw new Error(`${table.id}: ${found.length} lines named "${name}"`);
  return line;
}

// --- Proposed: the Governor's Budget ------------------------------------------------------------

function proposed2027(ctx: PlaceContext): BudgetBienniumSnapshot {
  const doc = DOCS.gb2027;
  // The program-area summary, pages 4 to 21: each "<area> Total" block and "All Agencies".
  const areaPages = Array.from({ length: 18 }, (_, i) => i + 4).map((p) => ({
    page: p,
    text: ctx.pageText(doc, p),
  }));
  const { areas, total } = readProgramAreaTotals(areaPages, /2027-29 Governor's/, 2);
  const AREA_TABLE = "Expenditures by program area, agency and fund (program area totals)";
  const COLUMN = "2027-29 Governor's Budget";
  const areaAliases = Object.fromEntries(
    areas.map((a) => [tidyName(a.label), tidyName(a.label).replace(/ Total$/, "")]),
  );
  const areaCite = (a: { label: string; page: number }, fund: string): BudgetCite => ({
    doc,
    page: a.page,
    pageLabel: `page ${a.page}`,
    table: AREA_TABLE,
    row: `${a.label}: ${fund}`,
    column: COLUMN,
  });

  // By fund type: the "All Agencies" block's fund lines (Other and Federal Funds include their
  // nonlimited parts there). pdfplumber cannot read the Statewide Biennial Budget Summary's total
  // row (it joins the FTE column to the all-funds figure), so that row is only a cross-check: its
  // fund columns must add up to the same figures, or the reader stops.
  const fundMeta: TableMeta = {
    id: "by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_TOTAL,
    precision: 1,
    doc,
    page: total.page,
    pageLabel: `page ${total.page}`,
    title: `${AREA_TABLE}, All Agencies by fund type`,
    aliases: FUND_ALIASES,
  };
  const byFund: BudgetTable = {
    id: fundMeta.id,
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_TOTAL,
    precision: 1,
    title: fundMeta.title,
    total: { amount: total.allFunds, receipt: areaCite(total, "All Funds") },
    lines: total.funds.flatMap((f) =>
      f.amount === null || f.amount === 0
        ? []
        : [{ ...lineOf(fundMeta, f.label, f.amount, COLUMN), receipt: areaCite(total, f.label) }],
    ),
  };
  const summary = readStatewideSummaryRow(ctx.pageText(doc, 3), "Total 2027-29 Governor's Budget");
  const s = summary.figures;
  const fund = (name: string) => total.funds.find((f) => f.label === name)?.amount;
  const agree =
    s["ALL FUNDS"] === total.allFunds &&
    s["General Fund"] === fund("General Fund") &&
    s["Lottery Funds"] === fund("Lottery Funds") &&
    s["Other Funds"] + s["Nonlimited Other Funds"] === fund("Other Funds") &&
    s["Federal Funds"] + s["Nonlimited Federal Funds"] === fund("Federal Funds");
  if (!agree)
    throw new Error(
      "2027-29 Governor's Budget: the Statewide Biennial Budget Summary's total row does not match the All Agencies block",
    );
  const areaTable = (scope: "all_funds" | "general_fund"): BudgetTable => {
    const fund = scope === "all_funds" ? "All Funds" : "General Fund";
    const amountOf = (a: { allFunds: number; generalFund: number | null }) =>
      scope === "all_funds" ? a.allFunds : a.generalFund;
    const grand = amountOf(total);
    if (grand === null) throw new Error("program areas: All Agencies prints no General Fund");
    const metaArea: TableMeta = {
      id: scope === "all_funds" ? "by-program-area" : "by-program-area-general-fund",
      measure: "spending",
      scope,
      dimension: "department",
      basisKey: BASIS_TOTAL,
      precision: 1,
      doc,
      page: total.page,
      pageLabel: `page ${total.page}`,
      title: `${AREA_TABLE}, ${fund}`,
      aliases: areaAliases,
    };
    return {
      id: metaArea.id,
      measure: "spending",
      scope,
      dimension: "department",
      basisKey: BASIS_TOTAL,
      precision: 1,
      title: metaArea.title,
      total: { amount: grand, receipt: areaCite(total, fund) },
      lines: areas.flatMap((a) => {
        const amount = amountOf(a);
        if (amount === null || amount === 0) return [];
        return [{ ...lineOf(metaArea, a.label, amount, COLUMN), receipt: areaCite(a, fund) }];
      }),
    };
  };
  const byArea = areaTable("all_funds");
  const byAreaGeneral = areaTable("general_fund");
  const basis =
    "All expenditures the Governor recommends for the biennium, every fund type (General Fund, Lottery Funds, Other Funds and Federal Funds, each including its nonlimited part), as the program-area summary's All Agencies block totals them; non-add expenditures (intra-agency transfers that fund administrative functions) are included, as the summary notes. Equal to the Statewide Biennial Budget Summary's \"Total 2027-29 Governor's Budget\"";
  const general = lineNamed(byFund, "General Fund");
  return {
    id: "biennium-2027-29-proposed",
    stage: "proposed",
    stageLabel: "2027-29 Governor's Budget",
    columnLabel: COLUMN,
    totals: [
      totalOf(byFund, basis),
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_TOTAL,
        basis: "General Fund expenditures the Governor recommends for the biennium",
        value: { amount: general.amount, receipt: general.receipt },
      },
    ],
    tables: [byFund, byArea, byAreaGeneral],
    notes: [
      TWO_YEAR_NOTE,
      "No budgeted revenue estimate: the Governor's Budget's revenue section (Governorbudget/revenue-section.pdf on oregon.gov) answered with an empty file when it was read (December 13, 2026).",
    ],
  };
}

function proposed2025(ctx: PlaceContext): BudgetBienniumSnapshot {
  const doc = DOCS.gb2025;
  const column = "2025-27 Governor's Budget";
  // General Fund Summaries (printed page 305): the Governor's Budget's General Fund cash balances.
  const gfPage = 327;
  const gfText = ctx.pageText(doc, gfPage);
  if (!gfText.includes("General Fund Summaries") || !gfText.includes("GOVERNOR'S"))
    throw new Error("2025-27 Governor's Budget: page 327 is not the General Fund Summaries");
  const spent = rowFigures(gfText, /^LESS: EXPENDITURES$/, 1);
  const printed = figureValue(spent.figures[0] ?? "");
  if (printed === null || printed >= 0)
    throw new Error(
      "2025-27 Governor's Budget: General Fund expenditures not printed as a deduction",
    );
  const revenue = layoutTable(ctx, {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "or-gb-general-fund-revenue",
    precision: 1,
    doc,
    page: 326,
    pageLabel: "page 304",
    title:
      "Budgeted revenue estimate (Schedule I – Summary of General Fund Revenues by Major Source)",
    layout: {
      start: /^\s*Actuals\s+Estimates\s+of Total\s+Forecast\s+of Total\s+Budget\s+Adjustment\s*$/,
      end: /^Total General Fund Revenues$/,
      columns: 7,
      trailingText: true,
      skip: /^\s*(Taxes|Fines and Fees)\s*$/,
    },
    column: 5,
    columnLabel: column,
  });
  return {
    id: "biennium-2025-27-proposed",
    stage: "proposed",
    stageLabel: "2025-27 Governor's Budget",
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: "or-gb-general-fund-summary",
        basis:
          "General Fund expenditures the Governor recommends for the biennium, as the Governor's Budget's General Fund Summaries print them (a deduction from available General Fund resources)",
        value: {
          amount: -printed,
          receipt: {
            doc,
            page: gfPage,
            pageLabel: "page 305",
            table: "General Fund Summaries: Cash Balances",
            row: spent.label,
            column: "2025-27 GOVERNOR'S BUDGET",
          },
        },
      },
      totalOf(
        revenue,
        "Budgeted revenue estimate (Schedule I – Summary of General Fund Revenues by Major Source): General Fund revenue for the biennium in the Governor's Budget, the Office of Economic Analysis's current-law forecast with the Governor's changes. Beginning balance not included. An estimate, not actual collections.",
      ),
    ],
    tables: [revenue],
    notes: [
      TWO_YEAR_NOTE,
      "The General Fund only: the Governor's Budget's all-funds summaries (All Funds Summary, Statewide Biennial Budget Summary, Schedule V) are printed as pictures, with no text to read, so no all-funds figure is recorded for this proposal.",
    ],
  };
}

function proposed2023(ctx: PlaceContext): BudgetBienniumSnapshot {
  const doc = DOCS.gb2023;
  const page = 342;
  const pageLabel = "page 333";
  const column = "2023-25 GOVERNOR'S BUDGET";
  const text = ctx.pageText(doc, page);
  if (!text.trim().startsWith("All Funds Summary") || !text.includes("GOVERNOR'S"))
    throw new Error("2023-25 Governor's Budget: page 342 is not the All Funds Summary");
  const common = { doc, page, pageLabel, precision: 1, columnLabel: column, column: 0 };
  const spending = asSpending(
    layoutTable(ctx, {
      ...common,
      id: "by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "or-gb-all-funds-summary",
      title: "All Funds Summary: Cash Balances, Expenditures",
      layout: { start: /^\s*EXPENDITURES \*\s*$/, end: /^SUBTOTAL$/, columns: 1 },
    }),
  );
  const revenue = layoutTable(ctx, {
    ...common,
    id: "revenue-by-source",
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: "or-gb-all-funds-revenue",
    title: "Budgeted revenue estimate (All Funds Summary: Revenues by Major Source)",
    layout: {
      start: /ACTUALS\s+APPROVED\s+\(ACT\/LAB\)\s+BUDGET\s+\(EST\/GB\)/,
      end: /^TOTAL \*\*$/,
      columns: 5,
    },
    column: 3,
  });
  const general = lineNamed(spending, "General Fund");
  return {
    id: "biennium-2023-25-proposed",
    stage: "proposed",
    stageLabel: "2023-25 Governor's Budget",
    columnLabel: column,
    totals: [
      totalOf(
        spending,
        "Expenditures the Governor recommends for the biennium by fund type (General Fund, Lottery Funds, Other Funds, Federal Funds), as the All Funds Summary prints them (deductions from resources); non-add expenditures (intra-agency transfers) are left out, as the summary's note says",
      ),
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: spending.basisKey,
        basis: "General Fund expenditures the Governor recommends for the biennium",
        value: { amount: general.amount, receipt: general.receipt },
      },
      totalOf(
        revenue,
        "Budgeted revenue estimate (All Funds Summary: Revenues by Major Source): revenue of every fund for the biennium in the Governor's Budget, beginning balances not included (the summary's note). An estimate, not actual collections.",
      ),
    ],
    tables: [spending, revenue],
    notes: [
      TWO_YEAR_NOTE,
      "On a narrower basis than the legislatively adopted budget's total: the All Funds Summary leaves out non-add expenditures, which the Legislative Fiscal Office's total includes.",
    ],
  };
}

// --- Adopted: LFO's Budget Highlights -----------------------------------------------------------

/** The veto statement must be printed on the page it is cited from (whitespace may differ). */
function checkQuote(ctx: PlaceContext, doc: string, page: number, quote: string): void {
  const collapse = (t: string) => t.replace(/\s+/g, " ");
  if (!collapse(ctx.pageText(doc, page)).includes(collapse(quote)))
    throw new Error(`${doc} p${page}: quote not found: "${quote}"`);
}

function adopted(ctx: PlaceContext, h: Highlights): BudgetBienniumSnapshot {
  const doc = DOCS.bh(h.b);
  const bien = label(h.b);
  const column = `${bien} Legislatively Adopted`;
  const text = ctx.pageText(doc, h.expenditures.page);
  if (!headsAdoptedColumn(text, bien))
    throw new Error(`${bien} Highlights: the last column is not headed "${column}"`);
  const byFund = layoutTable(ctx, {
    id: "by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS_TOTAL,
    precision: 1,
    doc,
    page: h.expenditures.page,
    pageLabel: h.expenditures.pageLabel,
    title: "Summary of Expenditures: State of Oregon Total Expenditures",
    aliases: FUND_ALIASES,
    layout: {
      start: /^\s*STATE OF OREGON TOTAL EXPENDITURES\s*$/,
      end: /^Total Expenditures$/,
      columns: 4,
    },
    column: 3,
    columnLabel: column,
  });
  const general = lineNamed(byFund, "General Fund");

  // The LAB table's General Fund "Projected Revenues" (millions, one decimal).
  const r = h.revenue;
  const revText = ctx.pageText(doc, r.page);
  const headingLine = revText.split("\n").find((l) => l.trim().startsWith(r.heading));
  if (!headingLine || !/\bFund\b/.test(headingLine))
    throw new Error(`${bien} Highlights: no "${r.heading}" heading over a General Fund column`);
  if (!revText.includes(`${bien} Legislatively Adopted Budget`))
    throw new Error(`${bien} Highlights: page ${r.page} is not the LAB table`);
  const projected = rowFigures(revText, r.row, 4);
  const millions = figureValue(projected.figures[0] ?? "");
  if (millions === null || millions <= 0)
    throw new Error(`${bien} Highlights: no General Fund projected revenue`);
  const revenueColumn = `${bien} Legislatively Adopted Budget, ${r.heading}: General Fund`;
  const revenueTable = `${bien} Legislatively Adopted Budget (${r.heading})`;

  const tables: BudgetTable[] = [byFund];
  const totals = [
    totalOf(
      byFund,
      "Total expenditures in the legislatively adopted budget for the biennium, every fund type (General Fund, Lottery Funds, Other Funds, Federal Funds, and Nonlimited Other and Federal Funds), as LFO's Summary of Expenditures totals them; special purpose appropriations not yet allocated to agencies are in the Emergency Board's",
    ),
    {
      measure: "spending" as const,
      scope: "general_fund" as const,
      basisKey: BASIS_TOTAL,
      basis: "General Fund expenditures in the legislatively adopted budget for the biennium",
      value: { amount: general.amount, receipt: general.receipt },
    },
    {
      measure: "revenue" as const,
      scope: "general_fund" as const,
      basisKey: "or-lab-general-fund-projected-revenue",
      basis: `Budgeted revenue estimate (${revenueTable}): the General Fund's projected revenue for the biennium in the Office of Economic Analysis's May forecast, on which the Legislature balanced the adopted budget ("${projected.label}"). Beginning balance, reversions and the Legislature's revenue changes are listed apart and not included. An estimate, not actual collections.`,
      value: {
        amount: Math.round(millions * 1e6),
        receipt: {
          doc,
          page: r.page,
          pageLabel: r.pageLabel,
          table: revenueTable,
          row: projected.label,
          column: revenueColumn,
        },
      },
    },
  ];

  const notes = [TWO_YEAR_NOTE];
  if (h.veto) {
    checkQuote(ctx, doc, h.veto.page, h.veto.quote);
    notes.push(
      `Vetoes: the notes to LFO's Summary of Expenditures state (${h.veto.pageLabel}): "${h.veto.quote}". The Governor's vetoes that stood are already out of these figures, so nothing is subtracted again.`,
    );
  }

  if (h.b.start === 2025) {
    // LFO's July 2025 brief: the adopted budget by program area, all funds and General Fund.
    const brief = DOCS.brief2025;
    const briefColumn = "2025-27 Legislatively Adopted Budget by Program Area and Fund Type";
    const area = (scope: "all_funds" | "general_fund") =>
      layoutTable(ctx, {
        id: scope === "all_funds" ? "by-program-area" : "by-program-area-general-fund",
        measure: "spending",
        scope,
        dimension: "department",
        basisKey: BASIS_TOTAL,
        precision: 1,
        doc: brief,
        page: 1,
        pageLabel: "page 1",
        title: `${briefColumn}, ${scope === "all_funds" ? "Total Funds" : "General Fund"}`,
        layout: {
          start: /^Program Area\s+General Fund\s+Lottery Funds/,
          end: /^Total$/,
          columns: 6,
        },
        column: scope === "all_funds" ? 5 : 0,
        columnLabel: `${briefColumn}: ${scope === "all_funds" ? "Total Funds" : "General Fund"}`,
      });
    tables.push(area("all_funds"), area("general_fund"));
    checkQuote(ctx, brief, 1, "ultimately dependent upon final actions by the Governor on bills");
    notes.push(
      'Vetoes: LFO\'s July 2025 brief (the program-area tables) says its figures are preliminary, the full summary being "ultimately dependent upon final actions by the Governor on bills"; the Budget Highlights, published in October 2025, print the same totals and mention no veto, so nothing is subtracted.',
    );
  }
  return {
    id: `biennium-${bien}-adopted`,
    stage: "adopted",
    stageLabel: `${bien} Legislatively Adopted Budget, as LFO's Budget Highlights summarize it`,
    columnLabel: column,
    totals,
    tables,
    notes,
  };
}

function adoptedEvents(ctx: PlaceContext, h: Highlights): BudgetEvent[] {
  const bien = label(h.b);
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "adopted",
      date: h.session.date,
      label: `The ${h.b.start} regular session is completed; the ${bien} legislatively adopted budget is the session's budget actions`,
      status: "held",
      receipt: {
        doc: DOCS.bh(h.b),
        page: h.session.page,
        pageLabel: h.session.pageLabel,
        table: "Summary of the legislatively adopted budget",
        row: null,
        column: null,
        quote: h.session.quote,
      },
    }),
  ];
  return out;
}

// --- Cycles -------------------------------------------------------------------------------------

function cycle(
  b: Biennium,
  snapshots: BudgetBienniumSnapshot[],
  events: BudgetEvent[],
  notes: string[],
): CycleDraft {
  const first = b.start + 1;
  const second = b.start + 2;
  return {
    cycle: `fy${first}-${second}`,
    cycleLabel: `Fiscal years ${first} and ${second} (the ${label(b)} biennium, July 1, ${b.start} to June 30, ${second})`,
    cadence: "biennial",
    events,
    snapshots: [],
    biennium: { label: label(b), snapshots },
    notes: [
      "Oregon budgets for the biennium as a whole, and its budget documents print two-year figures only, so every figure here is a two-year total for the biennium; no figure is given for a single fiscal year, and none is split between the two years.",
      ...notes,
    ],
  };
}

function cycles(ctx: PlaceContext): CycleDraft[] {
  const h = (start: number) => {
    const found = HIGHLIGHTS.find((x) => x.b.start === start);
    if (!found) throw new Error(`no Highlights for ${start}`);
    return found;
  };
  const h2025 = h(2025);
  const h2023 = h(2023);
  const h2021 = h(2021);
  const h2017 = h(2017);
  const brief = quotedEvent(ctx, {
    kind: "adopted",
    date: "2025-06-27",
    label: "The Legislature adopts the 2025-27 budget",
    status: "held",
    receipt: {
      doc: DOCS.brief2025,
      page: 1,
      pageLabel: "page 1",
      table: "General Fund and Lottery Funds Summary",
      row: null,
      column: null,
      quote: "On June 27, 2025, the Oregon Legislature adopted a 2025-27 budget",
    },
  });
  // The 2027-29 Governor's Budget's release, as DAS's budget calendar announced it (March 2026).
  const release2027 = quotedEvent(ctx, {
    kind: "proposed_released",
    date: "2026-12-01",
    label: "The Governor's Recommended Budget for 2027-29 is released (DAS's budget calendar)",
    status: "scheduled",
    receipt: {
      doc: DOCS.instructions2027,
      page: 10,
      pageLabel: "page 10",
      table: "Budget calendar, Phase 4 – Final Decisions",
      row: null,
      column: null,
      quote: "December 1, 2026 Governor’s Recommended Budget (GRB) released",
    },
  });
  return [
    cycle(
      { start: 2027 },
      [proposed2027(ctx)],
      [release2027],
      ["The proposal only: the Legislature takes up the 2027-29 budget in its 2027 session."],
    ),
    cycle(
      h2025.b,
      [proposed2025(ctx), adopted(ctx, h2025)],
      [brief],
      [
        "The proposed figures are the General Fund only (the Governor's Budget prints its all-funds schedules as pictures); the adopted figures are every fund. The two General Fund figures come from different publishers' tables, so their difference is not only the Legislature's change.",
        "Supplemental changes after adoption (the 2026 session, the Emergency Board) make the legislatively approved budget; they are not part of the adopted figures here.",
      ],
    ),
    cycle(h2023.b, [proposed2023(ctx), adopted(ctx, h2023)], adoptedEvents(ctx, h2023), [
      "The proposed all-funds figure leaves out non-add expenditures, and the adopted figure includes them, so the two are on different bases (different basis keys).",
      "Supplemental changes after adoption (the 2024 sessions, the Emergency Board, the 2025 rebalance) make the legislatively approved budget; they are not part of the adopted figures here.",
    ]),
    cycle(h2021.b, [adopted(ctx, h2021)], adoptedEvents(ctx, h2021), [
      "The adopted budget only: the 2021-23 Governor's Budget book was not found on oregon.gov (DAS's documents path answers 404 for it).",
    ]),
    cycle(h2017.b, [adopted(ctx, h2017)], adoptedEvents(ctx, h2017), [
      "The adopted budget only: the 2017-19 Governor's Budget book was not found on oregon.gov.",
    ]),
  ];
}

export const OREGON: PlaceBudgetSpec = {
  placeId: "41",
  placeName: "Oregon",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles,
  census: {
    comparisons: [],
    unavailable:
      "Oregon budgets for the two-year biennium as a whole, and its budget documents print only two-year figures, so there is no adopted figure for one fiscal year to set beside Census's fiscal-year general expenditure; a halved or two-year comparison is not approved.",
  },
};
