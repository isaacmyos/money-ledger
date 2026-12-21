// The City of Columbus, Ohio (3918000). The fiscal year is the calendar year. By the City Charter
// the Mayor presents the proposed operating budget to City Council on or before November 15; the
// Council holds hearings in November and December and adopts the budget, as amended, between
// January and March, once the City Auditor certifies the year-end balance. The Department of
// Finance and Management publishes the proposals and, for some years, an "Adopted Budget"
// summary (./documents.ts).
//
// What each document gives (./books.ts reads the tables):
// - The Mayor's Proposed Operating Budget (proposed, column "<yyyy> Proposed"): General Fund
//   appropriations by department ("GENERAL FUND EXPENDITURE AND BUDGET SUMMARY"); all operating
//   funds by fund ("EXPENDITURE AND BUDGET SUMMARY ALL FUNDS", the General Fund and the special
//   revenue, internal service and enterprise funds, with the grand total); General Fund full-time
//   positions by department ("GENERAL FUND PERSONNEL SUMMARY -- FULL-TIME") and the all-funds
//   total of "ALL FUNDS PERSONNEL SUMMARY (FTE'S)"; and budgeted revenue estimates, labeled
//   "Budgeted revenue estimate (...)": the operating funds' revenue by fund ("REVENUE SUMMARY ALL
//   FUNDS", budget year headed "<yyyy> Projected") and, from 2022, the City Auditor's Statement of
//   Available Resources, General Fund revenue by source (no column header from 2025; "Original
//   Estimate" in 2022 and 2023; the 2021 statement is an image). "Projected" and "Original
//   Estimate" are read through ./aliases.ts, approved by the budgets lead (2026-12-14) under the
//   standing revenue ruling, with the stage from the edition: each column is recorded as "City of
//   Columbus Proposed <yyyy> Budget: <table>: <header>", the edition as the title page prints it.
// - The Adopted Budget summary (adopted, 2024 and 2025 only): the same General Fund and all-funds
//   tables by object of expense, each column printed twice, as proposed and as amended by Council;
//   only the amended columns ("Amended Totals", "AMENDED TOTAL", "<yyyy> Amended") are read. The
//   summary defines them on its page 2: the "<yyyy> amended general fund budget of $... was adopted
//   by City Council on <date> (ordinance ...)", the amendments listed being Council's at adoption
//   (and the "Other Funds" ordinance "amended upward" at the same time), not amendments during the
//   year. The place file requires that page's figure to equal the table's amended General Fund
//   total. Those headers contain "Amended", which the shared stage words refuse, so they are read
//   through ./aliases.ts (approved by the budgets lead, 2026-12-14, on that page's definition): the
//   stage comes from the edition, the summary's cover title "City of Columbus <yyyy> Adopted
//   Budget". The summaries print no revenue table.
//
// Never read: the "<yyyy> Budget(ed)" and "<yyyy> Projected" spending columns of a later proposal
// (the header does not say whether it is the adopted or a later amended budget), the prior year's
// revenue columns, and the proposed "TOTAL" columns of the Adopted Budget summaries.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { quotedEvent } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  folioOf,
  groupedTable,
  lastColumnEdge,
  listTable,
  splitLine,
  tableRows,
  type ColumnPick,
  type Misprint,
} from "./books.ts";
import { ADOPTED, BOOKS, adoptedFor, bookFor } from "./documents.ts";
import { capture, itemAt, recordEntry } from "../../../shared/must.ts";

/** Renames that need judgment, keyed by the tidied name. */
const ALIASES: Readonly<Record<string, string>> = {
  // The 2027 proposal's General Fund summary misprints the department's name.
  "Human Resounrces": "Human Resources",
  // The Adopted Budget summaries name these funds and the General Fund's technology billing line
  // as follows; the proposals of the same years name them as on the right, with the same proposed
  // figures (2025: Citywide Technology $32,067,672 in both).
  "Municipal Court Computer Fund": "Municipal Court Computer",
  "Print and Mailroom Services Fund": "Print and Mail Services Fund",
  "Cannabis Host Community Special Revenue Fund": "Cannabis Host Community",
  "Finance Technology (pays gf agency bills)": "Citywide Technology",
};

