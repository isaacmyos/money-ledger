// City of Virginia Beach, Virginia (5182000). The fiscal year runs July 1 to June 30 and is named
// for the year it ends: FY 2026-27 is fiscal 2027. The City Manager presents the Proposed Resource
// Management Plan (Operating Budget, Capital Improvement Program and Executive Summary) to City
// Council in March; Council holds workshops and two public hearings in April, a reconciliation
// workshop in early May, and adopts the operating budget by ordinance in May. The operating budget
// counts the City and Virginia Beach City Public Schools together (the School Board's funds are
// appropriated by lump sum).
//
// What is read, from Budget and Management Services' Operating Budget books (./documents.ts): the
// Adopted Operating Budget for FY 2021-22 to FY 2026-27 and the City Manager's Proposed Operating
// Budget for FY 2026-27 (no earlier proposed book is posted; see the cycle notes). The stage of
// every figure comes from the book's edition (cover and running foot: "Adopted Operating Budget",
// "Proposed Operating Budget"), never from a column heading; each table's budget-year column is
// required to carry the same stage word and the book's fiscal year. From each book:
// - The "Expenditures and Revenues" summary (from FY 2026-27 "Fund Summary: Expenditures and
//   Revenues"), budget-year column: every fund's appropriation total (spending by fund, adding up
//   to the printed total appropriations for all funds), each fund's revenue total (budgeted revenue
//   by fund, adding up to the printed total revenue), the General Fund's appropriation units
//   (General Fund spending by department) and revenue sources (budgeted General Fund revenue by
//   source), and the all-funds block's net budget (total less internal service funds and interfund
//   transfers), which the book calls the City's operating budget. Revenue tables are labeled
//   "Budgeted revenue estimate (...)" under the lead's revenue ruling.
// - The appendix's Summary of Positions by Department (City departments' FTE, Schools excluded),
//   where its budget-year column is headed with the book's own edition (FY 2024-25 to FY 2026-27
//   adopted; see NOT_READ for the others).
// - Dates: the appropriation ordinance's adoption line and title (fiscal year start), and the
//   calendar in the appendix's Resource Management Process Overview (proposal presented, public
//   hearings, the vote), recorded as scheduled: the calendar lists the dates without saying they
//   took place.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { nameKey } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { readFundSummary, readPositions, type Figure, type Fund } from "./books.ts";
import { DOCUMENTS, bookFor, fyLabel, type Book } from "./documents.ts";
import { itemAt } from "../../../shared/must.ts";

const ADOPTED_YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;

/** Renames that need judgment: one appropriation unit printed two ways. */
const ALIASES: Readonly<Record<string, string>> = {
  "Commisioner of the Revenue": "Commissioner of the Revenue",
};

/** Where each table is, by book. Pages are PDF page indexes. */
interface Layout {
  /** The Expenditures and Revenues summary: first and last page. */
  summary: [number, number];
  /** The budget-year column's year as its header prints it ("FY 2026 - 2027", "FY22"). */
  year: string;
  /** The budget-year column's header as printed, the year line and the stage line joined. */
  column: string;
  /** The Summary of Positions by Department, or why it is not read. */
  positions: { page: number; column: number; header: string } | { skip: string };
}

