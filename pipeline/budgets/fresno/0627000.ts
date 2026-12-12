// City of Fresno, California (0627000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends: FY 2026-2027 (fiscal 2027) is July 1, 2026 to June 30, 2027. The Mayor presents
// the proposed budget to the City Council in mid May; the Council holds budget hearings in early
// June, voting on motions to change the proposal, and adopts the budget by resolution before
// June 30, as the City Charter requires. The Finance Department then publishes the Adopted Budget.
//
// Source: the budget books on fresno.gov's Budget page (https://www.fresno.gov/finance/budget/),
// downloaded with ./prefetch.ts one at a time (www.fresno.gov's robots.txt sets Crawl-delay: 10 and
// disallows only /wp-admin/). Mayor's Proposed Budgets FY 2023 to FY 2027 and Adopted Budgets
// FY 2022 to FY 2027. The page links no FY 2022 proposed book. Read with ./books.ts from each
// book's Section A summary schedules (see there) and its General Fund Overview.
//
// Dates: the Adopted Budget's budget message (the proposal's presentation and the unanimous
// adoption, FY 2025 to FY 2027), the Mayor's letter in the proposed book (FY 2023 and FY 2024, the
// date the letter transmitting the proposal is dated), and the Council's budget motions lists
// (FY 2025 to FY 2027), whose rows carry the hearing day each motion was made. The annual
// appropriation resolutions the page links for FY 2022 to FY 2024 are scanned images without a
// text layer, so no quote can be checked against them; those adoption dates are not recorded.
// The link for the FY 2025 motions of June 10, 2024 (uploads/2024/06/6.10.2024-Motions.pdf)
// answered HTTP 404; the list dated June 21, 2024 (06.20.2024-Motions-1.pdf) is used instead.
//
// Stage comes from the edition: the Mayor's Proposed Budget is the proposal, the Adopted Budget the
// adoption; the running foot of every page names it ("FY 2026-2027 Adopted Budget"). Only the
// budget year's column is read ("FY 2027 Adopted", "FY 2027 Proposed"); the Actuals and Amended
// columns and the five-year forecast are not.
//
// Not recorded, and why:
// - General Fund spending by department: the only table that prints it, the Combined Fund Summary,
//   is printed in hundreds of dollars ("in 00"), which the shared second reading does not confirm
//   (it checks whole dollars, thousands and millions); see docs/budgets-requests.md.
// - General Fund FTE: the Authorized Position Detail groups departments as "General Fund
//   Departments", but their positions include grant and other funds' positions, so the group's
//   subtotal is not a General Fund count; the FTE by fund type is printed only in a chart.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  bookTable,
  confirmHeader,
  pageLabelOf,
  rowFigure,
  type BookTableSpec,
  type RowSpec,
} from "./books.ts";
import { DOCUMENTS } from "./documents.ts";

type Stage = BudgetSnapshot["stage"];

/** Where each schedule is printed in a book (PDF page indexes). */
interface Book {
  id: string;
  fiscalYear: number;
  stage: Stage;
  resources: number;
  category: number;
  department: number;
  revenueByFund: number;
  spendingByFund: number;
  positions: number;
  /** The General Fund Overview's table for the General Fund proper. */
  overview: number;
  /** The fund number the overview prints ("1000-1001", "10101"). */
  generalFund: string;
  /**
   * Why the revenue schedule by fund type is left out, where the book's own figures disagree (it
   * is still read; the General Fund type's revenue, a row of it, is left out with it).
   */
  omitRevenueByFund?: string;
}

