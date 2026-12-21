// City of Boise, Idaho (1608830). The fiscal year runs October 1 to September 30 and is named for
// the year it ends: FY 2027 is October 1, 2026 to September 30, 2027. Boise has a strong-mayor
// form of government: departments present their requests to the Mayor and City Council in May,
// the Mayor's proposed (draft) budget is released in June and presented at a City Council budget
// workshop, public hearings on the budget and its fee changes follow in July, and the Council
// adopts the budget in August or September (the City's Annual Budget Process and Timeline page,
// and each adopted book's Budget Process page). The Finance Department publishes the adopted book
// in its Budget Library (./documents.ts).
//
// What is read, from each adopted book:
// - The All Funds Budget Summary's "Four Year Summary of Revenues and Expenditures - Funds by
//   Type": each fund's expenditures to "Expenditures All Funds" (all-funds spending by fund) and
//   each fund's revenues to "Revenues All Funds" (a budgeted revenue estimate). Boise prints its
//   all-funds budget by fund only; there is no all-funds table by department.
// - The General Fund Budget Summary's "General Fund Four Year Summary of Revenues and
//   Expenditures": Revenue by Category (a budgeted revenue estimate), Expenditures by Category and,
//   where it can be read, Expenditures by Department.
// - The Authorized Staffing Levels section's Summary Totals by Fund: the General Fund's and all
//   funds' FTE totals, where they can be read.
// The budget year's column is the last of four ("FY 2027 Adopted"); the actual columns and the
// prior year's adopted column are never read.
//
// Stage: every book read is the adopted edition. The stage comes from the edition, not from a
// column heading: the City's Budget Library names each book "FY <yyyy> Adopted Budget", and every
// page read must carry the book's running footer naming that edition ("FY 2027 Adopted Budget";
// "Adopted FY 2022 Budget"). The column read must then also name the adopted stage. Headings that
// name the other stage are not read: the FY 2027 adopted book's executive summary prints its FTE
// total as "FY 2027 proposed Fte total" (2,178.65), so FTE comes from the Authorized Staffing
// Levels table, headed "FY 2027 Adopted Fte total" and defined there as "the approved total FTE at
// the start of FY 2027". Every adopted figure recorded agrees with what the next year's book
// prints in its "Adopted" column for that year (all-funds expenditures, General Fund, FTE), to
// the dollar, except FY 2022's all-funds expenditures ($661,838,623; the FY 2023 book prints
// $661,838,622).
//
// The Mayor's proposed budget books are not on the City's site. The proposal is recorded only
// where the Mayor's Office news release prints its General Fund total (FY 2022 and FY 2023); those
// snapshots have that one figure.
//
// Text: the FY 2024 to FY 2027 books are set in a small-capitals face whose text layer gives some
// capitals as lower-case letters ("GeNeRAL FUNd", "parks and Recreation", "police"). Each line
// keeps the label as printed (`original`); its display name restores the capital at the start of
// each word (`displayName`), which changes no key.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, type TableMeta } from "../lib/build.ts";
import { figureValue, type LayoutTableSpec } from "../lib/layout.ts";
import { collapse, nameKey } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { BOOKS, NEWS, bookFor, newsFor, type AdoptedBook } from "./documents.ts";
import { capture, itemAt } from "../../../shared/must.ts";
import { errorMessage } from "../../../shared/errors.ts";

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

