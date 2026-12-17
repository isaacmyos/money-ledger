// Nevada (state government). Fiscal year July 1 to June 30, named for the year it ends. The budget
// is biennial: in January of an odd-numbered year the Governor transmits The Executive Budget to
// the Legislature (the Budget Division of the Governor's Finance Office prepares it, built on the
// Economic Forum's December General Fund revenue forecast); the money committees (Assembly Ways
// and Means, Senate Finance) close the budget accounts, the Economic Forum's May forecast binds the
// approved budget, and the General Appropriations Act (with the Authorizations Act and other money
// bills) passes both houses late in the session and is approved by the Governor. Each fiscal year
// of the biennium is its own snapshot, from its own column; the two years are never added.
//
// Proposed: The Executive Budget (budget.nv.gov), its Budget Overview's summary tables, the
// Governor's recommendation for each budget year: "Executive Budget Appropriations and
// Authorizations by Function" and "by Department" (the General Fund Appropriations, read by the
// approved alias in ./aliases.ts, Non-General Fund Authorizations and Total columns), "Executive Budget Positions by Department", and the Statement of
// Projected Unappropriated General Fund Balance's Total Unrestricted General Fund Revenue (the
// December Economic Forum forecast after tax credits: the budgeted revenue estimate).
//
// Adopted: the Fiscal Analysis Division of the Legislative Counsel Bureau, Nevada Legislative
// Appropriations Report (leg.state.nv.us), on the budget the Legislature approved: its Summary of
// Appropriations and Authorizations (NEBS report BASN510: each functional area's funding sources,
// total, interagency transfers and net, and the STATEWIDE block), "Legislature Approved
// Appropriations" (General Fund operating appropriations by functional area, each fiscal year and
// the two-year TOTAL, which goes in the cycle's biennium), the Legislature(ly) Approved Position
// Count, and the Statement of Unappropriated General Fund Balance for each fiscal year (Total
// Unrestricted General Fund Revenue, Legislature Approved: the Economic Forum's May forecast
// adjusted for the session's legislation, the budgeted revenue estimate).
//
// Vetoes. NELIS lists the Governor's vetoes by bill. The Fiscal Analysis Division's tables list
// each appropriation by bill and Statutes of Nevada chapter, so they hold only bills that became
// law; its figures already leave out every sustained veto, and nothing is subtracted here (the
// lead's clarification, docs/budgets-requests.md). Each cycle reads the Legislature's NELIS lists
// "Bills Vetoed by the Governor" and "Bills that Became Law Notwithstanding Veto", checks that the
// General Appropriations Act the report cites (bill and chapter, on its General Fund Ongoing
// Appropriations page) was approved by the Governor and is not on the veto list, and that no
// vetoed bill that makes an appropriation is cited on that page with a chapter; the adopted
// snapshots' notes name the vetoed appropriation bills (2023: the first General Appropriations
// Act, A.B. 520, and three others).
//
// Dates come from the General Appropriations Act's NELIS page (committee reports, each house's
// passage, the Governor's approval, the operating sections' July 1 effective date) and, where the
// book prints it as text, the Governor's transmittal letter at the front of The Executive Budget.
//
// Not recorded, and why:
// - A proposed biennium: the Executive Budget's two-year columns ("2025 - 2027 Biennium Total") do
//   not name a stage, and the book's title does not print beside them. The adopted two-year
//   General Fund table is recorded.
// - Revenue by source: the Executive Budget prints its revenue charts as images; the
//   Appropriations Report prints the forecast by source in a long table with adjustments and tax
//   credit programs on separate lines. The statements' total is recorded.
// - Special sessions after the regular session amend the adopted budget and are not recorded as
//   adopted (the 31st, July 2020, cut fiscal 2021; the 36th, November 2025). The 2023 report folds
//   in the 34th and 35th Special Sessions of June 2023, held before the biennium began, and so do
//   its figures.
// - The 2027-29 biennium: the Governor's Executive Budget is due in January 2027 (only agency
//   requests are posted).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { layoutTable, lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { figureValue, parseLayoutTable } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  checkSummaryHeader,
  editionStage,
  joinWrappedLabels,
  lcbBill,
  makesAppropriation,
  overviewFolio,
  readPositionRows,
  readSummaryBlocks,
  readVetoList,
  reportFolio,
  statementRow,
  type SummaryBlock,
  type SummaryRow,
} from "./readers.ts";

const GFO = "Nevada Governor's Finance Office, Budget Division";
const LCB = "Legislative Counsel Bureau, Fiscal Analysis Division (Nevada Legislature)";
const LEGISLATURE = "Nevada Legislature (NELIS)";
const TERMS =
  "Public record of the State of Nevada; no license stated, reused as a public record with attribution";
const GFO_FILES = "https://www.budget.nv.gov/uploadedFiles";
const LCB_FILES = "https://www.leg.state.nv.us/Division/fiscal/Appropriation%20Reports";
const NELIS = "https://www.leg.state.nv.us/App/NELIS/REL";

const pdf = (
  id: string,
  title: string,
  publisher: string,
  url: string,
  coversYear: number,
): DocumentSpec => ({
  id,
  title,
  publisher,
  url,
  format: "pdf",
  file: `${id}.pdf`,
  coversYear,
  terms: TERMS,
});

const html = (id: string, title: string, url: string, coversYear: number): DocumentSpec => ({
  id,
  title,
  publisher: LEGISLATURE,
  url,
  format: "html",
  file: `${id}.html`,
  coversYear,
  terms: TERMS,
});

const executiveBudget = (years: string, path: string, y1: number) =>
  pdf(
    `executive-budget-${years}`,
    `The Executive Budget, ${years} Biennium (the Governor's recommended budget, Budget Overview)`,
    GFO,
    `${GFO_FILES}/${path}`,
    y1,
  );

const appropriationsReport = (id: string, title: string, path: string, y1: number): DocumentSpec =>
  pdf(id, title, LCB, `${LCB_FILES}/${path}`, y1);

/** The NELIS pages of one session: the General Appropriations Act's overview and the veto lists. */
function nelisPages(session: string, gaa: string, billKey: number, y1: number) {
  const short = session.replace(/^(\d+)\w\w(\d{4})$/, "$2");
  return {
    gaa: html(
      `nelis-${short}-${gaa.toLowerCase()}`,
      `NELIS, ${session} session, ${gaa} (the General Appropriations Act): overview and bill history`,
      `${NELIS}/${session}/Bill/FillSelectedBillTab?selectedTab=Overview&billKey=${billKey}`,
      y1,
    ),
    vetoed: html(
      `nelis-${short}-vetoed`,
      `NELIS, ${session} session: Bills Vetoed by the Governor`,
      `${NELIS}/${session}/Bills/Vetoed`,
      y1,
    ),
    overridden: html(
      `nelis-${short}-veto-overridden`,
      `NELIS, ${session} session: Bills that Became Law Notwithstanding Veto by the Governor`,
      `https://www.leg.state.nv.us/App/Nelis/REL/${session}/Bills/Passed/VetoedAndOverridden`,
      y1,
    ),
  };
}

// ---- documents ----