const LAYOUTS: Record<string, Layout> = {
  "fy2027-adopted": {
    summary: [14, 28],
    year: "FY 2026 - 2027",
    column: "FY 2026 - 2027 Total Adopted",
    positions: { page: 365, column: 4, header: "Adopted Budget FY 2026-27" },
  },
  "fy2027-proposed": {
    summary: [15, 29],
    year: "FY 2026 - 2027",
    column: "FY 2026 - 2027 Total Proposed",
    positions: {
      skip: "The proposed book's Summary of Positions by Department heads its FY 2026-27 column \"Adopted Budget\" (a heading carried over from the adopted books); a column naming the other stage is not used, so the proposal's positions are not recorded.",
    },
  },
  "fy2026-adopted": {
    summary: [15, 29],
    year: "FY 2025 - 2026",
    column: "FY 2025 - 2026 Total Adopted",
    positions: { page: 346, column: 4, header: "Adopted Budget FY 2025-26" },
  },
  "fy2025-adopted": {
    summary: [13, 32],
    year: "FY 2024-25",
    column: "FY 2024-25 Adopted",
    positions: { page: 360, column: 4, header: "Adopted Budget FY 2024-25" },
  },
  "fy2024-adopted": {
    summary: [14, 35],
    year: "FY 2023‐24",
    column: "FY 2023‐24 Adopted",
    positions: {
      skip: 'The FY 2023-24 adopted book\'s Summary of Positions by Department heads its FY 2023-24 column "Proposed Budget"; a column naming the other stage is not used, so positions are not recorded for FY 2023-24.',
    },
  },
  "fy2023-adopted": {
    summary: [14, 36],
    year: "FY 2022-23",
    column: "FY 2022-23 Adopted",
    positions: {
      skip: "The FY 2022-23 adopted book prints no Summary of Positions by Department, so positions are not recorded for FY 2022-23.",
    },
  },
  "fy2022-adopted": {
    summary: [16, 34],
    year: "FY22",
    column: "FY22 Adopted",
    positions: {
      skip: "The FY 2021-22 adopted book's Summary of Positions by Department (PDF page 381) is a picture with no text, so positions are not recorded for FY 2021-22.",
    },
  },
};

/** "printed page 13", from the running foot ("FISCAL YEAR 2026-27   13   ADOPTED OPERATING BUDGET"). */
function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "");
  const foot = lines.at(-1) ?? "";
  const m = /^\s*(?:FISCAL YEAR|Fiscal Year)\s+\S+\s+(\d{1,3})\s{2,}\S/.exec(foot);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** The page's column headers must end with the book's year and its edition's stage word. */
function assertHeader(text: string, b: Book, l: Layout, page: number): void {
  const head = text.split("\n").slice(0, 12).join("\n");
  const years: string[] = head.match(/FY ?\d{2}(?:\d{2})?(?: ?[-‐] ?\d{2}(?:\d{2})?)?/g) ?? [];
  const word = b.stage === "proposed" ? "Proposed" : "Adopted";
  const stageLine = head
    .split("\n")
    .find((x) => /\b(Actuals?|Budget|Adopted|Amended)\s+(Adopted|Proposed)\s*$/.test(x));
  const lastWord = stageLine?.trim().split(/\s+/).at(-1);
  // The budget year is the latest year in the header (headers may print it on the first line).
  const ends = (y: string) => Number(y.slice(-2));
  const latest = [...years].sort((x, y) => ends(y) - ends(x))[0];
  if (
    !years.includes(l.year) ||
    latest === undefined ||
    ends(latest) !== ends(l.year) ||
    lastWord !== word
  )
    throw new Error(
      `${b.id} p${page}: the budget-year column is "${latest} ... ${lastWord}", expected "${l.year} ... ${word}"`,
    );
}

function meta(
  ctx: PlaceContext,
  b: Book,
  page: number,
  rest: Omit<TableMeta, "doc" | "page" | "pageLabel" | "aliases">,
): TableMeta {
  return { doc: b.id, page, pageLabel: pageLabelOf(ctx, b.id, page), aliases: ALIASES, ...rest };
}

function cite(m: TableMeta, row: string, column: string): BudgetCite {
  return {
    doc: m.doc,
    page: m.page,
    pageLabel: m.pageLabel,
    table: m.title,
    row,
    column,
  };
}

type Base = Omit<TableMeta, "doc" | "page" | "pageLabel" | "aliases">;