const BOOKS: Book[] = [
  {
    id: "fy2027-proposed",
    fiscalYear: 2027,
    stage: "proposed",
    resources: 25,
    category: 26,
    department: 27,
    revenueByFund: 29,
    spendingByFund: 30,
    positions: 33,
    overview: 64,
    generalFund: "1000-1001",
  },
  {
    id: "fy2027-adopted",
    fiscalYear: 2027,
    stage: "adopted",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 60,
    generalFund: "1000-1001",
  },
  {
    id: "fy2026-proposed",
    fiscalYear: 2026,
    stage: "proposed",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 63,
    generalFund: "1000-1001",
    omitRevenueByFund:
      "Revenue by fund type (Revenue Summary by Fund Classification, printed page A-7) is left out of the FY 2026 proposal: its fund types add up to its Total City Revenue of $2,889,746,400, but Total City Resources (printed page A-3) prints Total City Revenue of $3,012,446,000 for the same proposal, $122,699,600 more, and the book does not say which is right. All-funds revenue is recorded from Total City Resources, whose sources add up to its total; the Adopted Budget's two schedules agree ($3,013,626,200). The General Fund type's revenue, a row of the omitted schedule, is left out with it.",
  },
  {
    id: "fy2026-adopted",
    fiscalYear: 2026,
    stage: "adopted",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 63,
    generalFund: "1000-1001",
  },
  {
    id: "fy2025-proposed",
    fiscalYear: 2025,
    stage: "proposed",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 63,
    generalFund: "1000-1001",
  },
  {
    id: "fy2025-adopted",
    fiscalYear: 2025,
    stage: "adopted",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 63,
    generalFund: "1000-1001",
  },
  {
    id: "fy2024-proposed",
    fiscalYear: 2024,
    stage: "proposed",
    resources: 22,
    category: 23,
    department: 24,
    revenueByFund: 26,
    spendingByFund: 27,
    positions: 30,
    overview: 65,
    generalFund: "1000-1001",
    omitRevenueByFund:
      "Revenue by fund type (Revenue Summary by Fund Classification, printed page A-7) is left out of the FY 2024 proposal: its Governmental and Proprietary subtotals ($1,201,229,600 and $1,228,060,200, each the sum of its fund types) add up to $2,429,289,800, $1,050,800 less than the Total Revenue it prints ($2,430,340,600, which Total City Resources also prints). All-funds revenue is recorded from Total City Resources, whose sources add up to that total. The General Fund type's revenue, a row of the omitted schedule, is left out with it.",
  },
  {
    id: "fy2024-adopted",
    fiscalYear: 2024,
    stage: "adopted",
    resources: 23,
    category: 24,
    department: 25,
    revenueByFund: 27,
    spendingByFund: 28,
    positions: 31,
    overview: 66,
    generalFund: "1000-1001",
  },
  {
    id: "fy2023-proposed",
    fiscalYear: 2023,
    stage: "proposed",
    resources: 19,
    category: 20,
    department: 21,
    revenueByFund: 23,
    spendingByFund: 24,
    positions: 27,
    overview: 62,
    generalFund: "10101",
  },
  {
    id: "fy2023-adopted",
    fiscalYear: 2023,
    stage: "adopted",
    resources: 20,
    category: 21,
    department: 22,
    revenueByFund: 24,
    spendingByFund: 25,
    positions: 28,
    overview: 63,
    generalFund: "10101",
  },
  {
    id: "fy2022-adopted",
    fiscalYear: 2022,
    stage: "adopted",
    resources: 18,
    category: 19,
    department: 20,
    revenueByFund: 22,
    spendingByFund: 23,
    positions: 26,
    overview: 57,
    generalFund: "10101",
  },
];

const STAGE_WORD: Record<Stage, string> = { proposed: "Proposed", adopted: "Adopted" };

// ---- table layouts ----

/** The summary schedules' header: "Actuals  Amended  Adopted" (or "Proposed") over the figures. */
const summaryStart = (stage: Stage) => new RegExp(`Actuals\\s+Amended\\s+${STAGE_WORD[stage]}\\b`);

/** Group headings the summary schedules print above their rows. */
const GROUPS =
  /^(General Fund Departments|Special Revenue( Fund)? Departments|Internal Service( Fund)? Departments|Enterprise( Fund)? Departments|Governmental Activities|Proprietary \(Business-Like Activities\)|Local Taxes|Intergovernmental|APPROPRIATIONS BY CATEGORY)$/;

const NET_TOTAL = /^(Total )?Net City Budget$/;
const LESS = /^Less:/;

const rows = (
  start: RegExp,
  end: RegExp,
  columns: number,
  extra: Partial<RowSpec> = {},
): RowSpec => ({
  start,
  end,
  columns,
  groups: GROUPS,
  ...extra,
});

// ---- names ----

