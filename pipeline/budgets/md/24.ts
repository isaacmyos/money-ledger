// Maryland (state government). Fiscal year July 1 to June 30, named for the year it ends: FY 2027 is
// July 1, 2026 to June 30, 2027. Each January the Governor submits the budget (the "allowance") and
// the Budget Bill; the General Assembly may cut the Governor's appropriations but not add to them,
// passes the bill in late March or early April, and the Budget Bill becomes law on its passage
// without the Governor's signature (Maryland Constitution, Article III, Section 52). The budget is
// annual.
//
// Proposed: the Department of Budget and Management's (DBM) "Maryland Budget Highlights" for the
// year, which DBM lists under "Proposed (FY <yyyy>) Budget Documents": Appendix I's "All Budgeted
// Funds as Proposed" and "General Funds as Proposed" by agency (thousands of dollars) and Appendix
// II's Position Summary (authorized positions by agency).
// Adopted: DBM's "Fiscal Digest of the State of Maryland" for the year, which DBM lists as the
// "Fiscal Digest (Approved Operating Budget)" and whose cover letter calls it "a summary of the FY
// <yyyy> operating and capital budgets, as approved by the General Assembly": the Summary of
// Operating Budget Appropriations (Exhibit C; Exhibit B in FY 2027) read by agency (./readers.ts),
// its "Grand Total for Exhibit C" (all budgeted funds, higher education included), the Summary of
// Authorized Positions' grand total and the General Fund Budget Summary's revenue estimate.
// Dates: the Highlights' cover letter (the Governor's submission) and the Budget Bill's history on
// mgaleg.maryland.gov (introduction, the two committees' reports, the two chambers' third-reading
// votes, final passage).
//
// Not used: the open data portal's operating budget (opendata.maryland.gov, yu65-jmmv and its
// variants). Its "type" column names one stage per year, which the rows do not bear out: the FY 2027
// rows, typed "Budget - Governors Allowance", add up by fund to the FY 2027 Fiscal Digest's enacted
// appropriation to the dollar (general $27,946,724,016, special $16,164,712,398, federal
// $21,073,067,710 with CARES and ARPA, total $65,184,504,124), not to the Governor's allowance of
// January 2026. The dataset holds one version per year and no edition, so its stage cannot be
// decided from the document, and it is not read.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { printedFigure, quotedEvent, toPrecision, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  columnTable,
  DIGEST_COLUMNS,
  figure,
  pageLabel,
  readDigestSummary,
  type DigestRow,
} from "./readers.ts";
import { entryOf, itemAt } from "../../../shared/must.ts";

const DBM = "Maryland Department of Budget and Management";
const MGA = "Maryland General Assembly";
const TERMS = "Public record published by the State of Maryland; reused with attribution";
const DBM_DOCS = "https://dbm.maryland.gov/budget";

/** One budget bill on mgaleg.maryland.gov and the quotes its history prints for each step. */
interface Bill {
  /** "SB0282" */
  number: string;
  /** "2026RS" */
  session: string;
  /** "Chapter 4, Acts of 2026", as the Fiscal Digest names the enacted bill. */
  chapter: string;
  first: "House" | "Senate";
  /** [date, quote] for each step, the quote as the bill page's history prints it. */
  filed: [string, string];
  firstReport: [string, string];
  firstPassed: [string, string];
  secondReport: [string, string];
  secondPassed: [string, string];
  enrolled: [string, string];
}

interface Year {
  fy: number;
  highlights: {
    url: string;
    /** The cover letter: its page and a quote holding its date. */
    letter: { page: number; date: string; quote: string };
    allFunds: number[];
    generalFunds: number[];
    positions: number[];
    /** The Position Summary prints FTE to the hundredth (FY 2022) or whole (later books). */
    positionsPrecision: number;
    revenuePage: number;
  };
  digest: {
    url: string;
    /** The letter of the Summary of Operating Budget Appropriations. */
    exhibit: "B" | "C";
    summary: [number, number];
    /** The higher education page, which ends with the "Grand Total for Exhibit C". */
    grandTotalPage: number;
    positionsPage: number;
    positionsTitle: string;
    revenuePage: number;
  };
  bill: Bill;
}

const hl = (fy: number) =>
  `${DBM_DOCS}/Documents/operbudget/${fy}/proposed/FY${fy}MarylandStateBudgetHighlights.pdf`;