const BASIS = {
  spending: {
    key: "boise-all-funds-expenditures",
    text: "Expenditures All Funds in the Four Year Summary of Revenues and Expenditures - Funds by Type: the budget of every fund (the General Fund and Capital Funds; the Airport, Geothermal, Municipal Irrigation, Solid Waste and Water Renewal enterprise funds; debt service, fleet services, health insurance, risk management, heritage, housing and trust funds), without the Budget Appropriation Contingency, which the book lists separately. Internal charges and transfers between funds are counted in the paying and the receiving fund",
  },
  generalSpending: {
    key: "boise-general-fund-expenditures",
    text: "General Fund total expenditures, as the General Fund Four Year Summary prints them by department and by category (the Intergovernmental line holds citywide items and transfers, and is negative in some years)",
  },
  revenue: {
    key: "boise-all-funds-revenues",
    text: "Budgeted revenue estimate (Four Year Summary of Revenues and Expenditures - Funds by Type: Revenues All Funds): each fund's revenue for the year, including internal charges and transfers from other funds, and the General Fund's carryforward of fund balance where the General Fund budgets one; without the Budget Appropriation Contingency. An estimate, not actual collections",
  },
  generalRevenue: {
    key: "boise-general-fund-revenues",
    text: "Budgeted revenue estimate (General Fund Four Year Summary: Revenue by Category): the General Fund's revenue by category, including internal charges to other funds and the carryforward of fund balance (Carryforward/Fund Balance) the book counts in total revenue. An estimate, not actual collections",
  },
  positions: {
    key: "boise-authorized-staffing",
    text: "Full-time equivalent positions in the Authorized Staffing Levels section's Summary Totals by Fund: the budget year's adopted FTE total, the approved positions at the start of the fiscal year",
  },
  proposedGeneral: {
    key: "boise-general-fund-announced",
    text: "The General Fund total of the Mayor's proposed budget as the Mayor's Office news release states it; the release does not break it down",
  },
} as const;

// ------------------------------------------------------------------------------------------------
// Edition, page labels and names
// ------------------------------------------------------------------------------------------------

/**
 * The book's edition, from its running footer: "FY 2027 Adopted BUdGet" (FY 2023 to FY 2027) or
 * "| Adopted FY 2022 Budget" (FY 2022). Every page read must carry it, with the book's year, and the
 * City's link text for the book must name the same edition.
 */
export function footerEdition(text: string): { fiscalYear: number; edition: string } | null {
  const m =
    /\bFY ?(20\d\d) (Adopted) Budget\b/i.exec(collapse(text)) ??
    /\b(Adopted) FY ?(20\d\d) Budget\b/i.exec(collapse(text));
  if (!m) return null;
  const [year, edition] = /^\d/.test(capture(m, 1)) ? [m[1], m[2]] : [m[2], m[1]];
  return { fiscalYear: Number(year), edition: (edition as string).toLowerCase() };
}

function checkEdition(ctx: PlaceContext, b: AdoptedBook, page: number): void {
  if (!/^FY \d{4} Adopted Budget$/.test(b.linkText))
    throw new Error(`${b.id}: link text "${b.linkText}" does not name the adopted edition`);
  const found = footerEdition(ctx.pageText(b.id, page));
  if (!found || found.edition !== "adopted" || found.fiscalYear !== b.fiscalYear)
    throw new Error(`${b.id} p${page}: no "FY ${b.fiscalYear} Adopted Budget" footer`);
}

/** The printed page number, from the running footer ("50    FY 2027 Adopted BUdGet", "... 51"). */
export function folio(text: string, page: number): string {
  const lines = text
    .split("\n")
    .filter((l) => l.trim() !== "")
    .slice(-3)
    .reverse();
  for (const l of lines) {
    if (!/adopted/i.test(l) || !/budget/i.test(l)) continue;
    const lead = /^\s*(\d{1,3})\s{2,}\S/.exec(l);
    if (lead) return `printed page ${lead[1]}`;
    const trail = /\S\s{2,}(\d{1,3})\s*$/.exec(l);
    if (trail) return `printed page ${trail[1]}`;
  }
  return `PDF page ${page}`;
}

const SMALL_WORDS = new Set(["a", "an", "and", "at", "by", "for", "in", "of", "on", "the", "to"]);

/**
 * A display name for a label from the small-capitals face: each word but the small ones starts
 * with a capital ("parks and Recreation" -> "Parks and Recreation"), "HUd" is "HUD", and a
 * footnote asterisk is dropped. Only the first letter of a word changes, so the key does not.
 */
