// City of Austin, Texas (4805000). The fiscal year runs October 1 to September 30 and is named for
// the year it ends, as everywhere on the site: FY 2027 is October 1, 2026 to September 30, 2027
// (the books' "2026-27"). Each July the City Manager files the Proposed Budget with the City Clerk,
// publishes it and presents it to the City Council; the Council holds work sessions and a public
// hearing on it and adopts the budget by ordinance in mid-August. Austin Budget and Organizational
// Excellence then publishes the Approved Budget, the adopted budget with the Council's changes.
//
// Figures come from the books' summary tables, which every edition prints in the same form:
// - "General Fund" fund summary (whole dollars): revenue by source, requirements by department,
//   other requirements and transfers out;
// - "Major Funding Sources and Expenditure Categories for All Budgeted Funds by Fund Type" (in
//   thousands): all-funds revenue by source, requirements by expense category, and requirements by
//   fund type, gross and net of transfers between budgeted operating funds;
// - "Personnel Summary": full-time equivalent positions, General Fund by department and every fund
//   type's total.
// The stage is the book's edition (Proposed Budget or Approved Budget), never a column heading.
//
// Not recorded, and why:
// - All-funds spending by department: no book prints it. Each department's pages give its own funds,
//   but adding them up is not done (docs/budgets-adding-a-place.md).
// - The proposed budgets for FY 2021 to FY 2025: the City's budget page (austintexas.gov/
//   budget-excellence/city-budget) links only the approved books for those years, and the Council's
//   meeting pages for July and August of 2020 to 2024 attach no Proposed Budget book. FY 2026 and
//   FY 2027's proposed books are agenda backup of the Council's July budget meetings (EDIMS).
// - The Open Budget datasets on data.austintexas.gov (Expense Open Budget yeeq-kk6v, Revenue Open
//   Budget 5rhv-xasu): one rolling dataset each, with a "bud" column that names no edition (proposed,
//   approved or amended), so no snapshot's stage could be read from them.
// - The "Planned" FY+1 column the books print from FY 2025 on, and the capital budget.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { layoutTable, quotedEvent, totalOf } from "../lib/build.ts";
import type { LayoutTableSpec } from "../lib/layout.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { editionStage, folioLabel, fundTypeRowTable } from "./books.ts";

const BOOK_PUBLISHER = "City of Austin, Texas, Austin Budget and Organizational Excellence";
const CLERK_PUBLISHER =
  "City of Austin, Texas, Office of the City Clerk (Council meeting records, services.austintexas.gov)";
const COUNCIL_PUBLISHER =
  "City of Austin, Texas (Austin City Council meeting pages, austintexas.gov)";
const TERMS =
  "Public record published by the City of Austin, Texas; no license stated, reused as a public record with attribution";

type Stage = BudgetSnapshot["stage"];

/** One edition of a year's budget book and the pages of the tables read from it. */
interface Book {
  fiscalYear: number;
  /** The edition the book's title gives: its stage (editionStage). */
  edition: "Proposed Budget" | "Approved Budget";
  /** The fiscal year as the book writes it ("2026-27"). */
  years: string;
  id: string;
  title: string;
  url: string;
  publisher: string;
  /** General Fund summary: revenue page and requirements page. */
  gfRevenue: number;
  gfRequirements: number;
  /** "Major Funding Sources and Expenditure Categories ... by Fund Type" for the budget year. */
  major: number;
  /** Personnel Summary, first of its two pages. */
  personnel: number;
  /** The budget year's column (0-based) in the General Fund summary and the Personnel Summary. */
  column: number;
}

const widen = (content: string, name: string) =>
  `https://austin.widen.net/content/${content}/pdf/${name}`;
const edims = (id: number) => `https://services.austintexas.gov/edims/document.cfm?id=${id}`;