const BASIS = {
  allFunds: {
    key: "columbus-operating-funds",
    text: "The operating funds the budget appropriates, as the All Funds Summary prints them: the General Fund, special revenue funds (street construction, development services, health, recreation and parks and others), internal service funds (technology, fleet, print and mail, construction inspection, employee benefits) and enterprise funds (water, sewer, storm water, electricity, mobility). Grant funds and the capital improvements budget (appropriated separately) are not included. Transfers between funds (the General Fund's subsidies to the Health and Recreation and Parks special revenue funds) and internal service charges count in both the paying and the receiving fund",
  },
  general: {
    key: "columbus-general-fund",
    text: "The General Fund (General Operating Fund) appropriation, including its transfers out: the subsidies to the Health and Recreation and Parks special revenue funds appear under those departments, and the Finance City-wide account holds transfers to other funds and reserves",
  },
  positionsGeneral: {
    key: "columbus-full-time-positions",
    text: "Budgeted full-time positions paid by the General Fund (the General Fund Personnel Summary counts full-time positions only; part-time positions are not counted)",
  },
  positionsAll: {
    key: "columbus-full-time-positions",
    text: "Budgeted positions in every operating fund, as the All Funds Personnel Summary (FTE's) totals them; its General Fund line equals the General Fund Personnel Summary's full-time count",
  },
  revenueAll: {
    key: "columbus-operating-funds-revenue",
    text: "Budgeted revenue estimate of the operating funds, as the All Funds Summary's revenue summary prints it: the General Fund's revenue (the City Auditor's estimate) and the special revenue, internal service and enterprise funds' revenue. Encumbrance cancellations and carried-over balances are not included, and the starred special revenue funds leave out their General Fund transfers. An estimate, not actual collections",
  },
  revenueGeneral: {
    key: "columbus-general-fund-revenue",
    text: "Budgeted revenue estimate of the General Operating Fund: the City Auditor's official estimate of revenue, by source, on which the Charter requires the Mayor's proposal to be based. Revenue only: transfers in, encumbrance cancellations and the carried-over fund balance are not included. An estimate, not actual collections",
  },
} as const;

const est = (printed: string) => `Budgeted revenue estimate (${printed})`;

interface ProposedPages {
  /** GENERAL FUND EXPENDITURE AND BUDGET SUMMARY */
  gfSpending: number;
  /** GENERAL FUND PERSONNEL SUMMARY -- FULL-TIME */
  gfPositions: number;
  /** The City Auditor's statement, where it is read. */
  auditor: number | null;
  /** REVENUE SUMMARY ALL FUNDS */
  revenue: number;
  /** EXPENDITURE AND BUDGET SUMMARY ALL FUNDS and its continuation. */
  allFunds: [number, number];
  /** The continuation page of ALL FUNDS PERSONNEL SUMMARY (FTE'S), with the grand total. */
  allPositions: number;
}

const PROPOSED: Record<number, ProposedPages> = {
  2027: {
    gfSpending: 25,
    gfPositions: 26,
    auditor: 28,
    revenue: 38,
    allFunds: [41, 42],
    allPositions: 44,
  },
  2026: {
    gfSpending: 26,
    gfPositions: 27,
    auditor: 29,
    revenue: 42,
    allFunds: [45, 46],
    allPositions: 48,
  },
  2025: {
    gfSpending: 24,
    gfPositions: 25,
    auditor: 27,
    revenue: 40,
    allFunds: [43, 44],
    allPositions: 46,
  },
  2023: {
    gfSpending: 26,
    gfPositions: 27,
    auditor: 29,
    revenue: 40,
    allFunds: [43, 44],
    allPositions: 46,
  },
  2022: {
    gfSpending: 24,
    gfPositions: 25,
    auditor: 27,
    revenue: 40,
    allFunds: [43, 44],
    allPositions: 46,
  },
  2021: {
    gfSpending: 26,
    gfPositions: 27,
    auditor: null,
    revenue: 36,
    allFunds: [39, 40],
    allPositions: 42,
  },
};

const REVENUE_NOTES: Record<number, string> = {
  2021: "General Fund revenue by source is not recorded: the 2021 book prints the City Auditor's Statement of Available Resources as an image with no text layer. The General Fund's budgeted revenue is the General Fund line of the all-funds revenue summary.",
};

/** Departments whose division rows the proposal's own personnel summary adds up wrongly. */
const POSITION_MISPRINTS: Record<number, Record<string, Misprint>> = {
  2026: { Development: { divisionSum: 100, totalRow: 98, use: "total", stage: "proposed" } },
  2022: { Development: { divisionSum: 90, totalRow: 89, use: "total", stage: "proposed" } },
  2023: {
    "Building and Zoning Services": {
      divisionSum: 68,
      totalRow: 69,
      use: "divisions",
      stage: "proposed",
    },
  },
};