export function displayName(name: string): string {
  return name
    .replace(/\*+$/, "")
    .split(" ")
    .map((w, i) => {
      if (w === "HUd") return "HUD";
      if (i > 0 && SMALL_WORDS.has(w)) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ")
    .trim();
}

function withDisplayNames(t: BudgetTable): BudgetTable {
  return {
    ...t,
    lines: t.lines.map((l) => {
      const name = displayName(l.name);
      if (nameKey(name) !== l.key) throw new Error(`${t.id}: "${l.name}" changes key as "${name}"`);
      return { ...l, name };
    }),
  };
}

// ------------------------------------------------------------------------------------------------
// Tables
// ------------------------------------------------------------------------------------------------

/** Section headings and subtotals inside the Four Year Summary by fund type. */
const FUND_TYPE_SKIP =
  /^\s*(tax|enterprise|other) Funds\*?\s*$|^\s*total (tax|enterprise|other) Funds\b|Presentation excludes/i;

const LAYOUT = {
  spendingByFund: {
    start: /^\s*expenditures\s*$/i,
    end: /^expenditures All Funds$/i,
    columns: 4,
    skip: FUND_TYPE_SKIP,
  },
  revenueByFund: {
    start: /^\s*revenues\s*$/i,
    end: /^revenues All Funds$/i,
    columns: 4,
    skip: FUND_TYPE_SKIP,
  },
  // The General Fund summary prints four years, the change in dollars and the change in percent
  // (or "N/A"): the first five figures are read and the percent is dropped.
  generalRevenue: {
    start: /^\s*Revenue by Category\b/i,
    end: /^total Revenue$/i,
    columns: 5,
    trailingText: true,
  },
  generalCategory: {
    start: /^\s*expenditures by Category\s*$/i,
    end: /^total expenditures$/i,
    columns: 5,
    trailingText: true,
  },
  generalDepartment: {
    start: /^\s*(expenditures by\s+)?department(\s+Actual\b.*|\s*)$/i,
    end: /^total expenditures$/i,
    columns: 5,
    trailingText: true,
  },
} satisfies Record<string, LayoutTableSpec>;

const COLUMN_INDEX = 3;

const adoptedColumn = (fy: number) => `FY ${fy} Adopted`;

/** The four year columns' header, as printed: "FY 2024 FY 2025 FY 2026 FY 2027". */
function checkYearHeader(ctx: PlaceContext, b: AdoptedBook, page: number): void {
  const fy = b.fiscalYear;
  const years = `FY ${fy - 3}\\s+FY ${fy - 2}\\s+FY ${fy - 1}\\s+FY ${fy}`;
  const kinds = "Actual\\s+Actual\\s+Adopted\\s+Adopted";
  const text = ctx.pageText(b.id, page);
  if (!new RegExp(years).test(text) || !new RegExp(kinds).test(text))
    throw new Error(
      `${b.id} p${page}: the columns are not FY ${fy - 3} to FY ${fy}, actual-actual-adopted-adopted`,
    );
}

function readTable(
  ctx: PlaceContext,
  b: AdoptedBook,
  page: number,
  meta: Omit<TableMeta, "doc" | "page" | "pageLabel" | "precision">,
  layout: LayoutTableSpec,
): BudgetTable {
  checkEdition(ctx, b, page);
  checkYearHeader(ctx, b, page);
  return withDisplayNames(
    layoutTable(ctx, {
      ...meta,
      doc: b.id,
      page,
      pageLabel: folio(ctx.pageText(b.id, page), page),
      precision: 1,
      layout,
      column: COLUMN_INDEX,
      columnLabel: adoptedColumn(b.fiscalYear),
    }),
  );
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: t.measure, scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

const FUND_TYPE_TITLE = "Four Year Summary of Revenues and Expenditures - Funds by Type";
const GENERAL_TITLE = "General Fund Four Year Summary of Revenues and Expenditures";

/**
 * One FTE figure from Authorized Staffing Levels: the last figure on the one line matching `row`
 * (after `after`, where given), with a trailing "n/a" (the FY 2025 Comments column) dropped. The
 * budget year's adopted FTE total is the last column of the table.
 */
export function staffingFigure(
  text: string,
  row: RegExp,
  after?: RegExp,
): { line: string; label: string; amount: number } {
  // The FY 2023 book's text layer puts a backspace character before some figures.
  let lines = text.replaceAll("\u0008", "").split("\n");
  if (after) {
    const at = lines.findIndex((l) => after.test(l));
    if (at < 0) throw new Error(`no line matches ${after}`);
    lines = lines.slice(at + 1);
  }
  const found = lines.filter((l) => row.test(l));
  if (found.length === 0) throw new Error(`no line matches ${row}`);
  const line = after ? itemAt(found, 0) : found.length === 1 ? itemAt(found, 0) : null;
  if (line === null) throw new Error(`${found.length} lines match ${row}, expected 1`);
  const words = line
    .trim()
    .replace(/\s+n\/a$/i, "")
    .split(/\s+/);
  const last = words.at(-1) ?? "";
  if (!/^\(?[\d,]+\.\d\d\)?$/.test(last)) throw new Error(`"${line.trim()}" ends in ${last}`);
  const amount = figureValue(last);
  if (amount === null || amount <= 0) throw new Error(`"${line.trim()}" prints no FTE total`);
  const label = collapse(line.replace(/[\d,.()\s]+(n\/a)?\s*$/i, "")).replace(/\s+[\d,.]+.*$/, "");
  return { line: line.trim(), label, amount };
}

function positionTotals(ctx: PlaceContext, b: AdoptedBook): BudgetTotal[] {
  const p = b.pages.positions;
  if (!p) return [];
  const column = `${adoptedColumn(b.fiscalYear)} FTE Total`;
  const read = (page: number, row: RegExp, scope: BudgetTotal["scope"], after?: RegExp) => {
    checkEdition(ctx, b, page);
    const text = ctx.pageText(b.id, page);
    if (
      !/Authorized Staffing Levels/i.test(text) ||
      !/FY \d{4}\s+Adopted|Adopted\s+FTE/i.test(text)
    )
      throw new Error(`${b.id} p${page}: not the Authorized Staffing Levels table`);
    let f: ReturnType<typeof staffingFigure>;
    try {
      f = staffingFigure(text, row, after);
    } catch (error) {
      throw new Error(`${b.id} p${page}: ${errorMessage(error)}`, { cause: error });
    }
    const value: BudgetValue = {
      amount: f.amount,
      receipt: {
        doc: b.id,
        page,
        pageLabel: folio(text, page),
        table: "Authorized Staffing Levels: Summary Totals by Fund",
        row: f.label,
        column,
      },
    };
    return {
      measure: "positions" as const,
      scope,
      basisKey: BASIS.positions.key,
      basis: BASIS.positions.text,
      value,
    };
  };
  return [
    read(p.general, /^\s*General Fund\s+[\d(]/, "general_fund", /Summary Totals by Fund/i),
    read(p.all, /^\s*total\s+All Funds\s+[\d(]/i, "all_funds"),
  ];
}

function adoptedSnapshot(ctx: PlaceContext, b: AdoptedBook): BudgetSnapshot {
  const fy = b.fiscalYear;
  const spending = readTable(
    ctx,
    b,
    b.pages.spendingByFund,
    {
      id: "spending-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.spending.key,
      title: `${FUND_TYPE_TITLE}: Expenditures`,
    },
    LAYOUT.spendingByFund,
  );
  const revenue = readTable(
    ctx,
    b,
    b.pages.revenueByFund,
    {
      id: "revenue-by-fund",
      measure: "revenue",
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.revenue.key,
      title: `Budgeted revenue estimate (${FUND_TYPE_TITLE}: Revenues)`,
    },
    LAYOUT.revenueByFund,
  );
  const generalRevenue = readTable(
    ctx,
    b,
    b.pages.generalFund,
    {
      id: "general-fund-revenue-by-category",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: BASIS.generalRevenue.key,
      title: `Budgeted revenue estimate (${GENERAL_TITLE}: Revenue by Category)`,
    },
    LAYOUT.generalRevenue,
  );
  const generalCategory = readTable(
    ctx,
    b,
    b.pages.generalFund,
    {
      id: "general-fund-spending-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: BASIS.generalSpending.key,
      title: `${GENERAL_TITLE}: Expenditures by Category`,
    },
    LAYOUT.generalCategory,
  );
  const tables = [spending];
  const totals = [totalOf(spending, BASIS.spending.text)];
  if (b.pages.generalByDepartment !== null) {
    const generalDepartment = readTable(
      ctx,
      b,
      b.pages.generalByDepartment,
      {
        id: "general-fund-spending-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.generalSpending.key,
        title: `${GENERAL_TITLE}: Expenditures by Department`,
      },
      LAYOUT.generalDepartment,
    );
    tables.push(generalDepartment);
    totals.push(totalOf(generalDepartment, BASIS.generalSpending.text));
  } else totals.push(totalOf(generalCategory, BASIS.generalSpending.text));
  tables.push(generalCategory, revenue, generalRevenue);
  totals.push(
    totalOf(revenue, BASIS.revenue.text),
    totalOf(generalRevenue, BASIS.generalRevenue.text),
    ...positionTotals(ctx, b),
  );

  // The General Fund line of the all-funds table is the General Fund's own total.
  const gfLine = spending.lines.find((l) => l.key === "general-fund");
  const gfTotal = totals.find((t) => t.measure === "spending" && t.scope === "general_fund");
  if (!gfLine || gfLine.amount !== gfTotal?.value.amount)
    throw new Error(
      `${b.id}: the General Fund line of ${spending.id} is not the General Fund total`,
    );

  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Adopted Budget",
    role: "budget_year",
    columnLabel: adoptedColumn(fy),
    totals,
    tables,
    notes: [
      `From the City of Boise's FY ${fy} Adopted Budget book (the edition named on its pages and in the City's Budget Library); figures are the book's "${adoptedColumn(fy)}" column.`,
      "Boise prints its all-funds budget by fund only; there is no all-funds table by department.",
      ...b.notes,
    ],
  };
}

// ------------------------------------------------------------------------------------------------
// The proposal, as the Mayor's Office announced it
// ------------------------------------------------------------------------------------------------

interface ProposedSpec {
  fiscalYear: number;
  news: string;
  /** The sentence that states the total; group 1 is the figure. */
  match: RegExp;
  /** The words of the sentence that name the figure, as printed. */
  column: string;
}

const PROPOSED: ProposedSpec[] = [
  {
    fiscalYear: 2022,
    news: "news-2021-06-18",
    match: /The FY 2022 Proposed Budget for the General Fund totals \$([\d,]+) and/,
    column: "The FY 2022 Proposed Budget for the General Fund",
  },
  {
    fiscalYear: 2023,
    news: "news-2022-06-17",
    match: /The proposed FY 2023 budget for the General Fund totals \$([\d,]+) including/,
    column: "The proposed FY 2023 budget for the General Fund",
  },
];

/** The figure a news release states, from the page's text. */
export function newsFigure(text: string, match: RegExp): number {
  const found = [...text.matchAll(new RegExp(match.source, "g"))];
  if (found.length !== 1) throw new Error(`${found.length} sentences match ${match}, expected 1`);
  const amount = figureValue(itemAt(itemAt(found, 0), 1));
  if (amount === null || !Number.isInteger(amount)) throw new Error(`${match} prints no figure`);
  return amount;
}

function proposedSnapshot(ctx: PlaceContext, p: ProposedSpec): BudgetSnapshot {
  const n = newsFor(p.news);
  const text = ctx.htmlText(n.id);
  if (!text.includes(n.printedDate)) throw new Error(`${n.id}: no date ${n.printedDate}`);
  const amount = newsFigure(text, p.match);
  const receipt: BudgetCite = {
    doc: n.id,
    page: null,
    pageLabel: `news release of ${n.printedDate}`,
    table: `News release: ${n.title.replace(/ \(City of Boise news release.*$/, "")}`,
    row: "General Fund",
    column: p.column,
  };
  return {
    id: `fy${p.fiscalYear}-proposed`,
    fiscalYear: p.fiscalYear,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Budget",
    role: "budget_year",
    columnLabel: p.column,
    totals: [
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS.proposedGeneral.key,
        basis: BASIS.proposedGeneral.text,
        value: { amount, receipt },
      },
    ],
    tables: [],
    notes: [
      `The Mayor's proposed FY ${p.fiscalYear} budget book is not on the City's site; its General Fund total is recorded as the Mayor's Office news release of ${n.printedDate} states it. The release gives no all-funds total and no breakdown.`,
      `The proposed General Fund total equals the adopted General Fund total in the FY ${p.fiscalYear} Adopted Budget book; neither document says whether the Council changed items within it.`,
    ],
  };
}

// ------------------------------------------------------------------------------------------------
// Dates
// ------------------------------------------------------------------------------------------------

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  doc: string;
  /** PDF page; null for a news release. */
  page: number | null;
  table: string;
  quote: string;
}

const FEES = "Fee Changes";
const PROCESS = "Budget Process";

const feeHearing = (fy: number, date: string, page: number, quote: string): EventSpec => ({
  kind: "hearing",
  date,
  label: "City Council public hearing on the budget's fee changes",
  status: "held",
  doc: `fy${fy}-adopted`,
  page,
  table: FEES,
  quote,
});

const fiscalYearStart = (fy: number, page: number): EventSpec => ({
  kind: "fiscal_year_start",
  date: `${fy - 1}-10-01`,
  label: `Fiscal year ${fy} begins`,
  status: "held",
  doc: `fy${fy}-adopted`,
  page,
  table: PROCESS,
  quote: "The city’s fiscal year runs from October 1 through",
});

const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_released",
      date: "2026-06-09",
      label:
        "Budget office presents a revised proposed FY 2027 budget (lower property tax increase)",
      status: "held",
      doc: "news-2026-06-09",
      page: null,
      table: "News release",
      quote:
        "Today, the City of Boise’s budget office presented a revision to the proposed Fiscal Year 2027 budget",
    },
    feeHearing(
      2027,
      "2026-07-14",
      172,
      "the public hearing for FY 2027 adopted fee changes was held on July 14, 2026, in City Council chambers",
    ),
    fiscalYearStart(2027, 28),
  ],
  2026: [
    feeHearing(
      2026,
      "2025-07-15",
      152,
      "the public hearing for FY 2026 prospective fee changes was held on July 15, 2025, in City Council chambers",
    ),
    fiscalYearStart(2026, 26),
  ],
  2025: [
    feeHearing(
      2025,
      "2024-07-16",
      198,
      "The public hearing for FY 2025 prospective fee changes was held on July 16, 2024, in City Council chambers",
    ),
  ],
  2024: [
    {
      kind: "proposed_released",
      date: "2023-06-16",
      label: "Mayor's proposed FY 2024 budget released to the public",
      status: "held",
      doc: "news-2023-06-16",
      page: null,
      table: "News release",
      quote:
        "the city is releasing Mayor McLean’s proposed Fiscal Year 2024 budget to the public today",
    },
    feeHearing(
      2024,
      "2023-07-11",
      180,
      "the public hearing for FY 2024 proposed fee changes was held on July 11, 2023, in City Council chambers",
    ),
  ],
  2023: [
    {
      kind: "proposed_released",
      date: "2022-06-17",
      label: "Mayor presents the proposed FY 2023 budget",
      status: "held",
      doc: "news-2022-06-17",
      page: null,
      table: "News release",
      quote: "Mayor McLean Presents Proposed 2023 Budget June 17, 2022",
    },
    feeHearing(
      2023,
      "2022-07-19",
      114,
      "The FY 2023 public hearing for proposed fee changes was held on July 19, 2022 in City Council chambers",
    ),
  ],
  2022: [
    {
      kind: "proposed_released",
      date: "2021-06-18",
      label: "City presents the proposed FY 2022 budget",
      status: "held",
      doc: "news-2021-06-18",
      page: null,
      table: "News release",
      quote: "Boise Presents Proposed 2022 Budget June 18, 2021",
    },
    {
      kind: "hearing",
      date: "2021-07-20",
      label: "City Council public hearing on the proposed FY 2022 budget",
      status: "scheduled",
      doc: "news-2021-07-20",
      page: null,
      table: "News release",
      quote:
        "residents will have a chance to provide input tonight (Tuesday, July 20, 2021) during the council’s regularly scheduled meeting",
    },
  ],
};

