// Baltimore City, Maryland (2404000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends in. The Department of Finance (Bureau of the Budget and Management Research, BBMR)
// introduces the Preliminary Budget to the Board of Estimates in April; the Board holds a special
// meeting with agency heads and a Taxpayers' Night, adopts the proposed Ordinance of Estimates in
// May (published as the Executive Summary, "Board of Estimates Recommendations") and sends it to
// the City Council, which holds hearings and a second Taxpayers' Night and passes the Ordinance of
// Estimates in June. BBMR then publishes the Summary of the Adopted Budget.
//
// Sources: the books BBMR lists on www.baltimorecity.gov/bbmr/budget-publications, stored on
// s3.amazonaws.com (bucket baltimorecity.gov.if-us-east-1), read with curl and the honest
// User-Agent. robots.txt was read first: www.baltimorecity.gov allows the page for all agents
// (it disallows /media/, /core/, /admin/ and similar); s3.amazonaws.com answers robots.txt with
// HTTP 403, which RFC 9309 treats as no restriction. Read with ./books.ts.
//
// Stage comes from each book's edition, printed in every page's running header: "Fiscal <yyyy>
// Preliminary Budget" (proposed: the Department of Finance's budget introduced to the Board of
// Estimates), "Fiscal <yyyy> Executive Summary" with its section "Board of Estimates
// Recommendations" (proposed: the Board's recommended budget sent to the Council) and "Fiscal
// <yyyy> Summary of the Adopted Budget" (adopted). The budget-year columns ("FY27", "Total") name no
// stage, so the document's title decides (lib/checks.ts); no stage alias is needed.
//
// Per snapshot: all funds by fund type, operating and capital ("Operating and Capital ... Budgets
// by Type of Fund", column Total: the book's headline total); the operating appropriation by fund
// (the "Operating Funds" table); the gross operating budget by agency ("Operating Budget
// Recommendation by Agency, Service, and Fund", including internal service funds and General Fund
// PAYGO capital, where the book prints it by agency); General Fund revenue by category or group
// ("Major Revenues Forecast"), and in the adopted books all revenue by source, both labeled
// "Budgeted revenue estimate (<table>)" under the lead's ruling; permanent full-time positions by
// fund and by agency. Dates: each cycle's "Fiscal <yyyy> Budget Schedule" page.
//
// Not recorded, and why:
// - Fiscal 2024 and earlier books: every one is linked as www.baltimorecity.gov/media/document/...,
//   and that host's robots.txt disallows /media/ for all agents. None was requested. Fiscal 2024
//   adopted is recorded only as the Fiscal 2025 adopted book restates it (role
//   prior_year_restated), for the Census cross-check.
// - Fiscal 2027 adopted: on 2026-12-12 the budget publications page lists no Fiscal 2027 Summary of
//   the Adopted Budget; the Fiscal 2027 Agency Detail volumes it lists (June and November 2026) are
//   the "Board of Estimates Recommendations" edition. The Ordinance of Estimates as passed is on
//   the City Council's Legistar site (baltimore.legistar.com, webapi.legistar.com), which answered
//   robots.txt with an Akamai 403 (bot block); it was not requested further.
// - By agency for Fiscal 2025 (all three books print the operating budget by pillar, then agency,
//   so an agency appears under several pillars with no agency total) and for the Fiscal 2026
//   Preliminary Budget and Executive Summary (no table by agency; one page per agency, with no
//   printed total across agencies).
// - The pillar tables: the Fiscal 2026 adopted book's "Expenditures by Pillar" totals
//   $3,696,794,789, $1,000,000 less than the operating appropriation the book prints elsewhere
//   ($3,697,794,789), so it is not read.
// - Open Baltimore's line-item budget datasets (Fiscal 2022 and 2023, items
//   e8f14ab665424a878dd32ddc150e9d75 and 0ad6eeef91a342568312bc6f6a315a9d): their titles and
//   descriptions ("Fiscal 2022 Budget Data", "Fiscal Year 2023 Budget") name no edition (proposed or
//   adopted), so they are not used.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { agencyTable, bookTable, lineTotal, pageLabel, preparePage } from "./books.ts";
import { itemAt } from "../../../shared/must.ts";

const BBMR =
  "City of Baltimore, Department of Finance, Bureau of the Budget and Management Research";
const TERMS =
  "Public record published by the City of Baltimore (Bureau of the Budget and Management Research) on baltimorecity.gov; no license stated, reused as a public record with attribution";
const S3 = "https://s3.amazonaws.com/baltimorecity.gov.if-us-east-1/s3fs-public";

type Edition = "preliminary" | "recommended" | "adopted";

interface Book {
  id: string;
  fiscalYear: number;
  edition: Edition;
  title: string;
  url: string;
  /** PDF pages of the tables read (see the header). */
  typeFund: number;
  opFunds: number;
  revenue: { page: number; kind: "category" | "group" } | null;
  revenueSources: number | null;
  agencies: [number, number] | null;
  /** Why the book's table by agency is not read, where it is not. */
  noAgencies?: string;
  positionsByFund: number;
  /** Why the positions-by-fund table is not read, where it is not. */
  noPositionsByFund?: string;
  positionsByAgency: [number, number];
  schedule: number;
}

