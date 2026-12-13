// State of Oklahoma. Fiscal year July 1 to June 30, named for the year it ends. Oklahoma budgets
// one year at a time (see ./documents.ts for the cycle, the documents and robots.txt).
//
// Proposed, FY 2023 to 2027: the Governor's Executive Budget (OMES). Its "Balanced Budget by
// Agency" summary prints the recommended appropriation by subcommittee area and in total, and its
// "Detailed Recommendations by Agency" tables print every agency, each area with its own total;
// the reader requires each area's agencies to add to the area's total and each area's total to
// equal the summary's line. The FY 2026 book prints these tables in a font whose text pdftotext
// cannot read, so FY 2026's proposal is the one total its narrative states (the recurring
// expenditure base). Revenue: the General Revenue Fund estimate of the December Board of
// Equalization packet (Schedule 3), which each Executive Budget says it uses ("Estimated General
// Revenue for FY <yyyy> is $..."; the reader requires the two figures to be equal), recorded as
// "Budgeted revenue estimate (...)" under the lead's ruling.
//
// Adopted, FY 2023 to 2027: OMES's June Board of Equalization packet, Appendix 4 ("Authorized
// Expenditures Summary"): the legislative appropriations of the session for the year by fund, in
// the column headed "LEGISLATIVE APPROPRIATIONS ... FY <yyyy>". Revenue (FY 2023 to 2026): the
// General Revenue Fund estimate the Board certified in June for the year, as the next June packet's
// Schedule 2 prints it ("FY <yyyy> ESTIMATE Jun <yyyy>"); FY 2027's certified estimate is not yet
// printed by a later packet, and the June 2026 packet prints only OMES's proposal, so it is not
// recorded.
//
// Adopted, restated (FY 2023, 2024 and 2026): the year's appropriations by agency as the next
// Executive Budget prints them (its first column), labeled as a restatement under the lead's
// ruling. The Legislature's own bills and summaries by agency are on www.oklegislature.gov, which
// robots.txt closes to every agent; the Senate fiscal staff's last post-session Appropriations
// Report is FY 2022's. The restated columns include the year's supplemental and one-time
// appropriations ("Other & Supplementals"), including those made in later sessions, and say so.
//
// Vetoes (the lead's clarification, from Nebraska): the Governor may veto bills and items of
// appropriation bills, and the Legislature may override before it adjourns. OMES's June packet is
// prepared after the session's laws were "acted upon by the Governor" (its Schedule 5) and states
// the appropriations as authorized, so a veto that stood is not in it, and nothing is subtracted.
// Each adopted snapshot quotes what the Governor's veto list (oklahoma.gov/governor/vetoes.html)
// records for the session's appropriation bills.
//
// Not recorded: positions (the Executive Budget's summary tables print none; each agency's FTE is
// on its own pages); spending outside the appropriation bills (federal funds and agencies'
// revolving funds, which the Executive Budget's Historical Document prints by agency as "FY <yy>
// Budget" work programs, not appropriations); supplemental appropriations made after the June
// packet; the Governor's one-time and supplemental proposals, which the Executive Budget lists
// beside its recommended total and does not add to it (named in each proposed snapshot's notes).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { DOCUMENTS, YEARS, type At, type OkYear } from "./documents.ts";
import { placeColumns, readRows, type PageText, type Row } from "./rows.ts";

const fmt = (n: number) => n.toLocaleString("en-US");

function pagesOf(ctx: PlaceContext, at: At): PageText[] {
  return at.pages.map((page) => ({ page, text: ctx.pageText(at.doc, page) }));
}

function labelOf(at: At, page: number): string {
  const i = at.pages.indexOf(page);
  const label = at.labels[i];
  if (i < 0 || label === undefined) throw new Error(`${at.doc}: page ${page} is not listed`);
  return label;
}

/** The cell's figure; a blank cell or a dash is no figure (0 in a sum). */
const cellOf = (row: Row, column: number): number => row.cells[column] ?? 0;

const EXEC_BASIS =
  "Appropriations from the State's appropriated funds, as the Governor's Executive Budget totals them in its \"Balanced Budget by Agency\": the General Revenue Fund and the other funds the Legislature appropriates from (certified funds such as the Education Lottery Trust Fund, and authorized funds such as the Education Reform Revolving Fund, the ROADS Fund and the Teachers' Retirement System dedicated revenue). Federal funds and the agencies' own revolving funds, which agencies spend outside the appropriation bills, are not included";
