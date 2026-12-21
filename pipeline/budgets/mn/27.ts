// Minnesota (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// Legislature appropriates a two-year budget in odd-numbered years: the Governor recommends it in
// January (revised in March after the February forecast), the Legislature passes the omnibus
// budget bills by the end of the session (or in a special session), and the Governor signs them.
// Supplemental budgets in even-numbered years amend the biennium; they are not recorded here.
//
// Figures come from Minnesota Management and Budget's Consolidated Fund Statement (CFS, read by
// ./cfs.ts): the Governor's recommendation edition is the proposal, and the end-of-session
// edition is the enacted budget. Each edition prints both years of the biennium in its own column,
// so each year is its own snapshot. Pages are PDF indexes; pageLabel gives the printed folio.
//
// MMB's column headers abbreviate the stage ("Governor's Rec 2026", "EOS 25 Fcst 2026"); the
// budgets lead approved them as stage labels (lib/stage-aliases.ts, docs/budgets-requests.md).
//
// Ported from the Minnesota Money Ledger (github: minnesota-money-ledger), whose budget figures are
// (a) the end-of-2026-session General Fund balance analysis, printed as biennial totals after the
// 2026 supplemental budget, and (b) the Open Checkbook "State Budgets" dashboard's current budgets
// by agency. Neither is recorded here: a biennial total is not a fiscal-year figure, a supplemental
// amends the adopted budget rather than adopting it, and the dashboard's current budget is an
// amended budget with no downloadable file to fingerprint. The same budgets are read instead from
// MMB's per-year statements below.
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  BIENNIUM_COLUMN,
  cfsTable,
  groupCfsRows,
  readCfsRows,
  type CfsRow,
  type CfsTableMeta,
} from "./cfs.ts";
import { itemAt, must } from "../../../shared/must.ts";

const MMB = "Minnesota Management and Budget";
const REVISOR = "Minnesota Office of the Revisor of Statutes";
const TERMS =
  "Public record published by the State of Minnesota; no license stated, reused as a public record with attribution";
const STAT = "https://mn.gov/mmb-stat/documents/budget/operating-budget";
const LAWS = "https://www.revisor.mn.gov/laws";