/**
 * Years whose General Fund positions are recorded as the table's total only: pdfplumber reads the
 * page's two-digit figures with a space between the digits ("4 4" for 44), so the second reading
 * cannot confirm the department lines. The table is still read, and its lines still add up to the
 * printed total, before only the total is kept.
 */
const POSITIONS_TOTAL_ONLY: Record<number, string> = {
  2022: "General Fund positions are recorded as the total only (5,561, the Total General Fund row): pdfplumber reads the personnel summary's two-digit figures with a space between the digits (\"4 4\" for City Council's 44), so the second reading cannot confirm the department lines. The reader still requires those lines to add up to the printed total.",
};

const pageLabelOf = (ctx: PlaceContext, doc: string, page: number): string => {
  const folio = folioOf(ctx.pageText(doc, page));
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
};

function labels(ctx: PlaceContext, doc: string, pages: number[]): Record<number, string> {
  return Object.fromEntries(pages.map((p) => [p, pageLabelOf(ctx, doc, p)]));
}

/** The proposal's edition as its title page prints it ("CITY OF COLUMBUS PROPOSED 2027 BUDGET"). */
function editionOf(ctx: PlaceContext, doc: string, year: number): string {
  if (!new RegExp(`CITY OF COLUMBUS\\s+PROPOSED ${year} BUDGET`).test(ctx.pageText(doc, 5)))
    throw new Error(
      `${doc}: the title page does not read "CITY OF COLUMBUS PROPOSED ${year} BUDGET"`,
    );
  return `City of Columbus Proposed ${year} Budget`;
}

/** The page's column header names the budget year last ("... 2026 2027"). */
function requireYearHeader(ctx: PlaceContext, doc: string, page: number, year: number): void {
  if (!new RegExp(`\\b${year}\\s*$`, "m").test(ctx.pageText(doc, page)))
    throw new Error(`${doc} p${page}: no column header ending in ${year}`);
}

function meta(
  base: Omit<TableMeta, "aliases" | "pageLabel"> & { pageLabel?: string },
  ctx: PlaceContext,
): TableMeta {
  return {
    ...base,
    pageLabel: base.pageLabel ?? pageLabelOf(ctx, base.doc, base.page as number),
    aliases: ALIASES,
  };
}

const total = (t: BudgetTable, basis: string): BudgetTotal => ({
  measure: t.measure,
  scope: t.scope,
  basisKey: t.basisKey,
  basis,
  value: t.total,
});

/** A single printed figure: the one line of the page matching `row`, its `index`-th figure. */
function rowFigure(
  ctx: PlaceContext,
  at: {
    doc: string;
    page: number;
    table: string;
    row: RegExp;
    columns: number;
    index: number;
    column: string;
  },
): { amount: number; label: string } {
  const found = ctx
    .pageText(at.doc, at.page)
    .split("\n")
    .map((l) => splitLine(l))
    .filter((s) => at.row.test(s.label));
  const only = found[0];
  if (found.length !== 1 || !only)
    throw new Error(`${at.doc} p${at.page}: ${found.length} rows match ${at.row}`);
  if (only.figures.length !== at.columns)
    throw new Error(`${at.doc} p${at.page}: "${only.label}" has ${only.figures.length} figures`);
  const amount = figureValue(itemAt(only.figures, at.index));
  if (amount === null) throw new Error(`${at.doc} p${at.page}: "${only.label}" prints a dash`);
  return { amount, label: only.label };
}

function positionsTotal(
  ctx: PlaceContext,
  doc: string,
  page: number,
  columns: number,
  column: string,
): BudgetTotal {
  const table = "ALL FUNDS PERSONNEL SUMMARY (FTE'S) (CONT.)";
  const { amount, label } = rowFigure(ctx, {
    doc,
    page,
    table,
    row: /^Grand Total All Funds$/,
    columns,
    index: columns - 1,
    column,
  });
  return {
    measure: "positions",
    scope: "all_funds",
    basisKey: BASIS.positionsAll.key,
    basis: BASIS.positionsAll.text,
    value: {
      amount,
      receipt: { doc, page, pageLabel: pageLabelOf(ctx, doc, page), table, row: label, column },
    },
  };
}