/**
 * The Fiscal 2027 books' tables by agency, service and fund, checked agency by agency with
 * ./books.ts (agencyTable): where an agency's service and fund rows do not add up to its printed
 * Agency Total, the table is not recorded.
 */
const P27_AGENCIES =
  "No table by agency: in the book's \"Operating Budget Recommendation by Agency, Service, and Fund\" (PDF pages 131 to 150), five agencies' FY27 rows do not add up to their printed Agency Total: M-R: Miscellaneous General Expenses ($295,541,411 against $298,541,411), M-R: Office of Homeless Services ($81,543,988 against $83,543,988), M-R: Office of Neighborhood Safety and Engagement ($24,526,352 against $24,061,926), Recreation and Parks ($85,856,922 against $86,066,922) and Transportation ($249,626,872 against $249,738,382). The table is not recorded.";
const E27_AGENCIES =
  "No table by agency: in the book's \"Operating Budget Recommendation by Agency, Service, and Fund\" (PDF pages 180 to 199), four agencies' FY27 rows do not add up to their printed Agency Total: M-R: Office of Homeless Services ($81,543,988 against $83,543,988), M-R: Office of Neighborhood Safety and Engagement ($31,091,352 against $30,626,926), Recreation and Parks ($85,929,422 against $86,284,422) and Transportation ($249,738,382 against $249,838,382). The agency totals add up to the printed Total Operating Budget ($4,442,526,418), but the table is not recorded.";

const BOOKS: Book[] = [
  {
    id: "fy2025-preliminary",
    fiscalYear: 2025,
    edition: "preliminary",
    title: "Fiscal 2025 Preliminary Budget",
    url: `${S3}/2024-07/FY2025-PRELIM%20BUDGET-FINAL%201.pdf`,
    typeFund: 16,
    opFunds: 16,
    revenue: { page: 29, kind: "category" },
    revenueSources: null,
    agencies: null,
    positionsByFund: 131,
    positionsByAgency: [132, 137],
    schedule: 22,
  },
  {
    id: "fy2025-executive-summary",
    fiscalYear: 2025,
    edition: "recommended",
    title: "Fiscal 2025 Executive Summary: Board of Estimates Recommendations",
    url: `${S3}/2024-08/fy2025_executive_summary_1.pdf`,
    typeFund: 14,
    opFunds: 14,
    revenue: { page: 39, kind: "category" },
    revenueSources: null,
    agencies: null,
    positionsByFund: 172,
    noPositionsByFund:
      "Positions by fund are not recorded: the book's \"Permanent Full-Time Positions by Fiscal Year and Fund\" (PDF page 172, printed page 162) prints Parking Management's FY25 positions as 0, so its lines add up to 13,919 against its printed Total of 14,081 (the Summary of the Adopted Budget prints 162 for Parking Management). Positions by agency are recorded.",
    positionsByAgency: [173, 177],
    schedule: 32,
  },
  {
    id: "fy2025-adopted-summary",
    fiscalYear: 2025,
    edition: "adopted",
    title: "Fiscal 2025 Summary of the Adopted Budget",
    url: `${S3}/2024-10/FY2025%20Summary%20of%20the%20Adopted%20Budget.pdf`,
    typeFund: 26,
    opFunds: 27,
    revenue: { page: 85, kind: "category" },
    revenueSources: 26,
    agencies: null,
    positionsByFund: 230,
    positionsByAgency: [231, 235],
    schedule: 72,
  },
  {
    id: "fy2026-preliminary",
    fiscalYear: 2026,
    edition: "preliminary",
    title: "Fiscal 2026 Preliminary Budget",
    url: `${S3}/2025-10/FY2026%20Preliminary%20Budget.pdf`,
    typeFund: 18,
    opFunds: 18,
    revenue: { page: 31, kind: "category" },
    revenueSources: null,
    agencies: null,
    positionsByFund: 124,
    positionsByAgency: [125, 129],
    schedule: 24,
  },
  {
    id: "fy2026-executive-summary",
    fiscalYear: 2026,
    edition: "recommended",
    title: "Fiscal 2026 Executive Summary: Board of Estimates Recommendations",
    url: `${S3}/2026-02/fy2026_executive_summary.pdf`,
    typeFund: 14,
    opFunds: 14,
    revenue: { page: 41, kind: "category" },
    revenueSources: null,
    agencies: null,
    positionsByFund: 169,
    positionsByAgency: [170, 174],
    schedule: 34,
  },
  {
    id: "fy2026-adopted-summary",
    fiscalYear: 2026,
    edition: "adopted",
    title: "Fiscal 2026 Summary of the Adopted Budget",
    url: `${S3}/2026-01/FY2026%20Summary%20of%20the%20Adopted.pdf`,
    typeFund: 27,
    opFunds: 28,
    revenue: { page: 89, kind: "category" },
    revenueSources: 27,
    agencies: [230, 248],
    positionsByFund: 250,
    positionsByAgency: [251, 255],
    schedule: 76,
  },
  {
    id: "fy2027-preliminary",
    fiscalYear: 2027,
    edition: "preliminary",
    title: "Fiscal 2027 Preliminary Budget",
    url: `${S3}/2026-05/2026-04-22%20FY2027%20Preliminary%20Budget%20(1).pdf`,
    typeFund: 16,
    opFunds: 16,
    revenue: { page: 29, kind: "group" },
    revenueSources: null,
    // PDF pages 131 to 150 print the table, but five agencies' FY27 rows do not add up to their
    // printed Agency Total (see the note); agencyTable refuses it.
    agencies: null,
    noAgencies: P27_AGENCIES,
    positionsByFund: 152,
    positionsByAgency: [153, 158],
    schedule: 22,
  },
  {
    id: "fy2027-executive-summary",
    fiscalYear: 2027,
    edition: "recommended",
    title: "Fiscal 2027 Executive Summary: Board of Estimates Recommendations",
    url: `${S3}/2026-06/fy2027%20Executive%20Summary.pdf`,
    typeFund: 14,
    opFunds: 14,
    revenue: { page: 41, kind: "group" },
    revenueSources: null,
    // PDF pages 180 to 199 print the table; four agencies' FY27 rows do not add up to their
    // printed Agency Total (see the note).
    agencies: null,
    noAgencies: E27_AGENCIES,
    positionsByFund: 201,
    positionsByAgency: [202, 207],
    schedule: 34,
  },
];