/** One edition of the Consolidated Fund Statement and where its summary pages are. */
interface Statement {
  id: string;
  title: string;
  url: string;
  file: string;
  coversYear: number;
  /** "Revenues and Expenditures by Fund" pages. */
  fund: number[];
  /** "Revenues by Category/Expenditures by Bill Area". */
  area: number[];
  /** "Revenues by Category and Expenditures by Bill Area and Agency". */
  agency: number[];
  /** The General Fund's own statement, "General (1000)". */
  general: number[];
  /** The headers of the biennium's two columns, as printed. */
  columns: [string, string];
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const STATEMENTS = {
  gov25: {
    id: "cfs-gov-2025",
    title: "2025 Governor's Recommendations - Consolidated Fund Statement",
    url: `${STAT}/gov-rec/jan25/gov25-cfs.pdf`,
    file: "gov25-cfs.pdf",
    coversYear: 2027,
    fund: range(5, 8),
    area: [9],
    agency: range(11, 17),
    general: range(18, 23),
    columns: ["Governor's Rec 2026", "Governor's Rec 2027"],
  },
  eos25: {
    id: "cfs-eos-2025",
    title: "End of 2025 Legislative Session - Consolidated Fund Statement",
    url: `${STAT}/enacted/2025/eos25-cfs-revised.pdf`,
    file: "eos25-cfs-revised.pdf",
    coversYear: 2027,
    fund: range(5, 8),
    area: [9],
    agency: range(11, 17),
    general: range(18, 23),
    columns: ["EOS 25 Fcst 2026", "EOS 25 Fcst 2027"],
  },
  gov23: {
    id: "cfs-gov-2023",
    title: "2023 Governor's Recommendations - Consolidated Fund Statement",
    url: `${STAT}/gov-rec/jan23/govrec23-cfs.pdf`,
    file: "govrec23-cfs.pdf",
    coversYear: 2025,
    fund: range(5, 8),
    area: [9],
    agency: range(11, 16),
    general: range(17, 22),
    columns: ["Governor's Rec 2024", "Governor's Rec 2025"],
  },
  eos23: {
    id: "cfs-eos-2023",
    title: "End of 2023 Legislative Session - Consolidated Fund Statement",
    url: `${STAT}/enacted/2023/eos23-cfs.pdf`,
    file: "eos23-cfs.pdf",
    coversYear: 2025,
    fund: range(5, 8),
    area: [9],
    agency: range(11, 17),
    general: range(18, 23),
    columns: ["EOS 23 Fcst 2024", "EOS 23 Fcst 2025"],
  },
  gov21: {
    id: "cfs-gov-2021",
    title: "Consolidated Fund Statement - 2021 Governor's Recommendations",
    url: `${STAT}/gov-rec/jan21/jan21-gov-rec-cfs.pdf`,
    file: "jan21-gov-rec-cfs.pdf",
    coversYear: 2023,
    fund: range(5, 7),
    area: [8],
    agency: range(10, 15),
    general: range(16, 21),
    columns: ["Gov Rec 2022", "Gov Rec 2023"],
  },
  eos21: {
    id: "cfs-eos-2021",
    title: "End of 2021 1st Special Legislative Session - Consolidated Fund Statement",
    url: `${STAT}/enacted/2021/eos21-cfs.pdf`,
    file: "eos21-cfs.pdf",
    coversYear: 2023,
    fund: range(5, 8),
    area: [9],
    agency: range(11, 16),
    general: range(17, 22),
    columns: ["EOS 21 Fcst 2022", "EOS 21 Fcst 2023"],
  },
} satisfies Record<string, Statement>;

/** Documents read only for the dates of the budget's steps. */
const DATED: DocumentSpec[] = [
  {
    id: "fba-gov-2025",
    title: "2025 Governor's Recommendations - General Fund FBA Summary",
    publisher: MMB,
    url: `${STAT}/gov-rec/jan25/gov25-fba-summary.pdf`,
    format: "pdf",
    file: "gov25-fba-summary.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: "cfs-gov-2025-revised",
    title: "2025 Governor's Revised Recommendations - Consolidated Fund Statement",
    publisher: MMB,
    url: `${STAT}/gov-rec/mar25/mar25-gov-cfs.pdf`,
    format: "pdf",
    file: "mar25-gov-cfs.pdf",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: "laws-2025-1ss-ch9",
    title: "Laws of Minnesota 2025, First Special Session, chapter 9",
    publisher: REVISOR,
    url: `${LAWS}/2025/1/Session+Law/Chapter/9/`,
    format: "html",
    file: "laws-2025-1ss-ch9.html",
    coversYear: 2027,
    terms: TERMS,
  },
  {
    id: "laws-2023-ch61",
    title: "Laws of Minnesota 2023, chapter 61",
    publisher: REVISOR,
    url: `${LAWS}/2023/0/Session+Law/Chapter/61/`,
    format: "html",
    file: "laws-2023-ch61.html",
    coversYear: 2025,
    terms: TERMS,
  },
  {
    id: "laws-2021-1ss-ch7",
    title: "Laws of Minnesota 2021, First Special Session, chapter 7",
    publisher: REVISOR,
    url: `${LAWS}/2021/1/Session+Law/Chapter/7/`,
    format: "html",
    file: "laws-2021-1ss-ch7.html",
    coversYear: 2023,
    terms: TERMS,
  },
];

const DOCUMENTS: DocumentSpec[] = [
  ...Object.values(STATEMENTS).map((s): DocumentSpec => ({
    id: s.id,
    title: s.title,
    publisher: MMB,
    url: s.url,
    format: "pdf",
    file: s.file,
    coversYear: s.coversYear,
    terms: TERMS,
  })),
  ...DATED,
];

const BASIS = {
  all: "Consolidated Fund Statement, budgetary basis: the 37 state funds most relevant to operating budget decisions (the General Fund, special revenue funds including federal funds, permanent trust funds and the main debt service funds), net of transfers among them. Capital project, internal service, enterprise, pension and component-unit funds are not included, nor are transfers out to them",
  allRevenue:
    "Consolidated Fund Statement, budgetary basis: revenues of the same 37 funds, net of revenue passed between them; balances forward, transfers in and loan activity are not included",
  general:
    "General Fund expenditures (Consolidated Fund Statement, General (1000)), including its transfers to other funds and the estimated cancellations",
  generalRevenue:
    "General Fund revenues (Consolidated Fund Statement, General (1000)); balances forward, prior-period adjustments, transfers in and loan activity are not included",
} as const;

const KEY = { all: "cfs-consolidated", general: "general-fund" } as const;

const STAGE_NOTES: Record<BudgetSnapshot["stage"], string[]> = {
  proposed: [
    "The Governor's January recommendation. The Governor's revised recommendation (March, after the February forecast) is not recorded.",
  ],
  adopted: [
    "Minnesota Management and Budget's end-of-session estimate of the enacted budget",
    'MMB prints these columns as "EOS Fcst" (End of Session forecast): Minnesota appropriates many programs in open or forecast-driven amounts (school aids, Medical Assistance), so MMB states the enacted budget as its estimate of spending under the laws as enacted.',
  ],
};

const COMMON_NOTES = [
  "Positions are not recorded: MMB's statewide statements print no FTE table; each agency's budget book prints its own FTE without a statewide total.",
  "Spending by bill area is the appropriation bill grouping MMB uses (E-12 Education, Health and Human Services, and so on). The bill area \"Other\" holds MMB's estimated cancellations and, in the all-funds tables, the removal of the General Fund's transfers to other funds in the statement, so they are not counted twice.",
];

interface SnapshotSpec {
  statement: Statement;
  stage: BudgetSnapshot["stage"];
  stageLabel: string;
  fiscalYear: number;
  which: keyof typeof BIENNIUM_COLUMN;
}

function snapshot(ctx: PlaceContext, s: SnapshotSpec): BudgetSnapshot {
  const st = s.statement;
  const columnLabel = st.columns[s.which === "first" ? 0 : 1];
  const column = BIENNIUM_COLUMN[s.which];
  const meta = (
    id: string,
    title: string,
    fields: Pick<CfsTableMeta, "measure" | "scope" | "dimension" | "basisKey">,
  ): CfsTableMeta => ({ id, title, doc: st.id, column, columnLabel, ...fields });
  const read = (pages: number[], startAfter: RegExp, end: RegExp): CfsRow[] =>
    readCfsRows(ctx, { doc: st.id, pages, startAfter, end });
  const plain = (rows: CfsRow[]) => ({ rows: rows.slice(0, -1), total: itemAt(rows, -1) });

  const TOTAL_EXP = /^Total Expenditures$/;
  const TOTAL_REV = /^Total Revenues$/;
  const all = { measure: "spending", scope: "all_funds", basisKey: KEY.all } as const;
  const allRev = { measure: "revenue", scope: "all_funds", basisKey: KEY.all } as const;
  const gf = { measure: "spending", scope: "general_fund", basisKey: KEY.general } as const;
  const gfRev = { measure: "revenue", scope: "general_fund", basisKey: KEY.general } as const;

  const fundTitle = "Revenues and Expenditures by Fund";
  const areaTitle = "Revenues by Category/Expenditures by Bill Area";
  const agencyTitle = "Revenues by Category and Expenditures by Bill Area and Agency";
  const generalTitle = "General (1000)";

  const byArea = plain(read(st.area, /^\s*Expenditures by Bill Area\s*$/, TOTAL_EXP));
  const byCategory = plain(read(st.area, /^\s*Revenues by Category\s*$/, TOTAL_REV));
  const areas = byArea.rows.map((r) => r.label);
  const categories = byCategory.rows.map((r) => r.label);
  const byFund = plain(read(st.fund, /^\s*Expenditures by Fund Class\s*$/, TOTAL_EXP));
  const revByFund = plain(read(st.fund, /^\s*Revenues by Fund Class\s*$/, TOTAL_REV));
  const agencies = groupCfsRows(
    read(st.agency, /^\s*ACTUAL & ESTIMATED USES\s*$/, TOTAL_EXP),
    areas,
  );
  const revTypes = groupCfsRows(
    read(st.agency, /^\s*Adjusted Balance Forward\s/, TOTAL_REV),
    categories,
  );
  const gfAgencies = groupCfsRows(
    read(st.general, /^\s*ACTUAL & ESTIMATED USES\s*$/, TOTAL_EXP),
    areas,
  );
  const gfRevTypes = groupCfsRows(read(st.general, /^\s*Revenues\s*$/, TOTAL_REV), categories);
  const details = (g: ReturnType<typeof groupCfsRows>) => g.groups.flatMap((x) => x.details);
  const subtotals = (g: ReturnType<typeof groupCfsRows>) => g.groups.map((x) => x.subtotal);

  const tables: BudgetTable[] = [
    cfsTable(
      meta("spending-all-funds-by-agency", `${agencyTitle} (expenditures)`, {
        ...all,
        dimension: "department",
      }),
      details(agencies),
      agencies.total,
    ),
    cfsTable(
      meta("spending-all-funds-by-bill-area", `${areaTitle} (expenditures by bill area)`, {
        ...all,
        dimension: "category",
      }),
      byArea.rows,
      byArea.total,
    ),
    cfsTable(
      meta("spending-all-funds-by-fund", `${fundTitle} (expenditures by fund class)`, {
        ...all,
        dimension: "fund",
      }),
      byFund.rows,
      byFund.total,
    ),
    cfsTable(
      meta("revenue-all-funds-by-source", `${agencyTitle} (revenues)`, {
        ...allRev,
        dimension: "source",
      }),
      details(revTypes),
      revTypes.total,
    ),
    cfsTable(
      meta("revenue-all-funds-by-category", `${areaTitle} (revenues by category)`, {
        ...allRev,
        dimension: "category",
      }),
      byCategory.rows,
      byCategory.total,
    ),
    cfsTable(
      meta("revenue-all-funds-by-fund", `${fundTitle} (revenues by fund class)`, {
        ...allRev,
        dimension: "fund",
      }),
      revByFund.rows,
      revByFund.total,
    ),
    cfsTable(
      meta("spending-general-fund-by-agency", `${generalTitle} (expenditures by agency)`, {
        ...gf,
        dimension: "department",
      }),
      details(gfAgencies),
      gfAgencies.total,
    ),
    cfsTable(
      meta("spending-general-fund-by-bill-area", `${generalTitle} (expenditures by bill area)`, {
        ...gf,
        dimension: "category",
      }),
      subtotals(gfAgencies),
      gfAgencies.total,
    ),
    cfsTable(
      meta("revenue-general-fund-by-source", `${generalTitle} (revenues)`, {
        ...gfRev,
        dimension: "source",
      }),
      details(gfRevTypes),
      gfRevTypes.total,
    ),
  ];
  const first = (id: string) =>
    must(
      tables.find((t) => t.id === id),
      "a match in tables",
    );
  return {
    id: `fy${s.fiscalYear}-${s.stage}`,
    fiscalYear: s.fiscalYear,
    stage: s.stage,
    stageLabel: s.stageLabel,
    role: "biennium_year",
    columnLabel,
    totals: [
      totalOf(first("spending-all-funds-by-agency"), BASIS.all),
      totalOf(first("revenue-all-funds-by-source"), BASIS.allRevenue),
      totalOf(first("spending-general-fund-by-agency"), BASIS.general),
      totalOf(first("revenue-general-fund-by-source"), BASIS.generalRevenue),
    ],
    tables,
    notes: [...STAGE_NOTES[s.stage], ...COMMON_NOTES],
  };
}

const pdfCover = (doc: string, quote: string) => ({
  doc,
  page: 1,
  pageLabel: "cover",
  table: "Cover",
  row: null,
  column: null,
  quote,
});

const law = (doc: string, quote: string) => ({
  doc,
  page: null,
  pageLabel: "session law page",
  table: "Session law",
  row: null,
  column: null,
  quote,
});

interface CycleSpec {
  first: number;
  proposed: Statement;
  adopted: Statement;
  events: (ctx: PlaceContext) => BudgetEvent[];
  notes: string[];
}

function cycle(ctx: PlaceContext, c: CycleSpec): CycleDraft {
  const second = c.first + 1;
  const years = [
    [c.first, "first"],
    [second, "second"],
  ] as const;
  return {
    cycle: `fy${c.first}-${second}`,
    cycleLabel: `Biennium FY ${c.first}-${String(second).slice(2)} (July 1, ${c.first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: c.events(ctx),
    snapshots: [
      ...years.map(([fiscalYear, which]) =>
        snapshot(ctx, {
          statement: c.proposed,
          stage: "proposed",
          stageLabel: "Governor's Recommendations",
          fiscalYear,
          which,
        }),
      ),
      ...years.map(([fiscalYear, which]) =>
        snapshot(ctx, {
          statement: c.adopted,
          stage: "adopted",
          stageLabel: "Enacted (end of legislative session)",
          fiscalYear,
          which,
        }),
      ),
    ],
    notes: c.notes,
  };
}

const CYCLES: CycleSpec[] = [
  {
    first: 2026,
    proposed: STATEMENTS.gov25,
    adopted: STATEMENTS.eos25,
    events: (ctx) => [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2025-01-16",
        label: "Governor releases the FY 2026-27 budget recommendations",
        status: "held",
        receipt: pdfCover("fba-gov-2025", "January 16, 2025"),
      }),
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2025-03-21",
        label: "Governor releases revised recommendations after the February forecast",
        status: "held",
        receipt: pdfCover("cfs-gov-2025-revised", "Revised Recommendations March 21, 2025"),
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2025-06-14",
        label:
          "Governor signs the budget bills of the 2025 special session (Laws 2025, First Special Session, chapter 9, among others)",
        status: "held",
        receipt: law("laws-2025-1ss-ch9", "Signed by the governor June 14, 2025"),
      }),
    ],
    notes: [
      "The 2026 supplemental budget (signed May 2026) amended this biennium; per the method it is not recorded as the adopted budget. MMB's end-of-2026-session statements hold the amended figures.",
      "The end-of-session statement read is the August 5, 2025 edition MMB links from its enacted-budget page.",
    ],
  },
  {
    first: 2024,
    proposed: STATEMENTS.gov23,
    adopted: STATEMENTS.eos23,
    events: (ctx) => [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2023-01-24",
        label: "Governor releases the FY 2024-25 budget recommendations",
        status: "held",
        receipt: pdfCover("cfs-gov-2023", "Recommendations January 24, 2023"),
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2023-05-24",
        label:
          "Governor signs budget bills of the 2023 session (Laws 2023, chapter 61, among others)",
        status: "held",
        receipt: law("laws-2023-ch61", "Signed by the governor May 24, 2023"),
      }),
    ],
    notes: [
      "The 2023 session's budget bills were signed between May 19 and June 1, 2023; the date recorded is that of chapter 61, read here.",
    ],
  },
  {
    first: 2022,
    proposed: STATEMENTS.gov21,
    adopted: STATEMENTS.eos21,
    events: (ctx) => [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2021-01-26",
        label: "Governor releases the FY 2022-23 budget recommendations",
        status: "held",
        receipt: pdfCover("cfs-gov-2021", "Recommendations January 26, 2021"),
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2021-06-29",
        label:
          "Governor signs budget bills of the 2021 special session (Laws 2021, First Special Session, chapter 7, among others)",
        status: "held",
        receipt: law("laws-2021-1ss-ch7", "Signed by the governor June 29, 2021"),
      }),
    ],
    notes: [
      "The FY 2022-23 budget was enacted in the 2021 First Special Session; its budget bills were signed between June 26 and July 1, 2021. The date recorded is that of chapter 7, read here.",
    ],
  },
];

export const MINNESOTA: PlaceBudgetSpec = {
  placeId: "27",
  placeName: "Minnesota",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => CYCLES.map((c) => cycle(ctx, c)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the end-of-2023-session figure is MMB's estimate when the budget was enacted; Census counts what was spent in fiscal 2024.",
          "The statement is on the budgetary basis, which counts encumbrances as spending in the year encumbered; Census counts spending when it is made.",
          "The statement covers 37 funds; capital project funds (bond-financed construction) are outside it, while Census general expenditure includes capital outlay.",
          "Pension funds are outside both; enterprise and internal service funds are outside the statement.",
        ],
      },
    ],
    unavailable: null,
  },
};