const YEARS: Year[] = [
  {
    fy: 2027,
    highlights: {
      url: hl(2027),
      letter: {
        page: 1,
        date: "2026-01-21",
        quote: "January 21, 2026 The Honorable Joseline Peña-Melnyk",
      },
      allFunds: [34, 35],
      generalFunds: [36, 37],
      positions: [38, 39],
      positionsPrecision: 1,
      revenuePage: 40,
    },
    digest: {
      url: `${DBM_DOCS}/FY2027FiscalDigest/FY2027-Fiscal%20Digest-Entire-Document.pdf`,
      exhibit: "B",
      summary: [7, 44],
      grandTotalPage: 45,
      positionsPage: 74,
      positionsTitle:
        "Exhibit F: Summary of Authorized Positions as of July 1, 2026 to the FY 2027 Legislative Appropriation",
      revenuePage: 4,
    },
    bill: {
      number: "SB0282",
      session: "2026RS",
      chapter: "Chapter 4, Acts of 2026",
      first: "Senate",
      filed: ["2026-01-21", "Senate 1/21/2026 First Reading Budget and Taxation"],
      firstReport: [
        "2026-03-16",
        "Senate 3/16/2026 Favorable with Amendments Report by Budget and Taxation",
      ],
      firstPassed: ["2026-03-18", "Senate 3/18/2026 Third Reading Passed (40-6)"],
      secondReport: [
        "2026-03-23",
        "House 3/23/2026 Favorable with Amendments Report by Appropriations",
      ],
      secondPassed: ["2026-03-26", "House 3/26/2026 Third Reading Passed (114-22)"],
      enrolled: ["2026-03-30", "Senate 3/30/2026 Passed Enrolled"],
    },
  },
  {
    fy: 2026,
    highlights: {
      url: hl(2026),
      letter: {
        page: 2,
        date: "2025-01-15",
        quote: "January 15, 2025 The Honorable Adrienne A. Jones",
      },
      allFunds: [38, 39],
      generalFunds: [40, 41],
      positions: [42, 43],
      positionsPrecision: 1,
      revenuePage: 44,
    },
    digest: {
      url: `${DBM_DOCS}/FY2026FiscalDigest/FY26-Fiscal-Digest.pdf`,
      exhibit: "C",
      summary: [13, 48],
      grandTotalPage: 49,
      positionsPage: 74,
      positionsTitle:
        "Exhibit G: Summary of Authorized Positions as of July 1, 2025 to the FY 2026 Legislative Appropriation",
      revenuePage: 4,
    },
    bill: {
      number: "HB0350",
      session: "2025RS",
      chapter: "Chapter 602, Acts of 2025",
      first: "House",
      filed: ["2025-01-15", "House 1/15/2025 First Reading Appropriations"],
      firstReport: [
        "2025-03-24",
        "House 3/24/2025 Favorable with Amendments Report by Appropriations",
      ],
      firstPassed: ["2025-03-26", "House 3/26/2025 Third Reading Passed (100-39)"],
      secondReport: [
        "2025-03-28",
        "Senate 3/28/2025 Favorable with Amendments Report by Budget and Taxation",
      ],
      secondPassed: ["2025-04-01", "Senate 4/01/2025 Third Reading Passed (33-14)"],
      enrolled: ["2025-04-07", "House 4/07/2025 Passed Enrolled"],
    },
  },
  {
    fy: 2025,
    highlights: {
      url: hl(2025),
      letter: {
        page: 2,
        date: "2024-01-17",
        quote: "January 17, 2024 The Honorable Adrienne A. Jones",
      },
      allFunds: [44, 45],
      generalFunds: [46, 47],
      positions: [48, 49],
      positionsPrecision: 1,
      revenuePage: 50,
    },
    digest: {
      url: `${DBM_DOCS}/FY2025FiscalDigest/FY25-Fiscal-Digest.pdf`,
      exhibit: "C",
      summary: [14, 45],
      grandTotalPage: 46,
      positionsPage: 70,
      positionsTitle:
        "Exhibit G: Summary of Authorized Positions as of July 1, 2024 to the FY 2025 Legislative Appropriation",
      revenuePage: 4,
    },
    bill: {
      number: "SB0360",
      session: "2024RS",
      chapter: "Chapter 716, Acts of 2024",
      first: "Senate",
      filed: ["2024-01-17", "Senate 1/17/2024 First Reading Budget and Taxation"],
      firstReport: [
        "2024-03-11",
        "Senate 3/11/2024 Favorable with Amendments Report by Budget and Taxation",
      ],
      firstPassed: ["2024-03-14", "Senate 3/14/2024 Third Reading Passed (46-0)"],
      secondReport: [
        "2024-03-18",
        "House 3/18/2024 Favorable with Amendments Report by Appropriations",
      ],
      secondPassed: ["2024-03-21", "House 3/21/2024 Third Reading Passed (122-8)"],
      enrolled: ["2024-04-05", "Senate 4/05/2024 Passed Enrolled"],
    },
  },
  {
    fy: 2024,
    highlights: {
      url: hl(2024),
      letter: { page: 4, date: "2023-01-20", quote: "January 20, 2023" },
      allFunds: [66, 67],
      generalFunds: [68, 69],
      positions: [70, 71],
      positionsPrecision: 1,
      revenuePage: 72,
    },
    digest: {
      url: `${DBM_DOCS}/FY2024FiscalDigest/FY24-Fiscal-Digest.pdf`,
      exhibit: "C",
      summary: [13, 46],
      grandTotalPage: 47,
      positionsPage: 74,
      positionsTitle:
        "Exhibit G: Summary of Authorized Positions as of July 1, 2023 to the FY 2024 Legislative Appropriation",
      revenuePage: 4,
    },
    bill: {
      number: "HB0200",
      session: "2023RS",
      chapter: "Chapter 101, Acts of 2023",
      first: "House",
      filed: ["2023-01-20", "House 1/20/2023 First Reading Appropriations"],
      firstReport: [
        "2023-03-13",
        "House 3/13/2023 Favorable with Amendments Report by Appropriations",
      ],
      firstPassed: ["2023-03-17", "House 3/17/2023 Third Reading Passed (131-5)"],
      secondReport: [
        "2023-03-20",
        "Senate 3/20/2023 Favorable with Amendments Report by Budget and Taxation",
      ],
      secondPassed: ["2023-03-23", "Senate 3/23/2023 Third Reading Passed (47-0)"],
      enrolled: ["2023-04-03", "House 4/03/2023 Passed Enrolled"],
    },
  },
  {
    fy: 2023,
    highlights: {
      url: hl(2023),
      letter: {
        page: 4,
        date: "2022-01-19",
        quote: "January 19, 2022 The Honorable Bill Ferguson",
      },
      allFunds: [70, 71],
      generalFunds: [72, 73],
      positions: [74, 75],
      positionsPrecision: 1,
      revenuePage: 76,
    },
    digest: {
      url: `${DBM_DOCS}/FY2023FiscalDigest/FY23-Fiscal-Digest.pdf`,
      exhibit: "C",
      summary: [14, 51],
      grandTotalPage: 52,
      positionsPage: 74,
      positionsTitle:
        "Exhibit G: Summary of Authorized Positions as of FY 2023 Allowance to the FY 2023 Legislative Appropriation",
      revenuePage: 4,
    },
    bill: {
      number: "SB0290",
      session: "2022RS",
      chapter: "Chapter 484, Acts of 2022",
      first: "Senate",
      filed: ["2022-01-19", "Senate 1/19/2022 First Reading Budget and Taxation"],
      firstReport: [
        "2022-03-16",
        "Senate 3/16/2022 Favorable with Amendments Report by Budget and Taxation",
      ],
      firstPassed: ["2022-03-18", "Senate 3/18/2022 Third Reading Passed (47-0)"],
      secondReport: [
        "2022-03-21",
        "House 3/21/2022 Favorable with Amendments Report by Appropriations",
      ],
      secondPassed: ["2022-03-24", "House 3/24/2022 Third Reading Passed with Amendments (113-15)"],
      enrolled: ["2022-04-01", "Senate 4/01/2022 Passed Enrolled"],
    },
  },
  {
    fy: 2022,
    highlights: {
      url: hl(2022),
      letter: { page: 3, date: "2021-01-20", quote: "January 20, 2021" },
      allFunds: [53, 54],
      generalFunds: [55, 56],
      positions: [57, 58],
      positionsPrecision: 0.01,
      revenuePage: 59,
    },
    digest: {
      url: `${DBM_DOCS}/FY2022FiscalDigest/FY2022-Fiscal-Digest.pdf`,
      exhibit: "C",
      summary: [18, 46],
      grandTotalPage: 47,
      positionsPage: 70,
      positionsTitle:
        "Exhibit G: Summary of Authorized Positions as of July 1, 2021 to the FY 2022 Legislative Appropriation",
      revenuePage: 7,
    },
    bill: {
      number: "HB0588",
      session: "2021RS",
      chapter: "Chapter 357, Acts of 2021",
      first: "House",
      filed: ["2021-01-20", "House 1/20/2021 First Reading Appropriations"],
      firstReport: [
        "2021-03-17",
        "House 3/17/2021 Favorable with Amendments Report by Appropriations",
      ],
      firstPassed: ["2021-03-19", "House 3/19/2021 Third Reading Passed (126-10)"],
      secondReport: [
        "2021-03-22",
        "Senate 3/22/2021 Favorable with Amendments Report by Budget and Taxation",
      ],
      secondPassed: ["2021-03-25", "Senate 3/25/2021 Third Readings Passed with Amendments (47-0)"],
      enrolled: ["2021-04-02", "House 4/02/2021 Passed Enrolled"],
    },
  },
];