/** A table from figures read: zero rows are left out, as in the shared reader. */
function tableOf(
  ctx: PlaceContext,
  b: Book,
  base: Base,
  rows: { figure: Figure; name?: string }[],
  total: Figure,
  column: string,
): BudgetTable {
  const lines: BudgetLine[] = rows
    .filter((r) => r.figure.amount !== 0)
    .map((r) => {
      const m = meta(ctx, b, r.figure.page, base);
      const line = lineOf(m, r.figure.label, r.figure.amount, column);
      return r.name ? { ...line, name: r.name, key: nameKey(r.name) } : line;
    });
  return {
    id: base.id,
    measure: base.measure,
    scope: base.scope,
    dimension: base.dimension,
    basisKey: base.basisKey,
    precision: base.precision,
    title: base.title,
    total: {
      amount: total.amount,
      receipt: cite(meta(ctx, b, total.page, base), total.label, column),
    },
    lines,
  };
}

const KEEP_CAPS = new Set(["CBD", "CIP", "EMS", "FEMA", "ISF", "SOP", "SRF", "SSD", "TIF", "II"]);
const SMALL = new Set(["and", "of", "the", "for", "on"]);

/** A fund's name for its line: its heading, title-cased if printed in capitals, and its number. */
function fundName(f: Fund): string {
  const heading = f.heading.split(/\s{2,}/)[0]?.replace(/\s*&\s*/g, " and ") ?? f.heading;
  const tidy = /[a-z]/.test(heading)
    ? heading
    : heading
        .split(" ")
        .map((w, i) =>
          KEEP_CAPS.has(w)
            ? w
            : i > 0 && SMALL.has(w.toLowerCase())
              ? w.toLowerCase()
              : w.charAt(0) + w.slice(1).toLowerCase(),
        )
        .join(" ");
  return `${tidy} (fund ${f.code})`;
}

const SUMMARY_TITLE = "Expenditures and Revenues";

const BASIS = {
  net: "The net operating budget (the book's \"net budget\" or Net Appropriations): total appropriations of every fund in the operating budget, City and Virginia Beach City Public Schools, less internal service funds and interfund transfers, which would otherwise be counted twice. Capital projects appear only through the year's pay-as-you-go transfers to the capital projects funds; the Capital Improvement Program's bond-funded appropriations are outside it.",
  gross:
    "Total appropriations for all funds in the operating budget (City and Virginia Beach City Public Schools), counting interfund transfers and internal service funds, so a dollar moved between funds is counted in each; the sum of every fund's appropriation total.",
  generalFund:
    "General Fund appropriation units, including the transfer to other funds (the School Operating Fund's local share among them), debt service and reserves.",
  netRevenue:
    'Budgeted revenue estimate (Expenditures and Revenues: net budget revenues): total revenue of every fund less internal service funds and interfund transfers. It includes the use of fund balances ("Specific Fund Reserves").',
  grossRevenue:
    'Budgeted revenue estimate (Expenditures and Revenues: total revenue by fund): every fund\'s revenue total, including transfers in from other funds, internal service fund charges and the use of fund balances ("Specific Fund Reserves").',
  generalFundRevenue:
    'Budgeted revenue estimate (Expenditures and Revenues: General Fund revenue sources): the General Fund\'s revenue by source, including transfers in and the use of fund balance ("Specific Fund Reserves").',
  positions:
    "Full-time-equivalent positions of the City's departments in the Summary of Positions by Department, all funds; Virginia Beach City Public Schools' positions are not in it.",
};