const EXEC_RESTATED_BASIS = `${EXEC_BASIS}. The restated column includes the year's supplemental and one-time appropriations ("Other & Supplementals")`;
const NARRATIVE_BASIS =
  "The recurring expenditure base the Governor's Executive Budget recommends for the year: recurring appropriations from the State's appropriated funds, before the one-time and supplemental proposals the book lists separately";
const ENACTED_BASIS =
  'Legislative appropriations for the year from every fund the Board of Equalization packet counts ("Authorized Expenditures Summary"): certified funds (the General Revenue Fund and the special revenue funds the Board certifies), authorized funds, cash and one-time appropriations (General Revenue surplus, special cash, reserve and revolving fund authority) and the federal pandemic funds the Legislature appropriates (Statewide Recovery Fund), as OMES states them after the session. Federal funds and agencies\' revolving funds spent outside the appropriation bills are not included';
const GRF_BASIS =
  "Appropriations from the General Revenue Fund's certified revenue for the year (the packet's \"General Revenue Fund\" line under Certified). Appropriations of General Revenue surplus and cash from earlier years are separate lines of the same table and are not in this total";
const DEC_REVENUE_BASIS =
  "Budgeted revenue estimate: General Revenue Fund collections by source for the budget year, as OMES proposed them for the Board of Equalization's December certification, the estimate the Governor's Executive Budget rests on. Net of the statutory transfers the schedule deducts (reserve fund deposits, the OHLAP transfer). An estimate, not collections; the Board certifies 95% of it as available for appropriation";
const JUNE_REVENUE_BASIS =
  "Budgeted revenue estimate: General Revenue Fund collections by source for the budget year as the Board of Equalization certified them in June, after the session's revenue laws, the estimate the enacted appropriations are measured against. Net of the statutory transfers the schedule deducts (reserve fund deposits, the OHLAP transfer). An estimate, not collections";

/** Lines a table prints with no figure of its own (headers, footers, the column heads). */
const EXEC_SKIP =
  /^(Page \d+\s+TOC|Detailed Recommendations by Agency|Balanced Budget by Agency|Summary by Agency and Committee|Agency|(FY \d{4}|Proposed|Total|Governor|Adjustments|Appropriations?|Recommendation|Recommended|Remove One-times|\s)+)$/;

const AREAS: { summary: RegExp; table: RegExp }[] = [
  { summary: /^EDUCATION$/, table: /^\s*EDUCATION SUMMARY\b/ },
  {
    summary: /^GENERAL GOVERNMENT & TRANSPORTATION$/,
    table: /^\s*GENERAL GOVERNMENT & TRANSPORTATION SUMMARY\b/,
  },
  {
    summary: /^HEALTH (&|AND) HUMAN SERVICES$/,
    table: /^\s*HEALTH (&|AND) HUMAN SERVICES SUMMARY\b/,
  },
  { summary: /^NATURAL RESOURCES$/, table: /^\s*NATURAL RESOURCES SUMMARY\b/ },
  { summary: /^PUBLIC SAFETY & JUDICIARY$/, table: /^\s*PUBLIC SAFETY & JUDICIARY SUMMARY\b/ },
];
const OTHER = /^OTHER & SUPPLEMENTALS$/;

interface ExecSource {
  doc: string;
  /** The column header as printed. */
  column: string;
  summary: At;
  agencies: At;
  summaryStart: RegExp;
}

interface ExecTables {
  byAgency: BudgetTable;
  byArea: BudgetTable;
  other: number;
}

/**
 * The Executive Budget's appropriations by agency and by area in one column (0: the current year's
 * appropriations; 2: the Governor's recommendation). Every area's agencies must add to the area's
 * printed total, and every area's total must equal the summary's line for it.
 */
