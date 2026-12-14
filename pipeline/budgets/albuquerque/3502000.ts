// City of Albuquerque, New Mexico (3502000). The fiscal year runs July 1 to June 30 and is named
// for the year it ends: FY/27 is July 1, 2026 to June 30, 2027. Under the City Charter and Budget
// Ordinance the Mayor submits a proposed operating budget to the City Council by April 1; the
// Council's Committee of the Whole reviews it in April and May, and the full Council approves or
// amends it (by May 31, or the Mayor's proposal takes effect). The Department of Finance and
// Administrative Services' Office of Management and Budget publishes both editions as books:
// the "Proposed Budget" (April) and the "Approved Budget" (summer), each linked by name on
// cabq.gov (./documents.ts).
//
// The stage comes from the edition: each book's consolidation tables print it in their titles
// ("... - APPROVED BUDGET FY/27", "... - PROPOSED BUDGET FY/27"), which the reader requires on
// every page it reads, and the City links the book under that name.
//
// What is read from each book's Financial Consolidations ($000's; see ./books.ts):
// - Combined Appropriations by Fund Group and Department: all funds by department (the TOTAL
//   column, after the interfund elimination; the book's headline "Total Appropriations") and the
//   General Fund by department (GENERAL FUND column);
// - Combined Revenues by Fund Group and Source: revenue by source to TOTAL CURRENT RESOURCES, all
//   funds (TOTAL) and General Fund, recorded as "Budgeted revenue estimate (<table>)" under the
//   lead's revenue ruling (docs/budgets-requests.md);
// - Consolidated Revenues, Appropriations and Fund Balances: appropriations by fund, approved books
//   only (its column is headed "APPROPRIATION", which the stage check reads as the adopted word, so
//   a proposed book's column cannot be recorded under the proposed stage without an alias; not
//   asked, since the proposal's all-funds total is in its department table);
// - Full-Time Personnel Complement by Department, first page: budgeted permanent full-time positions
//   by fund, the budget-year column, and the General Fund's row.
//
// Dates come from each book's Budget Calendar of Events (dates planned ahead: "scheduled") and the
// Mayor's Office and City Council news releases on cabq.gov (what happened: "held"). The approved
// books print the appropriating resolution only as scanned pages (no text), so the adoption dates
// are not read from them. The Council's legislative records (cabq.legistar.com) answered this
// workspace with an Akamai "Access Denied" (HTTP 403) even for robots.txt, so they were not used.
import type { BudgetSnapshot, BudgetStage, BudgetTotal } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  firstColumnHeader,
  pageLabelOf,
  revenueTable,
  rowOf,
  rowTable,
  type RowTableSpec,
} from "./books.ts";
import { BOOKS, bookFor, DOCUMENTS, type BudgetBook } from "./documents.ts";

const SCALE = 1000;

const DEPARTMENTS: RowTableSpec = {
  start: /\bELIMINATION\b/,
  end: /^Grand Total$/,
  columns: 9,
  subtotal: /^Totals$/,
};

const FUNDS: RowTableSpec = {
  start: /BALANCE\s+REVENUE\s+APPROPRIATION\b/,
  end: /^Total All Funds$/,
  columns: 7,
  // "Enterprise Funds Subtotal", "Special Funds Included in General Appropriation Subtota" (cut
  // off), "Special Revenue Funds in General Appropriation Total" (FY 2025).
  subtotal: /Subtota\w*$|\bTotal$/,
};

const POSITIONS: RowTableSpec = {
  start: /^\s*COMPONENTS:/,
  end: /^TOTAL EMPLOYMENT$/,
  columns: 5,
  subtotal: /^Total /,
};

