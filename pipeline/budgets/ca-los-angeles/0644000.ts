// City of Los Angeles (city government). Fiscal year July 1 to June 30, named for the year it ends:
// FY 2027 is July 1, 2026 to June 30, 2027. Annual budget. Under Charter section 312 the Mayor
// submits a Proposed Budget to the Council by April 20 (prepared with the City Administrative
// Officer, who publishes it); the Council's Budget and Finance Committee holds hearings, the Council
// holds a public hearing after published notice and adopts the budget resolution by June 1, and the
// Mayor concurs or vetoes changes. The adopted book (published by the City Controller) reprints the
// resolution, the City Clerk's official action of the Council and the Clerk's signature certificate
// from the budget's council file (C.F. <yy>-0600), which give the dates recorded here.
//
// Both books print the same exhibits, read here with ./books.ts:
// - Exhibit A, Summary of Appropriations: the General City Budget by department, appropriation and
//   nondepartmental item, all funds ("Total" column);
// - Exhibit B, Budget Summary: Receipts: General Receipts (the General Fund), Special Receipts and
//   Available Balances, all summing to Total Receipts (equal to Exhibit A's total);
// - Exhibit C, Total City Government: authorized positions by department in the General City Budget;
// - the adopted book's "Expenditures and Appropriations by Funding Source": General Fund
//   appropriations by item and the totals of the General Fund, the special purpose funds and the
//   bond redemption funds.
//
// Not recorded, and why:
// - General Fund spending in the proposed snapshots: the funding-source page of the Proposed Budget
//   heads its budget-year column "Budget Appropriation 2026-27", which the shared stage words read as
//   the adopted stage (see docs/budgets-requests.md). Its General Fund total equals Total General
//   Receipts in Exhibit B, which is recorded as General Fund revenue.
// - Exhibit A of the 2023-24 Proposed Budget and of the 2024-25 Adopted Budget: the page's text layer
//   is in a broken font encoding (letters shifted, no digits), so pdftotext reads no figures. The
//   2024-25 adopted all-funds total comes from the funding-source page instead, and the 2023-24
//   proposed total from Exhibit D (in millions).
// - The proprietary departments (Airports, Harbor, Water and Power), which adopt their own budgets
//   outside the General City Budget (Exhibit C, part I); they are listed in the census differences.
// - The Controller's open data (data.lacity.org uyzw-yi8n, served from controllerdata.lacity.org)
//   holds the adopted budget by department, fund and account from the City's accounting system; it
//   has no proposed budget, revenue or positions, so the books are read instead for both stages.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  bookTable,
  onlyRow,
  pageLabelOf,
  readRows,
  rowValue,
  type BookRow,
  type BookTableMeta,
} from "./books.ts";

const CAO = "City of Los Angeles, Office of the City Administrative Officer";
const CONTROLLER = "City of Los Angeles, Office of the City Controller";
const TERMS =
  "Public record published by the City of Los Angeles; no license stated, reused as a public record with attribution";

type Stage = BudgetSnapshot["stage"];

/** Where each table is in one book (PDF page indexes). */
interface Book {
  url: string;
  /** Exhibit A's two pages; null where the page's text cannot be read. */
  exhibitA: [number, number] | null;
  exhibitB: [number, number, number];
  exhibitC: number;
  /** "Expenditures and Appropriations by Funding Source" (adopted books). */
  fundingSource?: [number, number];
  /** Exhibit D, read only where Exhibit A cannot be. */
  exhibitD?: number;
}

interface Year {
  fiscalYear: number;
  /** "2026-27" */
  label: string;
  proposed: Book & {
    /** The title page and the month it prints ("April 2026"), where the page has text. */
    titlePage: { page: number; month: string; quote: string } | null;
  };
  adopted: Book & {
    resolution: number;
    /** The City Clerk's official action of the Council on the budget resolution. */
    councilAction: number;
    councilFile: string;
    quotes: {
      fiscalYear: string;
      hearing: string;
      hearingDate: string;
      notice: string;
      noticeDate: string;
      adopted: string;
      adoptedDate: string;
    };
  };
}