/**
 * Departments the books print in several ways (keyed by the tidied name, footnote markers
 * removed), so a department keeps one name across tables and years. The Authorized Position Detail
 * spells names out ("Police Department", "Transportation/FAX Department") where the appropriations
 * schedules abbreviate them ("Police", "FAX"); the FY 2027 books name the City Attorney's line
 * "City Attorney/Code" in the appropriations schedule and "City Attorney" in the positions table.
 */
const NAMES: Readonly<Record<string, string>> = {
  "Mayor/CMO": "Office of the Mayor and City Manager",
  Council: "City Council",
  "City Council Department": "City Council",
  "City Attorney/Code": "City Attorney",
  "City Attorney's Office": "City Attorney",
  "City Clerk's Office": "City Clerk",
  "Economic Development Department": "Economic Development",
  "Finance Department": "Finance",
  "Fire Department": "Fire",
  "Police Department": "Police",
  "Animal Center": "Fresno Animal Center",
  "Department of Budget and Management Studies": "Budget and Management Studies",
  "Budget Department": "Budget and Management Studies",
  "Planning and Development Services": "Planning and Development",
  Parcs: "Parks, After School, Recreation and Community Services",
  "PARCS Department": "Parks, After School, Recreation and Community Services",
  "General Services Department": "General Services",
  "Information Services Department": "Information Services",
  "Personnel Services Department": "Personnel Services",
  "Public Works Department": "Public Works",
  "Department of Public Utilities": "Public Utilities",
  "Airports Department": "Airports",
  Transportation: "Fresno Area Express (FAX)",
  Fax: "Fresno Area Express (FAX)",
  "Transportation/FAX": "Fresno Area Express (FAX)",
  "Transportation/FAX Department": "Fresno Area Express (FAX)",
};

// ---- bases ----

const BASIS = {
  net: "net-city-budget",
  generalType: "general-fund-type",
  revenue: "total-city-revenue",
  generalTypeRevenue: "general-fund-type-revenue",
  generalProper: "general-fund-proper-operating",
  generalProperRevenue: "general-fund-proper-operating-revenue",
  fte: "authorized-fte",
} as const;

const BASIS_TEXT = {
  net: "Net City Budget, as the book prints it: appropriations of every appropriated fund (the General Fund, special revenue, capital, debt service, enterprise and internal service funds), operating, capital and debt service, less the interdepartmental charges departments pay to internal service funds, which the book removes so they are counted once.",
  generalType:
    "General Fund type appropriations, as the Appropriations Summary by Fund Type (or Fund Classification) prints the General Fund row: the General Fund with the funds the book counts with it (such as the Emergency Reserve Fund and the 27th Pay Period Reserve), including the interdepartmental charges it pays.",
  revenue:
    "Budgeted revenue estimate of every appropriated fund, as Total City Revenue prints it: the beginning balance carried into the year plus revenue by source, including transfers between funds and interdepartmental charges for services (which the book's Total Net Resources removes). An estimate, not actual collections.",
  generalTypeRevenue:
    "Budgeted revenue estimate of the General Fund type, as the Revenue Summary by Fund Type (or Fund Classification) prints the General Fund row: its beginning balance and revenue, including transfers and interdepartmental charges for services. An estimate, not actual collections.",
  generalProper: (fund: string) =>
    `Operating expenditures of the General Fund proper (fund ${fund}) by category, as the General Fund Overview prints them in thousands: Total Operating Expenditures, before debt obligations and transfers between funds.`,
  generalProperRevenue: (fund: string) =>
    `Budgeted revenue estimate of the General Fund proper (fund ${fund}): operating revenue by source, as the General Fund Overview prints it in thousands (Total Operating Revenue); the carryover fund balance and transfers are not included. An estimate, not actual collections.`,
  fte: "Permanent and permanent part-time positions, in full-time equivalents, by department, all funds, as the Authorized Position Detail prints them.",
};

// ---- snapshots ----

function snapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const word = STAGE_WORD[b.stage];
  const columnLabel = `FY ${b.fiscalYear} ${word}`;
  const start = summaryStart(b.stage);
  const base = (
    id: string,
    page: number,
    title: string,
    fields: Pick<BookTableSpec, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ) => ({
    id,
    doc: b.id,
    page,
    pageLabel: pageLabelOf(ctx, b.id, page),
    title,
    names: NAMES,
    ...fields,
  });
  for (const page of [b.resources, b.category, b.department, b.revenueByFund, b.spendingByFund])
    confirmHeader(ctx, b.id, page, start, columnLabel, word);
  const money = { measure: "spending", precision: 1 } as const;

  const department = bookTable(ctx, {
    ...base(
      "spending-all-funds-by-department",
      b.department,
      "Appropriations Summary by Department/Primary Funding Source",
      { ...money, scope: "all_funds", dimension: "department", basisKey: BASIS.net },
    ),
    rows: rows(start, NET_TOTAL, 4),
    column: 2,
    columnLabel,
    subtotal: /^Subtotal$/,
    less: LESS,
  });
  const category = bookTable(ctx, {
    ...base("spending-all-funds-by-category", b.category, "Total City Appropriations", {
      ...money,
      scope: "all_funds",
      dimension: "category",
      basisKey: BASIS.net,
    }),
    rows: rows(start, NET_TOTAL, 4),
    column: 2,
    columnLabel,
    subtotal: /^Total Appropriations$/,
    less: LESS,
  });
  const byFundTitle = /Classification/.test(ctx.pageText(b.id, b.spendingByFund).slice(0, 300))
    ? "Appropriations Summary by Fund Classification"
    : "Appropriations Summary by Fund Type";
  const fundRows = rows(start, NET_TOTAL, 4);
  const byFund = bookTable(ctx, {
    ...base("spending-all-funds-by-fund-type", b.spendingByFund, byFundTitle, {
      ...money,
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS.net,
    }),
    rows: fundRows,
    column: 2,
    columnLabel,
    subtotal: /^(Subtotal|Total Appropriations)$/,
    less: LESS,
  });
  const generalType = rowFigure(ctx, {
    ...base("spending-general-fund-type", b.spendingByFund, byFundTitle, {
      ...money,
      scope: "general_fund",
      dimension: "fund",
      basisKey: BASIS.generalType,
    }),
    rows: fundRows,
    column: 2,
    columnLabel,
    row: /^General Fund( ?\(\d\))?$/,
  });

  const revenueMeta = { measure: "revenue", precision: 1 } as const;
  const totalRevenue = /^Total (City )?Revenues?$/;
  const resources = bookTable(ctx, {
    ...base(
      "revenue-all-funds-by-source",
      b.resources,
      "Budgeted revenue estimate (Total City Resources)",
      { ...revenueMeta, scope: "all_funds", dimension: "source", basisKey: BASIS.revenue },
    ),
    rows: rows(start, totalRevenue, 4),
    column: 2,
    columnLabel,
    subtotal: /^Total (Local Taxes|Intergovernmental)$/,
  });
  const revenueByFundTitle = /Classification/.test(
    ctx.pageText(b.id, b.revenueByFund).slice(0, 300),
  )
    ? "Revenues Summary by Fund Classification"
    : "Revenue Summary by Fund Type";
  const revenueFundRows = rows(start, totalRevenue, 4);
  const revenueByFund = bookTable(ctx, {
    ...base(
      "revenue-all-funds-by-fund-type",
      b.revenueByFund,
      `Budgeted revenue estimate (${revenueByFundTitle})`,
      { ...revenueMeta, scope: "all_funds", dimension: "fund", basisKey: BASIS.revenue },
    ),
    rows: revenueFundRows,
    column: 2,
    columnLabel,
    subtotal: /^Subtotal$/,
  });
  const generalTypeRevenue = rowFigure(ctx, {
    ...base(
      "revenue-general-fund-type",
      b.revenueByFund,
      `Budgeted revenue estimate (${revenueByFundTitle})`,
      {
        ...revenueMeta,
        scope: "general_fund",
        dimension: "fund",
        basisKey: BASIS.generalTypeRevenue,
      },
    ),
    rows: revenueFundRows,
    column: 2,
    columnLabel,
    row: /^General Fund( ?\(\d\))?$/,
  });

  // The General Fund Overview's table, in thousands; its budget-year column is the fourth.
  const overviewLabel = `FY ${b.fiscalYear} ${word} Budget`;
  confirmHeader(ctx, b.id, b.overview, /\(in thousands\)/, overviewLabel, word, 3);
  const overviewTitle = `General Fund Overview, ${b.generalFund} General Fund`;
  const overviewRevenue = bookTable(ctx, {
    ...base(
      "revenue-general-fund-proper-by-source",
      b.overview,
      `Budgeted revenue estimate (${overviewTitle}: Revenues)`,
      {
        measure: "revenue",
        precision: 1000,
        scope: "general_fund",
        dimension: "source",
        basisKey: BASIS.generalProperRevenue,
      },
    ),
    rows: {
      start: /^\s*REVENUES ?(\([A-Za-z]\))?\s*$/,
      end: /^(Total Operating Revenue)$/,
      columns: 4,
      noWrap: true,
    },
    column: 3,
    columnLabel: overviewLabel,
    outerOnly: true,
    scale: 1000,
  });
  const overviewSpending = bookTable(ctx, {
    ...base(
      "spending-general-fund-proper-by-category",
      b.overview,
      `${overviewTitle}: Expenditures`,
      {
        measure: "spending",
        precision: 1000,
        scope: "general_fund",
        dimension: "category",
        basisKey: BASIS.generalProper,
      },
    ),
    rows: {
      start: /^\s*EXPENDITURES ?(\([A-Za-z]\))?\s*$/,
      end: /^(Total Operating Expenditures)$/,
      columns: 4,
      noWrap: true,
    },
    column: 3,
    columnLabel: overviewLabel,
    outerOnly: true,
    scale: 1000,
  });

  const fteStart = new RegExp(
    `Full-Time Equivalent \\(FTE\\)\\s+\\S+\\s+\\S+\\s+Amended\\s+Changes\\s+${word}\\b`,
  );
  confirmHeader(ctx, b.id, b.positions, fteStart, columnLabel, word, 1);
  const positions = bookTable(ctx, {
    ...base("positions-all-funds-by-department", b.positions, "Authorized Position Detail", {
      measure: "positions",
      precision: 0.01,
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS.fte,
    }),
    rows: rows(fteStart, /^Grand Total FTE$/, 5, { innerFootnotes: true }),
    column: 4,
    columnLabel,
    subtotal: /^Subtotal FTE$/,
  });

  const tables: BudgetTable[] = [
    department,
    category,
    byFund,
    resources,
    ...(b.omitRevenueByFund ? [] : [revenueByFund]),
    overviewRevenue,
    overviewSpending,
    positions,
  ];
  const totals: BudgetTotal[] = [
    totalOf(department, BASIS_TEXT.net),
    {
      measure: "spending",
      scope: "general_fund",
      basisKey: BASIS.generalType,
      basis: BASIS_TEXT.generalType,
      value: generalType,
    },
    totalOf(overviewSpending, BASIS_TEXT.generalProper(b.generalFund)),
    totalOf(resources, BASIS_TEXT.revenue),
    ...(b.omitRevenueByFund
      ? []
      : [
          {
            measure: "revenue",
            scope: "general_fund",
            basisKey: BASIS.generalTypeRevenue,
            basis: BASIS_TEXT.generalTypeRevenue,
            value: generalTypeRevenue,
          } satisfies BudgetTotal,
        ]),
    totalOf(overviewRevenue, BASIS_TEXT.generalProperRevenue(b.generalFund)),
    totalOf(positions, BASIS_TEXT.fte),
  ];
  const notes = [
    `Read from the City of Fresno's FY ${b.fiscalYear} ${b.stage === "proposed" ? "Mayor's Proposed" : "Adopted"} Budget: the budget year's column ("${columnLabel}") of the Section A summary schedules, the "${overviewLabel}" column of the General Fund Overview, and the "${columnLabel}" column of the Authorized Position Detail.`,
    'Spending is the Net City Budget: the schedules print a "Less: Interdepartmental Charges" row under the departments, categories and fund types; it is recorded as a negative line so the lines add up to the net total the book prints.',
    "Revenue tables are the budget's revenue estimates (Total City Revenue includes the beginning balance carried into the year); they are not actual collections.",
    "The General Fund appears on two bases: the General Fund type of the fund-type schedules (with the reserve funds the book counts with it) and the General Fund proper of the General Fund Overview (operating revenue and expenditures, in thousands).",
  ];
  if (b.omitRevenueByFund) notes.push(b.omitRevenueByFund);
  return {
    id: `fy${b.fiscalYear}-${b.stage}`,
    fiscalYear: b.fiscalYear,
    stage: b.stage,
    stageLabel: b.stage === "proposed" ? "Mayor's Proposed Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel,
    totals,
    tables,
    notes,
  };
}