const BOOKS: Book[] = [
  {
    fiscalYear: 2027,
    edition: "Proposed Budget",
    years: "2026-27",
    id: "fy2027-proposed-vol2",
    title: "City of Austin, TX 2026-27 Proposed Budget, Volume II",
    url: edims(476624),
    publisher: CLERK_PUBLISHER,
    gfRevenue: 33,
    gfRequirements: 34,
    major: 31,
    personnel: 344,
    column: 3,
  },
  {
    fiscalYear: 2027,
    edition: "Approved Budget",
    years: "2026-27",
    id: "fy2027-approved-vol2",
    title: "City of Austin, TX 2026-27 Approved Budget, Volume II",
    url: widen("tx6sb1huzk", "FY-2026-27-City-of-Austin-Approved-Budget---Volume-II-2.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 33,
    gfRequirements: 34,
    major: 31,
    personnel: 345,
    column: 3,
  },
  {
    fiscalYear: 2026,
    edition: "Proposed Budget",
    years: "2025-26",
    id: "fy2026-proposed",
    title: "City of Austin, TX 2025-26 Proposed Budget",
    url: edims(455217),
    publisher: CLERK_PUBLISHER,
    gfRevenue: 587,
    gfRequirements: 588,
    major: 585,
    personnel: 906,
    column: 3,
  },
  {
    fiscalYear: 2026,
    edition: "Approved Budget",
    years: "2025-26",
    id: "fy2026-approved",
    title: "City of Austin, TX 2025-26 Approved Budget",
    url: widen("gvs5vuvc3l", "FY2025-2026_Approved_Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 599,
    gfRequirements: 600,
    major: 597,
    personnel: 916,
    column: 3,
  },
  {
    fiscalYear: 2025,
    edition: "Approved Budget",
    years: "2024-25",
    id: "fy2025-approved",
    title: "City of Austin, TX 2024-25 Approved Budget",
    url: widen("urye2vx23m", "FY-2024-25-City-of-Austin-Approved-Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 452,
    gfRequirements: 453,
    major: 450,
    personnel: 760,
    column: 3,
  },
  {
    fiscalYear: 2024,
    edition: "Approved Budget",
    years: "2023-24",
    id: "fy2024-approved",
    title: "City of Austin, TX 2023-24 Approved Budget",
    url: widen("haf6h9cc3k", "FY24_Approved_Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 352,
    gfRequirements: 353,
    major: 351,
    personnel: 620,
    column: 4,
  },
  {
    fiscalYear: 2023,
    edition: "Approved Budget",
    years: "2022-23",
    id: "fy2023-approved",
    title: "City of Austin, TX 2022-23 Approved Budget",
    url: widen("lowijgfohe", "FY23_Approved_Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 385,
    gfRequirements: 386,
    major: 384,
    personnel: 604,
    column: 4,
  },
  {
    fiscalYear: 2022,
    edition: "Approved Budget",
    years: "2021-22",
    id: "fy2022-approved",
    title: "City of Austin, TX 2021-22 Approved Budget",
    url: widen("bxwig2kswf", "FY22_Approved_Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 360,
    gfRequirements: 361,
    major: 359,
    personnel: 572,
    column: 4,
  },
  {
    fiscalYear: 2021,
    edition: "Approved Budget",
    years: "2020-21",
    id: "fy2021-approved",
    title: "City of Austin, TX 2020-21 Approved Budget",
    url: widen("n84bdfikwj", "FY21_Approved_Budget.pdf"),
    publisher: BOOK_PUBLISHER,
    gfRevenue: 391,
    gfRequirements: 392,
    major: 390,
    personnel: 594,
    column: 4,
  },
];

/** The Council's minutes and meeting pages that date the steps of each cycle. */
interface Record_ {
  id: string;
  title: string;
  url: string;
  format: "pdf" | "html";
  publisher: string;
  fiscalYear: number;
}

const MINUTES: Record_[] = [
  [2027, 480193, "Budget Meeting of July 16, 2026"],
  [2027, 480198, "Budget Meeting of July 30, 2026"],
  [2026, 458612, "Budget Meeting of July 15, 2025"],
  [2026, 458618, "Budget Meeting of July 31, 2025"],
  [2026, 463228, "Regular Meeting of August 13, 2025"],
  [2025, 436729, "Regular Meeting of July 12, 2024"],
  [2025, 436735, "Work Session of August 1, 2024"],
  [2025, 436739, "Regular Meeting of August 14, 2024"],
  [2024, 414795, "Work Session of July 19, 2023"],
  [2024, 414799, "Work Session of August 1, 2023"],
  [2024, 415875, "Regular Meeting of August 16, 2023"],
].map(([fiscalYear, id, meeting]) => ({
  id: `minutes-${id}`,
  title: `Austin City Council, minutes of the ${meeting as string}`,
  url: edims(id as number),
  format: "pdf" as const,
  publisher: CLERK_PUBLISHER,
  fiscalYear: fiscalYear as number,
}));

const MEETING_PAGES: Record_[] = [
  {
    id: "council-20260716",
    title: "Austin City Council, Budget Meeting of July 16, 2026: agenda items and backup",
    url: "https://www.austintexas.gov/council/2026/20260716-reg",
    format: "html",
    publisher: COUNCIL_PUBLISHER,
    fiscalYear: 2027,
  },
  {
    id: "council-20250715",
    title: "Austin City Council, Budget Meeting of July 15, 2025: agenda items and backup",
    url: "https://www.austintexas.gov/council/2025/20250715-reg",
    format: "html",
    publisher: COUNCIL_PUBLISHER,
    fiscalYear: 2026,
  },
];

const DOCUMENTS: DocumentSpec[] = [
  ...BOOKS.map((b) => ({
    id: b.id,
    title: b.title,
    publisher: b.publisher,
    url: b.url,
    format: "pdf" as const,
    file: `${b.id}.pdf`,
    coversYear: b.fiscalYear,
    terms: TERMS,
  })),
  ...[...MINUTES, ...MEETING_PAGES].map((r) => ({
    id: r.id,
    title: r.title,
    publisher: r.publisher,
    url: r.url,
    format: r.format,
    file: `${r.id}.${r.format}`,
    coversYear: r.fiscalYear,
    terms: TERMS,
  })),
];

const BASIS = {
  net: "net-total-requirements",
  gross: "total-requirements",
  gfTotal: "general-fund-total-requirements",
  gfDepartments: "general-fund-department-requirements",
  revenueAll: "all-funds-total-available-funds",
  revenueGeneral: "general-fund-revenue-before-transfers-in",
  positionsAll: "citywide-ftes",
  positionsGeneral: "general-fund-ftes",
} as const;

const EDITION_NAME: Record<Stage, string> = {
  proposed: "City Manager's Proposed Budget",
  adopted: "Approved Budget (as adopted by the City Council)",
};

function basis(stage: Stage, which: keyof typeof BASIS): string {
  const what = `the ${EDITION_NAME[stage]}`;
  switch (which) {
    case "net":
      return `Net total requirements of all budgeted operating funds in ${what}: the General Fund, reserve, enterprise (Austin Energy, Austin Water, Aviation and others), internal service, special revenue and debt retirement funds, less transfers made between budgeted operating funds, so each transferred dollar is counted once. Grants, the capital budget and funds outside the budget are not included.`;
    case "gross":
      return `Total requirements of all budgeted operating funds in ${what}, before deducting transfers between budgeted operating funds: a dollar one fund transfers to another (debt service, internal service charges, utility transfers to the General Fund) is counted in both. Grants and the capital budget are not included.`;
    case "gfTotal":
      return `General Fund total requirements in ${what}: department requirements, other requirements (interdepartmental charges, citywide training and similar) and transfers out to other funds.`;
    case "gfDepartments":
      return `General Fund department requirements in ${what}: the departments' General Fund budgets, before other requirements and transfers out.`;
    case "revenueAll":
      return `Budgeted revenue estimate of all budgeted operating funds in ${what}, gross: taxes, fees, charges, utility charges, interest and transfers in and billings to departments from other funds, before deducting interfund transfers. Beginning balances are not included. An estimate, not actual collections.`;
    case "revenueGeneral":
      return `Budgeted revenue estimate of the General Fund in ${what}, before transfers in from Austin Energy, Austin Water and other funds. An estimate, not actual collections.`;
    case "positionsAll":
      return `Full-time equivalent positions in ${what}, every fund type (General Fund, enterprise, internal service and special revenue funds, and grants).`;
    case "positionsGeneral":
      return `Full-time equivalent positions paid from the General Fund in ${what}.`;
  }
}

const GF_REVENUE_HEADINGS =
  /^\s*(Taxes|Franchise Fees|Fines, Forfeitures, Penalties|Licenses, Permits, Inspections|Charges for Services\/Goods|Use of Money & Property|Intergovernmental|Other Revenue|(Permits, )?Inspections)\s*$/;

const GF_REVENUE_ALIASES: Readonly<Record<string, string>> = {
  // The book wraps this source's label around its figures; the rest of it is printed on the next line.
  "Public Health Licenses,": "Public Health Licenses, Permits, Inspections",
  "Public Health Licenses, Permits,": "Public Health Licenses, Permits, Inspections",
};

const GF_TYPE_ALIASES: Readonly<Record<string, string>> = {
  "Total Department Requirements": "Department requirements",
  "Total Other Requirements": "Other requirements",
  "Total Transfers Out": "Transfers out",
};

const FTE_FUND_TYPES: Readonly<Record<string, string>> = {
  "Total General Fund": "General Fund",
  "Total Enterprise Funds": "Enterprise funds",
  "Total Internal Service Funds": "Internal service funds",
  "Total Special Revenue Funds": "Special revenue funds",
  "Total Grants": "Grants",
};

const FUND_TYPE_ALIASES: Readonly<Record<string, string>> = {
  General: "General Fund",
  Reserves: "General Fund and enterprise reserve funds",
  Enterprise: "Enterprise funds",
  "Internal Service": "Internal service funds",
  "Special Revenue": "Special revenue funds",
  "Debt Retirement": "Debt retirement funds",
};

const MAJOR_ALIASES: Readonly<Record<string, string>> = {
  "Transfers In/Billings to Depts.*": "Transfers In/Billings to Depts.",
};

/** The header line of the General Fund summary and the Personnel Summary ("Actual  Estimated ..."). */
const YEAR_HEADER = /^\s*Actual\s+(Actual|Estimated?|Approved)\s+/;

function snapshot(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const stage = editionStage(b.edition);
  const columnWord = stage === "proposed" ? "Proposed" : "Approved";
  const column = `${b.years} ${columnWord}`;
  const page = (n: number) => ({ page: n, pageLabel: folioLabel(ctx, b.id, n) });
  const majorTitle = `Major Funding Sources and Expenditure Categories for All Budgeted Funds by Fund Type for FY ${b.years} Budget (in thousands)`;
  const money = { measure: "spending" as const, doc: b.id, precision: 1 };
  const thousands = { doc: b.id, precision: 1000, scale: 1000 };

  // General Fund (whole dollars).
  const gfDepartments = layoutTable(ctx, {
    ...money,
    ...page(b.gfRequirements),
    id: "spending-general-fund-by-department",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.gfDepartments,
    title: "General Fund: Department Requirements",
    layout: {
      start: /^\s*Department Requirements\s*$/,
      end: /^Total Department Requirements$/,
      columns: 5,
    },
    column: b.column,
    columnLabel: column,
  });
  const gfByType = layoutTable(ctx, {
    ...money,
    ...page(b.gfRequirements),
    id: "spending-general-fund-by-type",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS.gfTotal,
    title:
      "General Fund: Total Requirements (department requirements, other requirements and transfers out)",
    aliases: GF_TYPE_ALIASES,
    layout: {
      start: /^\s*Department Requirements\s*$/,
      end: /^Total Requirements$/,
      columns: 5,
      skip: /^(?!\s*Total (Department Requirements|Other Requirements|Transfers Out|Requirements)\s)/,
    },
    column: b.column,
    columnLabel: column,
  });
  const gfRevenue = layoutTable(ctx, {
    measure: "revenue",
    doc: b.id,
    precision: 1,
    ...page(b.gfRevenue),
    id: "revenue-general-fund-by-source",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.revenueGeneral,
    title: "Budgeted revenue estimate (General Fund: Revenue)",
    aliases: GF_REVENUE_ALIASES,
    layout: {
      start: /^\s*Revenue\s*$/,
      end: /^Total Revenue$/,
      columns: 5,
      skip: GF_REVENUE_HEADINGS,
    },
    column: b.column,
    columnLabel: column,
  });

  // All funds (thousands), from the "by fund type" summary.
  const major = page(b.major);
  const expenditures: LayoutTableSpec = {
    start: /^\s*All Funds Expenditures and Transfers Out\s*$/,
    end: /^Net Total Requirements$/,
    columns: 7,
  };
  const net = fundTypeRowTable(ctx, {
    ...thousands,
    ...major,
    measure: "spending",
    id: "spending-all-funds-by-fund-type-net",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.net,
    title: `${majorTitle}: Net Total Requirements`,
    aliases: FUND_TYPE_ALIASES,
    layout: expenditures,
    row: /^Net Total Requirements$/,
  });
  const gross = fundTypeRowTable(ctx, {
    ...thousands,
    ...major,
    measure: "spending",
    id: "spending-all-funds-by-fund-type",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.gross,
    title: `${majorTitle}: Total Requirements`,
    aliases: FUND_TYPE_ALIASES,
    layout: expenditures,
    row: /^Total Requirements$/,
  });
  const byCategory = layoutTable(ctx, {
    ...thousands,
    ...major,
    measure: "spending",
    id: "spending-all-funds-by-category",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS.gross,
    title: `${majorTitle}: All Funds Expenditures and Transfers Out`,
    layout: { ...expenditures, end: /^Total Requirements$/ },
    column: 6,
    columnLabel: "Total",
  });
  const revenueAll = layoutTable(ctx, {
    ...thousands,
    ...major,
    measure: "revenue",
    id: "revenue-all-funds-by-source",
    scope: "all_funds",
    dimension: "source",
    basisKey: BASIS.revenueAll,
    title: `Budgeted revenue estimate (${majorTitle}: All Funds Revenue and Transfers In)`,
    aliases: MAJOR_ALIASES,
    layout: {
      start: /^\s*All Funds Revenue and Transfers In\s*$/,
      end: /^Total Available Funds$/,
      columns: 7,
    },
    column: 6,
    columnLabel: "Total",
  });

  // Positions (FTE, to the hundredth).
  const pos = { measure: "positions" as const, doc: b.id, precision: 0.01 };
  const personnel = page(b.personnel);
  const personnelNext = page(b.personnel + 1);
  const ftesByFundType = layoutTable(ctx, {
    ...pos,
    ...personnel,
    id: "positions-all-funds-by-fund-type",
    scope: "all_funds",
    dimension: "fund",
    basisKey: BASIS.positionsAll,
    title: "Personnel Summary: Total Citywide FTEs",
    aliases: FTE_FUND_TYPES,
    layout: {
      start: YEAR_HEADER,
      end: /^Total Citywide FTEs$/,
      columns: 5,
      skip: /^(?!\s*Total (General Fund|Enterprise Funds|Internal Service Funds|Special Revenue Funds|Grants|Citywide FTEs)\s)/,
    },
    continuedOn: [personnelNext],
    column: b.column,
    columnLabel: column,
  });
  const ftesGeneral = layoutTable(ctx, {
    ...pos,
    ...personnel,
    id: "positions-general-fund-by-department",
    scope: "general_fund",
    dimension: "department",
    basisKey: BASIS.positionsGeneral,
    title: "Personnel Summary: General Fund",
    layout: { start: /^\s*General Fund\s*$/, end: /^Total General Fund$/, columns: 5 },
    column: b.column,
    columnLabel: column,
  });

  const tables: BudgetTable[] = [
    net,
    gross,
    byCategory,
    gfByType,
    gfDepartments,
    revenueAll,
    gfRevenue,
    ftesByFundType,
    ftesGeneral,
  ];
  // The net all-funds total comes first: it is the one the Census cross-check reads.
  const totals: BudgetTotal[] = [
    totalOf(net, basis(stage, "net")),
    totalOf(gross, basis(stage, "gross")),
    totalOf(gfByType, basis(stage, "gfTotal")),
    totalOf(gfDepartments, basis(stage, "gfDepartments")),
    totalOf(revenueAll, basis(stage, "revenueAll")),
    totalOf(gfRevenue, basis(stage, "revenueGeneral")),
    totalOf(ftesByFundType, basis(stage, "positionsAll")),
    totalOf(ftesGeneral, basis(stage, "positionsGeneral")),
  ];
  return {
    id: `fy${b.fiscalYear}-${stage}`,
    fiscalYear: b.fiscalYear,
    stage,
    stageLabel: EDITION_NAME[stage],
    role: "budget_year",
    columnLabel: column,
    totals,
    tables,
    notes: [...COMMON_NOTES, ...(SNAPSHOT_NOTES[`fy${b.fiscalYear}-${stage}`] ?? [])],
  };
}

const COMMON_NOTES = [
  "Read from the book's summary tables: the General Fund fund summary (whole dollars), the summary of major funding sources and expenditure categories by fund type (in thousands) and the Personnel Summary (FTE).",
  "Austin's books print no table of all-funds spending by department; all funds are shown by fund type and by expense category, and the General Fund by department.",
  "The operating budget only: grants and the capital budget are appropriated separately and are not in these totals.",
];

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2023-adopted": [
    "Against Census: this net all-funds total is 1.504 times Census general expenditure of the City for fiscal 2023 (census-crosscheck.json), mostly because Austin Energy and Austin Water are inside it; see the differences listed there.",
  ],
  "fy2026-adopted": [
    'Later amended: the City Council amended the FY 2025-26 budget on November 20, 2025 ("Budget as Amended November 20, 2025" on the City\'s budget page). The FY 2026-27 books print a General Fund total of $1,485,785,895 for 2025-26 Amended against $1,579,156,510 approved here. The amendment is not recorded as the adopted budget.',
  ],
};

/** An event whose quote is confirmed on the cited page (PDF) or page text (HTML). */
function event(
  ctx: PlaceContext,
  e: {
    kind: BudgetEvent["kind"];
    date: string;
    label: string;
    doc: string;
    page: number | null;
    pageLabel: string;
    table: string;
    quote: string;
  },
): BudgetEvent {
  return quotedEvent(ctx, {
    kind: e.kind,
    date: e.date,
    label: e.label,
    status: "held",
    receipt: {
      doc: e.doc,
      page: e.page,
      pageLabel: e.pageLabel,
      table: e.table,
      row: null,
      column: null,
      quote: e.quote,
    },
  });
}

type EventSpec = Parameters<typeof event>[1];

const ORDINANCE = "Ordinance adopting the City of Austin Budget";
const MINUTES_TABLE = "Council minutes";

/** An event from the Council's minutes (`id` is the EDIMS document id). */
const fromMinutes = (
  id: number,
  page: number,
  e: Pick<EventSpec, "kind" | "date" | "label" | "quote">,
): EventSpec => ({
  ...e,
  doc: `minutes-${id}`,
  page,
  pageLabel: `minutes page ${page}`,
  table: MINUTES_TABLE,
});

/** An event from the budget ordinance printed in an approved book. */
const fromOrdinance = (
  book: string,
  page: number,
  ordinance: string,
  e: Pick<EventSpec, "kind" | "date" | "label" | "quote">,
): EventSpec => ({
  ...e,
  doc: book,
  page,
  pageLabel: `PDF page ${page} (Ordinance No. ${ordinance})`,
  table: ORDINANCE,
});

const fyStart = (fy: number) => `${fy - 1}-10-01`;
const adoptedLabel = (fy: number) =>
  `The City Council adopts the City of Austin Budget for fiscal year ${fy} (${fy - 1}-${String(fy).slice(2)})`;
const startLabel = (fy: number) => `Fiscal year ${fy} begins`;
const presentedLabel = (fy: number) =>
  `The City Manager's FY ${fy - 1}-${String(fy).slice(2)} Proposed Budget is presented to the City Council`;
const hearingLabel = (fy: number) =>
  `The City Council's public hearing on the FY ${fy - 1}-${String(fy).slice(2)} Proposed Budget`;

const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_released",
      date: "2026-07-10",
      label:
        "The FY 2026-27 Proposed Budget is posted with the City Council's agenda for its July 16 budget meeting",
      doc: "council-20260716",
      page: null,
      pageLabel: "austintexas.gov council meeting page, Item 1",
      table: "Agenda Items",
      quote:
        "Agenda Backup: FY 2026-27 Proposed Budget - Volume II , PDF, 13.3 MB, posted 7/10/2026",
    },
    fromMinutes(480193, 1, {
      kind: "proposed_filed",
      date: "2026-07-16",
      label: presentedLabel(2027),
      quote:
        "Presentation and discussion of the City Manager's Fiscal Year 2026-2027 Proposed Budget. The presentation was made by Kerri Lang",
    }),
    fromMinutes(480198, 6, {
      kind: "hearing",
      date: "2026-07-30",
      label: hearingLabel(2027),
      quote:
        "The public hearing was conducted and a motion to close the public hearing and postpone the adoption of the proposed City of Austin Budget",
    }),
    fromOrdinance("fy2027-approved-vol2", 386, "20260812-007", {
      kind: "adopted",
      date: "2026-08-12",
      label: adoptedLabel(2027),
      quote: "PASSED AND APPROVED August 12 ,2026",
    }),
    fromOrdinance("fy2027-approved-vol2", 386, "20260812-007", {
      kind: "fiscal_year_start",
      date: fyStart(2027),
      label: startLabel(2027),
      quote: "YEAR 2026-2027 BEGINNING ON OCTOBER 1, 2026, AND ENDING ON SEPTEMBER 30,2027.",
    }),
  ],
  2026: [
    {
      kind: "proposed_released",
      date: "2025-07-14",
      label:
        "The FY 2025-26 Proposed Budget is posted with the City Council's agenda for its July 15 budget meeting",
      doc: "council-20250715",
      page: null,
      pageLabel: "austintexas.gov council meeting page, Item 1",
      table: "Agenda Items",
      quote: "Agenda Backup: FY2025-2026 Proposed Budget , PDF, 15.2 MB, posted 7/14/2025",
    },
    fromMinutes(458612, 1, {
      kind: "proposed_filed",
      date: "2025-07-15",
      label: presentedLabel(2026),
      quote:
        "Presentation and discussion of the City Manager's Fiscal Year 2025-2026 Proposed Budget. The presentation was made by Kerri Lang",
    }),
    fromMinutes(458618, 2, {
      kind: "hearing",
      date: "2025-07-31",
      label: hearingLabel(2026),
      quote:
        "The public hearing was conducted and motion to close the public hearing and postpone the vote on the adoption of the Fiscal Year 2025-2026 Budget",
    }),
    fromMinutes(463228, 13, {
      kind: "adopted",
      date: "2025-08-13",
      label: adoptedLabel(2026),
      quote: "Ordinance No. 20250813-005 was approved as amended on a roll call vote",
    }),
    fromMinutes(463228, 2, {
      kind: "fiscal_year_start",
      date: fyStart(2026),
      label: startLabel(2026),
      quote:
        "Approve an ordinance adopting the City of Austin Budget for Fiscal Year 2025-2026, beginning on October 1, 2025, and ending on September 30, 2026.",
    }),
  ],
  2025: [
    fromMinutes(436729, 1, {
      kind: "proposed_filed",
      date: "2024-07-12",
      label: presentedLabel(2025),
      quote:
        "Presentation and discussion of the City Manager's Fiscal Year 2024-2025 Proposed Budget. The presentation was made by Kerri Lang",
    }),
    fromMinutes(436735, 1, {
      kind: "hearing",
      date: "2024-08-01",
      label: hearingLabel(2025),
      quote:
        "The public hearing was conducted and a motion to close the public hearing and postpone the vote on the adoption of the Fiscal Year 2024-2025 Budget",
    }),
    fromMinutes(436739, 5, {
      kind: "adopted",
      date: "2024-08-14",
      label: adoptedLabel(2025),
      quote: "Ordinance No. 20240814-007 was approved as amended on a roll call vote",
    }),
    fromMinutes(436739, 4, {
      kind: "fiscal_year_start",
      date: fyStart(2025),
      label: startLabel(2025),
      quote:
        "Approve an ordinance adopting the City of Austin Budget for Fiscal Year 2024-2025, beginning on October 1,2024, and ending on September 30,2025.",
    }),
  ],
  2024: [
    fromMinutes(414795, 1, {
      kind: "proposed_filed",
      date: "2023-07-19",
      label: presentedLabel(2024),
      quote:
        "Presentation and discussion of the City Manager's Fiscal Year 2023-2024 Proposed Budget. The presentation was made by Jesus Garza, Interim City Manager",
    }),
    fromMinutes(414799, 2, {
      kind: "hearing",
      date: "2023-08-01",
      label: hearingLabel(2024),
      quote:
        "Conduct a public hearing on the proposed Citv of Austin Budget for Fiscal Year 2023-2024 beginning on October 1,2023 and ending on September 30,2024. Conducted",
    }),
    fromMinutes(415875, 5, {
      kind: "adopted",
      date: "2023-08-16",
      label: adoptedLabel(2024),
      quote: "Ordinance No. 20230816-008 with Attachment A was approved as amended",
    }),
    fromMinutes(415875, 3, {
      kind: "fiscal_year_start",
      date: fyStart(2024),
      label: startLabel(2024),
      quote:
        "Approve an ordinance adopting the City of Austin Budget for Fiscal Year 2023-2024, beginning on October 1,2023, and ending on September 30,2024.",
    }),
  ],
  2023: [
    fromOrdinance("fy2023-approved", 672, "20220817-004", {
      kind: "adopted",
      date: "2022-08-17",
      label: adoptedLabel(2023),
      quote: "PASSED AND APPROVED § § August 17 ,2022",
    }),
    fromOrdinance("fy2023-approved", 672, "20220817-004", {
      kind: "fiscal_year_start",
      date: fyStart(2023),
      label: startLabel(2023),
      quote: "YEAR 2022-2023 BEGINNING ON OCTOBER 1, 2022 AND ENDING ON SEPTEMBER 30,2023.",
    }),
  ],
  2022: [
    fromOrdinance("fy2022-approved", 613, "20210811-001", {
      kind: "adopted",
      date: "2021-08-11",
      label: adoptedLabel(2022),
      quote: "PASSED AND APPROVED § § August 11 ,2021",
    }),
    fromOrdinance("fy2022-approved", 613, "20210811-001", {
      kind: "fiscal_year_start",
      date: fyStart(2022),
      label: startLabel(2022),
      quote: "YEAR 2021-2022 BEGINNING ON OCTOBER 1, 2021 AND ENDING ON SEPTEMBER 30,2022.",
    }),
  ],
  2021: [
    fromOrdinance("fy2021-approved", 634, "20200812-001", {
      kind: "adopted",
      date: "2020-08-12",
      label: adoptedLabel(2021),
      quote: "August 12 ,2020",
    }),
    fromOrdinance("fy2021-approved", 634, "20200812-001", {
      kind: "fiscal_year_start",
      date: fyStart(2021),
      label: startLabel(2021),
      quote: "YEAR 2020-2021 BEGINNING ON OCTOBER 1, 2020 AND ENDING ON SEPTEMBER 30, 2021.",
    }),
  ],
};

const PROCESS_NOTE =
  "Dates come from the City Council's minutes (the Proposed Budget's presentation, the public hearing on it and the vote on the budget ordinance), the Council's meeting pages (the day the Proposed Budget was posted as agenda backup) and the budget ordinance printed in the Approved Budget.";

const NO_PROPOSED =
  "No proposed snapshot: the City's budget page links only the Approved Budget for this year, and the Council's July and August meeting pages attach no Proposed Budget book.";

const CYCLE_NOTES: Record<number, string[]> = {
  2023: [
    "The Council's meeting of August 17, 2022, at which the budget was adopted, was recessed and reconvened on August 18, 2022 (the minutes); the ordinance is dated August 17, 2022, as recorded here. The public hearing held at that meeting is not recorded, since the minutes do not say on which of the two days it was held.",
  ],
  2022: [
    "The public hearing on the budget was an item of the Council's meeting of August 11, 2021, but the minutes record only the vote on the ordinance, so no hearing is recorded.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const order: Stage[] = ["proposed", "adopted"];
  const snapshots = BOOKS.filter((b) => b.fiscalYear === fy)
    .map((b) => snapshot(ctx, b))
    .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage));
  const hasProposed = snapshots.some((s) => s.stage === "proposed");
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (October 1, ${fy - 1} to September 30, ${fy})`,
    cadence: "annual",
    events: (EVENTS[fy] ?? []).map((e) => event(ctx, e)),
    snapshots,
    notes: [PROCESS_NOTE, ...(hasProposed ? [] : [NO_PROPOSED]), ...(CYCLE_NOTES[fy] ?? [])],
  };
}

const YEARS = [...new Set(BOOKS.map((b) => b.fiscalYear))].sort((a, b) => b - a);

export const AUSTIN: PlaceBudgetSpec = {
  placeId: "4805000",
  placeName: "Austin",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Plan versus spending: the budget is set before the year; Census counts what was spent.",
          "Utilities: Austin Energy (electric) and Austin Water are inside the budget's all-funds total and outside Census general expenditure, which reports utility spending separately. The FY 2022-23 Approved Budget prints total requirements of $1,585,703,603 for the Austin Energy Fund (printed page 401) and $684,571,245 for the Austin Water Operating Funds (printed page 408), before the deduction of transfers between funds.",
          "Transfers and internal billing: the net total deducts transfers between budgeted operating funds, but internal service funds (support services, fleet, technology, employee benefits) still bill other funds for services that Census counts once, as the paying function's spending.",
          "Debt service: the debt retirement funds budget principal and interest; Census general expenditure counts interest on general debt but not principal repayment.",
          "Grants and capital: grant-funded operations and the capital improvement program are appropriated outside the operating budget, while Census general expenditure includes grant-funded spending and capital outlay.",
          "Pensions: the City's retirement systems are not budgeted funds; Census reports their benefit payments as insurance-trust expenditure, outside general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