function snapshot(ctx: PlaceContext, fy: number, stage: "proposed" | "adopted"): BudgetSnapshot {
  const b = bookFor(fy, stage);
  const l = LAYOUTS[b.id];
  if (!l) throw new Error(`No layout for ${b.id}`);
  const pages = [];
  for (let p = l.summary[0]; p <= l.summary[1]; p++) {
    const text = ctx.pageText(b.id, p);
    assertHeader(text, b, l, p);
    pages.push({ page: p, text });
  }
  const s = readFundSummary(pages, b.id);
  const column = l.column;
  const notes: string[] = [
    `Read from the ${b.edition} (${b.title}); the stage is the book's edition.`,
  ];

  // The all-funds block must hold together: total less the two deductions is the net budget.
  const [isfA, isfR] = s.lessInternalService;
  const [trA, trR] = s.lessTransfers;
  if (s.totalAppropriations.amount - isfA.amount - trA.amount !== s.netAppropriations.amount)
    throw new Error(`${b.id}: total appropriations less the deductions is not the net budget`);
  if (s.totalRevenue.amount - isfR.amount - trR.amount !== s.netRevenue.amount)
    throw new Error(`${b.id}: total revenue less the deductions is not the net revenue`);

  const withAppropriation = s.funds.filter((f) => f.appropriationTotal !== null);
  const withRevenue = s.funds.filter((f) => f.revenueTotal !== null);
  const byFund = tableOf(
    ctx,
    b,
    {
      id: "appropriations-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "vb-total-appropriations",
      precision: 1,
      title: `${SUMMARY_TITLE}: appropriation totals by fund`,
    },
    withAppropriation.map((f) => ({ figure: f.appropriationTotal as Figure, name: fundName(f) })),
    s.totalAppropriations,
    column,
  );
  const revenueByFund = tableOf(
    ctx,
    b,
    {
      id: "revenue-by-fund",
      measure: "revenue",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "vb-total-revenue",
      precision: 1,
      title: `Budgeted revenue estimate (${SUMMARY_TITLE}: revenue totals by fund)`,
    },
    withRevenue.map((f) => ({ figure: f.revenueTotal as Figure, name: fundName(f) })),
    s.totalRevenue,
    column,
  );
  const gf = s.funds.filter((f) => f.code === "100");
  if (gf.length !== 1) throw new Error(`${b.id}: ${gf.length} General Funds`);
  const general = itemAt(gf, 0);
  if (!general.appropriationTotal || !general.revenueTotal)
    throw new Error(`${b.id}: the General Fund has no totals`);
  const gfSpending = tableOf(
    ctx,
    b,
    {
      id: "general-fund-by-appropriation-unit",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "vb-general-fund-appropriations",
      precision: 1,
      title: `${SUMMARY_TITLE}: General Fund appropriation units`,
    },
    general.appropriations.map((figure) => ({ figure })),
    general.appropriationTotal,
    column,
  );
  const gfRevenue = tableOf(
    ctx,
    b,
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "vb-general-fund-revenue",
      precision: 1,
      title: `Budgeted revenue estimate (${SUMMARY_TITLE}: General Fund revenue sources)`,
    },
    general.revenues.map((figure) => ({ figure })),
    general.revenueTotal,
    column,
  );

  const printed = (f: Figure, title: string): BudgetTotal["value"] => {
    const m = meta(ctx, b, f.page, {
      id: "all-funds",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "x",
      precision: 1,
      title,
    });
    return { amount: f.amount, receipt: cite(m, f.label, column) };
  };
  const totals: BudgetTotal[] = [
    {
      measure: "spending",
      scope: "all_funds",
      basisKey: "vb-net-budget",
      basis: BASIS.net,
      value: printed(s.netAppropriations, `${SUMMARY_TITLE}: All Funds`),
    },
    totalOf(byFund, BASIS.gross),
    totalOf(gfSpending, BASIS.generalFund),
    {
      measure: "revenue",
      scope: "all_funds",
      basisKey: "vb-net-revenue",
      basis: BASIS.netRevenue,
      value: printed(s.netRevenue, `Budgeted revenue estimate (${SUMMARY_TITLE}: All Funds)`),
    },
    totalOf(revenueByFund, BASIS.grossRevenue),
    totalOf(gfRevenue, BASIS.generalFundRevenue),
  ];
  const tables = [byFund, gfSpending, revenueByFund, gfRevenue];
  notes.push(
    `The net budget is total appropriations ($${s.totalAppropriations.amount.toLocaleString("en-US")}) less internal service funds ($${isfA.amount.toLocaleString("en-US")}) and interfund transfers ($${trA.amount.toLocaleString("en-US")}), as the book prints them; the place file checks the subtraction.`,
  );

  if ("skip" in l.positions) notes.push(l.positions.skip);
  else {
    const p = l.positions;
    const text = ctx.pageText(b.id, p.page);
    // The column's header, three lines in the book: the stage word, "Budget", the fiscal year.
    const head = text.split("\n").slice(0, 12);
    const most = (re: RegExp) =>
      head.map((x) => x.match(re) ?? []).sort((x, y) => y.length - x.length)[0] ?? [];
    const stageWord = most(/\b(Adopted|Amended|Proposed)\b/g)[p.column];
    const year = most(/FY 20\d\d-\d\d/g)[p.column];
    if (`${stageWord} Budget ${year}` !== p.header)
      throw new Error(
        `${b.id} positions: column ${p.column} is "${stageWord} Budget ${year}", expected "${p.header}"`,
      );
    if (!p.header.startsWith(b.stage === "proposed" ? "Proposed" : "Adopted"))
      throw new Error(`${b.id} positions: "${p.header}" does not name the book's edition`);
    const read = readPositions(p.page, text, p.column, `${b.id} positions`);
    const positions = tableOf(
      ctx,
      b,
      {
        id: "positions-by-department",
        measure: "positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: "vb-city-positions",
        precision: 0.01,
        title: "Summary of Positions by Department",
      },
      read.rows.map((figure) => ({ figure })),
      read.total,
      p.header,
    );
    tables.push(positions);
    totals.push(totalOf(positions, BASIS.positions));
  }
  for (const t of s.textLines) notes.push(`Text line in the summary, read as no figure: ${t}`);

  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel:
      stage === "proposed"
        ? "City Manager's Proposed Operating Budget"
        : "Adopted Operating Budget",
    role: "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes: [...notes, ...(NOTES[b.id] ?? [])],
  };
}