function eventsFor(ctx: PlaceContext, fy: number): BudgetEvent[] {
  return (EVENTS[fy] ?? []).map((e) => {
    const isNews = e.page === null;
    const pageLabel = isNews
      ? `news release of ${newsFor(e.doc).printedDate}`
      : folio(ctx.pageText(e.doc, e.page as number), e.page as number);
    return quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel,
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    });
  });
}

const CYCLE_NOTES = [
  "No document read dates the City Council's adoption of the budget: the adopted books do not print the budget ordinance or its date, and the Council's agenda system (boisecityid.iqm2.com) could not be read (its robots.txt answered HTTP 429).",
  "The City Council's July public hearing is recorded from the adopted book's Fee Changes section, which dates the hearing on the year's fee changes; the City's Budget Process page says the Council holds its public hearings on the budget and on new and increased fees in July to September.",
];

function cycleFor(ctx: PlaceContext, fy: number): CycleDraft {
  const proposed = PROPOSED.filter((p) => p.fiscalYear === fy).map((p) => proposedSnapshot(ctx, p));
  const notes = [...CYCLE_NOTES];
  if (proposed.length === 0)
    notes.push(
      `The Mayor's proposed FY ${fy} budget is not recorded: the City's site does not keep the proposed budget books${
        fy === 2027 || fy === 2024
          ? ", and the Mayor's Office news release about the proposal prints no total"
          : ", and no news release about the proposal was found on cityofboise.org"
      }.`,
    );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (October 1, ${fy - 1} to September 30, ${fy})`,
    cadence: "annual",
    events: eventsFor(ctx, fy),
    snapshots: [...proposed, adoptedSnapshot(ctx, bookFor(fy))],
    notes,
  };
}

// ------------------------------------------------------------------------------------------------
// Census cross-check
// ------------------------------------------------------------------------------------------------

const COMMON_DIFFERENCES = [
  "Plan against spending: the adopted budget is set before the year; Census counts what was spent.",
  "The budget's Expenditures All Funds counts internal charges and transfers between funds in both the paying and the receiving fund (the Fleet Services, Health Insurance and Risk Management funds budget again what departments pay them, and the General Fund budgets Internal Charges to other funds as revenue); Census counts each dollar once.",
  "The budget appropriates the whole cost of Airport and Water Renewal capital projects in the year it adopts them; Census counts capital outlay as it is spent.",
  "The Budget Appropriation Contingency (potential revenues and expenses the City may appropriate during the year) is outside the budget's Expenditures All Funds.",
];

const DIFFERENCES: Record<number, string[]> = {
  2023: [
    ...COMMON_DIFFERENCES,
    "FY 2023 adopted (Budget Summary of Revenues and Expenditures - Funds by Category): capital and equipment are $302,425,974 of the $862,367,206, including $118,100,000 for the Airport, $88,063,000 for Water Renewal, $65,972,644 in the Capital Funds and $29,000,000 for Housing Projects and Special Activities. With the Budget Appropriation Contingency the book's expense figure is $1,182,367,206.",
  ],
  2022: [
    ...COMMON_DIFFERENCES,
    "FY 2022 adopted (Budget Summary of Revenues and Expenditures - Funds by Category): capital and equipment are $169,770,174 of the $661,838,623, including $108,058,500 for the Airport and $41,924,000 for Water Renewal. With the Budgeted Appropriation Contingency the book's expense figure is $936,838,623.",
  ],
};

export const BOISE: PlaceBudgetSpec = {
  placeId: "1608830",
  placeName: "Boise",
  fiscalYearStartMonth: 10,
  documents: [...BOOKS, ...NEWS],
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycleFor(ctx, fy)),
  census: {
    comparisons: [2023, 2022].map((fy) => ({
      fiscalYear: fy,
      cycle: `fy${fy}`,
      snapshot: `fy${fy}-adopted`,
      differences: DIFFERENCES[fy] ?? [],
    })),
    unavailable: null,
  },
};