// ---- events ----

const MONTHS = [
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
const iso = (year: number, month: number, day: number) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

interface Dated {
  doc: string;
  page: number;
  date: string;
  quote: string;
  table: string;
}

/** Proposal and adoption as the books' budget messages and letters date them. */
const PROPOSED: Record<number, Dated & { label: string }> = {
  2027: {
    doc: "fy2027-adopted",
    page: 10,
    date: "2026-05-14",
    table: "Budget Message",
    quote: "propose a balanced FY27 Budget for City Council consideration on May 14, 2026",
    label: "The Mayor presents the proposed budget to the City Council",
  },
  2026: {
    doc: "fy2026-adopted",
    page: 12,
    date: "2025-05-15",
    table: "Budget Message",
    quote: "beginning with a presentation of the Proposed FY26 Budget on May 15, 2025",
    label: "The Mayor presents the proposed budget to the City Council",
  },
  2025: {
    doc: "fy2025-adopted",
    page: 11,
    date: "2024-05-16",
    table: "Budget Message",
    quote: "propose a balanced budget for City Council consideration beginning May 16, 2024",
    label: "The Mayor presents the proposed budget to the City Council",
  },
  2024: {
    doc: "fy2024-proposed",
    page: 8,
    date: "2023-05-18",
    table: "Mayor's Letter",
    quote: "MAYOR May 18, 2023 One Fresno Family",
    label: "The Mayor's letter transmitting the proposed budget, dated",
  },
  2023: {
    doc: "fy2023-proposed",
    page: 8,
    date: "2022-05-25",
    table: "Mayor's Letter",
    quote: "OFFICE OF THE MAYOR May 25, 2022 One Fresno Family",
    label: "The Mayor's letter transmitting the proposed budget, dated",
  },
};

const ADOPTED: Record<number, Dated> = {
  2027: {
    doc: "fy2027-adopted",
    page: 10,
    date: "2026-06-23",
    table: "Budget Message",
    quote: "re-balance the FY27 Budget which was unanimously adopted on June 23, 2026",
  },
  2026: {
    doc: "fy2026-adopted",
    page: 12,
    date: "2025-06-17",
    table: "Budget Message",
    quote: "re-balanced the FY26 Budget which was unanimously adopted on June 17, 2025",
  },
  2025: {
    doc: "fy2025-adopted",
    page: 11,
    date: "2024-06-20",
    table: "Budget Message",
    quote: "On June 20, 2024, the FY25 Budget was unanimously adopted",
  },
};

/** The Council's motions list for the year: each motion's row names the hearing day. */
const MOTIONS: Record<number, string> = {
  2027: "fy2027-motions",
  2026: "fy2026-motions",
  2025: "fy2025-motions",
};

/** Budget hearing days: the distinct days on which the Council made budget motions, before adoption. */
function hearings(ctx: PlaceContext, fiscalYear: number, adoptedOn: string | null): BudgetEvent[] {
  const doc = MOTIONS[fiscalYear];
  if (!doc) return [];
  const pages = ctx.doc(doc).document.pages ?? 0;
  const first = new Map<string, { page: number; quote: string }>();
  for (let page = 1; page <= pages; page++) {
    const text = ctx.pageText(doc, page);
    // "6/8/2026 2:03 P.M." (FY 2026 and 2027) or "Monday, June 3, 2024" (FY 2025).
    for (const m of text.matchAll(
      /^\s*(\d{1,2})\/(\d{1,2})\/(20\d\d)\s+(\d{1,2}:\d\d\s?[AaPp]\.?[Mm]\.?)/gm,
    )) {
      const date = iso(Number(m[3]), Number(m[1]), Number(m[2]));
      if (!first.has(date)) first.set(date, { page, quote: `${m[1]}/${m[2]}/${m[3]} ${m[4]}` });
    }
    for (const m of text.matchAll(
      /^\s*((?:Monday|Tuesday|Wednesday|Thursday|Friday), ([A-Z][a-z]+) (\d{1,2}), (20\d\d))\s*$/gm,
    )) {
      const date = iso(Number(m[4]), MONTHS.indexOf(m[2] as string) + 1, Number(m[3]));
      if (!first.has(date)) first.set(date, { page, quote: m[1] as string });
    }
  }
  const out: BudgetEvent[] = [];
  for (const [date, at] of [...first].sort(([a], [c]) => (a < c ? -1 : 1))) {
    if (adoptedOn !== null && date >= adoptedOn) continue;
    out.push(
      quotedEvent(ctx, {
        kind: "hearing",
        date,
        label:
          "City Council budget hearing (the Council's motions list records motions made this day)",
        status: "held",
        receipt: {
          doc,
          page: at.page,
          pageLabel: pageLabelOf(ctx, doc, at.page),
          table: "Council Motions",
          row: null,
          column: null,
          quote: at.quote,
        },
      }),
    );
  }
  if (out.length === 0) throw new Error(`${doc}: no hearing days found`);
  return out;
}

function events(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const cite = (d: Dated) => ({
    doc: d.doc,
    page: d.page,
    pageLabel: pageLabelOf(ctx, d.doc, d.page),
    table: d.table,
    row: null,
    column: null,
    quote: d.quote,
  });
  const p = PROPOSED[fiscalYear];
  if (p)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: p.date,
        label: p.label,
        status: "held",
        receipt: cite(p),
      }),
    );
  const a = ADOPTED[fiscalYear];
  out.push(...hearings(ctx, fiscalYear, a?.date ?? null));
  if (a)
    out.push(
      quotedEvent(ctx, {
        kind: "adopted",
        date: a.date,
        label: "The City Council adopts the budget (unanimously)",
        status: "held",
        receipt: cite(a),
      }),
    );
  return out;
}