const DOCUMENTS: DocumentSpec[] = BOOKS.map((b) => ({
  id: b.id,
  title: b.title,
  publisher: BBMR,
  url: b.url,
  format: "pdf",
  file: `${b.id}.pdf`,
  coversYear: b.fiscalYear,
  terms: TERMS,
}));

const book = (id: string): Book => {
  const found = BOOKS.find((b) => b.id === id);
  if (!found) throw new Error(`no book ${id}`);
  return found;
};

// ---- bases ----

const BASIS = {
  operatingAndCapital: {
    key: "operating-and-capital",
    text: "the operating appropriation (all operating funds, without internal service funds) plus the capital budget (PAYGO, grants, general obligation and revenue bonds and other capital sources): the book's headline total",
  },
  operating: {
    key: "operating-appropriation",
    text: "the operating appropriation of all operating funds (General, enterprise, grant and special purpose funds), without internal service funds or General Fund PAYGO capital",
  },
  operatingGross: {
    key: "operating-by-agency",
    text: "the operating budget of every agency, all funds, including internal service funds (charged again to the agencies that use them) and General Fund PAYGO capital budgeted through agencies (the table's Total Operating Budget, before the book subtracts them)",
  },
  generalFundRevenue: {
    key: "general-fund-revenue",
    text: "General Fund revenue as budgeted, net of tax credits and the Children and Youth Fund set-aside, with net transfers (parking, hotel tax) included; it funds the General Fund's operating appropriation and PAYGO capital",
  },
  allSources: {
    key: "all-sources",
    text: "every source of the operating and capital budget: taxes, grants, charges, borrowed proceeds (revenue bonds), use of fund balance and net transfers",
  },
  positions: {
    key: "permanent-full-time",
    text: "permanent full-time positions funded in the budget, counted one each (part-time and contractual positions are not included)",
  },
} as const;

// ---- tables ----

const yy = (fy: number) => String(fy).slice(2);

/** The header's FY columns, left to right ("FY25 FY26 FY27" gives ["25", "26", "27"]). */
function headerYears(ctx: PlaceContext, doc: string, page: number, start: RegExp): string[] {
  const line = preparePage(ctx.pageText(doc, page))
    .split("\n")
    .find((l) => start.test(l));
  if (!line) throw new Error(`${doc} p${page}: header ${start} not found`);
  return [...line.matchAll(/FY(\d\d)/g)].map((m) => itemAt(m, 1));
}

/** The column whose header is FY<yy> of `fiscalYear`; refuses a header without it. */
function yearColumn(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
  fiscalYear: number,
): number {
  const years = headerYears(ctx, doc, page, start);
  const index = years.indexOf(yy(fiscalYear));
  if (index < 0)
    throw new Error(`${doc} p${page}: no FY${yy(fiscalYear)} column (${years.join(",")})`);
  return index;
}

/** The title printed above a table: the line matching `pattern`, as printed. */
function printedTitle(ctx: PlaceContext, doc: string, page: number, pattern: RegExp): string {
  const line = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim().replace(/\s{2,}.*$/, ""))
    .find((l) => pattern.test(l));
  if (!line) throw new Error(`${doc} p${page}: title ${pattern} not found`);
  return line;
}

const TYPE_FUND_START = /^\s*Expenditures by Source\s+Operating\s+Capital\s+Total\s*$/;
const OP_FUNDS_START = /^\s*Operating Funds\s+FY\d\d\s+FY\d\d\s+FY\d\d/;
const OP_FUNDS_SKIP = /^\s*(General Fund|Special Purpose Funds|Grant Funds|Enterprise Funds)\s*$/;
const REV_CATEGORY_START = /^\s*Revenue Category\s+FY\d\d\s+FY\d\d/;
const REV_GROUP_START = /^\s*Revenue Group\s+FY\d\d\s+FY\d\d/;
const REV_SOURCE_START = /^\s*Revenue Source\s+FY\d\d\s+FY\d\d\s+FY\d\d/;
const AGENCY_START = /^\s*Service\s+Fund Name\s+FY\d\d\s+FY\d\d\s+Dollars/;
const POSITIONS_START = /^\s*Fund Name\s+FY\d\d\s+FY\d\d\s+FY\d\d\s+Positions/;

