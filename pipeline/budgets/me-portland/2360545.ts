// Portland, Maine (city government, including the School Department's budget, which the City
// Council appropriates). Fiscal year July 1 to June 30. The City Manager submits a recommended
// budget in the spring (the "Blue Book"); the Council's Finance Committee reviews it, holds a public
// hearing and refers it to the Council (in some years as its own "Yellow Book"); the Council adopts
// the Appropriation Resolve in May or June.
//
// What is read (see ./documents.ts for where each file comes from):
// - Adopted, FY 2022 to 2027: each year's Appropriation Resolve, as the Finance Committee page links
//   it. Each file prints the budget's comparative summary (General Fund revenue by source, General
//   Fund spending by department with the County Tax and Metro Assessment, Enterprise Fund revenue
//   and spending by fund, School Department revenue and spending, and the City and City-and-Schools
//   totals) and, from FY 2024, the staffing page (FTE by department).
// - Proposed, FY 2026 and 2027: the City Manager's Recommended Budget Blue Book Summary, the same
//   summary and staffing page with the City Manager's figures.
// The stage comes from the edition: the Appropriation Resolve is the adopted budget, the City
// Manager's Recommended Budget the proposal. The summary's columns are headed only by the fiscal
// year ("FY26", "FY27 Budget", "CM Recommended FY27"), so each figure's column is recorded as
// "<document title>: <column header>". Each adopted file is also checked against the next year's
// resolve, which restates the year's budget (FY 2027, the latest, against the City Manager's
// recommendation, from which it must differ).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  DOCUMENTS,
  FINANCE_COMMITTEE_PAGE,
  recommendedFor,
  resolveFor,
  type Book,
} from "./documents.ts";
import {
  accountRows,
  cell,
  findRow,
  planRows,
  rowsTable,
  section,
  staffingRows,
  type Row,
  type TableSpec,
} from "./reader.ts";
import { itemAt, recordEntry } from "../../../shared/must.ts";

export { DOCUMENTS };

interface Edition {
  book: Book;
  /** The summary's title as printed. */
  summary: string;
  pages: number[];
  columns: number;
  /** The budget year's column (0-based) and its header as printed. */
  column: number;
  header: string;
  /** Rows printed without the percent change column. */
  shortRows?: RegExp;
  /** Rows printed with the oldest year's column blank. */
  blankFirst?: RegExp;
  /** The column restating the prior year's budget, for the next year's check. */
  priorColumn: number;
  hasSchools: boolean;
  staffing: { page: number; columns: number; column: number; header: string; title: string } | null;
}

const BAP = "Budget Appropriations & Comparative Summary";
const plan = (fy: number) => `Comparative Budget Plan FY ${fy}`;

const ADOPTED: Record<number, Edition> = {
  2027: {
    book: resolveFor(2027),
    summary: BAP,
    pages: [1, 2, 3, 4, 5],
    columns: 5,
    column: 2,
    header: "FY27 Budget",
    priorColumn: 1,
    hasSchools: true,
    staffing: { page: 7, columns: 5, column: 4, header: "FY27", title: "Authorized Employees" },
  },
  2026: {
    book: resolveFor(2026),
    summary: plan(2026),
    pages: [1, 2, 3, 4],
    columns: 4,
    column: 1,
    header: "FY26",
    priorColumn: 0,
    hasSchools: true,
    staffing: { page: 6, columns: 7, column: 5, header: "FY26", title: "FTE Reconciliation" },
  },
  2025: {
    book: resolveFor(2025),
    summary: plan(2025),
    pages: [1, 2, 3, 4, 5],
    columns: 4,
    column: 1,
    header: "FY25",
    priorColumn: 0,
    hasSchools: true,
    staffing: { page: 7, columns: 7, column: 5, header: "FY25", title: "Staffing FTE Change" },
  },
  2024: {
    book: resolveFor(2024),
    summary: plan(2024),
    pages: [1, 2, 3, 4, 5],
    columns: 4,
    column: 1,
    header: "FY24",
    shortRows: /^Fund Balance Use \/ \(Restoration\)$/,
    priorColumn: 0,
    hasSchools: true,
    staffing: { page: 7, columns: 7, column: 5, header: "FY24", title: "FY24 Staffing FTE Change" },
  },
  2023: {
    book: resolveFor(2023),
    summary: plan(2023),
    pages: [2, 3, 4, 5, 6, 7],
    columns: 4,
    column: 1,
    header: "FY23",
    priorColumn: 0,
    hasSchools: true,
    staffing: null,
  },
  2022: {
    book: resolveFor(2022),
    summary: plan(2022),
    pages: [2, 3, 4, 5, 6],
    columns: 5,
    column: 2,
    header: "FY22",
    priorColumn: 1,
    hasSchools: true,
    staffing: null,
  },
};