const highlightsId = (fy: number) => `highlights-fy${fy}`;
const digestId = (fy: number) => `fiscal-digest-fy${fy}`;
const billId = (b: Bill) => `mga-${b.number.toLowerCase()}-${b.session.toLowerCase()}`;

function documents(y: Year): DocumentSpec[] {
  const { fy, bill } = y;
  return [
    {
      id: highlightsId(fy),
      title: `Maryland Budget Highlights FY ${fy}: the Governor's proposed budget (DBM, "Proposed (FY ${fy}) Budget Documents")`,
      publisher: DBM,
      url: y.highlights.url,
      format: "pdf",
      file: `FY${fy}MarylandStateBudgetHighlights.pdf`,
      coversYear: fy,
      terms: TERMS,
    },
    {
      id: digestId(fy),
      title: `Fiscal Digest of the State of Maryland for the Fiscal Year ${fy}, Including Revenues and Appropriations with Explanatory and Supplemental Statements`,
      publisher: DBM,
      url: y.digest.url,
      format: "pdf",
      file: `FY${fy}-Fiscal-Digest.pdf`,
      coversYear: fy,
      terms: TERMS,
    },
    {
      id: billId(bill),
      title: `Maryland General Assembly, ${bill.session.slice(0, 4)} Regular Session, ${bill.number}: Budget Bill (Fiscal Year ${fy}), legislation history`,
      publisher: MGA,
      url: `https://mgaleg.maryland.gov/mgawebsite/Legislation/Details/${bill.number.toLowerCase()}?ys=${bill.session}`,
      format: "html",
      file: `${billId(bill)}.html`,
      coversYear: fy,
      terms: TERMS,
    },
  ];
}