const EXEC_2025 = executiveBudget(
  "2025-2027",
  "budgetnvgov/content/StateBudget/2026-2027/Executive-Budget-2025-27_final.pdf",
  2026,
);
const EXEC_2023 = executiveBudget(
  "2023-2025",
  "budgetnvgov/content/StateBudget/2024-2025/State_of_Nevada_Executive_Budget_2023-2025.pdf",
  2024,
);
const EXEC_2021 = executiveBudget(
  "2021-2023",
  "budgetnvgov/content/StateBudget/2022-2023/FY2021-23_ExecutiveBudgetBook_WO.pdf",
  2022,
);
const EXEC_2019 = executiveBudget(
  "2019-2021",
  "budget.nv.gov/content/StateBudget/2018-2019(1)/FY2019-2021_GovernorsExecutiveBudget.pdf",
  2020,
);
const EXEC_2017 = executiveBudget(
  "2017-2019",
  "budgetnvgov/content/StateBudget/2018-2019/FY2017-2019_GovExecBudgetBook-Online.pdf",
  2018,
);

const LCB_2025 = appropriationsReport(
  "appropriations-report-2025",
  "Nevada Legislative Appropriations Report, Eighty-Third Legislature, Fiscal Years 2025-26 and 2026-27 (the budget the Legislature approved), revised March 10, 2026",
  "2025AppropriationsReport/2025AppropriationsReportRev2.pdf",
  2026,
);
const LCB_2023 = appropriationsReport(
  "appropriations-report-2023",
  "Nevada Legislative Appropriations Report, Eighty-Second Legislature, Thirty-Fourth and Thirty-Fifth (2023) Special Sessions, Fiscal Years 2023-24 and 2024-25 (the budget the Legislature approved), November 2023, revised March 2024",
  "2023AppropriationsReport/2023_82nd_AmendedAppropriationsReport.pdf",
  2024,
);
const LCB_2021 = appropriationsReport(
  "appropriations-report-2021",
  "Nevada Legislative Appropriations Report, Eighty-First Legislature, Fiscal Years 2021-22 and 2022-23 (the budget the Legislature approved), November 2021, revised November 2022",
  "2021AppropriationsReport/2021_81st_AppropriationsReport.pdf",
  2022,
);
const LCB_2019 = appropriationsReport(
  "appropriations-report-2019",
  "Nevada Legislative Appropriations Report, Eightieth Legislature, Fiscal Years 2019-20 and 2020-21 (the budget the Legislature approved), November 2019",
  "2019AppropriationsReport/2019_80th_AppropriationsReport.pdf",
  2020,
);
const LCB_2017 = appropriationsReport(
  "appropriations-report-2017",
  "Nevada Legislative Appropriations Report, Seventy-Ninth Legislature, Fiscal Years 2017-18 and 2018-19 (the budget the Legislature approved), November 2017",
  "2017AppropriationsReport/2017_79th_AppropriationsReport.pdf",
  2018,
);

const NELIS_2025 = nelisPages("83rd2025", "AB591", 12954, 2026);
const NELIS_2023 = nelisPages("82nd2023", "SB511", 10631, 2024);
const NELIS_2021 = nelisPages("81st2021", "AB494", 8235, 2022);
const NELIS_2019 = nelisPages("80th2019", "AB543", 7080, 2020);
const NELIS_2017 = nelisPages("79th2017", "AB518", 5839, 2018);

// ---- bases ----

const BASIS_KEY = {
  gross: "appropriations-and-authorizations",
  net: "appropriations-and-authorizations-net",
  general: "general-fund-operating",
  revenue: "general-fund-unrestricted-revenue",
  execPositions: "executive-budget-fte",
  lcbPositions: "legislature-approved-fte",
} as const;

const BASIS = {
  gross:
    "All funds: the appropriations and authorizations of the state's budget accounts (General Fund, Highway Fund, federal funds, balances forward, interagency transfers and other funds), as the Nevada Executive Budget System totals them, counting interagency transfers in both the paying and the receiving account. One-time, supplemental and capital improvement appropriations made in separate bills are not in these totals.",
  net: "All funds net of interagency transfers: the Summary's NET STATEWIDE, the appropriations and authorizations of the state's budget accounts less the interagency transfers counted in both the paying and the receiving account.",
  otherGross:
    "Funds other than the General Fund: the Non-General Fund Authorizations of the state's budget accounts, including interagency transfers.",
  generalProposed:
    "General Fund appropriations the Governor recommends for the state's budget accounts (the Executive Budget's General Fund Appropriations column). One-time, supplemental and capital improvement appropriations recommended in separate bills are not included.",
  general:
    "General Fund operating appropriations of the state's budget accounts (the General Appropriations Act and other operating appropriations). One-time, supplemental, restricted and capital improvement appropriations are listed separately by the Fiscal Analysis Division and are not included.",
  revenueProposed: (table: string) =>
    `Budgeted revenue estimate (${table}): Total Unrestricted General Fund Revenue for the year as the Governor recommends it: the Economic Forum's December General Fund revenue forecast, less tax credit programs, with any revenue changes the Governor proposed. Restricted General Fund revenue and reversions are not included. An estimate, not actual collections.`,
  revenueAdopted: (table: string) =>
    `Budgeted revenue estimate (${table}): Total Unrestricted General Fund Revenue for the year as the Legislature approved it: the Economic Forum's May General Fund revenue forecast, less tax credit programs, adjusted for the session's legislation. Restricted General Fund revenue and reversions are not included. An estimate, not actual collections.`,
  execPositions:
    "Full-time-equivalent positions the Governor recommends, by department (Executive Budget Positions by Department, Total column).",
  lcbPositions:
    "Full-time-equivalent positions the Legislature approved, by functional area, with the Nevada System of Higher Education's professional and classified positions; boards, commissions and the Tahoe Regional Planning Agency are not included.",
};

// ---- the bienniums ----

type Pair<T> = [T, T];

interface Biennium {
  cycle: string;
  /** "2025-27". */
  label: string;
  years: Pair<number>;
  /** "2025-2027", as the Executive Budget names it. */
  execYears: string;
  /** "83rd (2025)". */
  session: string;
  exec: {
    doc: DocumentSpec;
    functionPage: number;
    departmentPage: number;
    positionsPage: number;
    statementPage: number;
    /** The statement's two budget-year headers, as printed: "Fiscal Year 2025-26 Governor Recommends". */
    statementColumns: Pair<string>;
    statementTitle: string;
  };
  lcb: {
    doc: DocumentSpec;
    summaryPages: [number, number, number];
    /** The Summary's five column headers, as printed, left to right. */
    summaryHeader: string[];
    /** Which of the five columns are the two years' LEGISLATIVELY APPROVED columns. */
    approved: Pair<number>;
    gfPage: number;
    gfTitle: string;
    statementPages: Pair<number>;
    positionsPage: number;
    positionsTitle: string;
    /** In a function row of the position count, the index of the first year's Total among its figures. */
    positionsFirstTotal: number;
    positionsFigures: number;
    /**
     * Why the position count is left out, where neither second reading can confirm its figures
     * (absent: it is recorded).
     */
    positionsUnconfirmed?: string;
    /** The General Fund Ongoing Appropriations page that lists the General Appropriations Act. */
    gaaPage: number;
  };
  nelis: { gaa: DocumentSpec; vetoed: DocumentSpec; overridden: DocumentSpec };
  /** The enacted General Appropriations Act: "AB591", chapter 58. */
  gaa: { bill: string; chapter: number };
  events: (ctx: PlaceContext, b: Biennium) => BudgetEvent[];
  notes: { cycle: string[]; proposed: string[]; adopted: string[] };
}

const summaryHeader = (wp: string, y1: string, y2: string, order: "LA-first" | "GR-first") =>
  order === "LA-first"
    ? [
        `${wp} Work Program`,
        `${y1} LEGISLATIVELY APPROVED`,
        `${y2} LEGISLATIVELY APPROVED`,
        `${y1} GOVERNOR RECOMMENDS`,
        `${y2} GOVERNOR RECOMMENDS`,
      ]
    : [
        `${wp} Work Program`,
        `${y1} GOVERNOR RECOMMENDS`,
        `${y1} LEGISLATIVELY APPROVED`,
        `${y2} GOVERNOR RECOMMENDS`,
        `${y2} LEGISLATIVELY APPROVED`,
      ];