const FB = "https://firebasestorage.googleapis.com/v0/b/lacontroller-2b7de.appspot.com/o";
const CAO_BUDGET = "https://cao.lacity.gov/content/budget";

const YEARS: Year[] = [
  {
    fiscalYear: 2027,
    label: "2026-27",
    proposed: {
      url: `${CAO_BUDGET}/26-27/2026-27ProposedBudget.pdf`,
      exhibitA: [41, 42],
      exhibitB: [43, 44, 45],
      exhibitC: 46,
      titlePage: { page: 3, month: "2026-04", quote: "City Administrative Officer — April 2026" },
    },
    adopted: {
      url: `${FB}/Adopted%20Budget%2026-27%20electronic%20copy.pdf?alt=media&token=99ebc812-57ca-496d-a4b1-e3d9b2a96e13`,
      exhibitA: [196, 197],
      exhibitB: [198, 199, 200],
      exhibitC: 201,
      fundingSource: [520, 521],
      resolution: 8,
      councilAction: 162,
      councilFile: "26-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1, 2026",
        hearing: "WHEREAS, the President of the City Council on May 20, 2026",
        hearingDate: "2026-05-20",
        notice: "by publishing notice on the 29th of April, 2026 and the 4th of May, 2026",
        noticeDate: "2026-04-29",
        adopted: "Council File No.: 26-0600 Council Meeting Date: May 27, 2026",
        adoptedDate: "2026-05-27",
      },
    },
  },
  {
    fiscalYear: 2026,
    label: "2025-26",
    proposed: {
      url: `${CAO_BUDGET}/25-26/2025-26ProposedBudget.pdf`,
      exhibitA: [42, 43],
      exhibitB: [44, 45, 46],
      exhibitC: 47,
      titlePage: { page: 3, month: "2025-04", quote: "City Administrative Officer — April 2025" },
    },
    adopted: {
      url: `${FB}/2025-26%20Adopted%20Budget_Electronic.pdf?alt=media&token=b0146038-7d18-4ee9-a05c-7107f6ba7144`,
      exhibitA: [215, 216],
      exhibitB: [217, 218, 219],
      exhibitC: 220,
      fundingSource: [560, 561],
      resolution: 8,
      councilAction: 179,
      councilFile: "25-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1, 2025",
        hearing: "WHEREAS, the President of the City Council on May 21, 2025",
        hearingDate: "2025-05-21",
        notice: "by publishing notice on the 6th of May, 2025 and the 13th of May, 2025",
        noticeDate: "2025-05-06",
        adopted: "Council File No.: 25-0600 Council Meeting Date: May 30, 2025",
        adoptedDate: "2025-05-30",
      },
    },
  },
  {
    fiscalYear: 2025,
    label: "2024-25",
    proposed: {
      url: `${CAO_BUDGET}/24-25/2024-25Proposed_Budget.pdf`,
      exhibitA: [44, 45],
      exhibitB: [46, 47, 48],
      exhibitC: 49,
      titlePage: { page: 3, month: "2024-04", quote: "City Administrative Officer — April 2024" },
    },
    adopted: {
      url: `${FB}/Press%20Releases%2F2024-25%20Adopted%20Budget%20Final_electronic.pdf?alt=media&token=0c4a680f-252c-41c0-899e-0c3c341685f7`,
      exhibitA: null,
      exhibitB: [198, 199, 200],
      exhibitC: 201,
      fundingSource: [519, 520],
      resolution: 8,
      councilAction: 159,
      councilFile: "24-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1,2024",
        hearing: "WHEREAS, the President of the City Council on May 22,2024",
        hearingDate: "2024-05-22",
        notice: "by publishing notice on the 7th of May,2024 and the 14th of May,2024",
        noticeDate: "2024-05-07",
        adopted: "Council File No.: 24-0600 Council Meeting Date: May 29, 2024",
        adoptedDate: "2024-05-29",
      },
    },
  },
  {
    fiscalYear: 2024,
    label: "2023-24",
    proposed: {
      url: `${CAO_BUDGET}/23-24/2023-24ProposedBudget.pdf`,
      exhibitA: null,
      exhibitB: [45, 46, 47],
      exhibitC: 48,
      exhibitD: 49,
      titlePage: null,
    },
    adopted: {
      url: `${FB}/budgets%2F2023-24%20Adopted%20Budget%20Compiled%20-%20Final%20Electronic%20Version.pdf?alt=media&token=a62355b8-4867-4d8c-a452-ce0c61d173fa`,
      exhibitA: [181, 182],
      exhibitB: [183, 184, 185],
      exhibitC: 186,
      fundingSource: [509, 510],
      resolution: 9,
      councilAction: 144,
      councilFile: "23-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1, 2023",
        hearing: "WHEREAS, the President of the City Council on May 17, 2023",
        hearingDate: "2023-05-17",
        notice: "by publishing notice on the 2nd of May, 2023 and the 9th of May, 2023",
        noticeDate: "2023-05-02",
        adopted: "Council File No.: 23-0600 Council Meeting Date: May 24, 2023",
        adoptedDate: "2023-05-24",
      },
    },
  },
  {
    fiscalYear: 2023,
    label: "2022-23",
    proposed: {
      url: `${CAO_BUDGET}/22-23/2022-23ProposedBudget.pdf`,
      exhibitA: [43, 44],
      exhibitB: [45, 46, 47],
      exhibitC: 48,
      titlePage: { page: 3, month: "2022-04", quote: "City Administrative Officer — April 2022" },
    },
    adopted: {
      url: `${FB}/2022-23-Adopted-Budget-Book-Compiled.pdf?alt=media&token=b5d27d0e-09ad-4871-a205-4534982be9e9`,
      exhibitA: [188, 189],
      exhibitB: [190, 191, 192],
      exhibitC: 193,
      fundingSource: [514, 515],
      resolution: 8,
      councilAction: 151,
      councilFile: "22-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1, 2022",
        hearing: "WHEREAS, the President of the City Council on May 18, 2022",
        hearingDate: "2022-05-18",
        notice: "by publishing notice on the 3rd of May, 2022 and the 10th of May, 2022",
        noticeDate: "2022-05-03",
        adopted: "Council File No.: 22-0600 Council Meeting Date: May 25, 2022",
        adoptedDate: "2022-05-25",
      },
    },
  },
  {
    fiscalYear: 2022,
    label: "2021-22",
    proposed: {
      url: `${CAO_BUDGET}/21-22/2021-22ProposedBudget.pdf`,
      exhibitA: [43, 44],
      exhibitB: [45, 46, 47],
      exhibitC: 48,
      titlePage: { page: 3, month: "2021-04", quote: "City Administrative Officer — April 2021" },
    },
    adopted: {
      url: `${FB}/Budget-2021-22-Electronic.pdf?alt=media&token=7c46117e-bde4-4d65-b4f0-67bc1ccf8e60`,
      exhibitA: [190, 191],
      exhibitB: [192, 193, 194],
      exhibitC: 195,
      fundingSource: [512, 513],
      resolution: 8,
      councilAction: 155,
      councilFile: "21-0600",
      quotes: {
        fiscalYear: "FOR THE FISCAL YEAR COMMENCING JULY 1, 2021",
        hearing: "WHEREAS, the President of the City Council on May 20, 2021",
        hearingDate: "2021-05-20",
        notice: "by publishing notice on the 6th of May, 2021 and the 13th of May, 2021",
        noticeDate: "2021-05-06",
        adopted: "Council File No.: 21-0600 Council Meeting Date: May 26, 2021",
        adoptedDate: "2021-05-26",
      },
    },
  },
];