const PROPOSED: Record<number, Edition> = {
  2027: {
    book: recommendedFor(2027),
    summary: BAP,
    pages: [11, 12, 13, 14, 15],
    columns: 5,
    column: 2,
    header: "CM Recommended FY27",
    priorColumn: 1,
    hasSchools: true,
    staffing: {
      page: 18,
      columns: 7,
      column: 5,
      header: "CM Recommended FY27",
      title: "Authorized Employees",
    },
  },
  2026: {
    book: recommendedFor(2026),
    summary: plan(2026),
    pages: [11, 12, 13],
    columns: 5,
    column: 2,
    header: "FY26",
    shortRows: /^Total General Fund Expenditures$/,
    blankFirst: /^Fund Balance Use \/ \(Surplus\)$/,
    priorColumn: 1,
    hasSchools: false,
    staffing: {
      page: 16,
      columns: 8,
      column: 6,
      header: "FY26 CM Proposed",
      title: "FTE Reconciliation",
    },
  },
};

const KEY = {
  cityAndSchools: "city-and-schools",
  city: "city-funds",
  general: "general-fund-and-assessments",
  enterprise: "enterprise-funds",
  positionsAll: "city-employees",
  positionsGeneral: "general-fund-employees",
  positionsEnterprise: "enterprise-fund-employees",
};

const BASIS = {
  cityAndSchools:
    "Total City and Schools Expenditures: the General Fund with the County Tax and Metro Assessment, the Enterprise Funds (Fish Pier, Sewer, Stormwater, Jetport) and the School Department's budget, which the Council appropriates; debt service paid by the General Fund for School and Enterprise borrowing is charged back to those funds and so counted twice",
  city: "Total City Expenditures: the General Fund with the County Tax and Metro Assessment, and the Enterprise Funds (Fish Pier, Sewer, Stormwater, Jetport); the School Department is not included",
  general:
    "General Fund spending by department, plus the County Tax and the Metro (Greater Portland Transit District) assessment the City pays from the General Fund (Total General Fund and Assessments)",
  enterprise:
    "Enterprise Fund spending (Fish Pier, Sewer, Stormwater, Jetport), including the Jetport's anticipated surplus line",
  revenueGeneral:
    "Budgeted revenue estimate of the General Fund by source, including the property tax levy and the fund balance used (or restored); it equals General Fund spending with assessments",
  revenueEnterprise:
    "Budgeted revenue estimate of the Enterprise Funds by source, including fund balance used (or surplus)",
  positionsAll:
    "Total City Employees (FTE): General Fund departments and the Sewer, Stormwater and Jetport funds; School Department staff are not included",
  positionsGeneral: "General Fund FTE by department",
  positionsEnterprise: "Enterprise Fund FTE (Sewer, Stormwater, Jetport)",
};

const revenueTitle = (table: string) => `Budgeted revenue estimate (${table})`;

interface Read {
  rows: Row[];
  gfRevenue: Row[];
  gfSpending: Row[];
  entRevenue: Row[];
  entSpending: Row[];
  departments: Row[];
  funds: Row[];
  school: Row | null;
  city: Row;
  cityAndSchools: Row | null;
}

