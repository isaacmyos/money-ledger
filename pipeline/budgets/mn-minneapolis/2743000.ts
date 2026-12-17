// Minneapolis, Minnesota (city government). Fiscal year = calendar year. The Mayor recommends a
// two-year budget each August (2027 recommended, 2028 planned); the Board of Estimate and Taxation
// sets the maximum levy in September; the Council holds hearings, marks up the budget in December
// and adopts the coming year after the Truth-in-Taxation hearing. Only the first year is adopted.
//
// Ported from the Minneapolis ledger (github: minneapolis-money-ledger, source/scripts/build_data.py),
// which built its budget pages from the ClearGov budget book's dynamic tables. The same tables are
// read here from ClearGov's public API, the data behind the book's pages, so each figure has a
// fetchable URL and sha256; tests/budgets/mn-minneapolis-port.test.ts confirms the figures equal the
// copies the ledger saved. The 2026 adopted budget book is on lims.minneapolismn.gov, which refuses
// requests from this workspace (HTTP 403), so 2026 adopted figures are the 2027-28 book's restated
// "FY 2026 Adopted Budget" column.
import type { BudgetLine, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import {
  clearGovTable,
  lineOf,
  quotedEvent,
  readClearGov,
  toPrecision,
  totalOf,
} from "../lib/build.ts";
import type { TableMeta } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";

const BOOK = "2027-28 Mayor's Recommended Budget";
const PUBLISHER = "City of Minneapolis (budget book published on ClearGov)";
const TERMS =
  "Public record published by the City of Minneapolis; no license stated, reused as a public record with attribution";
const API = "https://gw.cleargov.com/api/cleardocs/26434/pages";

type TableKind = "exp" | "rev" | "fte";

interface ClearGovPage {
  id: string;
  /** ClearGov's page id: the book page is city-minneapolis-mn-cleardoc.cleargov.com/26434/<page>/d. */
  page: string;
  pageTitle: string;
  tableTitle: string;
  /** The page block that holds the table. */
  block: string;
  kind: TableKind;
}

const ENDPOINT: Record<TableKind, string> = {
  exp: "dbbExpendituresByDimension?dimensionId=24488&",
  rev: "dbbRevenueByDimension?dimensionId=24480&",
  fte: "dbbPositionSummary?",
};

const TOTAL_LABEL: Record<TableKind, string> = {
  exp: "Total Expenditures",
  rev: "Total Revenues",
  fte: "Total Authorized FTEs",
};

const page = (
  id: string,
  pageId: string,
  pageTitle: string,
  tableTitle: string,
  block: string,
  kind: TableKind,
): ClearGovPage => ({ id, page: pageId, pageTitle, tableTitle, block, kind });

const S3 = "Schedule 3 -";
const PAGES: ClearGovPage[] = [
  page(
    "s3-all",
    "1133398",
    "Schedule 3: Expenses by fund and department",
    "Expenditures by department, all funds",
    "30121413",
    "exp",
  ),
  page(
    "s3-general",
    "1133399",
    `${S3} General Fund`,
    "General Fund expenditures by department",
    "30121655",
    "exp",
  ),
  page(
    "s3-special-revenue",
    "1138141",
    `${S3} Special Revenue Funds`,
    "Special Revenue Funds expenditures by department",
    "30438905",
    "exp",
  ),
  page(
    "s3-enterprise",
    "1138136",
    `${S3} Enterprise Funds`,
    "Enterprise Funds expenditures by department",
    "30438282",
    "exp",
  ),
  page(
    "s3-internal-service",
    "1138138",
    `${S3} Internal Service Funds`,
    "Internal Service Funds expenditures by department",
    "30438584",
    "exp",
  ),
  page(
    "s3-capital-projects",
    "1138121",
    `${S3} Capital Projects Funds`,
    "Capital Projects Funds expenditures by department",
    "30436879",
    "exp",
  ),
  page(
    "s3-debt-service",
    "1138134",
    `${S3} Debt Service Funds`,
    "Debt Service Funds expenditures by department",
    "30437936",
    "exp",
  ),
  page(
    "s3-component-units",
    "1138124",
    `${S3} Component Units Funds`,
    "Component Units Funds expenditures by department",
    "30437345",
    "exp",
  ),
  page(
    "s2-all",
    "1131429",
    "Schedule 2: Revenues by fund and type",
    "Revenues by type, all funds",
    "30037970",
    "rev",
  ),
  page(
    "s2-general",
    "1131432",
    "Schedule 2 - General Fund",
    "General Fund revenues by type",
    "30038313",
    "rev",
  ),
  page(
    "s5-staffing",
    "1075749",
    "Schedule 5: Staffing information by department",
    "Budgeted FTE count by department",
    "27726717",
    "fte",
  ),
];

const pageOf = (id: string): ClearGovPage => {
  const found = PAGES.find((p) => p.id === id);
  if (!found) throw new Error(`no ClearGov page ${id}`);
  return found;
};

const NEWS = "https://www.minneapolismn.gov/news/2026";
const RELEASES: DocumentSpec[] = [
  {
    id: "release-2026-08-12",
    title: "Mayor Frey delivers 2027 budget address (City of Minneapolis news, August 12, 2026)",
    publisher: "City of Minneapolis",
    url: `${NEWS}/august/2027-budget/`,
    format: "html",
    file: "release-2026-08-12-budget-address.html",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: "release-2026-09-29",
    title:
      "City Council announces 2027 budget public hearing dates (City of Minneapolis news, September 29, 2026)",
    publisher: "City of Minneapolis",
    url: `${NEWS}/september/2027budgetpublichearings/`,
    format: "html",
    file: "release-2026-09-29-public-hearings.html",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: "release-2026-12-10",
    title:
      "City Council begins markup process to Mayor's 2027 Recommended Budget (City of Minneapolis news, December 10, 2026)",
    publisher: "City of Minneapolis",
    url: `${NEWS}/december/city-council-budget-markup-day1/`,
    format: "html",
    file: "release-2026-12-10-markup.html",
    coversYear: 2027,
    terms: TERMS,
  },
];

const DOCUMENTS: DocumentSpec[] = [
  ...PAGES.map((p): DocumentSpec => ({
    id: `cleargov-${p.id}`,
    title: `${BOOK}, ${p.pageTitle}: "${p.tableTitle}" (ClearGov data table)`,
    publisher: PUBLISHER,
    url: `${API}/${p.page}/block-data/${p.block}/dynamic-table/${ENDPOINT[p.kind]}ignoreRecalculation=true`,
    format: "json",
    file: `cleargov-${p.page}.json`,
    coversYear: 2027,
    terms: TERMS,
  })),
  ...RELEASES,
];

const BASIS = {
  spendingAll:
    "Schedule 3, all City funds by department, including transfers between funds and the capital of the independent boards (component units)",
  spendingGeneral: "The General Fund, including its transfers out (Schedule 3)",
  revenueAll:
    "Schedule 2, revenues of all City funds by type, including bond proceeds and transfers in",
  revenueGeneral: "General Fund revenues by type, including transfers in (Schedule 2)",
  fte: "Budgeted full-time equivalent positions (capital-funded and temporary positions are not included)",
};

const KEY = {
  all: "schedule-3-all-funds",
  general: "general-fund",
  revAll: "schedule-2-all-funds",
  fte: "budgeted-fte",
};

/** Funds of Schedule 3, each with its own page, in the book's order. */
const FUND_PAGES: [string, string][] = [
  ["s3-general", "General Fund"],
  ["s3-special-revenue", "Special Revenue Funds"],
  ["s3-enterprise", "Enterprise Funds"],
  ["s3-internal-service", "Internal Service Funds"],
  ["s3-capital-projects", "Capital Projects Funds"],
  ["s3-debt-service", "Debt Service Funds"],
  ["s3-component-units", "Component Units Funds"],
];

function meta(
  pageId: string,
  id: string,
  fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey"> & { precision?: number },
): TableMeta {
  const p = pageOf(pageId);
  return {
    id,
    doc: `cleargov-${p.id}`,
    page: null,
    pageLabel: `ClearGov book page ${p.page} ("${p.pageTitle}")`,
    title: p.tableTitle,
    precision: 1,
    ...fields,
  };
}

function table(
  ctx: PlaceContext,
  pageId: string,
  id: string,
  column: string,
  fields: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey"> & { precision?: number },
): BudgetTable {
  const m = meta(pageId, id, fields);
  return clearGovTable(ctx, { ...m, column, totalLabel: TOTAL_LABEL[pageOf(pageId).kind] });
}

/** Schedule 3 split by fund: each fund page's total, against the all-funds total. */
function byFund(ctx: PlaceContext, column: string): BudgetTable {
  const all = table(ctx, "s3-all", "spending-all-funds-by-fund", column, {
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: KEY.all,
  });
  const lines: BudgetLine[] = FUND_PAGES.map(([pageId, fund]) => {
    const value = readClearGov(ctx.json(`cleargov-${pageId}`), pageId);
    const index = value.columns.findIndex((col) => col.title === column);
    const amount = value.totals?.[index];
    if (index < 0 || amount === undefined) throw new Error(`${pageId}: no ${column} total`);
    const line = lineOf(meta(pageId, all.id, all), fund, toPrecision(amount, 1), column);
    return { ...line, receipt: { ...line.receipt, row: TOTAL_LABEL.exp } };
  });
  return { ...all, title: "Schedule 3: Expenses by fund and department (fund totals)", lines };
}

function snapshot(
  ctx: PlaceContext,
  opts: Pick<BudgetSnapshot, "id" | "fiscalYear" | "stage" | "stageLabel" | "role" | "notes"> & {
    column: string;
    fteColumn: string | null;
  },
): BudgetSnapshot {
  const c = opts.column;
  const allDept = table(ctx, "s3-all", "spending-all-funds-by-department", c, {
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: KEY.all,
  });
  const gfDept = table(ctx, "s3-general", "spending-general-fund-by-department", c, {
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: KEY.general,
  });
  const revAll = table(ctx, "s2-all", "revenue-all-funds-by-source", c, {
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: KEY.revAll,
  });
  const revGeneral = table(ctx, "s2-general", "revenue-general-fund-by-source", c, {
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: KEY.general,
  });
  const tables = [allDept, gfDept, byFund(ctx, c), revAll, revGeneral];
  const totals = [
    totalOf(allDept, BASIS.spendingAll),
    totalOf(gfDept, BASIS.spendingGeneral),
    totalOf(revAll, BASIS.revenueAll),
    totalOf(revGeneral, BASIS.revenueGeneral),
  ];
  if (opts.fteColumn) {
    const fte = table(ctx, "s5-staffing", "positions-all-funds-by-department", opts.fteColumn, {
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: KEY.fte,
      precision: 0.01,
    });
    tables.push(fte);
    totals.push(totalOf(fte, BASIS.fte));
  }
  return {
    id: opts.id,
    fiscalYear: opts.fiscalYear,
    stage: opts.stage,
    stageLabel: opts.stageLabel,
    role: opts.role,
    columnLabel: c,
    totals,
    tables,
    notes: [
      "Schedule 3 does not reflect the organizational changes the 2027-28 budget proposes; departments are as they stood.",
      "General Fund figures include transfers out (Schedule 3) and transfers in (Schedule 2); the book's General Fund figure without transfers is lower.",
      ...opts.notes,
    ],
  };
}

const release = (doc: string, quote: string) => ({
  doc,
  page: null,
  pageLabel: "news release",
  table: "News release",
  row: null,
  column: null,
  quote,
});

/** Budget Committee hearings announced on September 29, 2026: date and the release's words. */
const COMMITTEE_HEARINGS: [string, string][] = [
  ["2026-10-07", "Wednesday, Oct. 7 at 6:05 p.m. (Budget Committee)"],
  ["2026-10-19", "Monday, Oct. 19 at 6:05 p.m. (Budget Committee)"],
];

function cycle2027(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027 (calendar year 2027), with 2028 planned in the same book",
    cadence: "annual",
    events: [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2026-08-12",
        label: "Mayor presents the 2027-28 recommended budget",
        status: "held",
        receipt: release(
          "release-2026-08-12",
          "Mayor Frey delivers 2027 budget address August 12, 2026",
        ),
      }),
      ...COMMITTEE_HEARINGS.map(([date, quote]) =>
        quotedEvent(ctx, {
          kind: "hearing",
          date,
          label: "Budget Committee public hearing",
          status: "scheduled",
          receipt: release("release-2026-09-29", quote),
        }),
      ),
      quotedEvent(ctx, {
        kind: "hearing",
        date: "2026-12-15",
        label: "Truth in Taxation public hearing (City Council)",
        status: "scheduled",
        receipt: release(
          "release-2026-12-10",
          "It will be on Tuesday, Dec. 15, starting at 6:05 p.m.",
        ),
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2026-12-15",
        label: "City Council vote on the 2027 budget",
        status: "scheduled",
        receipt: release(
          "release-2026-12-10",
          "these recommendations will be voted on by the City Council on Tuesday, Dec. 15",
        ),
      }),
    ],
    snapshots: [
      snapshot(ctx, {
        id: "fy2027-proposed",
        fiscalYear: 2027,
        stage: "proposed",
        stageLabel: "Mayor's Recommended Budget",
        role: "budget_year",
        column: "FY 2027 Recommended Budget",
        fteColumn: "FY 2027 Budgeted",
        notes: [],
      }),
      snapshot(ctx, {
        id: "fy2028-planned",
        fiscalYear: 2028,
        stage: "proposed",
        stageLabel: "Mayor's Recommended Budget, planned second year",
        role: "planned_out_year",
        column: "FY 2028 Planned Budget",
        fteColumn: "FY 2028 Budgeted",
        notes: [
          "2028 is planned, not appropriated: the Council adopts only 2027 in December 2026, and 2028 is decided in its own cycle.",
        ],
      }),
    ],
    notes: [
      "As of the latest release read (December 10, 2026), the Council's markup was under way and adoption was scheduled for December 15, 2026; the adopted 2027 budget is not yet recorded.",
    ],
  };
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2026",
    cycleLabel: "Fiscal year 2026 (calendar year 2026)",
    cadence: "annual",
    events: [],
    snapshots: [
      snapshot(ctx, {
        id: "fy2026-adopted",
        fiscalYear: 2026,
        stage: "adopted",
        stageLabel: "Council Adopted Budget, as restated in the 2027-28 Mayor's Recommended Budget",
        role: "prior_year_restated",
        column: "FY 2026 Adopted Budget",
        fteColumn: null,
        notes: [
          "Read from the 2027-28 book's FY 2026 Adopted Budget column: the 2026 adopted book is on lims.minneapolismn.gov, which refused requests from this workspace (HTTP 403).",
          'Positions are left out: the staffing schedule\'s 2026 column is headed "FY 2026 Budgeted", which does not say adopted.',
        ],
      }),
    ],
    notes: ["The 2026 cycle's dates are not recorded: no source read here gives them."],
  };
}

export const MINNEAPOLIS: PlaceBudgetSpec = {
  placeId: "2743000",
  placeName: "Minneapolis",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => [cycle2027(ctx), cycle2026(ctx)],
  census: {
    comparisons: [],
    unavailable:
      "Census's latest year for Minneapolis is 2023, and no adopted budget for 2023 could be read: the City's adopted books for 2022 to 2025 are on lims.minneapolismn.gov, which refuses requests from this workspace (HTTP 403). The earliest adopted figures here are 2026's.",
  },
};