const at = (ctx: PlaceContext, b: Book, page: number) => ({
  doc: b.id,
  page,
  pageLabel: pageLabel(ctx, b.id, page),
});

/** All funds by fund type, operating and capital: column Total (the book's headline total). */
function typeFundTable(ctx: PlaceContext, b: Book): BudgetTable {
  return bookTable(ctx, {
    ...at(ctx, b, b.typeFund),
    id: "all-funds-by-fund-type",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.operatingAndCapital.key,
    precision: 1,
    title: printedTitle(ctx, b.id, b.typeFund, /^Operating and Capital .*by Type of Fund$/),
    start: TYPE_FUND_START,
    end: /^Total$/,
    columns: 3,
    column: 2,
    columnLabel: "Total",
  });
}

/** The operating appropriation by fund ("Operating Funds"), the column of `fiscalYear`. */
function opFundsTable(ctx: PlaceContext, b: Book, fiscalYear: number, page = b.opFunds) {
  const column = yearColumn(ctx, b.id, page, OP_FUNDS_START, fiscalYear);
  return bookTable(ctx, {
    ...at(ctx, b, page),
    id: "operating-by-fund",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.operating.key,
    precision: 1,
    title: "Operating Funds (operating budget by fund)",
    start: OP_FUNDS_START,
    end: /^Grand Total$/,
    skip: OP_FUNDS_SKIP,
    columns: 5,
    column,
    columnLabel: `FY${yy(fiscalYear)}`,
  });
}

function revenueTable(ctx: PlaceContext, b: Book): BudgetTable | null {
  if (!b.revenue) return null;
  const { page, kind } = b.revenue;
  const start = kind === "category" ? REV_CATEGORY_START : REV_GROUP_START;
  const column = yearColumn(ctx, b.id, page, start, b.fiscalYear);
  const heading = kind === "category" ? "Revenue Category" : "Revenue Group";
  return bookTable(ctx, {
    ...at(ctx, b, page),
    id: "general-fund-revenue",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.generalFundRevenue.key,
    // The revenue groups are printed in millions, to one decimal.
    precision: kind === "category" ? 1 : 100000,
    ...(kind === "group" ? { scale: 1000000 } : {}),
    title: `Budgeted revenue estimate (Major Revenues Forecast: General Fund revenue by ${heading.toLowerCase()}${kind === "group" ? ", in millions" : ""})`,
    start,
    end: kind === "category" ? /^Total General Fund Revenue$/ : /^Total General Fund Revenues$/,
    columns: 4,
    column,
    columnLabel: `FY${yy(b.fiscalYear)}`,
  });
}

function revenueSourcesTable(ctx: PlaceContext, b: Book): BudgetTable | null {
  if (b.revenueSources === null) return null;
  const page = b.revenueSources;
  const column = yearColumn(ctx, b.id, page, REV_SOURCE_START, b.fiscalYear);
  const title = printedTitle(
    ctx,
    b.id,
    page,
    /^Fiscal \d{4} Adopted vs\. Prior Year Adopted Budget$/,
  );
  return bookTable(ctx, {
    ...at(ctx, b, page),
    id: "revenue-by-source",
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: BASIS.allSources.key,
    precision: 1,
    title: `Budgeted revenue estimate (${title}: revenue by source)`,
    start: REV_SOURCE_START,
    end: /^Total$/,
    extraOnTotal: true,
    columns: 5,
    column,
    columnLabel: `FY${yy(b.fiscalYear)}`,
  });
}

function agencySpendingTable(ctx: PlaceContext, b: Book): BudgetTable | null {
  if (!b.agencies) return null;
  const [first, last] = b.agencies;
  const column = yearColumn(ctx, b.id, first, AGENCY_START, b.fiscalYear);
  return agencyTable(ctx, {
    ...at(ctx, b, first),
    lastPage: last,
    id: "operating-by-agency",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: BASIS.operatingGross.key,
    precision: 1,
    title: "Operating Budget Recommendation by Agency, Service, and Fund",
    start: AGENCY_START,
    columns: 3,
    column,
    columnLabel: `FY${yy(b.fiscalYear)}`,
    total: /^Total Operating Budget$/,
  });
}

function positionsByFund(ctx: PlaceContext, b: Book, fiscalYear: number, page = b.positionsByFund) {
  const column = yearColumn(ctx, b.id, page, POSITIONS_START, fiscalYear);
  return bookTable(ctx, {
    ...at(ctx, b, page),
    id: "positions-by-fund",
    measure: "positions",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.positions.key,
    precision: 0.01,
    title: "Permanent Full-Time Positions by Fiscal Year and Fund",
    start: POSITIONS_START,
    end: /^Total$/,
    columns: 4,
    column,
    columnLabel: `FY${yy(fiscalYear)}`,
  });
}