const BASIS = {
  allSpending:
    "Appropriations of every budgeted operating fund (the General Fund, special revenue funds in and outside the general appropriation, non-enterprise debt service, enterprise and internal service funds), as the Financial Consolidations' TOTAL column prints them: the combined total less the interfund elimination, which removes transfers, administrative overhead and payments in lieu of taxes between funds but not the internal service funds' charges to the other funds, so those are counted twice. Capital projects funded by general obligation bonds and other capital funds are appropriated outside the operating budget and are not included.",
  generalSpending:
    "General Fund (Fund 110) appropriations, including its transfers to other funds, as the GENERAL FUND column of the Combined Appropriations table prints them.",
  allRevenue:
    "Current resources (revenue) of every budgeted operating fund, the TOTAL column (after the interfund elimination), to TOTAL CURRENT RESOURCES: appropriated fund balance and fund adjustments are left out. The internal service funds' charges to other funds are included.",
  generalRevenue:
    "General Fund current resources, including transfers in, administrative overhead and payments in lieu of taxes from other funds, to TOTAL CURRENT RESOURCES; appropriated fund balance and fund adjustments are left out.",
  allPositions:
    "Budgeted permanent full-time positions of every fund (the Full-Time Personnel Complement's TOTAL EMPLOYMENT); temporary and seasonal employees, budgeted as fixed dollar amounts, are not included.",
  generalPositions:
    "Budgeted permanent full-time positions paid from the General Fund (the Full-Time Personnel Complement's General Fund row).",
} as const;