const docId = (y: Year, stage: Stage) => `fy${y.fiscalYear}-${stage}-budget`;

const STAGE_NAME: Record<Stage, string> = {
  proposed: "Proposed Budget",
  adopted: "Adopted Budget",
};

const docTitle = (y: Year, stage: Stage) =>
  stage === "proposed"
    ? `City of Los Angeles Proposed Budget for the Fiscal Year ${y.label}, as presented by the Mayor`
    : `City of Los Angeles Adopted Budget for the Fiscal Year ${y.label}`;

const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) =>
  (["proposed", "adopted"] as const).map((stage) => ({
    id: docId(y, stage),
    title: docTitle(y, stage),
    publisher: stage === "proposed" ? CAO : CONTROLLER,
    url: y[stage].url,
    format: "pdf" as const,
    file: `${docId(y, stage)}.pdf`,
    coversYear: y.fiscalYear,
    terms: TERMS,
  })),
);

const BASIS_KEY = {
  city: "la-general-city-budget",
  generalReceipts: "la-general-receipts",
  specialReceipts: "la-special-receipts",
  generalFund: "la-general-fund-appropriations",
  positions: "la-regular-position-authorities",
  availableBalances: "la-available-balances",
} as const;

const BASIS = {
  city: "The General City Budget as Exhibit A totals it: budgetary departments, the City's appropriations to the Library, Recreation and Parks and City Employees' Retirement funds, and nondepartmental appropriations (tax and revenue anticipation notes, debt service, capital and technology improvements, human resources benefits, liability claims, special purpose funds and the unappropriated balance), from the General Fund and special funds together. It leaves out the proprietary departments (Airports, Harbor, Water and Power), which budget their own revenues, and the Library's and Recreation and Parks' spending of their own revenues. Appropriations between City funds are counted in each fund that appropriates them.",
  cityMillions:
    'The General City Budget as Exhibit D prints it ("Total General City Budget", in millions of dollars, rounded to $0.1 million); the same coverage as Exhibit A\'s total',
  specialReceipts:
    "Special Receipts in Exhibit B: the year's receipts of the special funds in the General City Budget, including the City levy for general obligation bond debt service and transfers between funds; special fund balances carried into the year (Exhibit B's Available Balances) are not included",
  generalReceipts:
    "General Receipts in Exhibit B: the General Fund's revenue for the year, including transfers to it from other funds (such as the Power Revenue Transfer) and departmental receipts",
  generalFund:
    "General Fund appropriations as the funding-source page totals them, including the General Fund's appropriations to special funds",
  availableBalances:
    "Available Balances in Exhibit B: the balances of the special funds carried into the year (not revenue of the year, and not a receipt in the sense of General or Special Receipts); General Receipts, Special Receipts and Available Balances together equal Exhibit B's Total Receipts, which equals the General City Budget",
  positions:
    "Regular position authorities in the General City Budget, by department, as Exhibit C lists them (support departments' positions shown as one line); resolution authorities and commissioners are not counted (Exhibit F), and these are authorized positions, not full-time equivalents",
} as const;