function positionsByAgency(ctx: PlaceContext, b: Book): BudgetTable {
  const [first, last] = b.positionsByAgency;
  const column = yearColumn(ctx, b.id, first, POSITIONS_START, b.fiscalYear);
  return agencyTable(ctx, {
    ...at(ctx, b, first),
    lastPage: last,
    id: "positions-by-agency",
    measure: "positions",
    scope: "all_funds",
    dimension: "department",
    basisKey: BASIS.positions.key,
    precision: 0.01,
    title: "Permanent Full-Time Positions: By Agency",
    start: POSITIONS_START,
    columns: 4,
    column,
    columnLabel: `FY${yy(b.fiscalYear)}`,
    total: /^Grand Total$/,
  });
}

// ---- snapshots ----

const EDITION_NAMES: Record<Edition, { stageLabel: string; column: (fy: number) => string }> = {
  preliminary: {
    stageLabel: "Preliminary Budget (Department of Finance, introduced to the Board of Estimates)",
    column: (fy) => `Fiscal ${fy} Preliminary Budget: FY${yy(fy)}`,
  },
  recommended: {
    stageLabel: "Board of Estimates Recommendations (Executive Summary)",
    column: (fy) => `Fiscal ${fy} Executive Summary, Recommended Budget: FY${yy(fy)}`,
  },
  adopted: {
    stageLabel: "Summary of the Adopted Budget",
    column: (fy) => `Fiscal ${fy} Summary of the Adopted Budget: FY${yy(fy)}`,
  },
};

function bookSnapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const notes: string[] = [];

  const typeFund = typeFundTable(ctx, b);
  tables.push(typeFund);
  totals.push(totalOf(typeFund, BASIS.operatingAndCapital.text));

  const op = opFundsTable(ctx, b, b.fiscalYear);
  tables.push(op);
  totals.push(totalOf(op, BASIS.operating.text));

  // The type-of-fund table's Operating column must equal the operating table's total: the same
  // appropriation printed twice, which confirms the budget-year column.
  const opColumn = bookTable(ctx, {
    ...at(ctx, b, b.typeFund),
    id: "check-operating-column",
    measure: "spending",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.operating.key,
    precision: 1,
    title: "check",
    start: TYPE_FUND_START,
    end: /^Total$/,
    columns: 3,
    column: 0,
    columnLabel: "Operating",
  });
  if (opColumn.total.amount !== op.total.amount)
    throw new Error(
      `${b.id}: the type-of-fund table's Operating total ${opColumn.total.amount} is not the operating table's ${op.total.amount}`,
    );

  const agencies = agencySpendingTable(ctx, b);
  if (agencies) {
    tables.push(agencies);
    totals.push(totalOf(agencies, BASIS.operatingGross.text));
  } else
    notes.push(
      b.noAgencies ??
        (b.fiscalYear === 2025
          ? "No table by agency: the Fiscal 2025 books print the operating budget by pillar and then by agency, so an agency appears under several pillars and has no printed total of its own."
          : "No table by agency: this book prints one page per agency and no table that totals them."),
    );

  totals.push(
    lineTotal(typeFund, "General", {
      scope: "general_fund",
      basisKey: BASIS.operatingAndCapital.key,
      basis:
        "the General Fund's operating appropriation plus its PAYGO capital (the General row of the table by fund type, column Total)",
    }),
    lineTotal(op, "General", {
      scope: "general_fund",
      basisKey: BASIS.operating.key,
      basis:
        "the General Fund's operating appropriation (the General row of the Operating Funds table)",
    }),
  );

  const revenue = revenueTable(ctx, b);
  if (revenue) {
    tables.push(revenue);
    totals.push(totalOf(revenue, BASIS.generalFundRevenue.text));
  }
  const sources = revenueSourcesTable(ctx, b);
  if (sources) {
    tables.push(sources);
    totals.push(totalOf(sources, BASIS.allSources.text));
  }

  const posAgency = positionsByAgency(ctx, b);
  if (b.noPositionsByFund) {
    tables.push(posAgency);
    totals.push(totalOf(posAgency, BASIS.positions.text));
    notes.push(b.noPositionsByFund);
  } else {
    const posFund = positionsByFund(ctx, b, b.fiscalYear);
    tables.push(posFund, posAgency);
    totals.push(
      totalOf(posFund, BASIS.positions.text),
      lineTotal(posFund, "General", {
        scope: "general_fund",
        basisKey: BASIS.positions.key,
        basis: "permanent full-time positions funded by the General Fund (the General row)",
      }),
    );
  }
  notes.push(
    "Positions are permanent full-time positions, each counted as one, as the book prints them; they are not full-time equivalents of part-time or contractual staff.",
  );
  if (b.edition !== "adopted")
    notes.push(
      "The Department of Finance's Preliminary Budget and the Board of Estimates' recommended budget (the Executive Summary) are both proposals: the City Council passes the Ordinance of Estimates.",
    );

  return {
    id: `fy${b.fiscalYear}-${b.edition}`,
    fiscalYear: b.fiscalYear,
    stage: b.edition === "adopted" ? "adopted" : "proposed",
    stageLabel: EDITION_NAMES[b.edition].stageLabel,
    role: "budget_year",
    columnLabel: EDITION_NAMES[b.edition].column(b.fiscalYear),
    totals,
    tables,
    notes,
  };
}