function execTables(
  ctx: PlaceContext,
  src: ExecSource,
  column: number,
  label: string,
  basisKey: string,
): ExecTables {
  const summary = placeColumns(
    readRows(pagesOf(ctx, src.summary), {
      start: src.summaryStart,
      end: /^TOTAL$/,
      skip: EXEC_SKIP,
    }),
    3,
    /^TOTAL$/,
  );
  const expected = [...AREAS.map((a) => a.summary), OTHER, /^TOTAL$/];
  if (summary.length !== expected.length || summary.some((r, i) => !expected[i]?.test(r.label)))
    throw new Error(
      `${src.doc}: the summary's rows are ${summary.map((r) => r.label).join(" | ")}, not the six areas and TOTAL`,
    );
  const summaryTitle = "Balanced Budget by Agency";
  const summaryMeta = (
    id: string,
    dimension: BudgetTable["dimension"],
    page: number,
    pageLabel = labelOf(src.summary, page),
  ): TableMeta => ({
    id,
    measure: "spending",
    scope: "all_funds",
    dimension,
    basisKey,
    precision: 1,
    doc: src.doc,
    page,
    pageLabel,
    title: summaryTitle,
  });
  const lines: BudgetLine[] = [];
  for (const [i, area] of AREAS.entries()) {
    const rows = placeColumns(
      readRows(pagesOf(ctx, src.agencies), { start: area.table, end: /^TOTAL\b/, skip: EXEC_SKIP }),
      3,
      /^TOTAL\b/,
    );
    const total = rows.at(-1);
    const agencies = rows.slice(0, -1);
    const line = summary[i];
    if (!total || !line) throw new Error(`${src.doc}: ${area.table} has no total`);
    const sum = agencies.reduce((acc, r) => acc + cellOf(r, column), 0);
    if (sum !== cellOf(total, column) || cellOf(total, column) !== cellOf(line, column))
      throw new Error(
        `${src.doc}: ${total.label} is ${cellOf(total, column)}, its agencies add to ${sum} and the summary prints ${cellOf(line, column)}`,
      );
    const header = pagesOf(ctx, src.agencies)
      .flatMap((p) => p.text.split("\n"))
      .find((l) => area.table.test(l));
    const tableTitle = /^\s*(.*? SUMMARY)\b/.exec(header ?? "")?.[1];
    if (!tableTitle) throw new Error(`${src.doc}: no table title for ${area.table}`);
    for (const r of agencies) {
      const amount = cellOf(r, column);
      if (amount === 0) continue;
      lines.push(
        lineOf(
          {
            ...summaryMeta(
              "spending-by-agency",
              "department",
              r.page,
              labelOf(src.agencies, r.page),
            ),
            title: tableTitle,
          },
          r.label,
          amount,
          label,
        ),
      );
    }
  }
  const otherRow = summary[AREAS.length];
  const totalRow = summary.at(-1);
  if (!otherRow || !totalRow) throw new Error(`${src.doc}: no summary total`);
  const other = cellOf(otherRow, column);
  if (other !== 0)
    lines.push(
      lineOf(
        summaryMeta("spending-by-agency", "department", otherRow.page),
        otherRow.label,
        other,
        label,
      ),
    );
  const totalValue = (): BudgetValue => ({
    amount: cellOf(totalRow, column),
    receipt: {
      doc: src.doc,
      page: totalRow.page,
      pageLabel: labelOf(src.summary, totalRow.page),
      table: summaryTitle,
      row: totalRow.label,
      column: label,
    },
  });
  const areaLines = summary
    .slice(0, -1)
    .filter((r) => cellOf(r, column) !== 0)
    .map((r) =>
      lineOf(
        summaryMeta("spending-by-area", "category", r.page),
        r.label,
        cellOf(r, column),
        label,
      ),
    );
  const table = (
    id: string,
    dimension: BudgetTable["dimension"],
    ls: BudgetLine[],
  ): BudgetTable => ({
    id,
    measure: "spending",
    scope: "all_funds",
    dimension,
    basisKey,
    precision: 1,
    title: summaryTitle,
    total: totalValue(),
    lines: ls,
  });
  return {
    byAgency: table("spending-by-agency", "department", lines),
    byArea: table("spending-by-area", "category", areaLines),
    other,
  };
}

/** Rows of the General Revenue Fund: the sources, the deductions and the total, not the subtotals. */
const REVENUE_SUBTOTAL =
  /^(General Revenue Totals|Revenue Subtotal|Revenue Comparison|One-Time Receipts)$/;
const REVENUE_END = /^(Total General Revenue|TOTAL GENERAL REVENUE)$/;