/** Renames that need judgment: the same department printed two ways across the books. */
const ALIASES: Readonly<Record<string, string>> = {
  "Cannibis Regulation": "Cannabis Regulation",
  "Civil, Human Rights, and Equity": "Civil, Human Rights and Equity",
  "Petroluem Products": "Petroleum Products",
  "L. A. Convention and Visitors Bureau Fund": "Los Angeles Convention and Visitors Bureau Fund",
  "Prop. C Anti-Gridlock Transit Improvement Fund":
    "Proposition C Anti-Gridlock Transit Improvement Fund",
  // The funding-source page names the year's note issue; Exhibit A calls the same item
  // "Tax and Revenue Anticipation Notes".
  "2021 Pension Tax and Revenue Anticipation Notes": "Tax and Revenue Anticipation Notes",
  "2022 Tax and Revenue Anticipation Notes": "Tax and Revenue Anticipation Notes",
  "2023 Tax and Revenue Anticipation Notes": "Tax and Revenue Anticipation Notes",
  "2024 Tax and Revenue Anticipation Notes": "Tax and Revenue Anticipation Notes",
  "2026 Tax and Revenue Anticipation Notes": "Tax and Revenue Anticipation Notes",
  "Total General Fund": "General Fund",
  "Total Special Funds": "Special Purpose Funds",
  "Total Bond Redemption and Interest Funds": "Bond Redemption and Interest Funds",
};