function readSummary(ctx: PlaceContext, e: Edition, column: number): Read {
  const rows = planRows(
    ctx,
    {
      doc: e.book.id,
      pages: e.pages,
      columns: e.columns,
      shortRows: e.shortRows,
      blankFirst: e.blankFirst,
    },
    e.hasSchools,
  );
  const gfRevenue = section(
    rows,
    /^City General Fund Revenues$/i,
    /^Total General Fund Revenues$/i,
  );
  const gfSpending = section(
    rows,
    /^(City )?General Fund Expenditures$/i,
    /^Total General Fund (and|&) Assessments$/i,
  );
  const entRevenue = section(
    rows,
    /^Enterprise Fund Revenues$/i,
    /^Total Enterprise Fund Revenues$/i,
  );
  const entSpending = section(
    rows,
    /^Enterprise Fund Expenditures$/i,
    /^Total Enterprise Fund Expenditures$/i,
  );
  const departments = accountRows(
    gfSpending.slice(0, -1),
    column,
    /^Total General Fund Expenditures$/i,
  );
  const funds = accountRows(entSpending.slice(0, -1), column, /^$/);
  const school = e.hasSchools
    ? itemAt(
        section(
          rows,
          /^School Department Expenditures$/i,
          /^(Total School Expenses|Public Schools)$/i,
        ),
        -1,
      )
    : null;
  return {
    rows,
    gfRevenue,
    gfSpending,
    entRevenue,
    entSpending,
    departments,
    funds,
    school,
    city: findRow(rows, /^Total City Expenditures$/i),
    cityAndSchools: e.hasSchools
      ? findRow(rows, /^Total City (and|&) Schools? Expenditures$/i)
      : null,
  };
}

const last = (rows: Row[]) => itemAt(rows, -1);