/** A General Revenue Fund estimate by source in one column of a Board of Equalization schedule. */
function revenueTable(
  ctx: PlaceContext,
  at: At & { column: string },
  opts: {
    columns: number;
    column: number;
    start: RegExp;
    title: string;
    label: string;
    basisKey: string;
  },
): BudgetTable {
  const page = at.pages[0];
  if (page === undefined) throw new Error(`${at.doc}: no page`);
  const rows = placeColumns(
    readRows(pagesOf(ctx, at), { start: opts.start, end: REVENUE_END }),
    opts.columns,
    REVENUE_END,
  );
  const total = rows.at(-1);
  if (!total) throw new Error(`${at.doc}: no Total General Revenue`);
  const meta: TableMeta = {
    id: "general-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: opts.basisKey,
    precision: 1,
    doc: at.doc,
    page,
    pageLabel: labelOf(at, page),
    title: opts.title,
  };
  const lines = rows
    .slice(0, -1)
    .filter((r) => !REVENUE_SUBTOTAL.test(r.label) && cellOf(r, opts.column) !== 0)
    .map((r) => lineOf(meta, r.label, cellOf(r, opts.column), opts.label));
  const amount = total.cells[opts.column];
  if (amount === undefined || amount === null) throw new Error(`${at.doc}: no total in the column`);
  return {
    id: meta.id,
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: opts.basisKey,
    precision: 1,
    title: opts.title,
    total: {
      amount,
      receipt: {
        doc: at.doc,
        page,
        pageLabel: labelOf(at, page),
        table: opts.title,
        row: total.label,
        column: opts.label,
      },
    },
    lines,
  };
}

const execLabel = (fy: number, column: string) => `FY ${fy} Executive Budget: ${column}`;

/** "Estimated General Revenue for FY <yyyy> is $<figure>" on the Executive Budget's page. */
function statedEstimate(ctx: PlaceContext, y: OkYear): number {
  const text = ctx.pageText(y.proposed.doc, y.proposed.revenueStatement.page).replace(/\s+/g, " ");
  const m = new RegExp(`Estimated General Revenue for FY ${y.fy} is \\$([\\d,]+)`).exec(text);
  if (!m?.[1]) throw new Error(`${y.proposed.doc}: no statement of the General Revenue estimate`);
  return Number(m[1].replace(/,/g, ""));
}

function proposedSnapshot(ctx: PlaceContext, y: OkYear): BudgetSnapshot {
  const p = y.proposed;
  const dec = y.decemberEstimate;
  const decLabel = `Board of Equalization, ${dec.month} packet, Schedule 3: ${dec.column}`;
  const decTitle = `Budgeted revenue estimate (Revenue Certification Proposals for FY ${y.fy}, Schedule 3: General Revenue Fund)`;
  const revenue = revenueTable(ctx, dec, {
    columns: 2,
    column: 0,
    start: /^\s*General Revenue Fund\s*$/,
    title: decTitle,
    label: decLabel,
    basisKey: "boe-general-revenue-estimate",
  });
  const stated = statedEstimate(ctx, y);
  if (stated !== revenue.total.amount)
    throw new Error(
      `FY ${y.fy}: the Executive Budget states a General Revenue estimate of ${stated}, the December packet ${revenue.total.amount}`,
    );
  const revenueBasis = DEC_REVENUE_BASIS;
  const notes = [
    `The Governor's Executive Budget for Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy}), prepared by the Office of Management and Enterprise Services and released ${docDate(y)}.`,
    `Revenue is the General Revenue Fund estimate of the Board of Equalization's December certification (${fmt(revenue.total.amount)} dollars), which the Executive Budget states it uses ("Estimated General Revenue for FY ${y.fy} is $${fmt(stated)}", ${p.revenueStatement.label}). The other certified and authorized funds' estimates are not recorded.`,
  ];
  let column: string;
  let tables: BudgetTable[];
  let totals: BudgetTotal[];
  if (p.narrativeTotal) {
    const n = p.narrativeTotal;
    const text = ctx.pageText(p.doc, n.page).replace(/\s+/g, " ");
    if (!text.includes(n.quote))
      throw new Error(`${p.doc} p${n.page}: the recommended total is not on the page`);
    const amount = Number(/\$([\d,]+)\.$/.exec(n.quote)?.[1]?.replace(/,/g, "") ?? NaN);
    if (!Number.isInteger(amount)) throw new Error(`${p.doc}: no figure in the recommended total`);
    column = execLabel(y.fy, "recommends an FY 2026 recurring expenditure base");
    tables = [];
    totals = [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: "exec-recurring-base",
        basis: NARRATIVE_BASIS,
        value: {
          amount,
          receipt: {
            doc: p.doc,
            page: n.page,
            pageLabel: n.label,
            table: "Recommended Financial Strategy",
            row: "FY 2026 recurring expenditure base",
            column,
          },
        },
      },
    ];
    notes.push(
      "The FY 2026 Executive Budget prints its tables by agency in a font whose text cannot be read from the PDF (pdftotext returns other characters), so its proposal is recorded only as the total its narrative states, the recommended recurring expenditure base; its one-time and supplemental proposals are not in that total.",
    );
  } else {
    if (!p.column || !p.summary || !p.agencies) throw new Error(`FY ${y.fy}: no proposal tables`);
    column = execLabel(y.fy, p.column);
    const exec = execTables(
      ctx,
      {
        doc: p.doc,
        column: p.column,
        summary: p.summary,
        agencies: p.agencies,
        summaryStart: p.summaryStart,
      },
      2,
      column,
      "exec-appropriations",
    );
    tables = [exec.byAgency, exec.byArea];
    totals = [totalOf(exec.byAgency, EXEC_BASIS)];
    notes.push(
      "The recommendation by agency is the book's last column; the book lists one-time and supplemental proposals (for the current year's supplementals, reserve deposits and the like) beside the recommended total, and they are not in it.",
    );
  }
  return {
    id: `fy${y.fy}-proposed`,
    fiscalYear: y.fy,
    stage: "proposed",
    stageLabel: "Governor's Executive Budget",
    role: "budget_year",
    columnLabel: column,
    totals: [...totals, totalOf(revenue, revenueBasis)],
    tables: [...tables, revenue],
    notes,
  };
}