function exhibitATable(ctx: PlaceContext, y: Year, stage: Stage, pages: [number, number]) {
  const doc = docId(y, stage);
  const header = /Salaries\s+Expenses\s+Equipment\s+Special\s+Total\s*$/;
  const rows = readRows(ctx, doc, {
    pages: [
      { page: pages[0], start: header },
      { page: pages[1], start: header, end: /^Total$/ },
    ],
    trail: 5,
  });
  const total = rows.at(-1) as BookRow;
  const lines = rows.slice(0, -1).filter((r) => !r.label.startsWith("Total-"));
  const m: BookTableMeta = {
    id: "spending-all-funds-by-department",
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: BASIS_KEY.city,
    precision: 1,
    doc,
    title: "Exhibit A, Summary of Appropriations, Classified by Object of Expenditure",
    column: "Total",
    aliases: ALIASES,
  };
  return bookTable(ctx, m, lines, total, "trail", 4);
}

function exhibitBTables(ctx: PlaceContext, y: Year, stage: Stage): BudgetTable[] {
  const doc = docId(y, stage);
  const header = /^\s*Total\s+Total\s*$/;
  const [p1, p2, p3] = y[stage].exhibitB;
  const rows = readRows(ctx, doc, {
    pages: [
      { page: p1, start: header },
      { page: p2, start: header },
      { page: p3, start: header, end: /^Total Receipts$/ },
    ],
    trail: 2,
    section: /^(General Receipts|Special Receipts|Available Balances):$/,
  });
  const where = `${doc} Exhibit B`;
  const generalTotal = onlyRow(rows, /^Total General Receipts$/, where);
  const specialTotal = onlyRow(rows, /^Total Special Receipts$/, where);
  const balancesTotal = onlyRow(rows, /^Total Available Balances$/, where);
  const items = rows.filter((r) => !r.label.startsWith("Total "));
  for (const r of items)
    if (!r.section) throw new Error(`${where}: "${r.label}" is printed under no section heading`);
  const title = "Exhibit B, Budget Summary: Receipts";
  const base = { measure: "revenue" as const, dimension: "source" as const, precision: 1, doc };
  const special = bookTable(
    ctx,
    {
      ...base,
      id: "revenue-special-funds-by-source",
      scope: "non_general_fund",
      basisKey: BASIS_KEY.specialReceipts,
      title: `${title} (Special Receipts)`,
      column: "Total",
      aliases: ALIASES,
    },
    items.filter((r) => r.section === "Special Receipts:"),
    specialTotal,
    "trail",
    0,
  );
  const general = bookTable(
    ctx,
    {
      ...base,
      id: "revenue-general-fund-by-source",
      scope: "general_fund",
      basisKey: BASIS_KEY.generalReceipts,
      title: `${title} (General Receipts)`,
      column: "Total",
      aliases: ALIASES,
    },
    items.filter((r) => r.section === "General Receipts:"),
    generalTotal,
    "trail",
    0,
  );
  const balances = bookTable(
    ctx,
    {
      ...base,
      id: "available-balances-by-fund",
      scope: "non_general_fund",
      dimension: "fund",
      basisKey: BASIS_KEY.availableBalances,
      title: `${title} (Available Balances, carried into the year)`,
      column: "Total",
      aliases: ALIASES,
    },
    items.filter((r) => r.section === "Available Balances:"),
    balancesTotal,
    "trail",
    0,
  );
  return [general, special, balances];
}

function exhibitCTable(ctx: PlaceContext, y: Year, stage: Stage): BudgetTable {
  const doc = docId(y, stage);
  const rows = readRows(ctx, doc, {
    pages: [
      { page: y[stage].exhibitC, start: /^\s*II\.\s+General City Budget\s*$/, end: /^Total$/ },
    ],
    trail: 2,
  });
  const total = rows.at(-1) as BookRow;
  return bookTable(
    ctx,
    {
      id: "authorized-positions-by-department",
      measure: "authorized_positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS_KEY.positions,
      precision: 1,
      doc,
      title: `Exhibit C, Total ${y.label} City Government: II. General City Budget`,
      column: "Authorized Positions",
      aliases: ALIASES,
    },
    rows.slice(0, -1),
    total,
    "trail",
    1,
  );
}