/**
 * Fiscal 2024 adopted, as the Fiscal 2025 adopted book restates it: the Fiscal 2024 books are linked
 * only under www.baltimorecity.gov/media/, which robots.txt disallows.
 */
function restated2024(ctx: PlaceContext): BudgetSnapshot {
  const b = book("fy2025-adopted-summary");
  const page = 25;
  const plan = bookTable(ctx, {
    ...at(ctx, b, page),
    id: "operating-and-capital",
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS.operatingAndCapital.key,
    precision: 1,
    title: "Revenues and Expenditures: operating and capital plan",
    start: /^\s*Fiscal 2024\s+Fiscal 2025\s+Dollar\s+Percent\s*$/,
    end: /^Total$/,
    columns: 4,
    column: 0,
    columnLabel: "Fiscal 2024",
  });
  const op = opFundsTable(ctx, b, 2024, 27);
  if (plan.lines.find((l) => l.original === "Operating Plan")?.amount !== op.total.amount)
    throw new Error("fy2024: the Operating Plan is not the operating table's total");
  const pos = positionsByFund(ctx, b, 2024, 230);
  return {
    id: "fy2024-adopted",
    fiscalYear: 2024,
    stage: "adopted",
    stageLabel: "Adopted Budget (as restated in the Fiscal 2025 Summary of the Adopted Budget)",
    role: "prior_year_restated",
    columnLabel:
      "Fiscal 2025 Summary of the Adopted Budget: Fiscal 2024 (the prior year's adopted budget)",
    totals: [
      totalOf(plan, BASIS.operatingAndCapital.text),
      totalOf(op, BASIS.operating.text),
      lineTotal(op, "General", {
        scope: "general_fund",
        basisKey: BASIS.operating.key,
        basis:
          "the General Fund's operating appropriation (the General row of the Operating Funds table)",
      }),
      totalOf(pos, BASIS.positions.text),
      lineTotal(pos, "General", {
        scope: "general_fund",
        basisKey: BASIS.positions.key,
        basis: "permanent full-time positions funded by the General Fund (the General row)",
      }),
    ],
    tables: [plan, op, pos],
    notes: [
      'Restated from the Fiscal 2025 Summary of the Adopted Budget, whose Fiscal 2024 columns are the Fiscal 2024 adopted budget (its text: "a decrease of $149.4 million or 3.43% below the Fiscal 2024 Adopted Budget"). The Fiscal 2024 books themselves are linked only under www.baltimorecity.gov/media/, which robots.txt disallows for all agents, so they were not requested.',
      "Positions are permanent full-time positions, each counted as one, as the book prints them.",
    ],
  };
}

// ---- events ----

interface ScheduleEvent {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  row: string | null;
  quote: string;
  status?: BudgetEvent["status"];
}

function scheduleEvents(ctx: PlaceContext, b: Book, list: ScheduleEvent[]): BudgetEvent[] {
  const page = b.schedule;
  const table = `Fiscal ${b.fiscalYear} Budget Schedule`;
  return list.map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status ?? "scheduled",
      receipt: {
        ...at(ctx, b, page),
        table,
        row: e.row,
        column: e.kind === "fiscal_year_start" ? null : "Scheduled Date",
        quote: e.quote,
      },
    }),
  );
}

const FY_START_QUOTE = "at least five days before the start of the fiscal year, July 1.";

const SCHEDULE_NOTE =
  "Dates are from the book's budget calendar, whose column is headed \"Scheduled Date\"; they are recorded as scheduled. No source reachable from the workspace confirms each date as held: the City Council's legislative record (baltimore.legistar.com) answers with an Akamai 403.";

// ---- cycles ----

function cycle2024(ctx: PlaceContext): CycleDraft {
  return {
    cycle: "fy2024",
    cycleLabel: "Fiscal year 2024 (July 1, 2023 to June 30, 2024)",
    cadence: "annual",
    events: [],
    snapshots: [restated2024(ctx)],
    notes: [
      "Only the adopted budget, as the Fiscal 2025 adopted book restates it. The Fiscal 2024 Preliminary Budget, Executive Summary and Summary of the Adopted Budget are linked only under www.baltimorecity.gov/media/document/, which the host's robots.txt disallows for all agents.",
    ],
  };
}