// ---- bases ----

const ALL_BUDGETED = "all-budgeted-funds";
const GENERAL = "general-funds";
const GSF = "general-special-federal";
const POSITIONS = "authorized-positions";
const REVENUE = "bre-general-fund-revenue";

const BASIS = {
  allBudgetedProposed:
    'All budgeted funds as the Governor proposed them: general, special and federal funds, plus the public universities\' and colleges\' own current unrestricted and restricted funds (net of the general and special funds they receive, which are counted once); reimbursable funds (one agency paying another) are not included. The table\'s "Total", before the reversions (and, where the table lists them, contingent reductions) it subtracts to reach its "Adjusted Total".',
  allBudgetedAdopted:
    "All budgeted funds as the General Assembly approved them (the Fiscal Digest's \"Grand Total for Exhibit C\"): general, special and federal funds, plus the public universities' and colleges' own current unrestricted and restricted funds less the general and special funds they receive, so those are counted once; reimbursable funds (one agency paying another) are not included. Estimated agency reversions are not subtracted.",
  generalProposed:
    'General Fund appropriations as the Governor proposed them, by agency: the table\'s "Total", before the reversions (and, where the table lists them, contingent reductions) it subtracts to reach its "Adjusted Total".',
  generalAdopted:
    "General Fund appropriations as the General Assembly approved them, by agency (the Summary of Operating Budget Appropriations' General Funds column and grand total). Estimated agency reversions are not subtracted.",
  gsfAdopted:
    "General, special and federal funds appropriated in the operating budget as the General Assembly approved it (the Summary of Operating Budget Appropriations' Total Funds column and grand total). Reimbursable funds are not included, and the public universities' and colleges' own funds are not included (their State support is, under Support for State Operated Institutions of Higher Education).",
  positionsProposed:
    'Authorized (regular) positions in the Governor\'s proposed budget, full-time equivalent, by agency, from the Position Summary\'s "Auth." column; contractual positions (the "Contr." column) and positions of non-budgeted agencies are not included. A count of the positions the budget authorizes, which agencies may leave vacant; not a count of employees.',
  positionsAdopted:
    "Authorized (regular) positions in the legislative appropriation, full-time equivalent: the Summary of Authorized Positions' grand total for budgeted agencies, which leaves out the non-budgeted agencies it lists after it and contractual positions. A count of the positions the budget authorizes, which agencies may leave vacant; not a count of employees.",
  revenueProposed:
    "Budgeted revenue estimate (General Fund Budget Summary): General Fund revenues for the year as the Board of Revenue Estimates estimated them in December, the estimate the Governor's budget is built on, before the adjustments for proposed legislation the summary lists below it. Not actual collections.",
  revenueAdopted:
    "Budgeted revenue estimate (General Fund Budget Summary): General Fund revenues for the year as the Board of Revenue Estimates estimated them in March, the estimate the enacted budget is built on, before the adjustments for legislation the summary lists below it. Not actual collections.",
};