// ---- cycles ----

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022];

function cycle(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const order: Stage[] = ["proposed", "adopted"];
  const books = BOOKS.filter((b) => b.fiscalYear === fiscalYear).sort(
    (a, c) => order.indexOf(a.stage) - order.indexOf(c.stage),
  );
  const notes: string[] = [
    "Dates: the proposal and the adoption are from the Adopted Budget's budget message where it gives them (FY 2025 to FY 2027), otherwise the date of the Mayor's letter in the proposed book; hearing days are the days the Council's budget motions list records motions, before the adoption day.",
  ];
  if (fiscalYear <= 2024)
    notes.push(
      "The adoption date is not recorded: no book of this year prints it, and the annual appropriation resolution fresno.gov links is a scanned image without text.",
    );
  if (fiscalYear === 2022)
    notes.push(
      "No proposed budget is recorded: fresno.gov's Budget page links no FY 2022 Mayor's Proposed Budget, and the Adopted Budget prints no schedule of changes to it.",
    );
  if (fiscalYear === 2025)
    notes.push(
      "Hearing days are from the Council's motions list dated June 21, 2024; the link for the list of June 10, 2024 answered HTTP 404.",
    );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fiscalYear - 1}-${String(fiscalYear).slice(2)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: events(ctx, fiscalYear),
    snapshots: books.map((b) => {
      try {
        return snapshot(ctx, b);
      } catch (error) {
        throw new Error(`${b.id}: ${(error as Error).message}`, { cause: error });
      }
    }),
    notes,
  };
}

export const FRESNO: PlaceBudgetSpec = {
  placeId: "0627000",
  placeName: "Fresno",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the adopted budget is set before the year; Census counts what was spent during it.",
          "Utilities and transit: the Net City Budget includes the Department of Public Utilities (water, wastewater, solid waste), Fresno Area Express, the Airports and the Convention Center, enterprise funds that Census counts outside general expenditure (utilities) or as business-type spending.",
          "Capital: the budget appropriates the year's capital improvement program in full, including multi-year projects carried forward; Census counts capital outlay as it is spent, including from appropriations of earlier years.",
          "Debt: the budget's debt service includes repayment of principal, which Census does not count as expenditure.",
          "Internal service funds: the Net City Budget removes the interdepartmental charges departments pay internal service funds, but keeps the internal service funds' own spending (fleet, information services, risk and benefits), part of which Census also excludes.",
          "Contingencies and reserves are appropriated but not necessarily spent.",
        ],
      },
    ],
    unavailable: null,
  },
};