function cycle2025(ctx: PlaceContext): CycleDraft {
  const s = book("fy2025-adopted-summary");
  return {
    cycle: "fy2025",
    cycleLabel: "Fiscal year 2025 (July 1, 2024 to June 30, 2025)",
    cadence: "annual",
    events: scheduleEvents(ctx, s, [
      {
        kind: "proposed_filed",
        date: "2024-04-01",
        label:
          "Department of Finance transmits the Fiscal 2025 Preliminary Budget to the Board of Estimates",
        row: "Preliminary Budget at BOE",
        quote: "Preliminary Budget at BOE Transmittal of Department of Finance April 1, 2024",
      },
      {
        kind: "proposed_released",
        date: "2024-04-03",
        label: "Budget Director presents the Preliminary Budget to the Board of Estimates",
        row: "Preliminary Budget Presented to BOE",
        quote: "Presentation on the Fiscal 2025 Preliminary Budget by April 3, 2024",
      },
      {
        kind: "hearing",
        date: "2024-04-17",
        label: "Board of Estimates special meeting with agency heads",
        row: "Special Meeting of the BOE",
        quote:
          "Special Meeting of the BOE Presentation of the Fiscal 2025 budget with agency April 17, 2024",
      },
      {
        kind: "hearing",
        date: "2024-04-17",
        label: "Board of Estimates Taxpayers' Night",
        row: "Taxpayer’s Night",
        quote:
          "Taxpayer’s Night Presentation of the Fiscal 2025 budget to the public, April 17, 2024",
      },
      {
        kind: "proposed_released",
        date: "2024-05-01",
        label:
          "Board of Estimates adopts the proposed Ordinance of Estimates (its recommended budget, the Executive Summary)",
        row: "Ordinance at BOE",
        quote: "Ordinance at BOE Board of Estimates adopts proposed Ordinance of May 1, 2024",
      },
      {
        kind: "proposed_filed",
        date: "2024-05-06",
        label: "Proposed Ordinance of Estimates introduced in the City Council",
        row: "Ordinance at City Council",
        quote: "Introduction of proposed Ordinance of Estimates to City May 6, 2024",
      },
      {
        kind: "hearing",
        date: "2024-05-16",
        label: "City Council Taxpayers' Night",
        row: "Taxpayers’ Night",
        quote:
          "Taxpayers’ Night Presentation of the Fiscal 2025 budget to the public, May 16, 2024",
      },
      {
        kind: "hearing",
        date: "2024-05-23",
        label: "City Council budget hearings with agencies (May 23 to June 6, 2024)",
        row: "Budget Hearings",
        quote: "Budget hearings with agency representatives to discuss May 23-June 6, 2024",
      },
      {
        kind: "fiscal_year_start",
        date: "2024-07-01",
        label: "Fiscal year 2025 begins",
        row: null,
        quote: FY_START_QUOTE,
        status: "held",
      },
    ]),
    snapshots: [
      bookSnapshot(ctx, book("fy2025-preliminary")),
      bookSnapshot(ctx, book("fy2025-executive-summary")),
      bookSnapshot(ctx, s),
    ],
    notes: [
      SCHEDULE_NOTE,
      'The calendar gives the Ordinance of Estimates\' passage only as "no later than June 26, 2024", a deadline; no adoption date is recorded.',
    ],
  };
}

function cycle2026(ctx: PlaceContext): CycleDraft {
  const s = book("fy2026-adopted-summary");
  return {
    cycle: "fy2026",
    cycleLabel: "Fiscal year 2026 (July 1, 2025 to June 30, 2026)",
    cadence: "annual",
    events: scheduleEvents(ctx, s, [
      {
        kind: "proposed_filed",
        date: "2025-04-02",
        label:
          "Department of Finance transmits the Fiscal 2026 Preliminary Budget to the Board of Estimates",
        row: "Preliminary Budget at BOE",
        quote: "Preliminary Budget at BOE Transmittal of Department of Finance April 2, 2025",
      },
      {
        kind: "proposed_released",
        date: "2025-04-02",
        label: "Budget Director presents the Preliminary Budget to the Board of Estimates",
        row: "Preliminary Budget Presented to BOE",
        quote: "Presentation on the Fiscal 2026 Preliminary Budget by April 2, 2025",
      },
      {
        kind: "hearing",
        date: "2025-04-23",
        label: "Board of Estimates special meeting with agency heads",
        row: "Special Meeting of the BOE",
        quote:
          "Special Meeting of the BOE Presentation of the Fiscal 2026 budget with agency April 23, 2025",
      },
      {
        kind: "hearing",
        date: "2025-04-23",
        label: "Board of Estimates Taxpayers' Night",
        row: "Taxpayer’s Night",
        quote:
          "Taxpayer’s Night Presentation of the Fiscal 2026 budget to the public, April 23, 2025",
      },
      {
        kind: "proposed_released",
        date: "2025-05-07",
        label:
          "Board of Estimates adopts the proposed Ordinance of Estimates (its recommended budget, the Executive Summary)",
        row: "Ordinance at BOE",
        quote: "Ordinance at BOE Board of Estimates adopts proposed Ordinance of May 7, 2025",
      },
      {
        kind: "proposed_filed",
        date: "2025-05-12",
        label: "Proposed Ordinance of Estimates introduced in the City Council",
        row: "Ordinance at City Council",
        quote: "Introduction of proposed Ordinance of Estimates to City May 12, 2025",
      },
      {
        kind: "hearing",
        date: "2025-05-15",
        label: "City Council Taxpayers' Night",
        row: "Taxpayers’ Night",
        quote:
          "Taxpayers’ Night Presentation of the Fiscal 2026 budget to the public, May 15, 2025",
      },
      {
        kind: "hearing",
        date: "2025-05-28",
        label: "City Council budget hearings with agencies (May 28 to June 4, 2025)",
        row: "Budget Hearings",
        quote: "Budget hearings with agency representatives to discuss May 28 - June 4, 2025",
      },
      {
        kind: "adopted",
        date: "2025-06-16",
        label: "City Council passes the Ordinance of Estimates",
        row: "Ordinance Passage",
        quote: "Passage of Ordinance of Estimates for Fiscal Year June 16, 2025",
      },
      {
        kind: "fiscal_year_start",
        date: "2025-07-01",
        label: "Fiscal year 2026 begins",
        row: null,
        quote: FY_START_QUOTE,
        status: "held",
      },
    ]),
    snapshots: [
      bookSnapshot(ctx, book("fy2026-preliminary")),
      bookSnapshot(ctx, book("fy2026-executive-summary")),
      bookSnapshot(ctx, s),
    ],
    notes: [SCHEDULE_NOTE],
  };
}