// ---- tables ----

function line(
  meta: { doc: string; table: string; column: string },
  name: string,
  original: string,
  amount: number,
  page: number,
  label: string,
): BudgetLine {
  const { name: tidy, key } = normalizeLabel(name);
  return {
    key,
    name: tidy,
    original,
    amount,
    receipt: {
      doc: meta.doc,
      page,
      pageLabel: label,
      table: meta.table,
      row: original,
      column: meta.column,
    },
  };
}

/** A Highlights summary by agency: the budget year's column, scaled from thousands where printed so. */
function highlightsTable(
  ctx: PlaceContext,
  y: Year,
  t: {
    id: string;
    measure: BudgetTable["measure"];
    scope: BudgetTable["scope"];
    basisKey: string;
    pages: number[];
    title: string;
    header: RegExp;
    columns: number;
    column: number;
    columnLabel: string;
    scale: number;
    precision: number;
  },
): BudgetTable {
  const doc = highlightsId(y.fy);
  const pages = t.pages.map((page) => ({ page, text: ctx.pageText(doc, page) }));
  const labels = new Map(pages.map((p) => [p.page, pageLabel(p.text, p.page)]));
  const rows = columnTable(pages, { header: t.header, columns: t.columns, end: /^Total$/ });
  const value = (cell: string | null) => {
    const v = figure(cell);
    return v === null ? null : toPrecision(v * t.scale, t.precision);
  };
  const meta = { doc, table: t.title, column: t.columnLabel };
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    const amount = value(r.cells[t.column] ?? null);
    if (amount === null || amount === 0) continue;
    lines.push(line(meta, r.label, r.label, amount, r.page, entryOf(labels, r.page)));
  }
  const totalRow = itemAt(rows, -1);
  const total = value(totalRow.cells[t.column] ?? null);
  if (total === null) throw new Error(`${doc} ${t.id}: the total row prints no figure`);
  return {
    id: t.id,
    measure: t.measure,
    scope: t.scope,
    dimension: "department",
    basisKey: t.basisKey,
    precision: t.precision,
    title: t.title,
    total: {
      amount: total,
      receipt: {
        doc,
        page: totalRow.page,
        pageLabel: entryOf(labels, totalRow.page),
        table: t.title,
        row: totalRow.label,
        column: t.columnLabel,
      },
    },
    lines,
  };
}

function proposedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const { fy } = y;
  const doc = highlightsId(fy);
  const year = `FY ${fy}`;
  const thousands = {
    scale: 1000,
    precision: 1000,
    header: /FY \d{4}\s+FY \d{4}\s+FY \d{4}/,
    columns: 3,
    column: 2,
  };
  const allFunds = highlightsTable(ctx, y, {
    id: "spending-all-funds-by-agency",
    measure: "spending",
    scope: "all_funds",
    basisKey: ALL_BUDGETED,
    pages: y.highlights.allFunds,
    title: "Appendix I, Appropriation Detail: All Budgeted Funds as Proposed (in thousands of $)",
    columnLabel: year,
    ...thousands,
  });
  const general = highlightsTable(ctx, y, {
    id: "spending-general-fund-by-agency",
    measure: "spending",
    scope: "general_fund",
    basisKey: GENERAL,
    pages: y.highlights.generalFunds,
    title: "Appendix I, Appropriation Detail: General Funds as Proposed (in thousands of $)",
    columnLabel: year,
    ...thousands,
  });
  const positions = highlightsTable(ctx, y, {
    id: "authorized-positions-by-agency",
    measure: "authorized_positions",
    scope: "all_funds",
    basisKey: POSITIONS,
    pages: y.highlights.positions,
    title: "Appendix II, Position Summary: Full-Time Equivalent Positions",
    header: /Auth\.\s+Contr\.\s+Auth\./,
    columns: 6,
    column: 4,
    columnLabel: `${fy} Auth.`,
    scale: 1,
    precision: y.highlights.positionsPrecision,
  });
  const revenueText = ctx.pageText(doc, y.highlights.revenuePage);
  const revenue = printedFigure(ctx, {
    doc,
    page: y.highlights.revenuePage,
    pageLabel: pageLabel(revenueText, y.highlights.revenuePage),
    table: "Appendix A, General Fund Budget Summary ($)",
    row: estimateRow(revenueText, fy),
    column: `Fiscal Year ${fy}`,
    match: new RegExp(`^\\s*${fy} Estimated Revenues`),
  });
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: "Governor's Allowance (proposed budget)",
    role: "budget_year",
    columnLabel: `${year} (All Budgeted Funds as Proposed)`,
    totals: [
      totalOf(allFunds, BASIS.allBudgetedProposed),
      totalOf(general, BASIS.generalProposed),
      totalOf(positions, BASIS.positionsProposed),
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: REVENUE,
        basis: BASIS.revenueProposed,
        value: revenue,
      },
    ],
    tables: [allFunds, general, positions],
    notes: [
      `Read from DBM's Maryland Budget Highlights FY ${fy}, the summary of the Governor's budget as submitted in January (before the General Assembly acts and before any supplemental budget). Appendix I prints thousands of dollars; each figure is stored in dollars, rounded to the thousand as printed.`,
      "Appendix I counts the universities' and colleges' own funds under each institution (University System of Maryland, Morgan State University and others) and leaves out the general and special funds they receive from the State, so that money is counted once; the General Funds table instead lists that State money as \"Support for State Operated Institutions of Higher Education\".",
      "Positions are authorized positions, recorded as a cap on positions (the budget authorizes them; agencies may leave some vacant), not as employees.",
    ],
  };
}

/** The revenue estimate's row label as printed: "2027 Estimated Revenues (Bd. of Revenue Estimates - March 2026)". */
function estimateRow(text: string, fy: number): string {
  const found = text.split("\n").find((l) => new RegExp(`^\\s*${fy} Estimated Revenues`).test(l));
  const label = found?.trim().replace(/\s{2,}.*$/, "");
  if (!label) throw new Error(`no ${fy} Estimated Revenues row`);
  return label;
}

function digestTables(
  ctx: PlaceContext,
  y: Year,
): { tables: BudgetTable[]; gsf: BudgetTable; general: BudgetTable } {
  const { fy } = y;
  const doc = digestId(fy);
  const [from, to] = y.digest.summary;
  const pages = Array.from({ length: to - from + 1 }, (_, i) => {
    const page = from + i;
    return { page, text: ctx.pageText(doc, page) };
  });
  const labels = new Map(pages.map((p) => [p.page, pageLabel(p.text, p.page)]));
  const summary = readDigestSummary(pages);
  const title = `Exhibit ${y.digest.exhibit}: Summary of Operating Budget Appropriations For The Fiscal Year Ending June 30, ${fy}`;
  const cite = (row: DigestRow, column: string): BudgetCite => ({
    doc,
    page: row.page,
    pageLabel: entryOf(labels, row.page),
    table: title,
    row: row.printed === "" ? null : row.printed,
    column,
  });
  const byAgency = (
    id: string,
    column: number,
    scope: BudgetTable["scope"],
    basisKey: string,
  ): BudgetTable => {
    const name = itemAt(DIGEST_COLUMNS, column);
    const lines: BudgetLine[] = [];
    for (const a of summary.agencies) {
      const amount = itemAt(a.row.amounts, column);
      if (amount === 0) continue;
      const { name: tidy, key } = normalizeLabel(a.name);
      lines.push({ key, name: tidy, original: a.row.printed, amount, receipt: cite(a.row, name) });
    }
    return {
      id,
      measure: "spending",
      scope,
      dimension: "department",
      basisKey,
      precision: 1,
      title,
      total: {
        amount: itemAt(summary.total.amounts, column),
        receipt: cite(summary.total, name),
      },
      lines,
    };
  };
  const gsf = byAgency("spending-gsf-by-agency", 3, "all_funds", GSF);
  const general = byAgency("spending-general-fund-by-agency", 0, "general_fund", GENERAL);
  const byFund: BudgetTable = {
    id: "spending-gsf-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: GSF,
    precision: 1,
    title,
    total: {
      amount: itemAt(summary.total.amounts, 3),
      receipt: cite(summary.total, "Total Funds"),
    },
    lines: [0, 1, 2].map((i) => {
      const column = itemAt(DIGEST_COLUMNS, i);
      const { name, key } = normalizeLabel(column);
      return {
        key,
        name,
        original: column,
        amount: itemAt(summary.total.amounts, i),
        receipt: cite(summary.total, column),
      };
    }),
  };
  return { tables: [gsf, general, byFund], gsf, general };
}