function snapshot(ctx: PlaceContext, e: Edition): BudgetSnapshot {
  const fy = e.book.fiscalYear;
  const r = readSummary(ctx, e, e.column);
  const columnLabel = `${e.book.title}: ${e.header}`;
  const base = (
    id: string,
    title: string,
  ): Omit<TableSpec, "measure" | "scope" | "dimension" | "basisKey"> => ({
    id,
    title,
    precision: 1,
    doc: e.book.id,
    pageLabel: (page) => `PDF page ${page} (${e.summary})`,
    column: e.column,
    columnLabel,
  });
  const t = (part: string) => `${e.summary}: ${part}`;
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];

  if (r.cityAndSchools && r.school) {
    const byFund = rowsTable(
      {
        ...base(
          "spending-city-and-schools-by-fund",
          t("Total City and Schools Expenditures by fund"),
        ),
        measure: "spending",
        scope: "all_funds",
        dimension: "fund",
        basisKey: KEY.cityAndSchools,
      },
      [last(r.gfSpending), ...r.funds, r.school],
      r.cityAndSchools,
    );
    tables.push(byFund);
    totals.push(totalOf(byFund, BASIS.cityAndSchools));
  }
  const cityTotal = rowsTable(
    {
      ...base("spending-city-total", t("Total City Expenditures")),
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: KEY.city,
    },
    [],
    r.city,
  );
  totals.push(totalOf(cityTotal, BASIS.city));

  const departments = rowsTable(
    {
      ...base("spending-general-fund-by-department", t("City General Fund Expenditures")),
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: KEY.general,
    },
    r.departments,
    last(r.gfSpending),
  );
  const enterprise = rowsTable(
    {
      ...base("spending-enterprise-funds-by-fund", t("Enterprise Fund Expenditures")),
      measure: "spending",
      scope: "non_general_fund",
      dimension: "fund",
      basisKey: KEY.enterprise,
    },
    r.funds,
    last(r.entSpending),
  );
  const gfRevenue = rowsTable(
    {
      ...base("revenue-general-fund-by-source", revenueTitle(t("City General Fund Revenues"))),
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: KEY.general,
    },
    r.gfRevenue.slice(0, -1),
    last(r.gfRevenue),
  );
  const entRevenue = rowsTable(
    {
      ...base("revenue-enterprise-funds-by-source", revenueTitle(t("Enterprise Fund Revenues"))),
      measure: "revenue",
      scope: "non_general_fund",
      dimension: "source",
      basisKey: KEY.enterprise,
    },
    r.entRevenue.slice(0, -1),
    last(r.entRevenue),
  );
  tables.push(departments, enterprise, gfRevenue, entRevenue);
  totals.push(
    totalOf(departments, BASIS.general),
    totalOf(enterprise, BASIS.enterprise),
    totalOf(gfRevenue, BASIS.revenueGeneral),
    totalOf(entRevenue, BASIS.revenueEnterprise),
  );

  if (e.staffing) {
    const s = e.staffing;
    const rows = staffingRows(ctx, e.book.id, s.page, s.columns);
    const SUB =
      /^(Total HHS:?|Health & Human Services|General Fund (Total|Subtotal):|Enterprise (Fund Total|Subtotal):)$/;
    const gfEnd = rows.findIndex((x) => /^General Fund (Total|Subtotal):$/.test(x.label));
    const entEnd = rows.findIndex((x) => /^Enterprise (Fund Total|Subtotal):$/.test(x.label));
    if (gfEnd < 0 || entEnd < gfEnd) throw new Error(`${e.book.id}: staffing subtotals not found`);
    const staffSpec = (id: string, title: string) => ({
      id,
      title,
      precision: 0.1,
      doc: e.book.id,
      pageLabel: (page: number) => `PDF page ${page} (${s.title})`,
      column: s.column,
      columnLabel: `${e.book.title}: ${s.header}`,
      measure: "positions" as const,
      dimension: "department" as const,
    });
    const gf = rowsTable(
      {
        ...staffSpec("positions-general-fund", `${s.title}: General Fund`),
        scope: "general_fund",
        basisKey: KEY.positionsGeneral,
      },
      rows.slice(0, gfEnd).filter((x) => !SUB.test(x.label)),
      itemAt(rows, gfEnd),
    );
    const ent = rows.slice(gfEnd + 1, entEnd).filter((x) => !SUB.test(x.label));
    const entTable = rowsTable(
      {
        ...staffSpec("positions-enterprise-funds", `${s.title}: Enterprise Funds`),
        scope: "non_general_fund",
        basisKey: KEY.positionsEnterprise,
      },
      ent,
      itemAt(rows, entEnd),
    );
    const all = rowsTable(
      {
        ...staffSpec("positions-all-funds", `${s.title}: Total City Employees`),
        scope: "all_funds",
        basisKey: KEY.positionsAll,
      },
      rows.slice(0, -1).filter((x) => !SUB.test(x.label)),
      last(rows),
    );
    tables.push(gf, entTable, all);
    totals.push(
      totalOf(all, BASIS.positionsAll),
      totalOf(gf, BASIS.positionsGeneral),
      totalOf(entTable, BASIS.positionsEnterprise),
    );
  }

  const adopted = e.book.stage === "adopted";
  return {
    id: `fy${fy}-${e.book.stage}`,
    fiscalYear: fy,
    stage: e.book.stage,
    stageLabel: adopted
      ? "Appropriation Resolve (City Council)"
      : "City Manager's Recommended Budget",
    role: "budget_year",
    columnLabel,
    totals,
    tables,
    notes: [
      adopted
        ? `The stage comes from the edition: the file is the City's "${e.book.title}", which prints the adopted budget's comparative summary. Its columns are headed only "${e.header}", so each figure's column is recorded as "${columnLabel}".`
        : `The stage comes from the edition: the City Manager's Recommended Budget ("Blue Book"). Its columns are headed "${e.header}", so each figure's column is recorded as "${columnLabel}".`,
      "General Fund departments are recorded at the department's own row; where a department prints its divisions, they were checked to add up exactly to that row.",
      "Revenue figures are the budget's estimates of revenue, not collections. The General Fund's sources include the property tax levy and the fund balance used, so General Fund revenue equals General Fund spending with assessments.",
      ...(e.hasSchools
        ? []
        : [
            "This edition's summary ends at Total City Expenditures and prints no School Department figures, so its all-funds spending is the City's own funds only.",
          ]),
      ...(e.staffing
        ? [
            "Positions are full-time equivalents from the staffing page; School Department staff are not included. Health and Human Services and the fund subtotals are left out of the lines so that nothing is counted twice.",
          ]
        : ["Positions are not recorded: this file prints no staffing page."]),
      ...(NOTES[`${fy}-${e.book.stage}`] ?? []),
    ],
  };
}