function proposedSnapshot(ctx: PlaceContext, year: number): BudgetSnapshot {
  const p = PROPOSED[year];
  if (!p) throw new Error(`No pages for the ${year} proposal`);
  const gfDoc = bookFor(year, "general-fund").id;
  const afDoc = bookFor(year, "all-funds").id;
  const column = `${year} Proposed`;
  for (const [doc, page] of [
    [gfDoc, p.gfSpending],
    [gfDoc, p.gfPositions],
    [afDoc, p.allFunds[0]],
    [afDoc, p.allFunds[1]],
    [afDoc, p.allPositions],
  ] as const)
    requireYearHeader(ctx, doc, page, year);

  const notes: string[] = [];
  const gf = groupedTable(ctx, {
    meta: meta(
      {
        id: "general-fund-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.general.key,
        precision: 1,
        doc: gfDoc,
        page: p.gfSpending,
        title: "GENERAL FUND EXPENDITURE AND BUDGET SUMMARY",
      },
      ctx,
    ),
    pageLabels: labels(ctx, gfDoc, [p.gfSpending]),
    pages: [p.gfSpending],
    start: /^\s*Actual\s+Actual\s+Budget(ed)?\s+Projected\s+Proposed\s*$/,
    end: /^Total General Operating Fund$/,
    column: { kind: "index", columns: 5, index: 4 },
    columnLabel: column,
    totalRow: /^Total$/,
  });
  const all = groupedTable(ctx, {
    meta: meta(
      {
        id: "all-funds-by-fund",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.allFunds.key,
        precision: 1,
        doc: afDoc,
        page: p.allFunds[0],
        title: "EXPENDITURE AND BUDGET SUMMARY ALL FUNDS",
      },
      ctx,
    ),
    pageLabels: labels(ctx, afDoc, p.allFunds),
    pages: p.allFunds,
    start: /^\s*Actual\s+Actual\s+Projected\s+Proposed\s*$/,
    end: /^Grand Total All Funds$/,
    column: { kind: "index", columns: 4, index: 3 },
    columnLabel: column,
    totalRow: /^Total\b/,
    categoryHeading: /^[A-Z ]+ FUNDS$/,
  });
  const gfLine = all.lines.find((l) => l.original === "GENERAL FUND");
  if (gfLine?.amount !== gf.total.amount)
    throw new Error(`${year}: the all-funds GENERAL FUND line is not the General Fund total`);
  const positions = groupedTable(ctx, {
    meta: meta(
      {
        id: "general-fund-positions-by-department",
        measure: "positions",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.positionsGeneral.key,
        precision: 0.01,
        doc: gfDoc,
        page: p.gfPositions,
        title: "GENERAL FUND PERSONNEL SUMMARY -- FULL-TIME",
      },
      ctx,
    ),
    pageLabels: labels(ctx, gfDoc, [p.gfPositions]),
    pages: [p.gfPositions],
    start: /^\s*Actual\s+Actual\s+Budget(ed)?\s+Proposed\s*$/,
    end: /^Total General Fund$/,
    column: { kind: "index", columns: 4, index: 3 },
    columnLabel: column,
    totalRow: /^Total$/,
    misprints: POSITION_MISPRINTS[year],
    notes,
  });
  const positionsByDepartment = !POSITIONS_TOTAL_ONLY[year];
  const tables: BudgetTable[] = positionsByDepartment ? [all, gf, positions] : [all, gf];
  if (!positionsByDepartment) {
    const sum = positions.lines.reduce((a, l) => a + l.amount, 0);
    if (sum !== positions.total.amount)
      throw new Error(
        `${year}: General Fund positions add up to ${sum}, not ${positions.total.amount}`,
      );
    notes.push(recordEntry(POSITIONS_TOTAL_ONLY, year));
  }
  const totals: BudgetTotal[] = [
    total(all, BASIS.allFunds.text),
    total(gf, BASIS.general.text),
    total(positions, BASIS.positionsGeneral.text),
    positionsTotal(ctx, afDoc, p.allPositions, 4, column),
  ];
  const edition = editionOf(ctx, gfDoc, year);
  if (afDoc !== gfDoc) editionOf(ctx, afDoc, year);
  const revenueAll = groupedTable(ctx, {
    meta: meta(
      {
        id: "all-funds-revenue-by-fund",
        measure: "revenue",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.revenueAll.key,
        precision: 1,
        doc: afDoc,
        page: p.revenue,
        title: est("REVENUE SUMMARY ALL FUNDS"),
      },
      ctx,
    ),
    pageLabels: labels(ctx, afDoc, [p.revenue]),
    pages: [p.revenue],
    start: /^\s*Actual\s+Actual\s+Projected\s+Projected\s*$/,
    end: /^Grand Total All Funds$/,
    column: { kind: "index", columns: 4, index: 3 },
    columnLabel: `${edition}: REVENUE SUMMARY ALL FUNDS: ${year} Projected`,
    totalRow: /^Total\b/,
    categoryHeading: /^[A-Z ]+ FUNDS$/,
  });
  requireYearHeader(ctx, afDoc, p.revenue, year);
  tables.push(revenueAll);
  totals.push(total(revenueAll, BASIS.revenueAll.text));
  notes.push(
    `Revenue is recorded as budgeted revenue estimates under the standing revenue ruling. All funds: the All Funds Summary's REVENUE SUMMARY ALL FUNDS, budget-year column "${year} Projected" (the revenue the proposal budgets; the stage comes from the edition, recorded with the column), which leaves out encumbrance cancellations and, for the starred funds, General Fund transfers.`,
  );
  if (p.auditor !== null) {
    const page = ctx.pageText(gfDoc, p.auditor);
    if (!new RegExp(`Statement of Available\\s+Resources for Fiscal Year ${year}`).test(page))
      throw new Error(`${year}: the Auditor's statement is not on page ${p.auditor}`);
    // 2022 and 2023 title the statement "Statement of Estimated Available Resources" and head its
    // one column "Original Estimate"; later statements print no title line or column header.
    const headed = page.includes("Original Estimate");
    if (headed && !page.includes("Statement of Estimated Available Resources"))
      throw new Error(`${year}: the Auditor's statement heads a column but has no title line`);
    const title = headed
      ? "Statement of Estimated Available Resources: ESTIMATED GENERAL OPERATING FUND REVENUE"
      : `City Auditor's Statement of Available Resources for Fiscal Year ${year}: ESTIMATED GENERAL OPERATING FUND REVENUE`;
    const revenue = listTable(ctx, {
      meta: meta(
        {
          id: "general-fund-revenue-by-source",
          measure: "revenue",
          scope: "general_fund",
          dimension: "source",
          basisKey: BASIS.revenueGeneral.key,
          precision: 1,
          doc: gfDoc,
          page: p.auditor,
          title: est(title),
        },
        ctx,
      ),
      pageLabel: pageLabelOf(ctx, gfDoc, p.auditor),
      start: /^\s*ESTIMATED GENERAL OPERATING FUND REVENUE:\s*$/,
      end: /^TOTAL ESTIMATED RESOURCES FROM REVENUE$/,
      column: headed
        ? `${edition}: Statement of Estimated Available Resources: Original Estimate`
        : null,
    });
    const gfRevenueLine = revenueAll.lines.find((l) => l.original === "GENERAL FUND");
    if (gfRevenueLine?.amount !== revenue.total.amount)
      throw new Error(
        `${year}: the revenue summary's GENERAL FUND line is not the Auditor's total`,
      );
    tables.push(revenue);
    totals.push(total(revenue, BASIS.revenueGeneral.text));
    notes.push(
      `General Fund: the City Auditor's official estimate of General Operating Fund revenue (the Statement of Available Resources the Charter requires with the Mayor's estimate), ${headed ? 'its one column headed "Original Estimate"' : "printed with no column header"}; the stage comes from the book, and its total equals the revenue summary's GENERAL FUND line. Transfers in, encumbrance cancellations and the carried-over balance, which the statement adds to reach total available resources, are not revenue and are left out.`,
    );
  } else notes.push(recordEntry(REVENUE_NOTES, year));
  notes.push(
    "Positions are budgeted full-time positions: the General Fund Personnel Summary counts full-time positions only, and the all-funds figure is the All Funds Personnel Summary's grand total.",
  );
  return {
    id: `fy${year}-proposed`,
    fiscalYear: year,
    stage: "proposed",
    stageLabel: "Mayor's Proposed Operating Budget",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes,
  };
}