const NOTES: Record<string, string[]> = {
  "fy2023-adopted": [
    "The General Fund's 52 appropriation units add up to $1,332,716,686, $2 less than the printed General Fund Appropriation Totals ($1,332,716,688), a rounding difference in the book; the printed total is recorded.",
  ],
};

/** An event quoted from a page of a book. */
function bookEvent(
  ctx: PlaceContext,
  doc: string,
  page: number,
  table: string,
  e: Pick<BudgetEvent, "kind" | "date" | "label" | "status">,
  quote: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    ...e,
    receipt: {
      doc,
      page,
      pageLabel: pageLabelOf(ctx, doc, page),
      table,
      row: null,
      column: null,
      quote,
    },
  });
}

const CALENDAR = "Resource Management Process Overview: calendar";
const ORDINANCE = "An Ordinance Making Appropriations for the Fiscal Year";

interface Dates {
  doc: string;
  calendar: number;
  /** [date, quote] */
  proposed: [string, string];
  /** [date, quote, page (when not the calendar's first page)] */
  hearings: [string, string, number?][];
  /** The ordinance's adoption line, or the calendar's vote where the line prints no full date. */
  adopted: { page: number; date: string; quote: string; from: "ordinance" | "calendar" };
  ordinance: number;
}

const HEARING = "Public Hearing to allow citizens to make comments regarding the Proposed Resource";