const NOTES: Record<string, string[]> = {
  "2027-adopted": [
    "The file prints a \"Final Valuation\" of $20,423,000,000 and a City tax rate of $5.95, set after the Council's vote; its figures differ from the City Manager's recommendation (Total City Expenditures $364,252,435 against $363,927,435 recommended; a property tax levy of $121,485,845 against $121,722,845), which the place file requires.",
  ],
  "2026-proposed": [
    "The Blue Book's summary heads its change column \"FY26-FC / FY25\"; its figures are the City Manager's recommendation (its property tax line, $115,430,182, equals the total of the Blue Book's \"Tax Levy by Budget Category, FY26 City Manager's Recommendation\"), and they differ from the adopted budget.",
  ],
  "2025-adopted": [
    "The file's pages are footed \"FY25-FC\" with the date May 16, 2024: the Finance Committee's recommendation of that day, which the Council adopted: its totals equal the FY 2025 budget as the FY 2026 resolve restates it, which the place file requires.",
  ],
  "2024-adopted": [
    'The file is the "Final Allowance" (footed July 17, 2023). The FY 2025 resolve restates the City\'s FY 2024 budget at the same figures, but the School Department at $144,594,517 (here $143,810,343), a later change to the school budget that is not recorded.',
  ],
  "2023-adopted": [
    "The FY 2024 resolve restates the City's FY 2023 budget and the School Department at the same figures.",
  ],
  "2022-adopted": [
    "The file's own Tax Rate Computation page gives the School Department $126,454,700 and a grand total of $394,671,001, while its comparative summary prints $125,154,700 and $393,371,001; the summary is recorded, and the FY 2023 resolve restates the school figure as $126,454,700. The City's own figures agree in both.",
  ],
};

/**
 * Each adopted file must be the adopted budget: the next year's resolve restates the year at the
 * same City figures (General Fund with assessments, Enterprise Funds, Total City Expenditures). The
 * latest year has no next resolve, so its figures must differ from the City Manager's
 * recommendation.
 */
function requireAdopted(ctx: PlaceContext, fy: number): void {
  const e = recordEntry(ADOPTED, fy);
  const mine = readSummary(ctx, e, e.column);
  const next = ADOPTED[fy + 1];
  const figures = (r: Read, col: number) => [
    cell(last(r.gfSpending), col),
    cell(last(r.entSpending), col),
    cell(r.city, col),
  ];
  const ours = figures(mine, e.column);
  if (next) {
    const restated = figures(readSummary(ctx, next, next.priorColumn), next.priorColumn);
    if (ours.join() !== restated.join())
      throw new Error(
        `FY ${fy}: the resolve's City totals ${ours.join(", ")} differ from the FY ${fy + 1} resolve's restated ${restated.join(", ")}`,
      );
    return;
  }
  const p = PROPOSED[fy];
  if (!p) throw new Error(`FY ${fy}: no next resolve and no recommendation to compare with`);
  const proposed = figures(readSummary(ctx, p, p.column), p.column);
  if (cell(mine.city, e.column) === proposed[2])
    throw new Error(
      `FY ${fy}: the resolve's Total City Expenditures equal the City Manager's recommendation`,
    );
}

const blueMemo = (quote: string) => ({
  doc: recommendedFor(2027).id,
  page: 2,
  pageLabel: "PDF page 2 (City Manager's transmittal memo)",
  table: "City Manager's transmittal memo",
  row: null,
  column: null,
  quote,
});