interface AdoptedPages {
  allFunds: [number, number];
  generalFund: number;
  positions: number;
  narrative: number;
}

const ADOPTED_PAGES: Record<number, AdoptedPages> = {
  2025: { allFunds: [3, 4], generalFund: 6, positions: 7, narrative: 2 },
  2024: { allFunds: [3, 4], generalFund: 6, positions: 7, narrative: 2 },
};

const lastPick = (
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  start: RegExp,
  end: RegExp,
  columns: number,
): ColumnPick => ({
  kind: "last",
  rightEdge: lastColumnEdge(tableRows(ctx, doc, pages, start, end), columns),
});

function adoptedSnapshot(ctx: PlaceContext, year: number): BudgetSnapshot {
  const doc = adoptedFor(year);
  const pg = ADOPTED_PAGES[year];
  if (!pg) throw new Error(`No pages for the ${year} adopted summary`);
  const edition = doc.title; // "City of Columbus 2025 Adopted Budget", the cover's words
  if (!ctx.pageText(doc.id, 1).includes(edition))
    throw new Error(`${doc.id}: the cover does not read "${edition}"`);
  const col = (header: string) => `${edition}: ${header}`;
  const afStart = /^\s*PERSONNEL\s+PERSONNEL\s+MATERIALS\s+MATERIALS\b/;
  const afEnd = /^Grand Total All Funds$/;
  const all = groupedTable(ctx, {
    meta: meta(
      {
        id: "all-funds-by-fund",
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS.allFunds.key,
        precision: 1,
        doc: doc.id,
        page: pg.allFunds[0],
        title:
          year === 2025
            ? "AMENDED 2025 PROPOSED APPROPRIATIONS - ALL FUNDS SUMMARY BY OBJECT OF EXPENSE"
            : `${year} PROPOSED APPROPRIATIONS - ALL FUNDS SUMMARY BY OBJECT OF EXPENSE`,
      },
      ctx,
    ),
    pageLabels: Object.fromEntries(pg.allFunds.map((p) => [p, `page ${p}`])),
    pages: pg.allFunds,
    start: afStart,
    end: afEnd,
    column: lastPick(ctx, doc.id, pg.allFunds, afStart, afEnd, 16),
    columnLabel: col("AMENDED TOTAL"),
    totalRow: /^Total\b/,
    categoryHeading: /^[A-Z ]+ FUNDS$/,
  });
  const gfStart = /^\s*Department\/Division\s+Personnel\b/;
  // The total row's label wraps: "Total General" / "Operating Fund" (2025), "Total General
  // Operating" / "Fund" (2024); the reader joins the halves before matching the end row.
  const gfEnd = /^(Total General Operating Fund|Operating Fund|Fund)$/;
  const gfPages = [pg.generalFund];
  const gf = groupedTable(ctx, {
    meta: meta(
      {
        id: "general-fund-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.general.key,
        precision: 1,
        doc: doc.id,
        page: pg.generalFund,
        pageLabel: `page ${pg.generalFund}`,
        title:
          year === 2025
            ? "AMENDED GENERAL FUND 2025 PROPOSED BUDGET SUMMARY BY AREA OF EXPENSE"
            : `GENERAL FUND ${year} AMENDED BUDGET SUMMARY BY AREA OF EXPENSE`,
      },
      ctx,
    ),
    pageLabels: { [pg.generalFund]: `page ${pg.generalFund}` },
    pages: gfPages,
    start: gfStart,
    end: gfEnd,
    column: lastPick(ctx, doc.id, gfPages, gfStart, gfEnd, 14),
    columnLabel: col("Amended Totals"),
    totalRow: /^Total$/,
    labelPrefix: /^Total General( Operating)?$/,
    labelSuffix: /^[a-z]/,
  });
  const gfLine = all.lines.find((l) => l.original === "GENERAL FUND");
  if (gfLine?.amount !== gf.total.amount)
    throw new Error(
      `${year} adopted: the all-funds GENERAL FUND line is not the General Fund total`,
    );
  // The narrative names the adopted General Fund budget; it must be the amended column's total.
  const narrative = ctx.pageText(doc.id, pg.narrative).replace(/\s+/g, " ");
  const printed = `amended general fund budget of $${gf.total.amount.toLocaleString("en-US")} was adopted by City Council`;
  if (!narrative.includes(printed))
    throw new Error(`${year} adopted: the narrative does not say "${printed}"`);
  const definition = ADOPTIONS[year]?.definition ?? "";
  if (!narrative.includes(definition))
    throw new Error(`${year} adopted: page ${pg.narrative} does not say "${definition}"`);
  const positions = groupedTable(ctx, {
    meta: meta(
      {
        id: "general-fund-positions-by-department",
        measure: "positions",
        scope: "general_fund",
        dimension: "department",
        basisKey: BASIS.positionsGeneral.key,
        precision: 0.01,
        doc: doc.id,
        page: pg.positions,
        pageLabel: `page ${pg.positions}`,
        title: "GENERAL FUND PERSONNEL SUMMARY -- FULL-TIME",
      },
      ctx,
    ),
    pageLabels: { [pg.positions]: `page ${pg.positions}` },
    pages: [pg.positions],
    start: /^\s*Actual\s+Actual\s+Budget(ed)?\s+Proposed\s+Amended\s*$/,
    end: /^Total General Fund$/,
    column: { kind: "index", columns: 5, index: 4 },
    columnLabel: col(`${year} Amended`),
    totalRow: /^Total$/,
  });
  const allPositions = rowFigure(ctx, {
    doc: doc.id,
    page: 5,
    table: "ALL FUNDS PERSONNEL SUMMARY (FTE'S) (CONT.)",
    row: /^Grand Total All Funds$/,
    columns: 5,
    index: 4,
    column: col(`${year} Amended`),
  });
  return {
    id: `fy${year}-adopted`,
    fiscalYear: year,
    stage: "adopted",
    stageLabel: "Adopted Budget (the Mayor's proposal as amended and adopted by City Council)",
    role: "budget_year",
    columnLabel: col("AMENDED TOTAL"),
    totals: [
      total(all, BASIS.allFunds.text),
      total(gf, BASIS.general.text),
      total(positions, BASIS.positionsGeneral.text),
      {
        measure: "positions",
        scope: "all_funds",
        basisKey: BASIS.positionsAll.key,
        basis: BASIS.positionsAll.text,
        value: {
          amount: allPositions.amount,
          receipt: {
            doc: doc.id,
            page: 5,
            pageLabel: "page 5",
            table: "ALL FUNDS PERSONNEL SUMMARY (FTE'S) (CONT.)",
            row: allPositions.label,
            column: col(`${year} Amended`),
          },
        },
      },
    ],
    tables: [all, gf, positions],
    notes: [
      `Read from the Department of Finance and Management's "${edition}" summary, which prints each appropriation twice, as proposed and as amended by City Council; only the amended columns are read. The summary defines the amended budget on its page 2: "${ADOPTIONS[year]?.definition ?? ""}", the amendments it lists being Council's at adoption. The place file requires that page's figure to equal the table's amended General Fund total.`,
      'The column headers say "Amended", which the shared stage words read as a later amendment; here, as page 2 says, it is the budget Council adopted, and the stage comes from the edition ("Adopted Budget") through the place\'s alias, approved by the budgets lead (2026-12-14) on that page\'s definition.',
      "No revenue is recorded: the summary prints no revenue table (its narrative gives only the City Auditor's estimate of available resources).",
    ],
  };
}