const ENACTED_SKIP =
  /^(AUTHORIZED|CASH AND ONE-TIME \(STATE FUNDS\)|FEDERAL FUNDS|OTHER LEGISLATIVE ACTION)$/;
const ENACTED_SUBTOTAL =
  /^(TOTAL (CERTIFIED|AUTHORIZED|FEDERAL) FUNDS|TOTAL CASH AND ONE-TIME EXPENSES|TOTAL ALL STATE FUNDS|EXPENDITURES FROM RECURRING REVENUES)$/;
const ENACTED_END = /^(TOTAL ALL (STATE AND FEDERAL )?FUNDS|EXPENDITURES FROM ALL FUNDS)$/;

function adoptedSnapshot(ctx: PlaceContext, y: OkYear): BudgetSnapshot {
  const e = y.enacted;
  const page = e.pages[0];
  if (page === undefined) throw new Error(`${e.doc}: no page`);
  const column = `Board of Equalization, ${e.month} packet, ${e.appendix}: ${e.column}`;
  const title = `Authorized Expenditures Summary, FY ${y.fy} (${e.appendix})`;
  const rows = placeColumns(
    readRows(pagesOf(ctx, e), { start: /^\s*CERTIFIED\s*$/, end: ENACTED_END, skip: ENACTED_SKIP }),
    3,
    ENACTED_END,
  );
  const total = rows.at(-1);
  const grf = rows.filter((r) => r.label === "General Revenue Fund");
  if (!total || grf.length !== 1 || !grf[0])
    throw new Error(`${e.doc}: no total or no General Revenue Fund line`);
  const meta: TableMeta = {
    id: "spending-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: "boe-legislative-appropriations",
    precision: 1,
    doc: e.doc,
    page,
    pageLabel: labelOf(e, page),
    title,
  };
  const cite = (row: string): BudgetCite => ({
    doc: e.doc,
    page,
    pageLabel: labelOf(e, page),
    table: title,
    row,
    column,
  });
  const lines = rows
    .slice(0, -1)
    .filter((r) => !ENACTED_SUBTOTAL.test(r.label) && cellOf(r, 1) !== 0)
    .map((r) => lineOf(meta, r.label, cellOf(r, 1), column));
  const byFund: BudgetTable = {
    id: meta.id,
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: meta.basisKey,
    precision: 1,
    title,
    total: { amount: cellOf(total, 1), receipt: cite(total.label) },
    lines,
  };
  // The packet's own subtotals must agree with its lines (a check on the reading, not recorded).
  const subtotals = rows.filter((r) => ENACTED_SUBTOTAL.test(r.label));
  if (subtotals.length < 2) throw new Error(`${e.doc}: expected the packet's subtotals`);
  const totals: BudgetTotal[] = [
    totalOf(byFund, ENACTED_BASIS),
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: "boe-grf-certified",
      basis: GRF_BASIS,
      value: { amount: cellOf(grf[0], 1), receipt: cite(grf[0].label) },
    },
  ];
  const tables = [byFund];
  const notes = [
    `The appropriations the Legislature made for Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy}), by fund, as the Office of Management and Enterprise Services states them in the Board of Equalization's ${e.month} packet, prepared after the session: "${e.column}".`,
    `Vetoes: the packet, prepared after the session, states the expenditures the session authorized ("Authorized Expenditures"), the laws as the Governor acted on them, so a veto that stood is not in them and nothing is subtracted. ${y.vetoes}`,
    "Appropriations by agency are not in the packet; the Legislature's appropriation bills and its summaries by agency are on www.oklegislature.gov, whose robots.txt disallows every path to every agent.",
  ];
  if (y.certified) {
    const c = y.certified;
    const label = `Board of Equalization, ${c.month} packet, Schedule 2: ${c.column}`;
    const revenue = revenueTable(ctx, c, {
      columns: 5,
      column: 1,
      start: /^\s*GENERAL REVENUE\s*$/,
      title: `Budgeted revenue estimate (Itemized Estimates of Revenues, Schedule 2: General Revenue, ${c.column})`,
      label,
      basisKey: "boe-general-revenue-certified",
    });
    tables.push(revenue);
    totals.push(totalOf(revenue, JUNE_REVENUE_BASIS));
    notes.push(
      `Revenue is the General Revenue Fund estimate the Board of Equalization certified for FY ${y.fy} in June ${y.fy - 1}, after the session's revenue laws (${fmt(revenue.total.amount)} dollars), as the ${c.month} packet prints it.`,
    );
  } else {
    notes.push(
      `Revenue is not recorded: the Board's June ${y.fy - 1} certification for FY ${y.fy} will first be printed by a later packet; the ${e.month} packet prints OMES's proposal for it.`,
    );
  }
  return {
    id: `fy${y.fy}-adopted`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: "Legislative appropriations (OMES, Board of Equalization packet after the session)",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes,
  };
}