/** The adopted book's funding-source page: General Fund items and the totals of each fund group. */
function fundingSourceTables(ctx: PlaceContext, y: Year): BudgetTable[] {
  const doc = docId(y, "adopted");
  const pages = y.adopted.fundingSource;
  if (!pages) throw new Error(`${doc}: no funding-source pages`);
  const header = /^\s*\d{4}-\d{2}\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s*$/;
  const rows = readRows(ctx, doc, {
    pages: [
      { page: pages[0], start: header },
      { page: pages[1], start: header, end: /^Total \(All Purposes\)$/ },
    ],
    lead: 3,
    trail: 1,
    section: /^(GENERAL FUND|SPECIAL PURPOSE FUNDS|BOND REDEMPTION AND INTEREST FUNDS)$/,
  });
  const where = `${doc} funding source`;
  for (const r of rows)
    if (r.lead.length !== 3)
      throw new Error(`${where}: "${r.label}" lacks the earlier-year columns`);
  const column = `Budget Appropriation ${y.label}`;
  const title = "Expenditures and Appropriations by Funding Source";
  const gfTotal = onlyRow(rows, /^Total General Fund$/, where);
  const fundTotals = [
    gfTotal,
    onlyRow(rows, /^Total Special Funds$/, where),
    onlyRow(rows, /^Total Bond Redemption and Interest Funds$/, where),
  ];
  const all = onlyRow(rows, /^Total \(All Purposes\)$/, where);
  const base = { measure: "spending" as const, precision: 1, doc, title, column, aliases: ALIASES };
  return [
    bookTable(
      ctx,
      {
        ...base,
        id: "spending-general-fund-by-item",
        scope: "general_fund",
        dimension: "category",
        basisKey: BASIS_KEY.generalFund,
      },
      rows.filter((r) => r.section === "GENERAL FUND" && !r.label.startsWith("Total ")),
      gfTotal,
      "trail",
      0,
    ),
    bookTable(
      ctx,
      {
        ...base,
        id: "spending-all-funds-by-fund",
        scope: "all_funds",
        dimension: "fund",
        basisKey: BASIS_KEY.city,
      },
      fundTotals,
      all,
      "trail",
      0,
    ),
  ];
}

/** Exhibit D's "Total General City Budget" for the budget year, printed in millions. */
function exhibitDTotal(ctx: PlaceContext, y: Year, stage: Stage): BudgetValue {
  const doc = docId(y, stage);
  const page = y[stage].exhibitD;
  if (!page) throw new Error(`${doc}: no Exhibit D page`);
  const rows = readRows(ctx, doc, {
    pages: [
      {
        page,
        start: /^\s*\d{4}-\d{2}\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s*$/,
        end: /^I\. TOTAL GENERAL CITY BUDGET$/,
      },
    ],
    trail: 3,
  });
  const row = onlyRow(rows, /^I\. TOTAL GENERAL CITY BUDGET$/, `${doc} Exhibit D`);
  return rowValue(
    ctx,
    { doc, title: "Exhibit D, Unrestricted Revenues Comparison ($ Millions)", column: y.label },
    row,
    "trail",
    2,
    1_000_000,
  );
}

const total = (t: BudgetTable, basis: string): BudgetTotal => totalOf(t, basis);