const DATES: Record<number, Dates> = {
  2027: {
    doc: "fy2027-adopted",
    calendar: 353,
    proposed: [
      "2026-03-24",
      "03/24/26 Adoption of Schools Operating Budget and Capital Improvement Program by the School Board. Proposed Resource Management Plan is presented to the City Council.",
    ],
    hearings: [["2026-04-15", `04/15/26 ${HEARING}`]],
    adopted: {
      page: 305,
      date: "2026-05-12",
      quote:
        "Adopted by the Council of the City of Virginia Beach, Virginia, on the 12th day of May 2026.",
      from: "ordinance",
    },
    ordinance: 302,
  },
  2026: {
    doc: "fy2026-adopted",
    calendar: 336,
    proposed: [
      "2025-03-25",
      "03/25/25 Proposed Resource Management Plan is presented to the City Council.",
    ],
    hearings: [
      ["2025-04-16", `04/16/25 ${HEARING}`],
      ["2025-04-22", `04/22/25 ${HEARING}`],
    ],
    adopted: {
      page: 289,
      date: "2025-05-13",
      quote:
        "Adopted by the Council of the City of Virginia Beach, Virginia, on the 13 day of May, 2025.",
      from: "ordinance",
    },
    ordinance: 286,
  },
  2025: {
    doc: "fy2025-adopted",
    calendar: 349,
    proposed: [
      "2024-03-19",
      "03/19/24 Proposed Resource Management Plan is presented to the City Council.",
    ],
    hearings: [
      ["2024-04-17", `04/17/24 ${HEARING}`],
      ["2024-04-23", `04/23/24 ${HEARING}`, 350],
    ],
    adopted: {
      page: 308,
      date: "2024-05-14",
      quote:
        "Adopted by the Council of the City of Virginia Beach, Virginia, on the 14 day of May, 2024.",
      from: "ordinance",
    },
    ordinance: 305,
  },
  2024: {
    doc: "fy2024-adopted",
    calendar: 422,
    proposed: [
      "2023-03-21",
      "03/21/23 Proposed Resource Management Plan is presented to the City Council.",
    ],
    hearings: [
      ["2023-04-19", `04/19/23 ${HEARING}`],
      ["2023-04-25", `04/25/23 ${HEARING}`],
    ],
    adopted: {
      page: 330,
      date: "2023-05-09",
      quote:
        "Adopted by the Council of the City of Virginia Beach, Virginia, on the 9th day of May, 2023.",
      from: "ordinance",
    },
    ordinance: 326,
  },
  2023: {
    doc: "fy2023-adopted",
    calendar: 357,
    proposed: [
      "2022-03-22",
      "03/22/22 - Proposed Resource Management Plan is presented to the City Council",
    ],
    hearings: [
      ["2022-04-20", `04/20/22 - ${HEARING}`],
      ["2022-04-26", `04/26/22 - ${HEARING}`],
    ],
    adopted: {
      page: 357,
      date: "2022-05-10",
      quote: "05/10/22 - Vote on the Resource Management Plan",
      from: "calendar",
    },
    ordinance: 309,
  },
  2022: {
    doc: "fy2022-adopted",
    calendar: 370,
    proposed: [
      "2021-03-23",
      "03/23/21 - Proposed Resource Management Plan is presented to the City Council.",
    ],
    hearings: [
      ["2021-04-21", `04/21/21 - ${HEARING}`],
      ["2021-04-27", `04/27/21 - ${HEARING}`],
    ],
    adopted: {
      page: 370,
      date: "2021-05-11",
      quote: "05/11/21 - Vote on the Resource Management Plan.",
      from: "calendar",
    },
    ordinance: 324,
  },
};

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const d = DATES[fy];
  if (!d) throw new Error(`No dates for FY ${fy}`);
  const out: BudgetEvent[] = [
    bookEvent(
      ctx,
      d.doc,
      d.calendar,
      CALENDAR,
      {
        kind: "proposed_filed",
        date: d.proposed[0],
        label: "Proposed Resource Management Plan presented to the City Council",
        status: "scheduled",
      },
      d.proposed[1],
    ),
    ...d.hearings.map(([date, quote, page], i) =>
      bookEvent(
        ctx,
        d.doc,
        page ?? d.calendar,
        CALENDAR,
        {
          kind: "hearing",
          date,
          label: `Public hearing on the Proposed Resource Management Plan${d.hearings.length > 1 ? ` (${i + 1} of 2)` : ""}`,
          status: "scheduled",
        },
        quote,
      ),
    ),
    d.adopted.from === "ordinance"
      ? bookEvent(
          ctx,
          d.doc,
          d.adopted.page,
          ORDINANCE,
          {
            kind: "adopted",
            date: d.adopted.date,
            label: "City Council adopts the operating budget appropriation ordinance",
            status: "held",
          },
          d.adopted.quote,
        )
      : bookEvent(
          ctx,
          d.doc,
          d.adopted.page,
          CALENDAR,
          {
            kind: "adopted",
            date: d.adopted.date,
            label: "City Council vote on the Resource Management Plan",
            status: "scheduled",
          },
          d.adopted.quote,
        ),
    bookEvent(
      ctx,
      d.doc,
      d.ordinance,
      ORDINANCE,
      {
        kind: "fiscal_year_start",
        date: `${fy - 1}-07-01`,
        label: `Fiscal year ${fy - 1}-${String(fy).slice(2)} begins`,
        status: "held",
      },
      `BEGINNING JULY 1, ${fy - 1} AND ENDING JUNE 30, ${fy}`,
    ),
  ];
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "The City Manager's Proposed Operating Budget is no longer linked from the City's pages; it was read from Budget and Management Services' document folder for proposed budgets, where the City's May 12, 2026 news post links the Council's FY 2026-27 reconciliation document.",
    "The adopted book's calendar lists the second public hearing on 04/22/26, while the City's April 6, 2026 news post and the Executive Summary's schedule put it on Tuesday, April 21; it is not recorded.",
    "The net budget rose $2,601,474 from the proposal ($2,883,974,039) to the adoption ($2,886,575,513), the total of City Council's reconciliation changes to the operating budget.",
  ],
  2026: [
    "No proposed book for FY 2025-26 or earlier is posted: the budget archive links only the adopted books, and the proposed-budget folder holds only the current cycle's documents.",
  ],
  2025: [
    "The calendar lists the vote on 05/13/24; the appropriation ordinance says it was adopted on May 14, 2024, which is recorded.",
  ],
  2023: [
    'The appropriation ordinance in the adopted book leaves its adoption day blank ("on the day of May, 2022"), so the vote is recorded from the calendar as scheduled.',
  ],
  2022: [
    'The appropriation ordinance\'s adoption line is cut off at the page edge ("on the 11th"), so the vote is recorded from the calendar as scheduled.',
  ],
};