/** The General Appropriations Act's dates on its NELIS page: committee reports, passage, approval. */
interface BillDates {
  committees: { date: string; house: string; quote: string }[];
  votes: { date: string; house: string; quote: string }[];
  approved: { date: string; quote: string };
  effective: { date: string; quote: string };
}

function billEvents(ctx: PlaceContext, b: Biennium, d: BillDates): BudgetEvent[] {
  const doc = b.nelis.gaa.id;
  const bill = lcbBill(b.gaa.bill);
  const cite = (quote: string) => ({
    doc,
    page: null,
    pageLabel: `NELIS bill history of ${bill}`,
    table: "Bill History",
    row: null,
    column: null,
    quote,
  });
  return [
    ...d.committees.map((c) =>
      quotedEvent(ctx, {
        kind: "committee_report",
        date: c.date,
        label: `${c.house} reports ${bill}, the General Appropriations Act, with "Do pass"`,
        status: "held",
        receipt: cite(c.quote),
      }),
    ),
    ...d.votes.map((v) =>
      quotedEvent(ctx, {
        kind: "floor_vote",
        date: v.date,
        label: `The ${v.house} passes ${bill}, the General Appropriations Act`,
        status: "held",
        receipt: cite(v.quote),
      }),
    ),
    quotedEvent(ctx, {
      kind: "adopted",
      date: d.approved.date,
      label: `The Governor approves ${bill}, the General Appropriations Act (Statutes of Nevada, chapter ${b.gaa.chapter})`,
      status: "held",
      receipt: cite(d.approved.quote),
    }),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: d.effective.date,
      label: `Fiscal year ${b.years[0]} begins; the act's operating sections take effect`,
      status: "held",
      receipt: cite(d.effective.quote),
    }),
  ];
}