function snapshot(ctx: PlaceContext, y: Year, stage: Stage): BudgetSnapshot {
  const book = y[stage];
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const notes: string[] = [];

  if (book.exhibitA) {
    const a = exhibitATable(ctx, y, stage, book.exhibitA);
    tables.push(a);
    totals.push(total(a, BASIS.city));
  }
  if (stage === "adopted") {
    const [gf, byFund] = fundingSourceTables(ctx, y) as [BudgetTable, BudgetTable];
    tables.push(gf, byFund);
    totals.push(total(gf, BASIS.generalFund));
    if (!book.exhibitA) {
      totals.push(total(byFund, BASIS.city));
      notes.push(
        `The text of Exhibit A (Summary of Appropriations) in this book is in a broken font encoding and prints no readable figures, so spending by department is not recorded for this year; the all-funds total is Total (All Purposes) on the funding-source page, which equals Exhibit B's Total Receipts.`,
      );
    }
  } else if (!book.exhibitA) {
    totals.push({
      measure: "spending",
      scope: "all_funds",
      basisKey: BASIS_KEY.city,
      basis: BASIS.cityMillions,
      value: exhibitDTotal(ctx, y, stage),
    });
    notes.push(
      "The text of Exhibit A (Summary of Appropriations) in this book is in a broken font encoding and prints no readable figures, so spending by department is not recorded for this year; the all-funds total is Exhibit D's Total General City Budget, printed in millions.",
    );
  }
  if (stage === "proposed")
    notes.push(
      `General Fund spending is not recorded: the funding-source page of the Proposed Budget heads its budget-year column "Budget Appropriation ${y.label}", which the shared stage check reads as an adopted column. Its Total General Fund equals Total General Receipts in Exhibit B, recorded here as General Fund revenue.`,
    );

  const [revGeneral, revSpecial, balances] = exhibitBTables(ctx, y, stage) as [
    BudgetTable,
    BudgetTable,
    BudgetTable,
  ];
  tables.push(revGeneral, revSpecial, balances);
  totals.push(
    total(revGeneral, BASIS.generalReceipts),
    total(revSpecial, BASIS.specialReceipts),
    total(balances, BASIS.availableBalances),
  );

  const positions = exhibitCTable(ctx, y, stage);
  tables.push(positions);
  totals.push(total(positions, BASIS.positions));

  notes.push(
    "Revenue is Exhibit B's General Receipts (the General Fund) and Special Receipts (special funds). Exhibit B's third part, Available Balances (special fund balances carried into the year), is recorded as its own table and total on its own basis: it is not revenue of the year. General Receipts, Special Receipts and Available Balances together equal Exhibit B's Total Receipts, which equals the General City Budget.",
    'pdfplumber spaces the digits of some small figures in Exhibit B\'s Available Balances and Exhibit C\'s positions ("6 90" for 690, "2 6" for 26), so the second reading cannot confirm them; the cycle\'s second-reading-alternate check confirms each of those figures by an exact pdftotext -raw re-read of its row instead.',
  );
  return {
    id: `fy${y.fiscalYear}-${stage}`,
    fiscalYear: y.fiscalYear,
    stage,
    stageLabel: stage === "proposed" ? "Mayor's Proposed Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel: `${STAGE_NAME[stage]} ${y.label}: Total`,
    totals,
    tables,
    notes,
  };
}