const COMMON_NOTES = [
  "Virginia Beach's operating budget includes Virginia Beach City Public Schools: the School Operating Fund and the School Board's other funds are appropriated in the same ordinance (by lump sum), and the General Fund's transfer to other funds carries the local share of school funding.",
  "Dates from the Resource Management Process Overview's calendar are recorded as scheduled: the calendar lists them without saying they took place. Adoption is recorded as held where the appropriation ordinance prints its adoption date.",
];

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const snapshots = [snapshot(ctx, fy, "adopted")];
  if (fy === 2027) snapshots.unshift(snapshot(ctx, fy, "proposed"));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const VIRGINIA_BEACH: PlaceBudgetSpec = {
  placeId: "5182000",
  placeName: "Virginia Beach",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => ADOPTED_YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The figure compared is the net operating budget, which already leaves out internal service funds and interfund transfers (FY 2023-24 adopted: $266,328,271 and $668,045,496 of the $3,480,472,315 total appropriations).",
          "The budget is a plan adopted before the year; Census counts what was spent.",
          "The operating budget includes the water and sewer, stormwater, waste management and parking enterprise funds; Census reports water utility spending outside general expenditure.",
          "Capital spending: the operating budget carries only the year's pay-as-you-go transfers to the capital projects funds; Census counts the year's capital outlay, much of it funded by bonds appropriated in the Capital Improvement Program, in this and earlier years.",
          "Virginia Beach City Public Schools are in both (Census counts a Virginia city's school system with the city).",
          "Grants and other money appropriated outside the annual ordinance during the year are in Census's spending and not in the adopted budget.",
        ],
      },
    ],
    unavailable: null,
  },
};