const yy = (fiscalYear: number) => String(fiscalYear % 100).padStart(2, "0");

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** The page must print the table's title with the book's edition and year, and its unit. */
function requireTitle(ctx: PlaceContext, b: BudgetBook, page: number, title: string): void {
  const text = collapse(ctx.pageText(b.id, page));
  if (!text.includes(title))
    throw new Error(`${b.id} p${page}: the page does not print "${title}"`);
  if (!/\(\$000'?s\)/i.test(text)) throw new Error(`${b.id} p${page}: no ($000's) unit printed`);
}

/** The positions table's budget-year column: its last three header words. */
function positionsColumn(ctx: PlaceContext, b: BudgetBook): string {
  const page = b.pages.positions;
  const text = ctx.pageText(b.id, page);
  if (!collapse(text).startsWith("FULL-TIME PERSONNEL COMPLEMENT BY DEPARTMENT"))
    throw new Error(`${b.id} p${page}: not the Full-Time Personnel Complement`);
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*TOTAL EMPLOYMENT:/.test(l));
  const header = lines
    .slice(0, at)
    .filter((l) => l.trim() !== "")
    .slice(-3)
    .map((l) => l.trim().split(/\s+/).at(-1));
  const want = [b.edition, "BUDGET", `FY/${yy(b.fiscalYear)}`];
  if (header.join(" ") !== want.join(" "))
    throw new Error(
      `${b.id} p${page}: last column is "${header.join(" ")}", expected "${want.join(" ")}"`,
    );
  return want.join(" ");
}

interface Read {
  snapshot: BudgetSnapshot;
}

function snapshotOf(ctx: PlaceContext, b: BudgetBook): Read {
  const edition = `${b.edition} BUDGET FY/${yy(b.fiscalYear)}`;
  const stage: BudgetStage = b.stage;
  const notes: string[] = [...b.notes];
  const meta = (
    id: string,
    page: number,
    title: string,
    rest: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ): TableMeta => ({
    id,
    ...rest,
    doc: b.id,
    page,
    pageLabel: pageLabelOf(ctx, b.id, page),
    title,
  });

  // Combined Appropriations by Fund Group and Department.
  const deptPage = b.pages.department;
  const deptTitle = `COMBINED APPROPRIATIONS BY FUND GROUP AND DEPARTMENT - ${edition}`;
  requireTitle(ctx, b, deptPage, deptTitle);
  const deptHeader = firstColumnHeader(ctx.pageText(b.id, deptPage));
  const deptAll = rowTable(ctx, {
    ...meta(`${b.id}-departments-all-funds`, deptPage, deptTitle, {
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "net-appropriations",
      precision: SCALE,
    }),
    spec: DEPARTMENTS,
    column: 0,
    columnLabel: deptHeader,
    scale: SCALE,
  });
  const deptGeneral = rowTable(ctx, {
    ...meta(`${b.id}-departments-general-fund`, deptPage, deptTitle, {
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "general-fund-appropriations",
      precision: SCALE,
    }),
    spec: DEPARTMENTS,
    column: 3,
    columnLabel: "GENERAL FUND",
    scale: SCALE,
  });
  const tables = [deptAll, deptGeneral];
  const totals: BudgetTotal[] = [
    totalOf(deptAll, BASIS.allSpending),
    totalOf(deptGeneral, BASIS.generalSpending),
  ];

  // Consolidated Revenues, Appropriations and Fund Balances (approved books).
  if (b.pages.funds !== null && stage === "adopted") {
    const page = b.pages.funds;
    const title = `CONSOLIDATED REVENUES, APPROPRIATIONS AND FUND BALANCES - ${edition}`;
    requireTitle(ctx, b, page, title);
    tables.push(
      rowTable(ctx, {
        ...meta(`${b.id}-funds`, page, title, {
          measure: "spending",
          scope: "all_funds",
          dimension: "fund",
          basisKey: "net-appropriations",
          precision: SCALE,
        }),
        spec: FUNDS,
        column: 2,
        columnLabel: "APPROPRIATION",
        scale: SCALE,
      }),
    );
  } else if (b.pages.funds !== null) {
    notes.push(
      `Appropriations by fund are not recorded for the proposal: the Consolidated Revenues, Appropriations and Fund Balances table (PDF page ${b.pages.funds}) heads its column "APPROPRIATION", which the stage check reads as the adopted stage's word. The proposal's all-funds total and its departments come from the Combined Appropriations table.`,
    );
  }

  // Combined Revenues by Fund Group and Source.
  if (b.pages.revenue !== null) {
    const page = b.pages.revenue;
    const printed = `COMBINED REVENUES BY FUND GROUP AND SOURCE - ${edition}`;
    requireTitle(ctx, b, page, printed);
    const title = `Budgeted revenue estimate (${printed})`;
    const header = firstColumnHeader(ctx.pageText(b.id, page));
    const read = (id: string, scope: "all_funds" | "general_fund", column: number, label: string) =>
      revenueTable(ctx, {
        ...meta(`${b.id}-${id}`, page, title, {
          measure: "revenue",
          scope,
          dimension: "source",
          basisKey: scope === "all_funds" ? "current-resources" : "general-fund-current-resources",
          precision: SCALE,
        }),
        aliases: { Pilot: "PILOT (payments in lieu of taxes)" },
        start: /\bELIMINATION\b/,
        column,
        columnLabel: label,
        scale: SCALE,
      });
    const revAll = read("revenue-all-funds", "all_funds", 0, header);
    const revGeneral = read("revenue-general-fund", "general_fund", 3, "GENERAL FUND");
    tables.push(revAll, revGeneral);
    totals.push(totalOf(revAll, BASIS.allRevenue), totalOf(revGeneral, BASIS.generalRevenue));
  }

  // Full-Time Personnel Complement by Department, by fund.
  const posPage = b.pages.positions;
  const posColumn = positionsColumn(ctx, b);
  const posMeta = meta(
    `${b.id}-positions`,
    posPage,
    "FULL-TIME PERSONNEL COMPLEMENT BY DEPARTMENT (by fund)",
    {
      measure: "positions",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "full-time-positions",
      precision: 0.01,
    },
  );
  const positions = rowTable(ctx, {
    ...posMeta,
    spec: POSITIONS,
    column: 4,
    columnLabel: posColumn,
    scale: 1,
  });
  tables.push(positions);
  totals.push(totalOf(positions, BASIS.allPositions));
  const general = rowOf(ctx.pageText(b.id, posPage), POSITIONS, /^General Fund$/).row;
  const generalCell = general.cells[4];
  if (generalCell === null || generalCell === undefined)
    throw new Error(`${b.id}: the General Fund positions row prints nothing in ${posColumn}`);
  totals.push({
    measure: "positions",
    scope: "general_fund",
    basisKey: "general-fund-full-time-positions",
    basis: BASIS.generalPositions,
    value: {
      amount: Number(generalCell.replace(/,/g, "")),
      receipt: {
        doc: b.id,
        page: posPage,
        pageLabel: posMeta.pageLabel,
        table: posMeta.title,
        row: general.label,
        column: posColumn,
      },
    },
  });

  return {
    snapshot: {
      id: `fy${b.fiscalYear}-${stage}`,
      fiscalYear: b.fiscalYear,
      stage,
      stageLabel: stage === "proposed" ? "Mayor's Proposed Budget" : "Approved Budget",
      role: "budget_year",
      columnLabel: edition,
      totals,
      tables,
      notes,
    },
  };
}

interface EventSpec {
  kind: CycleDraft["events"][number]["kind"];
  date: string;
  label: string;
  status: "held" | "scheduled";
  doc: string;
  /** A PDF page, or null for a news release (HTML). */
  page: number | null;
  table: string;
  quote: string;
}

function calendar(
  b: BudgetBook,
  kind: EventSpec["kind"],
  date: string,
  label: string,
  quote: string,
): EventSpec {
  return {
    kind,
    date,
    label,
    status: "scheduled",
    doc: b.id,
    page: b.pages.calendar,
    table: `Fiscal Year ${b.fiscalYear} Budget Calendar of Events`,
    quote,
  };
}

const book = (fy: number, stage: BudgetStage): BudgetBook => {
  const found = bookFor(fy, stage);
  if (!found) throw new Error(`No Albuquerque book for FY ${fy} ${stage}`);
  return found;
};

const PROPOSAL_FILED = "Proposed Budget Document Submitted to Council";

/** Each cycle's dates: the book calendars (scheduled) and the City's news releases (held). */
const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    calendar(
      book(2027, "proposed"),
      "proposed_filed",
      "2026-04-01",
      "Proposed budget to be submitted to the City Council (budget calendar)",
      `Apr 1 ${PROPOSAL_FILED}`,
    ),
    {
      kind: "committee_report",
      date: "2026-05-14",
      label: "City Council's Committee of the Whole moves forward a committee substitute budget",
      status: "held",
      doc: "news-2026-05-14-council",
      page: null,
      table: "City Council news release",
      quote:
        "May 14, 2026 ALBUQUERQUE, NM – Tonight, the Albuquerque City Council’s Committee of the Whole (COW) convened for its third meeting regarding the Fiscal Year 2027 (FY27) Operating Budget.",
    },
    calendar(
      book(2027, "adopted"),
      "adopted",
      "2026-05-18",
      "Final action by the full City Council (budget calendar)",
      "May 18 Scheduled Final Action by Full Council",
    ),
  ],
  2026: [
    {
      kind: "proposed_released",
      date: "2025-04-02",
      label: "Mayor's administration proposes the FY 2026 budget to the City Council",
      status: "held",
      doc: "news-2025-04-02-mayor",
      page: null,
      table: "Mayor's Office news release",
      quote:
        "April 02, 2025 Mayor Tim Keller’s administration proposed the Fiscal Year 2026 budget to City Council",
    },
    {
      kind: "adopted",
      date: "2025-05-19",
      label: "City Council approves the FY 2026 budget (R-25-132)",
      status: "held",
      doc: "news-2025-05-19-council",
      page: null,
      table: "City Council news release",
      quote:
        "May 19, 2025 ALBUQUERQUE – Today, the Albuquerque City Council voted to approve the City’s Fiscal Year 2026 budget through the passage of R-25-132",
    },
  ],
  2025: [
    {
      kind: "proposed_filed",
      date: "2024-04-01",
      label: "Mayor submits the proposed FY 2025 budget",
      status: "held",
      doc: "news-2024-04-01-mayor",
      page: null,
      table: "Mayor's Office news release",
      quote:
        "April 01, 2024 Today, Mayor Tim Keller submitted the proposed budget for Fiscal Year 2025.",
    },
    {
      kind: "adopted",
      date: "2024-05-20",
      label:
        'City Council passes the FY 2025 budget, as amended (the release of Tuesday, May 21, 2024 says "On Monday night")',
      status: "held",
      doc: "news-2024-05-21-council",
      page: null,
      table: "City Council news release",
      quote:
        "May 21, 2024 ALBUQUERQUE – On Monday night, the City Council moved and passed a balanced City Budget",
    },
    {
      kind: "fiscal_year_start",
      date: "2024-07-01",
      label: "FY 2025 budget takes effect",
      status: "scheduled",
      doc: "news-2024-05-21-council",
      page: null,
      table: "City Council news release",
      quote: "The $1.4 billion dollar FY 25 budget takes effect on July 1",
    },
  ],
  2024: [
    {
      kind: "proposed_filed",
      date: "2023-03-31",
      label: "Mayor submits the proposed FY 2024 budget",
      status: "held",
      doc: "news-2023-03-31-mayor",
      page: null,
      table: "Mayor's Office news release",
      quote:
        "March 31, 2023 Today, Mayor Tim Keller submitted a proposed budget for Fiscal Year 2024.",
    },
    calendar(
      book(2024, "adopted"),
      "adopted",
      "2023-05-15",
      "Final action by the full City Council (budget calendar)",
      "May 15 Scheduled Final Action by Full Council",
    ),
  ],
  2023: [
    calendar(
      book(2023, "proposed"),
      "proposed_filed",
      "2022-04-01",
      "Proposed budget to be submitted to the City Council (budget calendar)",
      `Apr 1 ${PROPOSAL_FILED}`,
    ),
    calendar(
      book(2023, "adopted"),
      "adopted",
      "2022-05-16",
      "Final action by the full City Council (budget calendar)",
      "May 16 Final Action by Full Council",
    ),
    {
      kind: "fiscal_year_start",
      date: "2022-07-01",
      label: "Fiscal Year 2023 begins",
      status: "scheduled",
      doc: "fy2023-adopted",
      page: 7,
      table: "Mayor's memorandum: Fiscal Year 2023 Approved Operating Budget",
      quote:
        "I am pleased to present the Approved Operating Budget for Fiscal Year 2023 that will begin on July 1, 2022.",
    },
  ],
  2022: [
    calendar(
      book(2022, "adopted"),
      "proposed_filed",
      "2021-04-01",
      "Proposed budget to be submitted to the City Council (budget calendar)",
      `Apr 1 ${PROPOSAL_FILED}`,
    ),
    calendar(
      book(2022, "adopted"),
      "adopted",
      "2021-05-17",
      "Final action by the full City Council (budget calendar)",
      "May 17 Final Action by Full Council",
    ),
    {
      kind: "fiscal_year_start",
      date: "2021-07-01",
      label: "Fiscal Year 2022 begins",
      status: "held",
      doc: "fy2022-adopted",
      page: 7,
      table: "Mayor's memorandum: Fiscal Year 2022 Approved Operating Budget",
      quote:
        "I am submitting the Approved Operating Budget for the fiscal year that began on July 1, 2021 (Fiscal Year 2022).",
    },
  ],
};

const CALENDAR_NOTE =
  "Dates marked scheduled come from the book's Budget Calendar of Events, which prints them as planned; the approved books print the Council's appropriating resolution only as scanned pages, and the Council's legislative records (cabq.legistar.com) refuse this workspace (HTTP 403), so the date the Council acted is recorded as scheduled unless a City news release says it happened.";

function cycle(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const books = BOOKS.filter((b) => b.fiscalYear === fiscalYear);
  const order = (b: BudgetBook) => (b.stage === "proposed" ? 0 : 1);
  const snapshots = books
    .sort((a, b) => order(a) - order(b))
    .map((b) => snapshotOf(ctx, b).snapshot);
  const notes = [CALENDAR_NOTE];
  if (!books.some((b) => b.stage === "proposed"))
    notes.push(
      fiscalYear === 2024
        ? "The FY 2024 Proposed Budget is not among the books cabq.gov links (the DFA documents folder lists proposed books for FY 2021, 2023, 2025, 2026 and 2027), so the proposal is not recorded; the Mayor's release of March 31, 2023 dates it."
        : `The FY ${fiscalYear} Proposed Budget is not among the books cabq.gov links, so the proposal is not recorded.`,
    );
  const events = (EVENTS[fiscalYear] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: e.page === null ? "news release" : pageLabelOf(ctx, e.doc, e.page),
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `FY/${yy(fiscalYear)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

export const ALBUQUERQUE: PlaceBudgetSpec = {
  placeId: "3502000",
  placeName: "Albuquerque",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => [2027, 2026, 2025, 2024, 2023, 2022].map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the Approved Budget is set in May 2023, before the year; Census counts what was spent in FY 2024.",
          "Internal service funds: the all-funds total includes $171,703,000 of internal service fund appropriations (risk management, group self-insurance, fleet, employee insurance and communications; FY 2024 Consolidated Revenues, Appropriations and Fund Balances, Internal Service Subtotal), which charge the other funds, so that spending is counted twice in the budget and once (or not at all) in Census.",
          "Debt service: $116,690,000 is appropriated to the non-enterprise debt service funds (same table), including the repayment of principal, which Census does not count as expenditure.",
          "Transit: the Transit Operating Fund's $51,223,000 appropriation is in the budget; Census counts transit systems outside general expenditure for this government.",
          "Capital: projects funded by general obligation bonds and other capital funds are appropriated outside the operating budget, while Census counts the year's capital outlay.",
          "Interfund transfers: the budget's TOTAL column is the fund groups' combined total less an interfund elimination ($91,458,000 in FY 2024's Grand Total), so the transfers it eliminates are counted once, as Census counts them.",
        ],
      },
    ],
    unavailable: null,
  },
};