const committeePage = (quote: string) => ({
  doc: FINANCE_COMMITTEE_PAGE.id,
  page: null,
  pageLabel: "Finance Committee web page",
  table: "Finance Committee web page",
  row: null,
  column: null,
  quote,
});

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  if (fy === 2027)
    return [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2026-04-13",
        label: "City Manager submits the FY 2027 Recommended Budget to the Mayor and City Council",
        status: "held",
        receipt: blueMemo("Date: April 13, 2026 Re: City Manager’s FY27 Recommended Budget"),
      }),
      quotedEvent(ctx, {
        kind: "hearing",
        date: "2026-05-14",
        label:
          "Finance Committee public hearing and vote to refer the recommended budget to the City Council (as scheduled)",
        status: "scheduled",
        receipt: committeePage(
          "May 14, 2026 - Finance Committee - Budget Review Continues, review of final questions and answers, scheduled Public Hearing",
        ),
      }),
    ];
  if (fy === 2025)
    return [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2024-04-08",
        label:
          "City Manager's FY 2025 Recommended Budget presented to the City Council and referred to the Finance Committee",
        status: "held",
        receipt: committeePage(
          "presented to City Council and referred to Finance Committee on April 8, 2024",
        ),
      }),
      quotedEvent(ctx, {
        kind: "committee_report",
        date: "2024-05-16",
        label: "Finance Committee approves its recommended FY 2025 budget",
        status: "held",
        receipt: committeePage("approved unanimously by the Finance Committee on May 16, 2024"),
      }),
    ];
  return [];
}

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  requireAdopted(ctx, fy);
  const snapshots: BudgetSnapshot[] = [];
  const p = PROPOSED[fy];
  if (p) snapshots.push(snapshot(ctx, p));
  snapshots.push(snapshot(ctx, recordEntry(ADOPTED, fy)));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [
      "The date the City Council adopted the budget is not recorded: the resolve files print the budget's tables but not the vote, and the Council's agenda portal (CivicClerk) refuses Claude's agents in its robots.txt, so its minutes were not read.",
      ...(p
        ? []
        : [
            fy === 2025
              ? "The City Manager's FY 2025 Recommended Budget Blue Book is a scanned image, so the proposal is not recorded."
              : "The City Manager's recommended budget for this year is not recorded (its Blue Book prints the summary in another layout); only the adopted budget is.",
          ]),
    ],
  };
}

export const PORTLAND_ME: PlaceBudgetSpec = {
  placeId: "2360545",
  placeName: "Portland",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: [
    ...["Authorized Employees: General Fund", "Authorized Employees: Total City Employees"].map(
      (table) => ({
        doc: recommendedFor(2027).id,
        table,
        method: "pdftotext-raw" as const,
        reason:
          'pdfplumber spaces the first digit of some FTE figures on the FY 2027 Blue Book\'s staffing page from the rest ("1 82.0" for 182.0, "3 2.2" for 32.2); pdftotext -raw reads the rows whole',
      }),
    ),
    ...[
      "FTE Reconciliation: General Fund",
      "FTE Reconciliation: Enterprise Funds",
      "FTE Reconciliation: Total City Employees",
    ].map((table) => ({
      doc: recommendedFor(2026).id,
      table,
      method: "pdftotext-raw" as const,
      reason:
        'pdfplumber spaces the first digit of most three-digit FTE figures on the FY 2026 Blue Book\'s staffing page from the rest ("1 90.0" for 190.0); pdftotext -raw reads the rows whole',
    })),
    ...[
      "FY24 Staffing FTE Change: General Fund",
      "FY24 Staffing FTE Change: Total City Employees",
    ].map((table) => ({
      doc: resolveFor(2024).id,
      table,
      method: "pdftotext-raw" as const,
      reason:
        "pdfplumber reads the Assessor's row on the FY 2024 resolve's staffing page as \"5 .9 5 .9 5 .7\"; pdftotext -raw reads it whole",
    })),
  ],
  cycles: (ctx) => [2027, 2026, 2025, 2024, 2023, 2022].map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget counts debt service twice where the General Fund pays bonds for the School Department and the Enterprise Funds and charges them back; Census counts each payment once.",
          "The Enterprise Funds (sewer, stormwater, the Jetport and the fish pier) are in both: Census counts sewerage and airports as general functions.",
          "The County Tax and the Metro assessment are in the budget; Census counts them as payments to other governments.",
          "Capital projects paid from bonds (the Capital Improvement Plan) are outside the operating budget and in Census's spending; Census also counts spending from grants and special revenue funds the budget does not appropriate.",
          "The budget is the plan set before the year; Census records what was spent.",
        ],
      },
    ],
    unavailable: null,
  },
};