function cycle2027(ctx: PlaceContext): CycleDraft {
  const e = book("fy2027-executive-summary");
  return {
    cycle: "fy2027",
    cycleLabel: "Fiscal year 2027 (July 1, 2026 to June 30, 2027)",
    cadence: "annual",
    events: scheduleEvents(ctx, e, [
      {
        kind: "proposed_filed",
        date: "2026-04-01",
        label:
          "Department of Finance transmits and presents the Fiscal 2027 Preliminary Budget to the Board of Estimates",
        row: "Preliminary Budget Presented to BOE",
        quote: "Presentation on the Fiscal 2027. Transmittal of April 1, 2026",
      },
      {
        kind: "hearing",
        date: "2026-04-22",
        label: "Board of Estimates special meeting with agency heads",
        row: "Special Meeting of the BOE",
        quote:
          "Special Meeting of the BOE Presentation of the Fiscal 2027 budget with agency April 22, 2026",
      },
      {
        kind: "hearing",
        date: "2026-04-22",
        label: "Board of Estimates Taxpayers' Night",
        row: "Taxpayer’s Night",
        quote:
          "Taxpayer’s Night Presentation of the Fiscal 2027 budget to the public, April 22, 2026",
      },
      {
        kind: "proposed_released",
        date: "2026-05-06",
        label:
          "Board of Estimates adopts the proposed Ordinance of Estimates (its recommended budget, the Executive Summary)",
        row: "Ordinance at BOE",
        quote: "Ordinance at BOE Board of Estimates adopts proposed Ordinance of May 6, 2026",
      },
      {
        kind: "proposed_filed",
        date: "2026-05-11",
        label: "Proposed Ordinance of Estimates introduced in the City Council",
        row: "Ordinance at City Council",
        quote: "Introduction of proposed Ordinance of Estimates to City May 11, 2026",
      },
      {
        kind: "hearing",
        date: "2026-05-14",
        label: "City Council Taxpayers' Night",
        row: "Taxpayers’ Night",
        quote:
          "Taxpayers’ Night Presentation of the Fiscal 2027 budget to the public, May 14, 2026",
      },
      {
        kind: "hearing",
        date: "2026-05-27",
        label: "City Council budget hearings with agencies (May 27 to June 3, 2026)",
        row: "Budget Hearings",
        quote: "Budget hearings with agency representatives to discuss May 27 to June 3,",
      },
      {
        kind: "fiscal_year_start",
        date: "2026-07-01",
        label: "Fiscal year 2027 begins",
        row: null,
        quote: FY_START_QUOTE,
        status: "held",
      },
    ]),
    snapshots: [bookSnapshot(ctx, book("fy2027-preliminary")), bookSnapshot(ctx, e)],
    notes: [
      SCHEDULE_NOTE,
      'No adopted Fiscal 2027 budget is recorded: on 2026-12-12 the budget publications page lists no Fiscal 2027 Summary of the Adopted Budget (its Fiscal 2027 Agency Detail volumes are the Board of Estimates Recommendations edition), and the Ordinance of Estimates as passed is on baltimore.legistar.com, which answers with an Akamai 403. The calendar gives passage only as "No later than June 26, 2026".',
    ],
  };
}

export const BALTIMORE: PlaceBudgetSpec = {
  placeId: "2404000",
  placeName: "Baltimore",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => [cycle2027(ctx), cycle2026(ctx), cycle2025(ctx), cycle2024(ctx)],
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Census counts Baltimore City Public Schools as part of the city government ($2,007,774,000 of K-12 spending in 2024, largely paid from State aid); the City's budget holds only the City's own contribution to the schools.",
          "The budget includes the Water Utility Fund; Census counts the water utility outside general expenditure. Wastewater and stormwater (sewerage) are in both.",
          "The budget's capital plan ($831,747,000 for Fiscal 2024) appropriates projects, revenue and general obligation bonds and grants at the start of the year; Census counts capital outlay as it is spent, from this and earlier years' appropriations.",
          "The budget counts transfers between funds (the parking and hotel tax transfers to the General Fund, PAYGO capital from operating funds) in more than one fund; Census counts each dollar once. Internal service funds are outside the operating appropriation used here.",
          "The budget is restated from the Fiscal 2025 adopted book (the Fiscal 2024 books are under a robots.txt-disallowed path); it is a plan made before the year, and Census records spending after it.",
        ],
      },
    ],
    unavailable: null,
  },
};