function restatedSnapshot(
  ctx: PlaceContext,
  y: OkYear,
  enacted: BudgetSnapshot,
): BudgetSnapshot | null {
  const r = y.restated;
  if (!r) return null;
  const bookYear = Number(/fy(\d{4})$/.exec(r.doc)?.[1]);
  const column = execLabel(bookYear, r.column);
  const exec = execTables(ctx, r, 0, column, "exec-appropriations");
  const enactedTotal = enacted.totals[0]?.value.amount ?? NaN;
  return {
    id: `fy${y.fy}-adopted-restated`,
    fiscalYear: y.fy,
    stage: "adopted",
    stageLabel: `Appropriations as restated in the FY ${bookYear} Executive Budget`,
    role: "prior_year_restated",
    columnLabel: column,
    totals: [totalOf(exec.byAgency, EXEC_RESTATED_BASIS)],
    tables: [exec.byAgency, exec.byArea],
    notes: [
      `Adopted ${y.fy}, as restated in the FY ${bookYear} Executive Budget: the year's appropriations by agency in the book's "${r.column}" column. The Legislature's appropriation bills and its own summaries by agency are on www.oklegislature.gov, whose robots.txt disallows every path, so this restatement is the only statement of the year's appropriations by agency read here.`,
      `Includes the year's one-time and supplemental appropriations: the "Other & Supplementals" line (${fmt(exec.other)} dollars) may hold appropriations made after the budget was enacted (in a special session or the next regular session); the book does not date them, so they are not separated.`,
      `The Board of Equalization packet's total for the same year is ${fmt(enactedTotal)} dollars on its own basis (it counts the Statewide Recovery Fund, General Revenue surplus and reserve fund appropriations its own way); the two totals are not compared or added.`,
    ],
  };
}