function events(ctx: PlaceContext, y: Year): BudgetEvent[] {
  const adopted = docId(y, "adopted");
  const proposed = docId(y, "proposed");
  const q = y.adopted.quotes;
  const at = (doc: string, page: number, table: string, quote: string) => ({
    doc,
    page,
    pageLabel: pageLabelOf(ctx, doc, page),
    table,
    row: null,
    column: null,
    quote,
  });
  const resolution = (quote: string) =>
    at(adopted, y.adopted.resolution, "Resolution adopting the budget", quote);
  const out: BudgetEvent[] = [];
  const title = y.proposed.titlePage;
  if (title)
    out.push(
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: title.month,
        label: `Mayor presents the ${y.label} Proposed Budget (the book's title page is dated by month only)`,
        status: "held",
        receipt: at(proposed, title.page, "Title page", title.quote),
      }),
    );
  out.push(
    quotedEvent(ctx, {
      kind: "notice_published",
      date: q.noticeDate,
      label: "Notice of the Council's public hearing on the Proposed Budget first published",
      status: "held",
      receipt: resolution(q.notice),
    }),
    quotedEvent(ctx, {
      kind: "hearing",
      date: q.hearingDate,
      label: "City Council public hearing on the Mayor's Proposed Budget",
      status: "held",
      receipt: resolution(q.hearing),
    }),
    quotedEvent(ctx, {
      kind: "adopted",
      date: q.adoptedDate,
      label: `City Council adopts the budget resolution (Council File ${y.adopted.councilFile})`,
      status: "held",
      receipt: at(
        adopted,
        y.adopted.councilAction,
        "Official Action of the Los Angeles City Council",
        q.adopted,
      ),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y.fiscalYear - 1}-07-01`,
      label: `Fiscal year ${y.label} begins`,
      status: "held",
      receipt: resolution(q.fiscalYear),
    }),
  );
  return out;
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const notes = [
    "Read from the Mayor's Proposed Budget (published by the City Administrative Officer) and the Adopted Budget (published by the City Controller), which print the same exhibits. Dates come from the budget resolution and the City Clerk's official action of the Council reprinted in the adopted book.",
    "The City Clerk's council file pages (lms.lacity.gov) answer requests from the pipeline with a browser challenge (HTTP 202, x-amzn-waf-action: challenge), so the copies reprinted in the adopted book are cited instead.",
  ];
  if (!y.proposed.titlePage)
    notes.push(
      "No release date for the Proposed Budget is recorded: the book's title page has no text layer and no dated page in it says when it was presented.",
    );
  return {
    cycle: `fy${y.fiscalYear}`,
    cycleLabel: `Fiscal year ${y.fiscalYear} (July 1, ${y.fiscalYear - 1} to June 30, ${y.fiscalYear})`,
    cadence: "annual",
    events: events(ctx, y),
    snapshots: [snapshot(ctx, y, "proposed"), snapshot(ctx, y, "adopted")],
    notes,
  };
}

export const LOS_ANGELES: PlaceBudgetSpec = {
  placeId: "0644000",
  placeName: "Los Angeles",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingAlternates: YEARS.flatMap((y) =>
    (["proposed", "adopted"] as const).flatMap((stage) => [
      {
        doc: docId(y, stage),
        table: `Exhibit C, Total ${y.label} City Government: II. General City Budget`,
        method: "pdftotext-raw" as const,
        reason:
          'pdfplumber reads Exhibit C\'s two-digit position counts with a space inside them ("2 6" for 26)',
      },
      {
        doc: docId(y, stage),
        table: "Exhibit B, Budget Summary: Receipts (Available Balances, carried into the year)",
        method: "pdftotext-raw" as const,
        reason:
          'pdfplumber reads some small Available Balances with a space inside them ("6 90" for 690)',
      },
    ]),
  ),
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the adopted budget is set before the year; Census counts what was spent during it.",
          "Proprietary departments: Airports ($7,940.5 million) and Harbor ($2,020.8 million) adopt their own budgets outside the General City Budget (Exhibit C of the 2023-24 Adopted Budget, part I); Census counts their airport and port spending in general expenditure. Water and Power ($11,294.7 million) is a utility, outside both.",
          "Library and Recreation and Parks: the General City Budget holds only the City's appropriations to their funds; their spending of their own revenues (Exhibit C prints $312.3 million and $403.7 million of appropriations for them) is in Census's spending.",
          "Grants and other non-budgeted funds (part III of Exhibit C) are outside the General City Budget; grant-funded spending is in Census's.",
          "Tax and revenue anticipation notes: the budget appropriates $1,373.1 million to repay notes the City issues and repays within the year to prepay its pension contributions; Census counts the pension contributions as spending but not the repayment of short-term borrowing.",
          "Transfers between funds: appropriations from one City fund to another (to special purpose funds, to the Library and Recreation and Parks funds) are counted in each fund that appropriates them; Census counts each dollar once.",
          "Capital: the budget holds the year's new capital appropriations; Census counts capital outlay as it is spent, including from bonds and appropriations of earlier years.",
        ],
      },
    ],
    unavailable: null,
  },
};