function letterEvent(ctx: PlaceContext, b: Biennium, date: string, quote: string): BudgetEvent {
  return quotedEvent(ctx, {
    kind: "proposed_released",
    date,
    label: `The Governor transmits The Executive Budget for ${b.execYears} to the Legislature`,
    status: "held",
    receipt: {
      doc: b.exec.doc.id,
      page: 2,
      pageLabel: "the Governor's transmittal letter (PDF page 2)",
      table: "Letter of transmittal",
      row: null,
      column: null,
      quote,
    },
  });
}

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    label: "2025-27",
    years: [2026, 2027],
    execYears: "2025-2027",
    session: "83rd (2025)",
    exec: {
      doc: EXEC_2025,
      functionPage: 81,
      departmentPage: 83,
      positionsPage: 84,
      statementPage: 78,
      statementColumns: [
        "Fiscal Year 2025-26 Governor Recommends",
        "Fiscal Year 2026-27 Governor Recommends",
      ],
      statementTitle:
        "Statement of Projected Unappropriated General Fund Balance - Fiscal Years 2025-2027",
    },
    lcb: {
      doc: LCB_2025,
      summaryPages: [103, 104, 105],
      summaryHeader: summaryHeader("2024-2025", "2025-2026", "2026-2027", "LA-first"),
      approved: [1, 2],
      gfPage: 55,
      gfTitle: "Legislature Approved Appropriations 2025-27 Biennium (General Fund)",
      statementPages: [19, 20],
      positionsPage: 101,
      positionsTitle:
        "Legislature Approved Position Count for FY 2025 and the 2025-27 Biennium (Full-Time Equivalency [FTE] Count)",
      positionsFirstTotal: 6,
      positionsFigures: 12,
      gaaPage: 73,
    },
    nelis: NELIS_2025,
    gaa: { bill: "AB591", chapter: 58 },
    events: (ctx, b) => [
      letterEvent(
        ctx,
        b,
        "2025-01-15",
        "January 15, 2025 Honorable Members of the Senate and the Assembly",
      ),
      ...billEvents(ctx, b, {
        committees: [
          {
            date: "2025-05-20",
            house: "The Assembly Committee on Ways and Means",
            quote: "May 20, 2025 From printer. To committee. From committee: Do pass.",
          },
          {
            date: "2025-05-22",
            house: "The Senate Committee on Finance",
            quote: "May 22, 2025 From committee: Do pass.",
          },
        ],
        votes: [
          {
            date: "2025-05-21",
            house: "Assembly",
            quote:
              "May 21, 2025 Read third time. Passed. Title approved. (Yeas: 42, Nays: None.) To Senate.",
          },
          {
            date: "2025-05-23",
            house: "Senate",
            quote:
              "Read third time. Passed. Title approved. (Yeas: 20, Nays: None, Excused: 1.) To Assembly.",
          },
        ],
        approved: {
          date: "2025-05-28",
          quote: "May 28, 2025 Approved by the Governor. Chapter 58.",
        },
        effective: {
          date: "2025-07-01",
          quote: "and 81 to 88, inclusive, effective July 1, 2025.",
        },
      }),
    ],
    notes: {
      cycle: [
        "The 36th (2025) Special Session (November 2025) changed General Fund appropriations for the biennium; the Fiscal Analysis Division's Supplemental Nevada Legislative Appropriations Report (January 2026) covers it. Those later changes amend the adopted budget and are not recorded.",
        "The Appropriations Report used is the revision of March 10, 2026 (corrections to its pages 166, 238 and 239, none of which is read here).",
      ],
      proposed: [
        "The Executive Budget's tables and its Statement of Projected Unappropriated General Fund Balance differ slightly on General Fund operating appropriations: FY 2026, $6,367,070,109 in the function and department tables against $6,367,163,168 in the Statement (a gap of $93,059 the book does not explain); FY 2027, $6,401,438,311 against $6,401,534,301 ($95,990, which the Statement's footnote attributes to an amended statement). The tables' figures are recorded, per the budgets lead's ruling.",
      ],
      adopted: [],
    },
  },
  {
    cycle: "fy2024-2025",
    label: "2023-25",
    years: [2024, 2025],
    execYears: "2023-2025",
    session: "82nd (2023)",
    exec: {
      doc: EXEC_2023,
      functionPage: 86,
      departmentPage: 87,
      positionsPage: 88,
      statementPage: 84,
      statementColumns: [
        "Fiscal Year 2023-24 Governor Recommends",
        "Fiscal Year 2024-25 Governor Recommends",
      ],
      statementTitle:
        "Statement of Projected Unappropriated General Fund Balance - Fiscal Years 2023-2025",
    },
    lcb: {
      doc: LCB_2023,
      summaryPages: [117, 118, 119],
      summaryHeader: summaryHeader("2022-2023", "2023-2024", "2024-2025", "GR-first"),
      approved: [2, 4],
      gfPage: 57,
      gfTitle: "Legislature Approved Appropriations 2023-25 Biennium (General Fund)",
      statementPages: [19, 20],
      positionsPage: 115,
      positionsTitle:
        "Legislatively Approved Position Count - 2023-25 Biennium (Full-Time Equivalency Count)",
      positionsFirstTotal: 6,
      positionsFigures: 12,
      gaaPage: 87,
    },
    nelis: NELIS_2023,
    gaa: { bill: "SB511", chapter: 209 },
    events: (ctx, b) =>
      billEvents(ctx, b, {
        committees: [
          {
            date: "2023-06-03",
            house: "The Senate Committee on Finance",
            quote:
              "Jun 03, 2023 Read first time. Referred to Committee on Finance. To printer. From printer. To committee. From committee: Do pass.",
          },
        ],
        votes: [
          {
            date: "2023-06-05",
            house: "Senate",
            quote:
              "Jun 05, 2023 Read third time. Passed. Title approved. (Yeas: 13, Nays: 8.) To Assembly.",
          },
          {
            date: "2023-06-05",
            house: "Assembly",
            quote:
              "Declared an emergency measure under the Constitution. Read third time. Passed. Title approved. (Yeas: 28, Nays: 14.) To Senate.",
          },
        ],
        approved: {
          date: "2023-06-05",
          quote:
            "Enrolled and delivered to Governor. Approved by the Governor. Chapter 209. Assembly: Journal Senate: Journal Sections 46, 47, 80, 83 to 86, inclusive, 92 and 93 effective June 5, 2023.",
        },
        effective: {
          date: "2023-07-01",
          quote: "81, 87 to 91, inclusive, effective on July 1, 2023.",
        },
      }),
    notes: {
      cycle: [
        "The Governor vetoed the first General Appropriations Act of the session, A.B. 520, on June 1, 2023; the Legislature passed S.B. 511 in its place, which the Governor approved (Statutes of Nevada, chapter 209). The Capital Improvement Program bill was enacted in the 34th (2023) Special Session, and the 35th (2023) Special Session followed in June 2023; the Appropriations Report covers the regular session and both special sessions.",
        "The Executive Budget's transmittal letter is printed as an image, so the proposal's date is not recorded.",
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2022-2023",
    label: "2021-23",
    years: [2022, 2023],
    execYears: "2021-2023",
    session: "81st (2021)",
    exec: {
      doc: EXEC_2021,
      functionPage: 77,
      departmentPage: 78,
      positionsPage: 79,
      statementPage: 75,
      statementColumns: [
        "Fiscal Year 2021-22 Governor Recommends",
        "Fiscal Year 2022-23 Governor Recommends",
      ],
      statementTitle:
        "Statement of Projected Unappropriated General Fund Balance - Fiscal Years 2021-2023",
    },
    lcb: {
      doc: LCB_2021,
      summaryPages: [87, 88, 89],
      summaryHeader: summaryHeader("2020-2021", "2021-2022", "2022-2023", "GR-first"),
      approved: [2, 4],
      gfPage: 55,
      gfTitle: "Legislature Approved Appropriations 2021-23 Biennium (General Fund)",
      statementPages: [21, 22],
      positionsPage: 86,
      positionsTitle: "Legislatively Approved Position Count (Full-Time Equivalency [FTE] Count)",
      positionsFirstTotal: 8,
      positionsFigures: 14,
      gaaPage: 65,
    },
    nelis: NELIS_2021,
    gaa: { bill: "AB494", chapter: 310 },
    events: (ctx, b) => [
      letterEvent(
        ctx,
        b,
        "2021-01-18",
        "January 18, 2021 Honorable Members of the Senate and the Assembly",
      ),
      ...billEvents(ctx, b, {
        committees: [
          {
            date: "2021-05-26",
            house: "The Assembly Committee on Ways and Means",
            quote:
              "May 26, 2021 Read first time. Referred to Committee on Ways and Means. To printer. From printer. To committee. From committee: Do pass.",
          },
          {
            date: "2021-05-29",
            house: "The Senate Committee on Finance",
            quote: "May 29, 2021 From committee: Do pass.",
          },
        ],
        votes: [
          {
            date: "2021-05-28",
            house: "Assembly",
            quote:
              "May 28, 2021 Taken from Chief Clerk's desk. Placed on General File. Read third time. Passed. Title approved. (Yeas: 33, Nays: 6, Excused: 3.) To Senate.",
          },
          {
            date: "2021-05-30",
            house: "Senate",
            quote:
              "May 30, 2021 Read third time. Passed. Title approved. (Yeas: 21, Nays: None.) To Assembly.",
          },
        ],
        approved: {
          date: "2021-06-03",
          quote: "Jun 03, 2021 Approved by the Governor. Chapter 310.",
        },
        effective: { date: "2021-07-01", quote: "of this act effective on July 1, 2021." },
      }),
    ],
    notes: {
      cycle: [
        "The posted Appropriations Report is the revision of November 2022 (corrections to its pages 5, 6, 35 to 39, 42 to 46 and 49 to 52 for one-time and operating expenditures).",
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2020-2021",
    label: "2019-21",
    years: [2020, 2021],
    execYears: "2019-2021",
    session: "80th (2019)",
    exec: {
      doc: EXEC_2019,
      functionPage: 65,
      departmentPage: 66,
      positionsPage: 67,
      statementPage: 63,
      statementColumns: [
        "Fiscal Year 2019-20 Governor Recommends",
        "Fiscal Year 2020-21 Governor Recommends",
      ],
      statementTitle:
        "Statement of Projected Unappropriated General Fund Balance - Fiscal Years 2019-2021",
    },
    lcb: {
      doc: LCB_2019,
      summaryPages: [87, 88, 89],
      summaryHeader: summaryHeader("2018-2019", "2019-2020", "2020-2021", "GR-first"),
      approved: [2, 4],
      gfPage: 50,
      gfTitle: "Legislature Approved Appropriations 2019-21 Biennium (General Fund)",
      statementPages: [16, 17],
      positionsPage: 86,
      positionsTitle: "Legislatively Approved Position Count (Full-Time Equivalency Count)",
      positionsFirstTotal: 5,
      positionsFigures: 10,
      gaaPage: 67,
    },
    nelis: NELIS_2019,
    gaa: { bill: "AB543", chapter: 544 },
    events: (ctx, b) =>
      billEvents(ctx, b, {
        committees: [
          {
            date: "2019-05-31",
            house: "The Assembly Committee on Ways and Means",
            quote: "May 31, 2019 From printer. To committee. From committee: Do pass.",
          },
          {
            date: "2019-06-02",
            house: "The Senate Committee on Finance",
            quote: "Jun 02, 2019 From committee: Do pass.",
          },
        ],
        votes: [
          {
            date: "2019-06-01",
            house: "Assembly",
            quote:
              "Jun 01, 2019 Taken from Chief Clerk's desk. Placed on General File. Read third time. Passed. Title approved. (Yeas: 41, Nays: None, Vacant: 1.) To Senate.",
          },
          {
            date: "2019-06-03",
            house: "Senate",
            quote:
              "Jun 03, 2019 Read third time. Passed. Title approved. (Yeas: 21, Nays: None.) To Assembly.",
          },
        ],
        approved: {
          date: "2019-06-12",
          quote: "Jun 12, 2019 Approved by the Governor. Jun 13, 2019 Chapter 544.",
        },
        effective: { date: "2019-07-01", quote: "of this act effective on July 1, 2019." },
      }),
    notes: {
      cycle: [
        "The 31st (2020) Special Session (July 2020) reduced fiscal 2021 General Fund operating appropriations (A.B. 3; the 2021 Appropriations Report prints the reduction as $525,715,677). That amends the adopted budget and is not recorded: the fiscal 2021 figures are as the 2019 Legislature approved them.",
        "The Executive Budget's transmittal letter is printed as an image, so the proposal's date is not recorded.",
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2018-2019",
    label: "2017-19",
    years: [2018, 2019],
    execYears: "2017-2019",
    session: "79th (2017)",
    exec: {
      doc: EXEC_2017,
      functionPage: 64,
      departmentPage: 65,
      positionsPage: 66,
      statementPage: 62,
      statementColumns: [
        "Fiscal Year 2017-18 Governor Recommends",
        "Fiscal Year 2018-19 Governor Recommends",
      ],
      statementTitle:
        "Statement of Projected Unappropriated General Fund Balance - Fiscal Years 2017-2019",
    },
    lcb: {
      doc: LCB_2017,
      summaryPages: [83, 84, 85],
      summaryHeader: summaryHeader("2016-2017", "2017-2018", "2018-2019", "GR-first"),
      approved: [2, 4],
      gfPage: 48,
      gfTitle: "Legislature Approved Appropriations - 2017-19 Biennium (General Fund)",
      statementPages: [17, 18],
      positionsPage: 82,
      positionsTitle: "Legislatively Approved Position Count (Full-Time Equivalency Count)",
      positionsFirstTotal: 4,
      positionsFigures: 9,
      positionsUnconfirmed:
        "Positions are not recorded: in the 2017 report's position count table pdfplumber spaces the first digit of three rows' totals (\"9 78.28\" for 978.28), and the pdftotext -raw re-read prints those rows' figures two lines below their labels, after a footnote letter, where the alternate reading does not look; so no reading confirms them as printed.",
      gaaPage: 62,
    },
    nelis: NELIS_2017,
    gaa: { bill: "AB518", chapter: 396 },
    events: (ctx, b) =>
      billEvents(ctx, b, {
        committees: [
          {
            date: "2017-05-31",
            house: "The Assembly Committee on Ways and Means",
            quote: "May 31, 2017 From printer. To committee. From committee: Do pass.",
          },
          {
            date: "2017-06-02",
            house: "The Senate Committee on Finance",
            quote: "Jun 02, 2017 From committee: Do pass.",
          },
        ],
        votes: [
          {
            date: "2017-06-01",
            house: "Assembly",
            quote:
              "Jun 01, 2017 Taken from Chief Clerk's desk. Placed on General File. Read third time. Passed. Title approved. (Yeas: 25, Nays: 14, Excused: 3.) To Senate.",
          },
          {
            date: "2017-06-03",
            house: "Senate",
            quote:
              "Jun 03, 2017 Read third time. Passed. Title approved. (Yeas: 12, Nays: 9.) To Assembly.",
          },
        ],
        approved: {
          date: "2017-06-05",
          quote:
            "Jun 05, 2017 Enrolled and delivered to Governor. Approved by the Governor. Chapter 396.",
        },
        effective: { date: "2017-07-01", quote: "of this act effective on July 1, 2017." },
      }),
    notes: {
      cycle: [
        "The Executive Budget's transmittal letter is printed as an image, so the proposal's date is not recorded.",
      ],
      proposed: [],
      adopted: [],
    },
  },
];

// ---- tables ----

/** Footnote letters printed before or after a label: "Elected Officials a.b.c.", "c., d. Health & Human Services". */
const MARKERS = /^(?:[a-z]\.,?\s*)+|(?:\s+(?:[a-z]\.,?\s*)+)+$/g;

const pageLabelOf = (ctx: PlaceContext, doc: DocumentSpec, page: number) =>
  doc.id.startsWith("executive-budget")
    ? overviewFolio(ctx.pageText(doc.id, page), page)
    : reportFolio(ctx.pageText(doc.id, page), page);

function requireText(ctx: PlaceContext, doc: string, page: number, words: string[]): void {
  const flat = ctx.pageText(doc, page).replace(/\s+/g, " ");
  for (const w of words)
    if (!flat.includes(w)) throw new Error(`${doc} p${page}: "${w}" is not printed on the page`);
}

const EXEC_FUNCTION_START =
  /^\s*Function\s+Appropriations\s+Authorizations\s+Total\s+Appropriations/;
const EXEC_DEPARTMENT_START =
  /^\s*Department\s+Appropriations\s+Authorizations\s+Total\s+Appropriations/;
const EXEC_POSITIONS_START = /^\s*Department\s+\(Work Program\)\s+Total\s+Change\s+Total\s+Change/;
const EXEC_TOTAL = /^Total All Functions$/;

/** The text of the department page with its two-line department names joined to their rows. */
function departmentText(ctx: PlaceContext, doc: string, page: number): PlaceContext {
  return {
    ...ctx,
    pageText: (d, p) =>
      d === doc && p === page
        ? joinWrappedLabels(ctx.pageText(d, p), EXEC_DEPARTMENT_START, EXEC_TOTAL)
        : ctx.pageText(d, p),
  };
}

function proposed(ctx: PlaceContext, b: Biennium, i: 0 | 1): BudgetSnapshot {
  const e = b.exec;
  const doc = e.doc.id;
  const year = b.years[i];
  const fy = `FY ${year}`;
  for (const page of [e.functionPage, e.departmentPage, e.positionsPage]) {
    if (editionStage(ctx.pageText(doc, page)) !== "proposed")
      throw new Error(`${doc} p${page}: not a page of The Executive Budget`);
    requireText(ctx, doc, page, [fy, "Total"]);
  }
  const fnTitle = `${b.execYears.replace("-", " - ")} Executive Budget Appropriations and Authorizations by Function`;
  const deptTitle = `${b.execYears.replace("-", " - ")} Executive Budget Appropriations and Authorizations by Department`;
  requireText(ctx, doc, e.functionPage, [fnTitle.toUpperCase(), "Non-General", "Authorizations"]);
  requireText(ctx, doc, e.departmentPage, [
    "AUTHORIZATIONS BY DEPARTMENT",
    `${b.execYears.replace("-", " - ")} Biennium`,
    "Non-General Fund",
  ]);
  const meta = (id: string, page: number, title: string): TableMeta => ({
    id,
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS_KEY.gross,
    precision: 1,
    doc,
    page,
    pageLabel: pageLabelOf(ctx, e.doc, page),
    title,
  });
  const fnLayout = { start: EXEC_FUNCTION_START, end: EXEC_TOTAL, columns: 6 };
  const deptLayout = { start: EXEC_DEPARTMENT_START, end: EXEC_TOTAL, columns: 9 };
  const deptCtx = departmentText(ctx, doc, e.departmentPage);
  const fnAll = layoutTable(ctx, {
    ...meta(`function-all-funds-${year}`, e.functionPage, fnTitle),
    layout: fnLayout,
    column: 2 + 3 * i,
    columnLabel: `${fy} Total`,
  });
  const fnOther = layoutTable(ctx, {
    ...meta(`function-other-funds-${year}`, e.functionPage, fnTitle),
    scope: "non_general_fund",
    layout: fnLayout,
    column: 1 + 3 * i,
    columnLabel: `${fy} Non-General Fund Authorizations`,
  });
  // The General Fund columns, headed "General Fund Appropriations" in the Governor's book, are
  // recorded under the table's printed title, which the approved alias (./aliases.ts) reads.
  const printed = (by: string) =>
    `${b.execYears.replace("-", " - ")} EXECUTIVE BUDGET APPROPRIATIONS AND AUTHORIZATIONS BY ${by}`;
  const fnGeneral = layoutTable(ctx, {
    ...meta(`function-general-fund-${year}`, e.functionPage, fnTitle),
    scope: "general_fund",
    basisKey: BASIS_KEY.general,
    layout: fnLayout,
    column: 3 * i,
    columnLabel: `${printed("FUNCTION")}: ${fy} General Fund Appropriations`,
  });
  const deptGeneral = layoutTable(deptCtx, {
    ...meta(`department-general-fund-${year}`, e.departmentPage, deptTitle),
    dimension: "department",
    scope: "general_fund",
    basisKey: BASIS_KEY.general,
    layout: deptLayout,
    column: 3 * i,
    columnLabel: `${printed("DEPARTMENT")}: ${fy} General Fund Appropriations`,
  });
  const deptAll = layoutTable(deptCtx, {
    ...meta(`department-all-funds-${year}`, e.departmentPage, deptTitle),
    dimension: "department",
    layout: deptLayout,
    column: 2 + 3 * i,
    columnLabel: `${fy} Total`,
  });
  const deptOther = layoutTable(deptCtx, {
    ...meta(`department-other-funds-${year}`, e.departmentPage, deptTitle),
    dimension: "department",
    scope: "non_general_fund",
    layout: deptLayout,
    column: 1 + 3 * i,
    columnLabel: `${fy} Non-General Fund Authorizations`,
  });
  const positions = layoutTable(ctx, {
    ...meta(
      `positions-${year}`,
      e.positionsPage,
      `${b.execYears.replace("-", " - ")} Executive Budget Positions by Department`,
    ),
    measure: "positions",
    dimension: "department",
    basisKey: BASIS_KEY.execPositions,
    precision: 0.01,
    layout: { start: EXEC_POSITIONS_START, end: /^Total All Departments$/, columns: 5 },
    column: 1 + 2 * i,
    columnLabel: `${fy} Total`,
  });
  // The two tables print the same totals: the function and department tables are one budget.
  if (
    fnAll.total.amount !== deptAll.total.amount ||
    fnOther.total.amount !== deptOther.total.amount ||
    fnGeneral.total.amount !== deptGeneral.total.amount
  )
    throw new Error(`${doc}: the function and department tables' totals differ for ${fy}`);
  const column = e.statementColumns[i];
  requireText(ctx, doc, e.statementPage, [
    e.statementTitle,
    "Governor",
    "Recommends",
    column.split(" Governor")[0] ?? column,
  ]);
  const revenue = statementRow(
    ctx.pageText(doc, e.statementPage),
    /^Total Unrestricted General Fund Revenue\b/,
  );
  const revenueFigure = revenue.figures[i];
  const revenueAmount = revenueFigure === undefined ? null : amountOf(revenueFigure);
  if (revenueAmount === null) throw new Error(`${doc}: no revenue figure for ${fy}`);
  const revenueTotal: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: BASIS_KEY.revenue,
    basis: BASIS.revenueProposed(e.statementTitle),
    value: {
      amount: revenueAmount,
      receipt: {
        doc,
        page: e.statementPage,
        pageLabel: pageLabelOf(ctx, e.doc, e.statementPage),
        table: e.statementTitle,
        row: revenue.label,
        column,
      },
    },
  };
  return {
    id: `fy${year}-proposed`,
    fiscalYear: year,
    stage: "proposed",
    stageLabel: `Governor's recommendation (The Executive Budget, ${b.execYears})`,
    role: "biennium_year",
    columnLabel: column,
    totals: [
      totalOf(fnAll, BASIS.gross),
      totalOf(fnGeneral, BASIS.generalProposed),
      totalOf(fnOther, BASIS.otherGross),
      totalOf(positions, BASIS.execPositions),
      revenueTotal,
    ],
    tables: [fnAll, deptAll, fnGeneral, deptGeneral, fnOther, deptOther, positions],
    notes: [
      `Read from The Executive Budget for ${b.execYears}, the Budget Overview: "Appropriations and Authorizations by Function" and "by Department" (the ${fy} General Fund Appropriations, Non-General Fund Authorizations and Total columns), "Positions by Department" (${fy} Total) and the ${e.statementTitle} (Total Unrestricted General Fund Revenue, ${column}).`,
      "The functional areas are the Executive Budget's own grouping of departments; the Fiscal Analysis Division groups some agencies differently, so the proposed and adopted figures by functional area are not compared line by line.",
      ...b.notes.proposed,
    ],
  };
}

/** One column of the Summary's rows as table lines, with the row's own label as printed. */
function summaryLines(
  meta: TableMeta,
  rows: SummaryRow[],
  col: number,
  column: string,
  aliases: Record<string, string>,
  pageLabel: (page: number) => string,
): BudgetLine[] {
  const lines: BudgetLine[] = [];
  for (const r of rows) {
    const cell = r.cells[col];
    const amount = cell === null || cell === undefined ? null : amountOf(cell);
    if (amount === null || amount === 0) continue;
    lines.push(
      lineOf(
        { ...meta, page: r.page, pageLabel: pageLabel(r.page), aliases },
        r.label,
        amount,
        column,
      ),
    );
  }
  return lines;
}

function summaryTable(
  meta: TableMeta,
  lines: BudgetLine[],
  total: SummaryRow,
  col: number,
  column: string,
  pageLabel: (page: number) => string,
): BudgetTable {
  const cell = total.cells[col];
  const amount = cell === null || cell === undefined ? null : amountOf(cell);
  if (amount === null)
    throw new Error(`${meta.id}: the total row "${total.label}" prints no figure`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount,
      receipt: {
        doc: meta.doc,
        page: total.page,
        pageLabel: pageLabel(total.page),
        table: meta.title,
        row: total.label,
        column,
      },
    },
    lines,
  };
}

function lcbPositions(ctx: PlaceContext, b: Biennium, i: 0 | 1, column: string): BudgetTable {
  const l = b.lcb;
  const doc = l.doc.id;
  const rows = readPositionRows(
    ctx.pageText(doc, l.positionsPage),
    /^\s*Government Function\s*$/,
    /^Total\b/,
  );
  const total = rows.at(-1);
  if (!total) throw new Error(`${doc}: no position count rows`);
  const pick = (r: { label: string; figures: string[] }): number => {
    const figure =
      i === 1
        ? r.figures.at(-1)
        : r.figures.length === l.positionsFigures
          ? r.figures[l.positionsFirstTotal]
          : r.figures.at(-2);
    const v = figure === undefined ? null : figureValue(figure);
    if (v === null) throw new Error(`${doc}: "${r.label}" prints no FY ${b.years[i]} total`);
    return v;
  };
  const wanted = rows.slice(0, -1).filter((r) => !r.label.includes("Subtotal"));
  for (const r of wanted)
    if (!/^(Professional|Classified)$/.test(r.label) && r.figures.length !== l.positionsFigures)
      throw new Error(
        `${doc}: "${r.label}" prints ${r.figures.length} figures, expected ${l.positionsFigures}`,
      );
  const meta: TableMeta = {
    id: `positions-${b.years[i]}`,
    measure: "positions",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS_KEY.lcbPositions,
    precision: 0.01,
    doc,
    page: l.positionsPage,
    pageLabel: pageLabelOf(ctx, l.doc, l.positionsPage),
    title: l.positionsTitle,
    aliases: {
      Professional: "Nevada System of Higher Education, Professional",
      Classified: "Nevada System of Higher Education, Classified",
    },
  };
  const lines = wanted.map((r) => lineOf(meta, r.label, pick(r), column));
  const cite: BudgetCite = {
    doc,
    page: l.positionsPage,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row: total.label,
    column,
  };
  return {
    id: meta.id,
    measure: "positions",
    scope: "all_funds",
    dimension: "category",
    basisKey: meta.basisKey,
    precision: 0.01,
    title: meta.title,
    total: { amount: pick(total), receipt: cite },
    lines,
  };
}

interface AdoptedTables {
  blocks: SummaryBlock[];
}

function readSummary(ctx: PlaceContext, b: Biennium): AdoptedTables {
  const l = b.lcb;
  const pages = l.summaryPages.map((page) => ({ page, text: ctx.pageText(l.doc.id, page) }));
  for (const p of pages) checkSummaryHeader(p.text, l.summaryHeader);
  return { blocks: readSummaryBlocks(pages) };
}

function adopted(ctx: PlaceContext, b: Biennium, i: 0 | 1, summary: AdoptedTables): BudgetSnapshot {
  const l = b.lcb;
  const doc = l.doc.id;
  if (editionStage(ctx.pageText(doc, 1)) !== "adopted")
    throw new Error(`${doc}: the cover does not name the Legislative Appropriations Report`);
  const year = b.years[i];
  const col = l.approved[i];
  const column = l.summaryHeader[col] ?? "";
  if (!column.endsWith(" LEGISLATIVELY APPROVED"))
    throw new Error(`${doc}: column ${col} is "${column}", not a LEGISLATIVELY APPROVED column`);
  const label = (page: number) => pageLabelOf(ctx, l.doc, page);
  const title = "Summary of Appropriations and Authorizations";
  const fns = summary.blocks.filter((x) => x.name !== "STATEWIDE");
  const statewide = summary.blocks.find((x) => x.name === "STATEWIDE");
  if (!statewide || fns.length < 8) throw new Error(`${doc}: the Summary's blocks are incomplete`);
  const meta = (id: string): TableMeta => ({
    id,
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS_KEY.gross,
    precision: 1,
    doc,
    page: statewide.page,
    pageLabel: label(statewide.page),
    title,
  });
  const nameOf = (prefix: string) =>
    Object.fromEntries(fns.map((f) => [tidyName(`${prefix}${f.name}`), tidyName(f.name)]));
  const gross = summaryTable(
    { ...meta(`function-all-funds-${year}`), title: `${title}: TOTAL FOR each functional area` },
    summaryLines(
      { ...meta(`function-all-funds-${year}`), title: `${title}: TOTAL FOR each functional area` },
      fns.map((f) => f.total),
      col,
      column,
      nameOf("TOTAL FOR "),
      label,
    ),
    statewide.total,
    col,
    column,
    label,
  );
  const netMeta = {
    ...meta(`function-all-funds-net-${year}`),
    basisKey: BASIS_KEY.net,
    title: `${title}: NET of inter-agency transfers, each functional area`,
  };
  const net = summaryTable(
    netMeta,
    summaryLines(
      netMeta,
      fns.map((f) => f.net),
      col,
      column,
      nameOf("NET "),
      label,
    ),
    statewide.net,
    col,
    column,
    label,
  );
  const sourceMeta = {
    ...meta(`funding-sources-${year}`),
    dimension: "fund" as const,
    title: `${title}: STATEWIDE, by funding source`,
  };
  const sources = summaryTable(
    sourceMeta,
    summaryLines(sourceMeta, statewide.sources, col, column, {}, label),
    statewide.total,
    col,
    column,
    label,
  );
  const gfRow = statewide.sources.find((r) => r.label === "GENERAL FUND");
  if (!gfRow) throw new Error(`${doc}: the STATEWIDE block prints no GENERAL FUND row`);
  // General Fund operating appropriations by functional area, from the Legislature Approved
  // Appropriations table; its total must equal the Summary's STATEWIDE GENERAL FUND (same basis).
  const gf = gfTable(ctx, b, i);
  const gfCell = gfRow.cells[col];
  const gfAmount = gfCell === null || gfCell === undefined ? null : amountOf(gfCell);
  if (gfAmount === null) throw new Error(`${doc}: the STATEWIDE GENERAL FUND row prints no figure`);
  const gfTotal: BudgetTotal = {
    measure: "spending",
    scope: "general_fund",
    basisKey: BASIS_KEY.general,
    basis: BASIS.general,
    value: {
      amount: gfAmount,
      receipt: {
        doc,
        page: gfRow.page,
        pageLabel: label(gfRow.page),
        table: `${title}: STATEWIDE`,
        row: gfRow.label,
        column,
      },
    },
  };
  const statementPage = l.statementPages[i];
  requireText(ctx, doc, statementPage, [`Fiscal Year ${year}`, "Legislature", "Approved"]);
  const statementTitle = `Statement of Unappropriated General Fund Balance, Fiscal Year ${year}`;
  const revenue = statementRow(
    ctx.pageText(doc, statementPage),
    /^Total Unrestricted General Fund Revenue\b/,
  );
  if (revenue.figures.length !== 3)
    throw new Error(
      `${doc} p${statementPage}: the revenue row prints ${revenue.figures.length} figures, expected 3`,
    );
  const revenueAmount = amountOf(revenue.figures[1] ?? "-");
  if (revenueAmount === null) throw new Error(`${doc}: no approved revenue for FY ${year}`);
  const positions = l.positionsUnconfirmed ? null : lcbPositions(ctx, b, i, `FY ${year} Total`);
  return {
    id: `fy${year}-adopted`,
    fiscalYear: year,
    stage: "adopted",
    stageLabel: `Legislature approved (${b.session} Legislature; Nevada Legislative Appropriations Report)`,
    role: "biennium_year",
    columnLabel: column,
    totals: [
      totalOf(net, BASIS.net),
      totalOf(gross, BASIS.gross),
      gfTotal,
      ...(positions ? [totalOf(positions, BASIS.lcbPositions)] : []),
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: BASIS_KEY.revenue,
        basis: BASIS.revenueAdopted(statementTitle),
        value: {
          amount: revenueAmount,
          receipt: {
            doc,
            page: statementPage,
            pageLabel: label(statementPage),
            table: statementTitle,
            row: revenue.label,
            column: `Fiscal Year ${year} Legislature Approved`,
          },
        },
      },
    ],
    tables: [net, gross, sources, gf, ...(positions ? [positions] : [])],
    notes: [
      `Read from the Fiscal Analysis Division's Nevada Legislative Appropriations Report for the ${b.session} Legislature: the Summary of Appropriations and Authorizations (the ${column} column: each functional area's TOTAL FOR and NET rows and the STATEWIDE block by funding source), Legislature Approved Appropriations (General Fund by functional area, FY ${year}), the position count (FY ${year} Total) and the Statement of Unappropriated General Fund Balance for fiscal ${year} (Total Unrestricted General Fund Revenue, Legislature Approved).`,
      ...vetoNotes(ctx, b),
      ...(l.positionsUnconfirmed ? [l.positionsUnconfirmed] : []),
      ...b.notes.adopted,
    ],
  };
}

/** The Legislature Approved Appropriations table (General Fund by functional area), one column. */
function gfTable(ctx: PlaceContext, b: Biennium, c: 0 | 1 | 2): BudgetTable {
  const l = b.lcb;
  const doc = l.doc.id;
  requireText(ctx, doc, l.gfPage, [
    "LEGISLATURE APPROVED APPROPRIATIONS",
    `${b.label} BIENNIUM`,
    `FY ${b.years[0]}`,
    `FY ${b.years[1]}`,
  ]);
  const layout = {
    start: /^\s*FY 20\d\d\s+FY 20\d\d\s+TOTAL\s+% of TOTAL\s*$/i,
    end: /^Total$/,
    columns: 4,
    skip: /^\s*Subtotal Education\b/,
  };
  // Labels carry footnote letters ("Elected Officials a.b.c.", "c., d. Health & Human Services"),
  // and the K-12 row is printed under the heading "Education:"; the names leave both out.
  const labels = parseLayoutTable(ctx.pageText(doc, l.gfPage), layout).map((r) => r.label);
  const aliases: Record<string, string> = {};
  for (const label of labels) {
    const bare = label
      .replace(MARKERS, "")
      .trim()
      .replace(/^Education: /, "");
    if (bare !== label) aliases[tidyName(label)] = tidyName(bare);
  }
  return layoutTable(ctx, {
    id: c === 2 ? "general-fund-by-function-biennium" : `general-fund-by-function-${b.years[c]}`,
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS_KEY.general,
    precision: 1,
    doc,
    page: l.gfPage,
    pageLabel: pageLabelOf(ctx, l.doc, l.gfPage),
    title: l.gfTitle,
    aliases,
    layout,
    column: c,
    columnLabel: c === 2 ? "TOTAL" : `FY ${b.years[c]}`,
  });
}

/** The notes on the Governor's vetoes for an adopted snapshot, after checking the veto lists. */
function vetoNotes(ctx: PlaceContext, b: Biennium): string[] {
  const vetoed = readVetoList(ctx.htmlText(b.nelis.vetoed.id));
  if (vetoed.count !== vetoed.bills.length)
    throw new Error(`${b.nelis.vetoed.id}: ${vetoed.count} results, ${vetoed.bills.length} read`);
  const overridden = readVetoList(ctx.htmlText(b.nelis.overridden.id));
  if (overridden.count !== 0 || overridden.bills.length !== 0)
    throw new Error(`${b.nelis.overridden.id}: a veto was overridden; its figures need checking`);
  const gaa = ctx.htmlText(b.nelis.gaa.id);
  if (!gaa.includes("Approved by the Governor.") || !gaa.includes(`Chapter ${b.gaa.chapter}.`))
    throw new Error(
      `${b.nelis.gaa.id}: ${b.gaa.bill} is not shown approved as chapter ${b.gaa.chapter}`,
    );
  if (vetoed.bills.some((v) => v.bill === b.gaa.bill))
    throw new Error(`${b.gaa.bill} is on the veto list`);
  // The report's General Fund Ongoing Appropriations page cites the act by bill and chapter, and
  // cites no vetoed bill that makes an appropriation.
  const page = ctx.pageText(b.lcb.doc.id, b.lcb.gaaPage);
  const cited = (bill: string, chapter?: number) =>
    new RegExp(`^\\s*${lcbBill(bill).replace(/\./g, "\\.")}\\s+${chapter ?? "\\d+"}\\s`, "m").test(
      page,
    );
  if (!cited(b.gaa.bill, b.gaa.chapter))
    throw new Error(
      `${b.lcb.doc.id} p${b.lcb.gaaPage}: ${lcbBill(b.gaa.bill)} chapter ${b.gaa.chapter} is not cited`,
    );
  const appropriating = vetoed.bills.filter(makesAppropriation);
  for (const v of appropriating)
    if (cited(v.bill))
      throw new Error(`${b.lcb.doc.id} p${b.lcb.gaaPage}: the vetoed ${v.bill} is cited`);
  const list = appropriating.map(
    (v) =>
      `${lcbBill(v.bill)} (vetoed ${v.vetoed}: ${v.summary.replace(/\s*\(BDR[^)]*\)\s*$/, "")})`,
  );
  return [
    `Vetoes: the Governor vetoed ${vetoed.count} bills of the ${b.session} session (NELIS, Bills Vetoed by the Governor), ${list.length === 0 ? "none of which makes an appropriation" : `including ${list.length} that make appropriations: ${list.join("; ")}`}; NELIS lists no bill of the session that became law notwithstanding a veto. The Fiscal Analysis Division's tables cite each appropriation by bill and Statutes of Nevada chapter, so its figures hold only bills that became law: these figures already leave out every sustained veto, and nothing is subtracted. The operating appropriations are those of ${lcbBill(b.gaa.bill)}, the General Appropriations Act the Governor approved (chapter ${b.gaa.chapter}), cited on the report's General Fund Ongoing Appropriations page (${reportFolio(page, b.lcb.gaaPage)}).`,
  ];
}

function adoptedBiennium(ctx: PlaceContext, b: Biennium): NonNullable<CycleDraft["biennium"]> {
  const table = gfTable(ctx, b, 2);
  return {
    label: b.label,
    snapshots: [
      {
        id: `biennium-${b.label}-adopted`,
        stage: "adopted",
        stageLabel: `Legislature approved (${b.session} Legislature; Nevada Legislative Appropriations Report)`,
        columnLabel: `LEGISLATURE APPROVED APPROPRIATIONS ${b.label} BIENNIUM: TOTAL`,
        totals: [
          totalOf(
            table,
            `${BASIS.general} Two-year figure: the biennium's TOTAL column, as the report prints it.`,
          ),
        ],
        tables: [table],
        notes: [
          `General Fund operating appropriations for the ${b.label} biennium as a whole, from the TOTAL column of the Fiscal Analysis Division's Legislature Approved Appropriations table. A two-year figure, never split into years; it is the two fiscal years' columns added, as the report prints them.`,
        ],
      },
    ],
  };
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [first, second] = b.years;
  const summary = readSummary(ctx, b);
  return {
    cycle: b.cycle,
    cycleLabel: `Fiscal years ${first} and ${second}, the ${b.label} biennium (July 1, ${first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: b.events(ctx, b).sort((x, y) => x.date.localeCompare(y.date)),
    snapshots: [
      proposed(ctx, b, 0),
      adopted(ctx, b, 0, summary),
      proposed(ctx, b, 1),
      adopted(ctx, b, 1, summary),
    ],
    biennium: adoptedBiennium(ctx, b),
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column; the two years are never added together. The biennium holds the two-year General Fund table the Appropriations Report prints.",
      "Proposed figures are the Governor's recommendation as The Executive Budget prints it; adopted figures are the Fiscal Analysis Division's report of the budget the Legislature approved. Both total the budget accounts' appropriations and authorizations from the Nevada Executive Budget System on the same basis.",
      ...b.notes.cycle,
    ],
  };
}

export const NEVADA: PlaceBudgetSpec = {
  placeId: "32",
  placeName: "Nevada",
  fiscalYearStartMonth: 7,
  // pdfplumber spaces the first digit of some figures in the position count tables ("6 84.00" for
  // 684.00, where the next column follows closely); those rows are confirmed by the exact
  // pdftotext -raw re-read of the same row instead.
  secondReadingAlternates: BIENNIA.filter((b) => !b.lcb.positionsUnconfirmed).map((b) => ({
    doc: b.lcb.doc.id,
    table: b.lcb.positionsTitle,
    method: "pdftotext-raw" as const,
    reason:
      'pdfplumber spaces the first digit of some position counts in the Fiscal Analysis Division\'s position count table ("6 84.00" for 684.00)',
  })),
  documents: [
    EXEC_2025,
    LCB_2025,
    ...Object.values(NELIS_2025),
    EXEC_2023,
    LCB_2023,
    ...Object.values(NELIS_2023),
    EXEC_2021,
    LCB_2021,
    ...Object.values(NELIS_2021),
    EXEC_2019,
    LCB_2019,
    ...Object.values(NELIS_2019),
    EXEC_2017,
    LCB_2017,
    ...Object.values(NELIS_2017),
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the budget was approved in June 2023; Census counts what was spent in fiscal 2024.",
          "The budget figure is the Summary's NET STATEWIDE: appropriations and authorizations net of interagency transfers. Spending authority is not all spent, and balances forward are authorized again in the next year.",
          "One-time, supplemental, restricted and capital improvement appropriations made in separate bills, and spending from earlier years' authority, are in Census's spending and not in the operating budget accounts' figures.",
          "The Public Employees' Benefits Program and other self-funded internal programs are budget accounts whose spending is funded by other agencies' payments; Census counts each dollar once.",
          "Unemployment compensation and the retirement systems' benefit payments are insurance trusts, outside Census general expenditure; the Employment Security Division's budget accounts are in the budget.",
          "Spending outside the budget accounts (some non-executive funds and trust funds) is in Census's figures and not in the budget.",
        ],
      },
    ],
    unavailable: null,
  },
};