function docDate(y: OkYear): string {
  const dates: Record<number, string> = {
    2023: "February 7, 2022",
    2024: "February 6, 2023",
    2025: "February 5, 2024",
    2026: "February 3, 2025",
    2027: "February 2, 2026",
  };
  const d = dates[y.fy];
  if (!d) throw new Error(`FY ${y.fy}: no release date`);
  return d;
}

function events(ctx: PlaceContext, y: OkYear): BudgetEvent[] {
  const short = docDate(y).replace(/^February/, "Feb.");
  const out: BudgetEvent[] = [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: isoDate(docDate(y)),
      label: `Governor Stitt's FY ${y.fy} Executive Budget is released`,
      status: "held",
      receipt: {
        doc: y.proposed.doc,
        page: 2,
        pageLabel: "cover",
        table: "Cover",
        row: null,
        column: null,
        quote: `FY ${y.fy} Executive Budget Governor J. Kevin Stitt ${short}`,
      },
    }),
  ];
  const a = y.adoptedEvent;
  if (a)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: a.date,
        label: a.label,
        status: "held",
        receipt: {
          doc: a.doc,
          page: null,
          pageLabel: "press release",
          table: "Press release",
          row: null,
          column: null,
          quote: a.quote,
        },
      }),
    );
  return out;
}

function isoDate(text: string): string {
  const months: Record<string, string> = { February: "02" };
  const m = /^(\w+) (\d{1,2}), (\d{4})$/.exec(text);
  const month = m?.[1] ? months[m[1]] : undefined;
  if (!m || !month || !m[2] || !m[3]) throw new Error(`not a date: ${text}`);
  return `${m[3]}-${month}-${m[2].padStart(2, "0")}`;
}

function cycle(ctx: PlaceContext, y: OkYear): CycleDraft {
  const adopted = adoptedSnapshot(ctx, y);
  const restated = restatedSnapshot(ctx, y, adopted);
  return {
    cycle: `fy${y.fy}`,
    cycleLabel: `Fiscal Year ${y.fy} (July 1, ${y.fy - 1} to June 30, ${y.fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adopted, ...(restated ? [restated] : [])],
    notes: [
      "Stages come from the document: the Governor's Executive Budget is the proposal; the Board of Equalization packet that OMES prepares after the session states the appropriations the Legislature made (adopted); the next Executive Budget's column of the year's appropriations is a labeled restatement. Column headers are recorded as printed, after the document's name.",
      "Oklahoma's Governor presents the Executive Budget on the first Monday in February, with the Board of Equalization's December estimate; the Board certifies the revenue available for appropriation again in February; the Legislature passes the General Appropriations bill and the agency appropriation bills in May; the Board recertifies in June with the session's revenue laws.",
      ...(y.adoptedEvent
        ? []
        : [
            "No date of passage or signing is recorded for this year: the Legislature's bill histories are on www.oklegislature.gov, which robots.txt closes, and no press release of the Governor's for the signing was found on oklahoma.gov.",
          ]),
    ],
  };
}

export const OKLAHOMA: PlaceBudgetSpec = {
  placeId: "40",
  placeName: "Oklahoma",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: [
    {
      doc: "ok-boe-2022-06",
      table: "Authorized Expenditures Summary, FY 2023 (Appendix A-4)",
      method: "pdftotext-raw",
      reason:
        'The ADD\'L REV FUND APPROPRIATIONS row carries the footnote markers 1 and 2 printed as superscripts beside its figures; pdfplumber joins them to the figures ("$128,057,1341 $30,188,5492"), while pdftotext -raw prints them apart ("$30,188,549 2")',
    },
  ],
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is appropriations, legal authority to spend set before the year; Census counts what was spent.",
          "The appropriation bills cover only the State's appropriated funds. Federal grants (the federal share of Medicaid, highway and education aid) and the agencies' own revolving funds are spent outside them; Census counts that spending.",
          "Census state government finances include the public universities' spending from tuition, fees and their own revenue, which the Legislature does not appropriate; it appropriates only the State Regents' share.",
          "One-time appropriations to reserve, capital and endowment funds (the packet's General Revenue surplus and cash lines) are counted when appropriated; Census counts the money when it is spent, which may be in later years, and does not count transfers between the State's funds.",
          "Census general expenditure leaves out insurance trust spending (employee retirement systems, unemployment compensation); the budget appropriates contributions to some of them (the Teachers' Retirement System dedicated revenue).",
        ],
      },
    ],
    unavailable: null,
  },
};