function adoptedSnapshot(ctx: PlaceContext, y: Year): BudgetSnapshot {
  const { fy } = y;
  const doc = digestId(fy);
  const { tables, gsf, general } = digestTables(ctx, y);
  const gtText = ctx.pageText(doc, y.digest.grandTotalPage);
  const allBudgeted = printedFigure(ctx, {
    doc,
    page: y.digest.grandTotalPage,
    pageLabel: pageLabel(gtText, y.digest.grandTotalPage),
    table: `Exhibit ${y.digest.exhibit}: Summary of Operating Budget Appropriations For The Fiscal Year Ending June 30, ${fy}, State Operated Higher Education Institutions`,
    row: "Grand Total for Exhibit C",
    column: "Total Funds",
    match: /^\s*Grand Total for Exhibit C\s/,
  });
  const posText = ctx.pageText(doc, y.digest.positionsPage);
  const positions = printedFigure(ctx, {
    doc,
    page: y.digest.positionsPage,
    pageLabel: pageLabel(posText, y.digest.positionsPage),
    table: y.digest.positionsTitle,
    row: "GRAND TOTAL",
    column: `FY ${fy} Approp.`,
    match: /^\s*GRAND TOTAL\s+[\d,]+\.\d\d/,
  });
  const revText = ctx.pageText(doc, y.digest.revenuePage);
  const revenue = printedFigure(ctx, {
    doc,
    page: y.digest.revenuePage,
    pageLabel: pageLabel(revText, y.digest.revenuePage),
    table: `Exhibit A, General Fund Budget Summary ($)`,
    row: estimateRow(revText, fy),
    column: `Fiscal Year ${fy}`,
    match: new RegExp(`^\\s*${fy} Estimated Revenues`),
  });
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: ALL_BUDGETED,
      basis: BASIS.allBudgetedAdopted,
      value: allBudgeted,
    },
    totalOf(gsf, BASIS.gsfAdopted),
    totalOf(general, BASIS.generalAdopted),
    {
      measure: "authorized_positions",
      scope: "all_funds",
      basisKey: POSITIONS,
      basis: BASIS.positionsAdopted,
      value: positions,
    },
    {
      measure: "revenue",
      scope: "general_fund",
      basisKey: REVENUE,
      basis: BASIS.revenueAdopted,
      value: revenue,
    },
  ];
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: "Legislative Appropriation (Fiscal Digest, as approved by the General Assembly)",
    role: "budget_year",
    columnLabel: `Summary of Operating Budget Appropriations For The Fiscal Year Ending June 30, ${fy}`,
    totals,
    tables,
    notes: [
      `Read from DBM's Fiscal Digest for FY ${fy}, its summary of the budget as approved by the General Assembly (${y.bill.chapter}, ${y.bill.number.replace(/^([A-Z]+)0*/, "$1 ")}). It includes the supplemental budgets the Governor submitted during the session, which the General Assembly enacted with the Budget Bill; deficiency appropriations passed in the next session and budget amendments during the year, which change the working appropriation, are not included.`,
      `Agencies are read from the Summary of Operating Budget Appropriations, which lists every program: each agency's line is its "Total" row, or, for an agency with one program and no total row, that program's row. Every row's general, special and federal funds add to its total funds, and the agencies add to the grand total in each column, or the place stops.`,
      "Two all-funds totals are kept: all budgeted funds (the \"Grand Total for Exhibit C\", which adds the universities' and colleges' own funds and is the basis of the Governor's all-funds table) and the general, special and federal funds the agency table adds to.",
    ],
  };
}