/** The proposal's title page: "Presented to Columbus City Council <date>". */
function proposedEvent(ctx: PlaceContext, year: number): BudgetEvent {
  const doc = bookFor(year, "general-fund").id;
  const page = 5;
  const m =
    /Presented to Columbus City Council\s+((January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2}), (\d{4}))/.exec(
      ctx.pageText(doc, page),
    );
  if (!m) throw new Error(`${doc}: no presentation date on page ${page}`);
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const date = `${m[4]}-${String(months.indexOf(capture(m, 2)) + 1).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
  return quotedEvent(ctx, {
    kind: "proposed_filed",
    date,
    label: `Mayor presents the ${year} proposed operating budget to City Council`,
    status: "held",
    receipt: {
      doc,
      page,
      pageLabel: "title page",
      table: `CITY OF COLUMBUS PROPOSED ${year} BUDGET (title page)`,
      row: null,
      column: null,
      quote: `Presented to Columbus City Council ${m[1]}`,
    },
  });
}

const ADOPTIONS: Record<
  number,
  { definition: string; date: string; quote: string; ordinance: string }
> = {
  2025: {
    definition:
      "the 2025 amended general fund budget of $1,226,353,408 was adopted by City Council on February 10, 2025 (Ordinance 3035-2024)",
    date: "2025-02-10",
    quote: "was adopted by City Council on February 10, 2025 (Ordinance 3035-2024)",
    ordinance: "Ordinance 3035-2024",
  },
  2024: {
    definition:
      "the 2024 amended general fund budget of $1,211,579,657 was adopted by City Council on March 4, 2024 (ordinance 3011-2023)",
    date: "2024-03-04",
    quote: "was adopted by City Council on March 4, 2024 (ordinance 3011-2023)",
    ordinance: "Ordinance 3011-2023",
  },
};

function adoptedEvent(ctx: PlaceContext, year: number): BudgetEvent {
  const a = ADOPTIONS[year];
  if (!a) throw new Error(`No adoption date for ${year}`);
  const doc = adoptedFor(year);
  return quotedEvent(ctx, {
    kind: "adopted",
    date: a.date,
    label: `City Council adopts the ${year} General Fund budget as amended (${a.ordinance})`,
    status: "held",
    receipt: {
      doc: doc.id,
      page: ADOPTED_PAGES[year]?.narrative ?? 2,
      pageLabel: "page 2",
      table: `${doc.title} (narrative)`,
      row: null,
      column: null,
      quote: a.quote,
    },
  });
}

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022, 2021] as const;

const CYCLE_NOTES: Record<number, string[]> = {
  2027: ["Proposal only: City Council adopts the 2027 budget in early 2027."],
  2026: [
    "Proposal only: no 2026 Adopted Budget summary is posted on columbus.gov (the Finance and Management Document Library links 2025's only; the same file name for 2026 answered 404), and Council's appropriation ordinances are on columbus.legistar.com, which answers this workspace with an Akamai 403. The 2027 proposal's \"2026 Budget\" column is not used: its header does not say whether it is the adopted or a later amended budget.",
  ],
  2024: [
    "Adopted only: the Mayor's 2024 proposal is not read. Its complete-book link (v/7/finance/archive/budget-proposals/fy2024-city-of-columbus-proposed-operating-budget.pdf) and the 2024 Operating Budget page's General Fund and All Funds section files (2024-budget-pdfs/006-2024.pdf and 007-2024.pdf) answered 404 on 2026-12-14. The Adopted Budget summary's proposed (\"TOTAL\") columns are not used as the proposal.",
  ],
  2023: [
    "Proposal only: no 2023 Adopted Budget summary is posted on columbus.gov, and the 2024 proposal (which would restate it) is not available (see the 2024 cycle). Council's ordinances are on columbus.legistar.com (Akamai 403).",
  ],
  2022: [
    "Proposal only: no 2022 Adopted Budget summary is posted on columbus.gov; the 2023 proposal's \"2022 Budgeted\" column is not used (its header does not say adopted). Council's ordinances are on columbus.legistar.com (Akamai 403).",
  ],
  2021: [
    "Proposal only: no 2021 Adopted Budget summary is posted on columbus.gov; the 2022 proposal's \"2021 Budgeted\" column is not used (its header does not say adopted). Council's ordinances are on columbus.legistar.com (Akamai 403).",
  ],
};

function cycleFor(ctx: PlaceContext, year: number): CycleDraft {
  const stages: BudgetStage[] = [];
  if (PROPOSED[year]) stages.push("proposed");
  if (ADOPTED.some((a) => a.fiscalYear === year)) stages.push("adopted");
  const events: BudgetEvent[] = [];
  const snapshots: BudgetSnapshot[] = [];
  if (stages.includes("proposed")) {
    events.push(proposedEvent(ctx, year));
    snapshots.push(proposedSnapshot(ctx, year));
  }
  if (stages.includes("adopted")) {
    events.push(adoptedEvent(ctx, year));
    snapshots.push(adoptedSnapshot(ctx, year));
  }
  return {
    cycle: `fy${year}`,
    cycleLabel: `Fiscal year ${year} (January 1 to December 31, ${year})`,
    cadence: "annual",
    events,
    snapshots,
    notes: CYCLE_NOTES[year] ?? [],
  };
}

export const COLUMBUS: PlaceBudgetSpec = {
  placeId: "3918000",
  placeName: "Columbus",
  fiscalYearStartMonth: 1,
  documents: [...BOOKS, ...ADOPTED],
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycleFor(ctx, y)),
  census: {
    comparisons: [],
    unavailable:
      'Census\'s latest year for Columbus is 2023, and no adopted 2023 budget can be read: the Department of Finance and Management posts Adopted Budget summaries for 2024 and 2025 only (other years\' file names answer 404), no document read prints 2023 under a column header that says adopted (the 2024 proposal answers 404, and the proposals head the prior year "Budget" or "Budgeted"), and City Council\'s appropriation ordinances are on columbus.legistar.com, which answers this workspace with an Akamai 403 (a bot block).',
  },
};