const billCite = (doc: string, quote: string) => ({
  doc,
  page: null,
  pageLabel: "mgaleg.maryland.gov bill page, legislation history",
  table: "Legislation History",
  row: null,
  column: null,
  quote,
});

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const { fy, bill } = y;
  const doc = billId(bill);
  const second = bill.first === "House" ? "Senate" : "House";
  const committee = (c: "House" | "Senate") =>
    c === "House" ? "House Appropriations Committee" : "Senate Budget and Taxation Committee";
  const name = bill.number.replace(/^([A-Z]+)0*/, "$1 ");
  const ev = (kind: BudgetEvent["kind"], [date, quote]: [string, string], label: string) =>
    quotedEvent(ctx, { kind, date, label, status: "held", receipt: billCite(doc, quote) });
  return [
    quotedEvent(ctx, {
      kind: "proposed_released",
      date: y.highlights.letter.date,
      label: `The Governor submits the FY ${fy} budget to the General Assembly (cover letter of the Budget Highlights)`,
      status: "held",
      receipt: {
        doc: highlightsId(fy),
        page: y.highlights.letter.page,
        pageLabel: `PDF page ${y.highlights.letter.page} (cover letter)`,
        table: "Cover letter",
        row: null,
        column: null,
        quote: y.highlights.letter.quote,
      },
    }),
    ev(
      "proposed_filed",
      bill.filed,
      `The Budget Bill (${name}) is introduced in the ${bill.first} and referred to the ${committee(bill.first)}`,
    ),
    ev(
      "committee_report",
      bill.firstReport,
      `The ${committee(bill.first)} reports the Budget Bill favorably with amendments`,
    ),
    ev("floor_vote", bill.firstPassed, `The ${bill.first} passes the Budget Bill on third reading`),
    ev(
      "committee_report",
      bill.secondReport,
      `The ${committee(second)} reports the Budget Bill favorably with amendments`,
    ),
    ev("floor_vote", bill.secondPassed, `The ${second} passes the Budget Bill on third reading`),
    ev(
      "adopted",
      bill.enrolled,
      `Final passage: after a conference committee, both chambers pass the Budget Bill and it is enrolled (${bill.chapter})`,
    ),
  ];
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const { fy } = y;
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [proposedSnapshot(ctx, y), adoptedSnapshot(ctx, y)],
    notes: [
      "The Maryland General Assembly may reduce the Governor's appropriations but not add to them, and the Budget Bill becomes law on its final passage without the Governor's signature (Maryland Constitution, Article III, Section 52); the adoption date is the bill's final passage (\"Passed Enrolled\") on its legislation history.",
      "The proposed snapshot is the Governor's budget as submitted in January. During the session the Governor may submit supplemental budgets, which add appropriations the General Assembly can approve with the Budget Bill; the adopted figures include them, so an adopted total can be larger than the proposal although the General Assembly itself can only cut.",
      "The proposed and adopted all-funds totals are on the same basis (all budgeted funds). The agency tables differ: the Governor's table counts the universities' own funds under each institution; the Fiscal Digest's agency table counts general, special and federal funds only. Compare agencies between the two General Fund tables, or the all-budgeted-funds totals.",
    ],
  };
}

export const MARYLAND: PlaceBudgetSpec = {
  placeId: "24",
  placeName: "Maryland",
  fiscalYearStartMonth: 7,
  documents: YEARS.flatMap(documents),
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the budget is the appropriation the General Assembly approved before the year (April 2023); Census counts what the State spent in fiscal 2024, after deficiency appropriations, budget amendments and reversions.",
          "Higher education: the all-budgeted-funds total includes the public universities' and colleges' own tuition, auxiliary and restricted funds; Census counts higher education spending too, but on its own basis.",
          "Funds outside Census general expenditure: the budget includes transportation (the Transportation Trust Fund) and the State's contributions to pension and health insurance plans as agency costs; Census leaves insurance trust spending (the pension and unemployment trust funds' own benefit payments) out of general expenditure.",
          "Capital: the operating budget includes the Department of Transportation's capital program, pay-as-you-go capital and debt service, but the projects financed by general obligation bonds are authorized in a separate bill (the Maryland Consolidated Capital Bond Loan) and are not in this total; Census general expenditure includes capital outlay however it is financed.",
          "Reimbursable funds (one agency paying another) are not in the budget total, as Census does not count transfers within the government.",
        ],
      },
    ],
    unavailable: null,
  },
};
