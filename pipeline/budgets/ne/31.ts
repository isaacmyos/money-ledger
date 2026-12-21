// Nebraska (state government). Fiscal year July 1 to June 30, named for the year it ends. The
// budget is biennial: in January of an odd-numbered year the Governor submits the executive
// budget, introduced as the mainline budget bill at the Governor's request (LB 261 in 2025); the
// Appropriations Committee prepares a preliminary budget and holds hearings, then reports the bill
// with its amendment (its recommendation) to the floor; the unicameral Legislature passes it on
// General File, Select File and Final Reading, and the Governor signs it, with any line-item
// vetoes, which the Legislature may override. Each fiscal year of the biennium is its own
// snapshot, from its own column; the two years are never added.
//
// Proposed: the Governor's executive budget, from the State Budget Division of the Department of
// Administrative Services (das.nebraska.gov): the "Agency Operations and Aid Totals by Fund Type"
// tables (General Funds and All Funds by agency, column "Governor's Recommendation" for each
// budget year) and the General Fund Financial Status (net receipts, the budgeted revenue
// estimate). For 2025-27 and 2023-25 these are in the Executive Budget in Brief (the full
// 2025-27 Executive Budget link answers with a one-page "available soon" notice); for 2021-23,
// 2019-21 and 2017-19 they are the book's sections posted as separate PDFs.
//
// Adopted: the Legislative Fiscal Office's (LFO) biennial budget report, "As Enacted" in the
// session (nebraskalegislature.gov): General Fund appropriations by agency and type, with its
// summary by operations, state aid and construction; appropriations by agency, all funds, one
// block per agency with its General, Cash, Federal and Revolving rows and the State Totals block
// (by fund); and LFO's General Fund revenue estimate at the end of the session, by source.
// LFO's enacted figures already leave out the Governor's line-item vetoes that were not
// overridden and include the items the Legislature overrode: the report says so ("vetoed by the
// Governor and are not included in the enacted budget", 2023) and its General Fund Financial
// Status adds the vetoes and overrides as their own lines to reach the enacted total. So nothing
// is subtracted again here; for the two veto years (2017 and 2023) the place file reads LFO's veto
// tables, checks their totals against the Financial Status, and states the amounts in the adopted
// snapshots' notes with their pages.
//
// Dates come from each mainline bill's page on nebraskalegislature.gov (introduction at the
// Governor's request, the notice of the Appropriations Committee's hearing, the hearing's
// transcript, the committee's report placing the bill on General File with its amendment, the
// votes advancing it from General File and Select File, passage on Final Reading, the Governor's
// approval, and in 2023 the override vote), the cover of the Executive Budget in Brief (2025,
// 2023) and LFO's statement that the fiscal year starts on July 1.
//
// Not recorded, and why:
// - The Appropriations Committee's preliminary budget and its recommendation to the floor are
//   steps inside the Legislature, not the executive's proposal or the enacted budget; LFO's
//   2025 report prints their totals by fund type (Table 40), named in that cycle's notes.
// - Positions: the bills appropriate money and set personal service limitations (dollars); no
//   statewide count of positions is printed in LFO's reports or the Governor's tables.
// - The Governor's capital construction recommendations: the Governor's tables cover agency
//   operations and aid; the enacted figures include capital construction (agency 99).
// - Mid-biennium adjustments (even-year sessions) and deficit appropriations amend the adopted
//   budget and are not recorded as adopted.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, type TableMeta } from "../lib/build.ts";
import { layoutTable } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amountOf,
  editionStage,
  folio,
  readBlockTable,
  readGovernorTable,
  readRevenueRow,
  readStatusRow,
  readTypedTable,
  type Block,
  type TypedRow,
  type TypedTableSpec,
} from "./readers.ts";
import { firstItems } from "../../../shared/must.ts";

const LFO = "Nebraska Legislative Fiscal Office";
const DAS = "Nebraska Department of Administrative Services, State Budget Division";
const LEGISLATURE = "Nebraska Legislature";
const TERMS =
  "Public record of the State of Nebraska; no license stated, reused as a public record with attribution";
const LEG = "https://nebraskalegislature.gov";
const DAS_DOCS = "https://das.nebraska.gov/budget/publications/docs";

type Stage = BudgetSnapshot["stage"];

const pdf = (
  id: string,
  title: string,
  publisher: string,
  url: string,
  file: string,
  coversYear: number,
): DocumentSpec => ({ id, title, publisher, url, format: "pdf", file, coversYear, terms: TERMS });

const lfoReport = (year: number, years: string, legislature: string, month: string, y1: number) =>
  pdf(
    `lfo-biennial-budget-${year}`,
    `State of Nebraska ${years} Biennial Budget, As Enacted in the ${legislature} Legislature, First Session (${month} ${year})`,
    LFO,
    `${LEG}/pdf/reports/fiscal/${year}budget.pdf`,
    `lfo-${year}-biennial-budget.pdf`,
    y1,
  );

const billPage = (
  bill: string,
  legislature: number,
  documentId: number,
  subject: string,
  y1: number,
): DocumentSpec => ({
  id: `bill-${bill.toLowerCase()}-${legislature}`,
  title: `Nebraska Legislature: ${bill} (${legislature}th Legislature), ${subject}`,
  publisher: LEGISLATURE,
  url: `${LEG}/bills/view_bill.php?DocumentID=${documentId}`,
  format: "html",
  file: `bill-${bill.toLowerCase()}-${legislature}.html`,
  coversYear: y1,
  terms: TERMS,
});

// ---- documents ----

const LFO_2025 = lfoReport(2025, "FY2025-26 and FY2026-27", "109th", "August", 2026);
const LFO_2023 = lfoReport(2023, "FY2023-24 / FY2024-25", "108th", "August", 2024);
const LFO_2021 = lfoReport(2021, "FY2021-22 / FY2022-23", "107th", "August", 2022);
const LFO_2019 = lfoReport(2019, "FY2019-20 / FY2020-21", "106th", "August", 2020);
const LFO_2017 = lfoReport(2017, "FY2017-18 / FY2018-19", "105th", "August", 2018);

const BRIEF_2025 = pdf(
  "das-executive-budget-in-brief-2025-27",
  "State of Nebraska Executive Budget in Brief, 2025-2027 Biennium (Governor Jim Pillen's budget recommendations, January 15, 2025)",
  DAS,
  `${DAS_DOCS}/2025-2027/2025/ExecutiveBudgetinBrief2025-2027Biennium.pdf`,
  "das-executive-budget-in-brief-2025-27.pdf",
  2026,
);
const BRIEF_2023 = pdf(
  "das-executive-budget-in-brief-2023-25",
  "State of Nebraska Executive Budget in Brief, 2023-2025 Biennium (Governor Jim Pillen's budget recommendations, January 25, 2023)",
  DAS,
  `${DAS_DOCS}/2023-2025/pdf/Executive-Budget-in-Brief-2023-2025-Biennium.pdf`,
  "das-executive-budget-in-brief-2023-25.pdf",
  2024,
);

const govSection = (biennium: string, id: string, section: string, path: string, y1: number) =>
  pdf(
    `das-executive-budget-${biennium}-${id}`,
    `State of Nebraska Executive Budget Recommendations, ${biennium} Biennium: ${section} (the Governor's recommendations)`,
    DAS,
    `${DAS_DOCS}/${path}`,
    `das-executive-budget-${biennium}-${id}.pdf`,
    y1,
  );

const GOV_2021_ALL = govSection(
  "2021-2023",
  "all-funds",
  "All Funds",
  "2021-2023/pdf/ExecutiveBudget/All%20Funds.pdf",
  2022,
);
const GOV_2021_GF = govSection(
  "2021-2023",
  "general-funds",
  "General Funds",
  "2021-2023/pdf/ExecutiveBudget/General%20Funds.pdf",
  2022,
);
const GOV_2021_STATUS = govSection(
  "2021-2023",
  "general-fund-status",
  "General Fund Financial Status",
  "2021-2023/pdf/ExecutiveBudget/General%20Fund%20Status.pdf",
  2022,
);
const GOV_2019_ALL = govSection(
  "2019-2021",
  "all-funds",
  "All Funds",
  "2019-2021/pdf/ExecutiveBudget/22-All%20Funds%20-%20Back%20of%20Book%201-3.pdf",
  2020,
);
const GOV_2019_GF = govSection(
  "2019-2021",
  "general-fund",
  "General Fund",
  "2019-2021/pdf/ExecutiveBudget/18-General%20Funds-%20Back%20of%20Book%201-3.pdf",
  2020,
);
const GOV_2019_STATUS = govSection(
  "2019-2021",
  "general-fund-status",
  "General Fund Financial Status",
  "2019-2021/pdf/ExecutiveBudget/General%20Fund%20Financial%20Status%202019-2021.pdf",
  2020,
);
const GOV_2017_ALL = govSection(
  "2017-2019",
  "all-funds",
  "All Funds",
  "2017-2019/pdf/ExecutiveBudget/agency-funding-all-funds.pdf",
  2018,
);
const GOV_2017_GF = govSection(
  "2017-2019",
  "general-fund",
  "General Fund",
  "2017-2019/pdf/ExecutiveBudget/agency-funding-general-fund.pdf",
  2018,
);
const GOV_2017_STATUS = govSection(
  "2017-2019",
  "general-fund-status",
  "General Fund Financial Status",
  "2017-2019/pdf/ExecutiveBudget/2017-2019-general-fund-financial-status.pdf",
  2018,
);

const APPROPRIATE = (end: number) =>
  `Appropriate funds for the expenses of Nebraska State Government for the biennium ending June 30, ${end}`;
const LB261 = billPage("LB261", 109, 59125, APPROPRIATE(2027), 2026);
const LB814 = billPage("LB814", 108, 50097, APPROPRIATE(2025), 2024);
const LB380 = billPage("LB380", 107, 43768, APPROPRIATE(2023), 2022);
const LB294 = billPage("LB294", 106, 37320, APPROPRIATE(2021), 2020);
const LB327 = billPage("LB327", 105, 31187, APPROPRIATE(2019), 2018);

// ---- agency names ----

/**
 * One name per agency number, so an agency's lines line up across the Governor's and LFO's tables
 * and across years: each prints its own short form ("Lt. Governor", "LIEUTENANT GOVERNOR",
 * "DHHS", "Health & Human Services"). The printed label stays in each line's `original`.
 */
const AGENCY_NAMES: Record<number, string> = {
  3: "Legislative Council",
  5: "Supreme Court",
  7: "Governor",
  8: "Lieutenant Governor",
  9: "Secretary of State",
  10: "Auditor of Public Accounts",
  11: "Attorney General",
  12: "State Treasurer",
  13: "Department of Education",
  14: "Public Service Commission",
  15: "Board of Parole",
  16: "Department of Revenue",
  17: "Department of Aeronautics",
  18: "Department of Agriculture",
  19: "Department of Banking and Finance",
  21: "State Fire Marshal",
  22: "Department of Insurance",
  23: "Department of Labor",
  24: "Department of Motor Vehicles",
  25: "Department of Health and Human Services",
  27: "Department of Transportation",
  28: "Department of Veterans' Affairs",
  29: "Department of Natural Resources",
  30: "Electrical Board",
  31: "Military Department",
  32: "Board of Educational Lands and Funds",
  33: "Game and Parks Commission",
  34: "Library Commission",
  35: "Liquor Control Commission",
  36: "Racing and Gaming Commission",
  37: "Workers' Compensation Court",
  39: "Brand Committee",
  40: "Motor Vehicle Industry Licensing Board",
  41: "Real Estate Commission",
  45: "Board of Barber Examiners",
  46: "Department of Correctional Services",
  47: "Educational Telecommunications Commission",
  48: "Coordinating Commission for Postsecondary Education",
  50: "State Colleges",
  51: "University of Nebraska",
  52: "State Board of Agriculture",
  53: "Real Property Appraiser Board",
  54: "State Historical Society",
  56: "Wheat Board",
  57: "Oil and Gas Conservation Commission",
  58: "Board of Engineers and Architects",
  59: "Board of Geologists",
  60: "Ethanol Board",
  61: "Dairy Industry Development Board",
  62: "Board of Examiners for Land Surveyors",
  63: "Board of Public Accountancy",
  64: "State Patrol",
  65: "Department of Administrative Services",
  66: "Abstracters Board of Examiners",
  67: "Equal Opportunity Commission",
  68: "Latino-American Commission",
  69: "Arts Council",
  70: "Foster Care Review Office",
  71: "Energy Office",
  72: "Department of Economic Development",
  73: "Board of Landscape Architects",
  74: "Power Review Board",
  75: "Investment Council",
  76: "Commission on Indian Affairs",
  77: "Commission of Industrial Relations",
  78: "Crime Commission",
  81: "Commission for the Blind and Visually Impaired",
  82: "Commission for the Deaf and Hard of Hearing",
  83: "Community Colleges",
  84: "Department of Environment and Energy",
  85: "Public Employees Retirement Board",
  86: "Dry Bean Commission",
  87: "Accountability and Disclosure Commission",
  88: "Corn Board",
  89: "Hemp Commission",
  90: "African American Affairs Commission",
  91: "Tourism Commission",
  92: "Grain Sorghum Board",
  93: "Tax Equalization and Review Commission",
  94: "Commission on Public Advocacy",
  95: "Dry Pea and Lentil Commission",
  97: "Asian American Commission",
  99: "Capital Construction",
};

/**
 * Agencies whose printed name in some years is a different body or an earlier name, kept as
 * printed rather than merged into the current name: agency 84 was printed as Environmental
 * Quality, 27 as Roads and 52 as the State Fair Board.
 */
const EARLIER_NAMES: { number: number; printed: RegExp; name: string }[] = [
  { number: 84, printed: /environmental quality/i, name: "Department of Environmental Quality" },
  { number: 27, printed: /^\d+\s+roads$/i, name: "Department of Roads" },
  { number: 52, printed: /state fair/i, name: "State Fair Board" },
];

function agencyName(number: number, printed: string): string {
  const earlier = EARLIER_NAMES.find((e) => e.number === number && e.printed.test(printed));
  if (earlier) return earlier.name;
  const name = AGENCY_NAMES[number];
  if (!name) throw new Error(`no name for agency ${number} ("${printed}")`);
  return name;
}

const FUND_NAMES: Record<string, string> = {
  Gen: "General Fund",
  Cash: "Cash Funds",
  Fed: "Federal Funds",
  Rev: "Revolving Funds",
};

/** Revenue sources printed under different labels in different years. */
const REVENUE_NAMES: Record<string, string> = {
  "Misc. Taxes /Fees": "Miscellaneous Taxes and Fees",
  "Miscellaneous receipts": "Miscellaneous Taxes and Fees",
};

/** A line whose normalized name is `name`, its printed label kept as `original`. */
function namedLine(
  meta: TableMeta,
  original: string,
  name: string,
  amount: number,
  column: string,
): BudgetLine {
  return lineOf({ ...meta, aliases: { [tidyName(original)]: name } }, original, amount, column);
}

// ---- basis ----

const BASIS_KEY = {
  governor: "ne-governor-operations-and-aid",
  enacted: "ne-lfo-enacted-appropriations",
  governorRevenue: "ne-gf-net-receipts-october-forecast",
  enactedRevenue: "ne-gf-revenue-sine-die",
};

const BASIS = {
  governorAll:
    "The Governor's recommended appropriations of all fund types (General, Cash, Federal and Revolving) for agency operations and state aid, as the executive budget's All Funds table totals them. Capital construction, recommended separately, is not included.",
  governorGeneral:
    "The Governor's recommended General Fund appropriations for agency operations and state aid, as the executive budget's General Funds table totals them. Capital construction is not included.",
  enactedAll:
    "Appropriations of all fund types (General, Cash, Federal and Revolving) as enacted in the session, without deficit appropriations: the mainline budget bills and the session's \"A\" bills, for agency operations, state aid and capital construction, as the Legislative Fiscal Office totals them (State Totals). Net of the Governor's line-item vetoes the Legislature did not override. Money one fund pays another (transfers, revolving fund charges) can be appropriated in both funds.",
  enactedGeneral:
    "General Fund appropriations as enacted in the session, without deficit appropriations: operations, state aid and capital construction, as the Legislative Fiscal Office totals them (Total General Funds). Net of the Governor's line-item vetoes the Legislature did not override.",
  governorRevenue: (table: string) =>
    `Budgeted revenue estimate (${table}): General Fund net receipts for the year as the Nebraska Economic Forecasting Advisory Board forecast them in October, the forecast the Governor's recommendation is built on, before the revenue changes and transfers the Governor proposed. An estimate, not actual collections.`,
};

// ---- the bienniums ----

interface GovernorTableSpec {
  doc: DocumentSpec;
  pages: number[];
  title: string;
  total: RegExp;
}

interface RevenueLayout {
  kind: "layout";
  page: number;
  title: string;
  end: RegExp;
  /** The budget years' columns among the row's five figures, and their headers as printed. */
  columns: [number, number];
  headers: [string, string];
  basis: string;
}

interface RevenueRows {
  kind: "rows";
  page: number;
  title: string;
  /** The rows' labels as printed, one per budget year. */
  rows: [string, string];
  /** The sources' column headers as printed, then the total's. */
  sources: string[];
  total: string;
  basis: string;
}

interface LfoTableSpec {
  pages: number[];
  title: string;
  headers: [string, string];
  spec: TypedTableSpec;
  /**
   * An agency the State Totals include but the table prints no block for (2017: the Ethanol
   * Board). The agency blocks must fall short of the State Totals by exactly `gaps`; the table by
   * agency is then left out, and the State Totals by fund and the total are kept.
   */
  missing?: { agency: string; gaps: [number, number]; note: string };
}

interface Biennium {
  cycle: string;
  /** "2025-27". */
  label: string;
  years: [number, number];
  session: number;
  governor: {
    gf: GovernorTableSpec;
    all: GovernorTableSpec;
    /** The budget years' column headers in the Governor's tables, as printed. */
    years: [string, string];
    status: { doc: DocumentSpec; page: number; years: [string, string] };
    stageLabel: string;
  };
  lfo: {
    doc: DocumentSpec;
    gf: LfoTableSpec;
    all: LfoTableSpec;
    revenue: RevenueLayout | RevenueRows;
    /** The page saying the fiscal year starts on July 1. */
    fyStart: number;
  };
  bill: DocumentSpec;
  events: (ctx: PlaceContext, b: Biennium) => BudgetEvent[];
  /** Notes on the Governor's vetoes and overrides, read from LFO's report where there were any. */
  vetoes: (ctx: PlaceContext, b: Biennium) => string[];
  notes: { cycle: string[]; proposed: string[]; adopted: string[] };
}

const FULL_GF_2025: TypedTableSpec = { count: 5, wanted: [3, 4], under: [3, 4] };
const FULL_7: TypedTableSpec = { count: 7, wanted: [1, 2], under: [1, 2] };
const GOV_COLUMNS: [number, number] = [4, 6];
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

const SOURCES_2025 = [
  "Sales and Use Tax",
  "Individual Income Tax",
  "Corporate Income Tax",
  "Misc. Taxes /Fees",
];
const SOURCES_2021 = [
  "Sales and Use Tax",
  "Individual Income Tax",
  "Corporate Income Tax",
  "Miscellaneous Taxes and Fees",
];

const BIENNIA: Biennium[] = [
  {
    cycle: "fy2026-2027",
    label: "2025-27",
    years: [2026, 2027],
    session: 2025,
    governor: {
      gf: {
        doc: BRIEF_2025,
        pages: [84, 85],
        title: "General Funds: Agency Operations and Aid",
        total: /^State Total$/,
      },
      all: {
        doc: BRIEF_2025,
        pages: [92, 93, 94],
        title: "All Funds: Agency Operations and Aid",
        total: /^State Total$/,
      },
      years: ["FY 2025-26", "FY 2026-27"],
      status: { doc: BRIEF_2025, page: 9, years: ["FY 2025-26", "FY 2026-27"] },
      stageLabel: "Governor's recommendation (Executive Budget, January 2025)",
    },
    lfo: {
      doc: LFO_2025,
      gf: {
        pages: [49, 50, 51],
        title: "Table 23 Total General Fund Appropriations by Agency and Type",
        headers: ["Enacted FY2025-26", "Enacted FY2026-27"],
        spec: FULL_GF_2025,
      },
      all: {
        pages: range(88, 101),
        title: "Table 43 Appropriations by Agency – Enacted Budget",
        headers: ["Approp FY2025-26", "Approp FY2026-27"],
        spec: FULL_7,
      },
      revenue: {
        kind: "rows",
        page: 18,
        title: "Table 7 Actual and Projected General Fund Revenues",
        rows: ["FY 2025-26 NEFAB+bills", "FY 2026-27 NEFAB+bills"],
        sources: SOURCES_2025,
        total: "Total Net Receipts",
        basis:
          "Budgeted revenue estimate (Table 7 Actual and Projected General Fund Revenues): General Fund net receipts by tax for the year as the Legislative Fiscal Office's report prints them for the enacted budget (\"NEFAB+bills\"): the Nebraska Economic Forecasting Advisory Board's April 2025 forecast plus the 2025 session's revenue bills, General Fund transfers in and credited investment earnings (the Financial Status's \"Net Receipts (Includes 2025 Legislation)\"). An estimate, not actual collections.",
      },
      fyStart: 115,
    },
    bill: LB261,
    events: (ctx, b) => [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2025-01-15",
        label: "Governor Jim Pillen's executive budget for 2025-2027",
        status: "held",
        receipt: pdfQuote(ctx, BRIEF_2025, 1, "Cover", "Jim Pillen Governor January 15, 2025"),
      }),
      ...billEvents(ctx, b, {
        introduced: ["2025-01-15", "Jan 15, 2025 Date of introduction"],
        notice: ["2025-02-04", "Feb 04, 2025 Notice of hearing for February 18, 2025"],
        hearing: ["2025-02-18", "Appropriations Committee February 18, 2025 View Transcript"],
        report: ["2025-04-29", "Apr 29, 2025 Placed on General File with AM832", "AM832"],
        general: ["2025-05-06", "May 06, 2025 Advanced to Enrollment and Review Initial"],
        select: ["2025-05-12", "May 12, 2025 Advanced to Enrollment and Review for Engrossment"],
        final: ["2025-05-15", "May 15, 2025 Passed on Final Reading with Emergency Clause 37-11-1"],
        approved: ["2025-05-21", "Approved by Governor on May 21, 2025", false],
      }),
    ],
    vetoes: () => [
      'The bill page records the Governor\'s approval of LB 261 on May 21, 2025 without a line-item veto ("Approved by Governor on May 21, 2025"; the vetoed budget bills of 2017 and 2023 read "Approved by Governor with line-item veto"), and LFO\'s report mentions vetoes only in its description of the budget process, so no veto is reflected in these figures.',
    ],
    notes: {
      cycle: [
        "LFO's Table 40 (Enacted Budget – All Funds, PDF page 84) prints the legislative steps of the budget by fund type: the Appropriations Committee's preliminary budget ($19,565,740,770 all funds in FY2025-26), its recommendation to the floor ($19,682,132,494), floor amendments, the mainline bills and the session's \"A\" bills, to the total per the 2025 session. The committee's preliminary budget and recommendation are steps inside the Legislature and are not recorded as snapshots.",
      ],
      proposed: [
        'The Department of Administrative Services\' link to the full 2025-2027 Executive Budget answers with a one-page "available soon" notice; the figures are read from the Executive Budget in Brief, which prints the same summary tables.',
      ],
      adopted: [],
    },
  },
  {
    cycle: "fy2024-2025",
    label: "2023-25",
    years: [2024, 2025],
    session: 2023,
    governor: {
      gf: {
        doc: BRIEF_2023,
        pages: [76, 77],
        title: "General Funds: Agency Operations and Aid",
        total: /^State Total$/,
      },
      all: {
        doc: BRIEF_2023,
        pages: [83, 84, 85],
        title: "All Funds: Agency Operations and Aid",
        total: /^State Total$/,
      },
      years: ["FY 2023‐24", "FY 2024‐25"],
      status: { doc: BRIEF_2023, page: 9, years: ["FY 2023-24", "FY 2024-25"] },
      stageLabel: "Governor's recommendation (Executive Budget, January 2023)",
    },
    lfo: {
      doc: LFO_2023,
      gf: {
        pages: [73, 74, 75],
        title: "Table 25 FY24/FY25 Biennial Budget as Enacted in the 2023 Legislative Session",
        headers: ["Enacted FY2023-24", "Enacted FY2024-25"],
        spec: FULL_7,
      },
      all: {
        pages: range(98, 111),
        title: "Table 34 Biennial Budget as Enacted in the 2023 Legislative Session",
        headers: ["Biennial Budget FY2023-24", "Biennial Budget FY2024-25"],
        spec: FULL_7,
      },
      revenue: {
        kind: "layout",
        page: 23,
        title: "Table 5 General Fund Revenue Forecasts",
        end: /^Total General Fund Revenues$/,
        columns: [1, 2],
        headers: ["NEFAB FY2023-24", "NEFAB FY2024-25"],
        basis:
          "Budgeted revenue estimate (Table 5 General Fund Revenue Forecasts): General Fund revenue by tax for the year as the Legislative Fiscal Office's report prints it for the enacted budget: the Nebraska Economic Forecasting Advisory Board's April 2023 forecast including revenue from the 2023 session's enacted legislation. An estimate, not actual collections.",
      },
      fyStart: 132,
    },
    bill: LB814,
    events: (ctx, b) => [
      quotedEvent(ctx, {
        kind: "proposed_released",
        date: "2023-01-25",
        label: "Governor Jim Pillen's executive budget for 2023-2025",
        status: "held",
        receipt: pdfQuote(ctx, BRIEF_2023, 1, "Cover", "Jim Pillen Governor January 25, 2023"),
      }),
      ...billEvents(ctx, b, {
        introduced: ["2023-01-25", "Jan 25, 2023 Date of introduction"],
        notice: ["2023-02-03", "Feb 03, 2023 Notice of hearing for February 13, 2023"],
        hearing: ["2023-02-13", "Appropriations Committee February 13, 2023 View Transcript"],
        report: ["2023-05-02", "May 02, 2023 Placed on General File with AM915", "AM915"],
        general: ["2023-05-03", "May 03, 2023 Advanced to Enrollment and Review Initial"],
        select: ["2023-05-10", "May 10, 2023 Advanced to Enrollment and Review for Engrossment"],
        final: ["2023-05-18", "May 18, 2023 Passed on Final Reading with Emergency Clause 42-3-4"],
        approved: ["2023-05-24", "Approved by Governor with line-item veto on May 24, 2023", true],
      }),
      quotedEvent(ctx, {
        kind: "adopted",
        date: "2023-05-31",
        label:
          "The Legislature overrides the Governor's line-item vetoes of the Auditor of Public Accounts' appropriations (Appropriations Committee motion MO1149); its other override motions fail",
        status: "held",
        receipt: htmlQuote(b.bill, "Bill history", "May 31, 2023 Appropriations MO1149 prevailed"),
      }),
    ],
    vetoes: (ctx) => vetoes2023(ctx),
    notes: { cycle: [], proposed: [], adopted: [] },
  },
  {
    cycle: "fy2022-2023",
    label: "2021-23",
    years: [2022, 2023],
    session: 2021,
    governor: {
      gf: { doc: GOV_2021_GF, pages: [1, 2], title: "General Funds", total: /^State Total$/ },
      all: { doc: GOV_2021_ALL, pages: [1, 2, 3], title: "All Funds", total: /^State Total$/ },
      years: ["FY2021-22", "FY2022-23"],
      status: { doc: GOV_2021_STATUS, page: 1, years: ["FY 2021-22", "FY 2022-23"] },
      stageLabel: "Governor's recommendation (Executive Budget, January 2021)",
    },
    lfo: {
      doc: LFO_2021,
      gf: {
        pages: [80, 81, 82],
        title:
          "General Fund Appropriation By Agency: FY22 / FY23 Biennial Budget as Enacted in the 2021 Legislative Session",
        headers: ["Biennial Budget FY2021-22", "Biennial Budget FY2022-23"],
        spec: FULL_7,
      },
      all: {
        pages: range(101, 112),
        title:
          "Appropriations by Agency - All Funds: FY22 / FY23 Biennial Budget as Enacted in the 2021 Legislative Session",
        headers: ["Biennial Budget FY2021-22", "Biennial Budget FY2022-23"],
        spec: FULL_7,
      },
      revenue: {
        kind: "rows",
        page: 37,
        title: "Table 8 Actual and Projected General Fund Revenues",
        rows: ["FY 2021-22 NEFAB", "FY 2022-23 NEFAB"],
        sources: SOURCES_2021,
        total: "Total Net Receipts",
        basis:
          "Budgeted revenue estimate (Table 8 Actual and Projected General Fund Revenues): General Fund net receipts by tax for the year as the Legislative Fiscal Office's report prints them for the enacted budget (\"NEFAB\"): the Nebraska Economic Forecasting Advisory Board's April 2021 forecast adjusted for the 2021 session's revenue legislation and credit amounts, the Financial Status's net receipts at the end of the session. An estimate, not actual collections.",
      },
      fyStart: 132,
    },
    bill: LB380,
    events: (ctx, b) =>
      billEvents(ctx, b, {
        introduced: ["2021-01-14", "Jan 14, 2021 Date of introduction"],
        notice: ["2021-01-29", "Jan 29, 2021 Notice of hearing for February 05, 2021"],
        hearing: ["2021-02-05", "Appropriations Committee February 05, 2021 View Transcript"],
        report: ["2021-04-01", "Apr 01, 2021 Placed on General File with AM393", "AM393"],
        general: ["2021-04-08", "Apr 08, 2021 Advanced to Enrollment and Review Initial"],
        select: ["2021-04-13", "Apr 13, 2021 Advanced to Enrollment and Review for Engrossment"],
        final: ["2021-04-20", "Apr 20, 2021 Passed on Final Reading with Emergency Clause 47-0-2"],
        approved: ["2021-04-26", "Approved by Governor on April 26, 2021", false],
      }),
    vetoes: (ctx, b) => [
      `LFO's report states "${noVetoes(ctx, b.lfo.doc, 18, 2021)}" (PDF page 18), so no veto is reflected in these figures.`,
    ],
    notes: {
      cycle: [
        "LFO's Table 5 (General Fund Revenue Forecasts) in this report prints totals that do not equal its own rows; the revenue estimate is read from Table 8, whose rows add up.",
      ],
      proposed: [],
      adopted: [],
    },
  },
  {
    cycle: "fy2020-2021",
    label: "2019-21",
    years: [2020, 2021],
    session: 2019,
    governor: {
      gf: {
        doc: GOV_2019_GF,
        pages: [1, 2, 3],
        title: "General Fund",
        total: /^General Fund Total$/,
      },
      all: { doc: GOV_2019_ALL, pages: [1, 2, 3], title: "All Funds", total: /^All Funds Total$/ },
      years: ["FY2019-20", "FY2020-21"],
      status: { doc: GOV_2019_STATUS, page: 1, years: ["FY2019-20", "FY2020-21"] },
      stageLabel: "Governor's recommendation (Executive Budget, January 2019)",
    },
    lfo: {
      doc: LFO_2019,
      gf: {
        pages: [80, 81, 82],
        title:
          "General Fund Appropriations By Agency: FY20 / FY21 Biennial Budget as Enacted in the 2019 Legislative Session",
        headers: ["Enacted FY2019-20", "Enacted FY2020-21"],
        spec: FULL_7,
      },
      all: {
        pages: range(100, 111),
        title:
          "Appropriations by Agency - All Funds: FY20 / FY21 Biennial Budget as Enacted in the 2019 Legislative Session",
        headers: ["Enacted FY2019-20", "Enacted FY2020-21"],
        spec: FULL_7,
      },
      revenue: {
        kind: "layout",
        page: 33,
        title: "Table 5 General Fund Revenue Forecasts",
        end: /^Total Forecast$/,
        columns: [1, 2],
        headers: ["NEFAB FY2019-20", "NEFAB FY2020-21"],
        basis:
          "Budgeted revenue estimate (Table 5 General Fund Revenue Forecasts): General Fund revenue by tax for the year as the Legislative Fiscal Office's report prints it for the enacted budget: the Nebraska Economic Forecasting Advisory Board's April 2019 forecast adjusted for the 2019 session's revenue legislation (the Financial Status's net receipts at the end of the session). An estimate, not actual collections.",
      },
      fyStart: 139,
    },
    bill: LB294,
    events: (ctx, b) =>
      billEvents(ctx, b, {
        introduced: ["2019-01-15", "Jan 15, 2019 Date of introduction"],
        notice: ["2019-02-14", "Feb 14, 2019 Notice of hearing for February 26, 2019"],
        hearing: ["2019-02-26", "Appropriations Committee February 26, 2019 View Transcript"],
        report: ["2019-05-02", "May 02, 2019 Placed on General File with AM1329", "AM1329"],
        general: ["2019-05-08", "May 08, 2019 Advanced to Enrollment and Review Initial"],
        select: ["2019-05-15", "May 15, 2019 Advanced to Enrollment and Review for Engrossment"],
        final: ["2019-05-21", "May 21, 2019 Passed on Final Reading with Emergency Clause 35-12-2"],
        approved: ["2019-05-27", "Approved by Governor on May 27, 2019", false],
      }),
    vetoes: (ctx, b) => [
      `LFO's report states "${noVetoes(ctx, b.lfo.doc, 20, 2019)}" (PDF page 20), so no veto is reflected in these figures.`,
    ],
    notes: { cycle: [], proposed: [], adopted: [] },
  },
  {
    cycle: "fy2018-2019",
    label: "2017-19",
    years: [2018, 2019],
    session: 2017,
    governor: {
      gf: { doc: GOV_2017_GF, pages: [1, 2], title: "General Fund", total: /^State Total$/ },
      all: { doc: GOV_2017_ALL, pages: [1, 2], title: "All Funds", total: /^State Total$/ },
      years: ["FY2017‐18", "FY2018‐19"],
      status: { doc: GOV_2017_STATUS, page: 2, years: ["FY2017-18", "FY2018-19"] },
      stageLabel: "Governor's recommendation (Executive Budget, January 2017)",
    },
    lfo: {
      doc: LFO_2017,
      gf: {
        pages: [85, 86, 87],
        title:
          "General Fund Appropriations By Agency: FY18 / FY19 Biennial Budget as Enacted in the 2017 Legislative Session",
        headers: ["Enacted FY2017-18", "Enacted FY2018-19"],
        spec: FULL_7,
      },
      all: {
        pages: range(105, 114),
        title:
          "Appropriations By Agency - All Funds: FY18 / FY19 Biennial Budget as Enacted in the 2017 Legislative Session",
        headers: ["Biennial Budget FY2017-18", "Biennial Budget FY2018-19"],
        spec: FULL_7,
        missing: {
          agency: "agency 60, the Ethanol Board",
          gaps: [718_376, 735_507],
          note: "Spending by agency, all funds, is left out of this snapshot: LFO's 2017 table of appropriations by agency, all funds (PDF pages 105-114), prints no block for agency 60, the Ethanol Board, while its State Totals include it, so its agency blocks add up to $718,376 (FY2017-18) and $735,507 (FY2018-19) less than the State Totals. (The 2019 report prints the Ethanol Board's FY2018-19 appropriation as $735,507, cash funds.) The State Totals by fund type and the all-funds total are recorded.",
        },
      },
      revenue: {
        kind: "layout",
        page: 35,
        title: "Table 6 - General Fund Revenue Forecasts",
        end: /^Total Receipts$/,
        columns: [1, 2],
        headers: ["NEFAB FY2017-18", "NEFAB FY2018-19"],
        basis:
          'Budgeted revenue estimate (Table 6 - General Fund Revenue Forecasts): General Fund receipts by tax for the year as the Legislative Fiscal Office\'s report prints them for the enacted budget: "the April 2017 forecasts from the Nebraska Economic Forecast Advisory Board (NEFAB) plus revenue legislation enacted in the 2017 legislative session" (the report, PDF page 35). An estimate, not actual collections.',
      },
      fyStart: 140,
    },
    bill: LB327,
    events: (ctx, b) =>
      billEvents(ctx, b, {
        introduced: ["2017-01-12", "Jan 12, 2017 Date of introduction"],
        notice: ["2017-02-10", "Feb 10, 2017 Notice of hearing for February 21, 2017"],
        hearing: ["2017-02-21", "Appropriations Committee February 21, 2017 View Transcript"],
        report: ["2017-04-21", "Apr 21, 2017 Placed on General File with AM590", "AM590"],
        general: ["2017-04-26", "Apr 26, 2017 Advanced to Enrollment and Review Initial"],
        select: ["2017-05-03", "May 03, 2017 Advanced to Enrollment and Review for Engrossment"],
        final: ["2017-05-09", "May 09, 2017 Passed on Final Reading with Emergency Clause 36-12-1"],
        approved: ["2017-05-15", "Approved by Governor with line-item veto on May 15, 2017", true],
      }),
    vetoes: (ctx) => vetoes2017(ctx),
    notes: { cycle: [], proposed: [], adopted: [] },
  },
];

// ---- events ----

function pdfQuote(
  ctx: PlaceContext,
  doc: DocumentSpec,
  page: number,
  table: string,
  quote: string,
): BudgetCite & { quote: string } {
  return {
    doc: doc.id,
    page,
    pageLabel: folio(ctx.pageText(doc.id, page), page),
    table,
    row: null,
    column: null,
    quote,
  };
}

function htmlQuote(
  doc: DocumentSpec,
  table: string,
  quote: string,
): BudgetCite & { quote: string } {
  return {
    doc: doc.id,
    page: null,
    pageLabel: "bill page, History",
    table,
    row: null,
    column: null,
    quote,
  };
}

type Step = [date: string, quote: string];

function billEvents(
  ctx: PlaceContext,
  b: Biennium,
  s: {
    introduced: Step;
    notice: Step;
    hearing: Step;
    report: [date: string, quote: string, amendment: string];
    general: Step;
    select: Step;
    final: Step;
    approved: [date: string, quote: string, lineItem: boolean];
  },
): BudgetEvent[] {
  const bill = b.bill.title.split(": ")[1]?.split(" (")[0] ?? "";
  const name = bill.replace(/^LB/, "LB ");
  const ev = (e: Omit<BudgetEvent, "receipt" | "status">, quote: string, table = "Bill history") =>
    quotedEvent(ctx, { ...e, status: "held", receipt: htmlQuote(b.bill, table, quote) });
  const [y1, y2] = b.years;
  return [
    ev(
      {
        kind: "proposed_filed",
        date: s.introduced[0],
        label: `The Governor's budget is introduced as the mainline budget bill, ${name}, at the Governor's request`,
      },
      s.introduced[1],
    ),
    ev(
      {
        kind: "notice_published",
        date: s.notice[0],
        label: `Notice of the Appropriations Committee's public hearing on ${name}`,
      },
      s.notice[1],
    ),
    ev(
      {
        kind: "hearing",
        date: s.hearing[0],
        label: `The Appropriations Committee's public hearing on ${name} (the bill page links its transcript)`,
      },
      s.hearing[1],
      "Related Transcripts",
    ),
    ev(
      {
        kind: "committee_report",
        date: s.report[0],
        label: `The Appropriations Committee reports ${name} to the floor with its amendment (${s.report[2]}), its budget recommendation; placed on General File`,
      },
      s.report[1],
    ),
    ev(
      {
        kind: "floor_vote",
        date: s.general[0],
        label: `The Legislature advances ${name} from General File`,
      },
      s.general[1],
    ),
    ev(
      {
        kind: "floor_vote",
        date: s.select[0],
        label: `The Legislature advances ${name} from Select File`,
      },
      s.select[1],
    ),
    ev(
      {
        kind: "adopted",
        date: s.final[0],
        label: `The Legislature passes ${name} on Final Reading`,
      },
      s.final[1],
    ),
    ev(
      {
        kind: "adopted",
        date: s.approved[0],
        label: s.approved[2]
          ? `The Governor approves ${name} with line-item vetoes`
          : `The Governor approves ${name}`,
      },
      s.approved[1],
    ),
    quotedEvent(ctx, {
      kind: "fiscal_year_start",
      date: `${y1 - 1}-07-01`,
      label: `The ${b.label} biennium begins: fiscal year ${y1} runs July 1, ${y1 - 1} to June 30, ${y1}, and fiscal year ${y2} follows`,
      status: "held",
      receipt: pdfQuote(
        ctx,
        b.lfo.doc,
        b.lfo.fyStart,
        "Budget Process and Chronology",
        "Since the fiscal year starts on July 1",
      ),
    }),
  ];
}

// ---- vetoes ----

const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;

/** "There were no Governor budget vetoes in 2021.", checked on the page. */
function noVetoes(ctx: PlaceContext, doc: DocumentSpec, page: number, year: number): string {
  const sentence = `There were no Governor budget vetoes in ${year}.`;
  if (!ctx.pageText(doc.id, page).replace(/\s+/g, " ").includes(sentence))
    throw new Error(`${doc.id} p${page}: no "${sentence}"`);
  return sentence;
}

/** The figures of the one line of a page that opens with `label` (after its row number). */
function lineFigures(text: string, label: RegExp): number[] {
  const row = readStatusRow(text, label);
  return row.figures.map(amountOf);
}

/**
 * 2023: LFO's Table 32 (Vetoes and Overrides Totals by Fund Type) and its General Fund Financial
 * Status at the end of the session. The vetoes' and overrides' General Fund totals must equal the
 * Financial Status's "Governor Vetoes" and "Veto Overrides" lines, which it adds to reach the
 * enacted General Fund total; then the amounts are stated in the notes.
 */
function vetoes2023(ctx: PlaceContext): string[] {
  const doc = LFO_2023.id;
  const status = ctx.pageText(doc, 10);
  const statusVetoes = lineFigures(status, /^\s*22\s+Governor Vetoes\s/);
  const statusOverrides = lineFigures(status, /^\s*23\s+Veto Overrides\s/);
  const table = ctx.pageText(doc, 96);
  // FY24 and FY25 General, Cash and Federal.
  const vetoes = lineFigures(table, /^\s*Total Vetoes\s/);
  const overrides = lineFigures(table, /^\s*Total Overrides\s/);
  if (vetoes.length !== 6 || overrides.length !== 6)
    throw new Error(`${doc} p96: the veto totals do not print six figures`);
  for (const i of [0, 1]) {
    if (vetoes[i] !== statusVetoes[i + 1] || overrides[i] !== statusOverrides[i + 1])
      throw new Error(
        `${doc}: Table 32's General Fund vetoes and overrides differ from the Financial Status (page 10)`,
      );
  }
  const year = (i: 0 | 1) => {
    const gv = -(vetoes[i] ?? 0);
    const go = overrides[i] ?? 0;
    const all = -((vetoes[i] ?? 0) + (vetoes[i + 2] ?? 0) + (vetoes[i + 4] ?? 0));
    const allOver = (overrides[i] ?? 0) + (overrides[i + 2] ?? 0) + (overrides[i + 4] ?? 0);
    return { gv, go, all, allOver };
  };
  const a = year(0);
  const b = year(1);
  return [
    `Reflects the Governor's line-item vetoes of the 2023 budget bills that the Legislature did not override. LFO's Table 32 (Vetoes and Overrides Totals by Fund Type, PDF pages 95-96) lists General Fund vetoes of ${fmt(a.gv)} in FY2023-24 and ${fmt(b.gv)} in FY2024-25, of which the Legislature overrode ${fmt(a.go)} and ${fmt(b.go)} (the Auditor of Public Accounts' items); across the General, Cash and Federal funds, vetoes of ${fmt(a.all)} and ${fmt(b.all)}, overrides of ${fmt(a.allOver)} and ${fmt(b.allOver)}.`,
    'LFO\'s enacted tables already exclude the sustained vetoes and include the overridden items: its General Fund Financial Status at the end of the 2023 session (PDF page 10) adds the "Governor Vetoes" and "Veto Overrides" lines, equal to Table 32\'s General Fund totals, to reach the enacted General Fund appropriations, and the report says vetoed items "are not included in the enacted budget" (PDF page 67). Nothing is subtracted again here.',
    "Vetoes of transfers into cash funds in LB 818 (PDF page 96) change fund transfers, not appropriations, and are not in these figures.",
  ];
}

/**
 * 2017: LFO's table of General Fund vetoes and overrides (PDF pages 91-92), all sustained. Its
 * "Totals-Mainline" row is stated in the notes.
 */
function vetoes2017(ctx: PlaceContext): string[] {
  const doc = LFO_2017.id;
  const first = ctx.pageText(doc, 91).replace(/\s+/g, " ");
  if (!first.includes("all vetoes were sustained"))
    throw new Error(`${doc} p91: no "all vetoes were sustained"`);
  const totals = lineFigures(ctx.pageText(doc, 92), /^\s*Totals-Mainline\s/);
  if (totals.length !== 2)
    throw new Error(`${doc} p92: Totals-Mainline prints ${totals.length} figures`);
  const [y1, y2] = firstItems(
    totals.map((n) => -n),
    2,
  );
  return [
    `Reflects the Governor's line-item vetoes of LB 327, all sustained ("all vetoes were sustained", LFO's report, PDF page 91): General Fund vetoes of ${fmt(y1)} in FY2017-18 and ${fmt(y2)} in FY2018-19 (the table's "Totals-Mainline", PDF page 92), with vetoes of cash fund appropriations the report describes by agency (for example the Nebraska Health Care Cash Fund, PDF page 97).`,
    "LFO's enacted tables already exclude the vetoed amounts: its General Fund Financial Status at the end of the 2017 session (PDF page 15) gives the enacted General Fund appropriations equal to the General Fund table's total, and its chronology counts the mainline vetoes in reaching the enacted budget (PDF page 23). Nothing is subtracted again here.",
  ];
}

// ---- tables ----

function cite(
  ctx: PlaceContext,
  doc: string,
  page: number,
  table: string,
  row: string,
  column: string,
): BudgetCite {
  return { doc, page, pageLabel: folio(ctx.pageText(doc, page), page), table, row, column };
}

function meta(
  ctx: PlaceContext,
  doc: string,
  page: number,
  m: Omit<TableMeta, "doc" | "page" | "pageLabel">,
): TableMeta {
  return { ...m, doc, page, pageLabel: folio(ctx.pageText(doc, page), page) };
}

const pagesOf = (ctx: PlaceContext, doc: string, pages: number[]) =>
  pages.map((page) => ({ page, text: ctx.pageText(doc, page) }));

/** The Governor's General Funds or All Funds table, budget year `i`. */
function governorTable(
  ctx: PlaceContext,
  b: Biennium,
  which: "gf" | "all",
  i: 0 | 1,
  column: string,
): BudgetTable {
  const t = b.governor[which];
  const doc = t.doc.id;
  const { rows, total } = readGovernorTable(pagesOf(ctx, doc, t.pages), t.total);
  const index = GOV_COLUMNS[i];
  const base = {
    id: which === "gf" ? "spending-general-fund-by-agency" : "spending-all-funds-by-agency",
    measure: "spending" as const,
    scope: which === "gf" ? ("general_fund" as const) : ("all_funds" as const),
    dimension: "department" as const,
    basisKey: BASIS_KEY.governor,
    precision: 1,
    title: t.title,
  };
  const lines: BudgetLine[] = [];
  for (const r of rows) {
    const figure = r.figures[index];
    const amount = figure === null || figure === undefined ? 0 : amountOf(figure);
    if (amount === 0) continue;
    const m = meta(ctx, doc, r.page, base);
    lines.push(namedLine(m, r.label, agencyName(Number(r.number), r.label), amount, column));
  }
  return {
    ...base,
    total: {
      amount: amountOf(total.figures[index] ?? "-"),
      receipt: cite(ctx, doc, total.page, t.title, total.label, column),
    },
    lines,
  };
}

/** The column a table prints for budget year `i`, checked on its first page. */
function checkedHeader(ctx: PlaceContext, doc: string, page: number, words: string[]): void {
  const text = ctx.pageText(doc, page).replace(/\s+/g, " ");
  for (const w of words)
    if (!text.includes(w)) throw new Error(`${doc} p${page}: "${w}" is not printed on the page`);
}

function gfTables(
  ctx: PlaceContext,
  b: Biennium,
  i: 0 | 1,
  column: string,
): { agencies: BudgetTable; categories: BudgetTable } {
  const doc = b.lfo.doc.id;
  const t = b.lfo.gf;
  const rows = readTypedTable(pagesOf(ctx, doc, t.pages), t.spec);
  const value = (r: TypedRow) => {
    const v = r.values[i];
    return v === null || v === undefined ? 0 : amountOf(v);
  };
  let lastAgency = -1;
  for (const [k, r] of rows.entries()) if (r.type !== "Summary") lastAgency = k;
  const totals = rows.filter((r, k) => k > lastAgency && r.label === "TOTAL GENERAL FUNDS");
  const agencyTotal = totals[0];
  const categoryTotal = totals.at(-1);
  if (!agencyTotal || !categoryTotal) throw new Error(`${doc}: no TOTAL GENERAL FUNDS row`);
  const base = {
    measure: "spending" as const,
    scope: "general_fund" as const,
    basisKey: BASIS_KEY.enacted,
    precision: 1,
    title: t.title,
  };
  const agencyLines: BudgetLine[] = [];
  for (const r of rows) {
    if (r.type !== "Total") continue;
    const amount = value(r);
    if (amount === 0) continue;
    const number = r.number === null ? 99 : Number(r.number);
    if (r.number === null && r.label !== "Construction-Total")
      throw new Error(`${doc}: unexpected total row "${r.label}"`);
    const m = meta(ctx, doc, r.page, { ...base, id: "x", dimension: "department" });
    agencyLines.push(namedLine(m, r.label, agencyName(number, r.label), amount, column));
  }
  const categoryLines: BudgetLine[] = [];
  const categoryNames: Record<string, string> = {
    OPERATIONS: "Agency Operations",
    "STATE AID": "State Aid",
    CONSTRUCTION: "Capital Construction",
  };
  for (const r of rows) {
    const name = categoryNames[r.label];
    if (r.type !== "Summary" || !name) continue;
    const amount = value(r);
    if (amount === 0) continue;
    const m = meta(ctx, doc, r.page, { ...base, id: "x", dimension: "category" });
    categoryLines.push(namedLine(m, r.label, name, amount, column));
  }
  const totalOf = (r: TypedRow): BudgetValue => ({
    amount: value(r),
    receipt: cite(ctx, doc, r.page, t.title, r.label, column),
  });
  return {
    agencies: {
      ...base,
      id: "spending-general-fund-by-agency",
      dimension: "department",
      total: totalOf(agencyTotal),
      lines: agencyLines,
    },
    categories: {
      ...base,
      id: "spending-general-fund-by-category",
      dimension: "category",
      total: totalOf(categoryTotal),
      lines: categoryLines,
    },
  };
}

function allFundsTables(
  ctx: PlaceContext,
  b: Biennium,
  i: 0 | 1,
  column: string,
): { agencies: BudgetTable | null; funds: BudgetTable } {
  const doc = b.lfo.doc.id;
  const t = b.lfo.all;
  const blocks = readBlockTable(pagesOf(ctx, doc, t.pages), t.spec);
  const state = blocks.filter((k) => k.number === null);
  const totals = state[0];
  if (state.length !== 1 || !totals || !/^STATE TOTALS$/.test(totals.label))
    throw new Error(
      `${doc}: expected one STATE TOTALS block, found ${state.map((s) => s.label).join(", ")}`,
    );
  const value = (k: Block, row: "Gen" | "Cash" | "Fed" | "Rev" | "Total") => {
    const v = k.rows[row]?.values[i];
    return v === null || v === undefined ? 0 : amountOf(v);
  };
  const base = {
    measure: "spending" as const,
    scope: "all_funds" as const,
    basisKey: BASIS_KEY.enacted,
    precision: 1,
    title: t.title,
  };
  const agencyLines: BudgetLine[] = [];
  for (const k of blocks) {
    if (k.number === null) continue;
    const amount = value(k, "Total");
    if (amount === 0) continue;
    const page = k.rows.Total?.page ?? k.page;
    const m = meta(ctx, doc, page, { ...base, id: "x", dimension: "department" });
    agencyLines.push(namedLine(m, k.label, agencyName(Number(k.number), k.label), amount, column));
  }
  const fundLines: BudgetLine[] = [];
  for (const f of ["Gen", "Cash", "Fed", "Rev"] as const) {
    const row = totals.rows[f];
    if (!row) continue;
    const amount = value(totals, f);
    if (amount === 0) continue;
    const m = meta(ctx, doc, row.page, { ...base, id: "x", dimension: "fund" });
    fundLines.push(namedLine(m, f, FUND_NAMES[f] ?? f, amount, column));
  }
  const totalPage = totals.rows.Total?.page ?? totals.page;
  const total: BudgetValue = {
    amount: value(totals, "Total"),
    receipt: cite(ctx, doc, totalPage, t.title, "STATE TOTALS Total", column),
  };
  const agencies: BudgetTable = {
    ...base,
    id: "spending-all-funds-by-agency",
    dimension: "department",
    total,
    lines: agencyLines,
  };
  if (t.missing) {
    const gap = total.amount - agencyLines.reduce((a, l) => a + l.amount, 0);
    if (gap !== t.missing.gaps[i])
      throw new Error(
        `${doc}: the agency blocks fall short of the State Totals by ${gap}, expected ${t.missing.gaps[i]} (${t.missing.agency})`,
      );
  }
  return {
    agencies: t.missing ? null : agencies,
    funds: {
      ...base,
      id: "spending-all-funds-by-fund",
      dimension: "fund",
      total,
      lines: fundLines,
    },
  };
}

function revenueTable(ctx: PlaceContext, b: Biennium, i: 0 | 1): BudgetTable {
  const doc = b.lfo.doc.id;
  const r = b.lfo.revenue;
  const title = `Budgeted revenue estimate (${r.title})`;
  const base = {
    aliases: REVENUE_NAMES,
    id: "revenue-general-fund-by-source",
    measure: "revenue" as const,
    scope: "general_fund" as const,
    dimension: "source" as const,
    basisKey: BASIS_KEY.enactedRevenue,
    precision: 1,
    title,
    doc,
    page: r.page,
    pageLabel: folio(ctx.pageText(doc, r.page), r.page),
  };
  if (r.kind === "layout") {
    const header = r.headers[i];
    checkedHeader(ctx, doc, r.page, [r.title, ...header.split(" ")]);
    return layoutTable(ctx, {
      ...base,
      layout: {
        start: /^\s*Actual\/Forecast\s*$/,
        end: r.end,
        columns: 5,
        skip: /^[\s_]+$/,
      },
      column: r.columns[i],
      columnLabel: header,
    });
  }
  const row = r.rows[i];
  // The table starts on the page before in 2021 (the header repeats); its column headers are
  // printed over two or three lines ("Miscellaneou" / "s and" in 2021), so the start of the first
  // word of each is checked.
  checkedHeader(ctx, doc, r.page, [
    "Fiscal Year",
    ...[...r.sources, r.total].map((s) => (s.split(" ")[0] ?? "").replace(/\.$/, "").slice(0, 8)),
  ]);
  const figures = readRevenueRow(ctx.pageText(doc, r.page), row, r.sources.length + 1);
  const lines: BudgetLine[] = [];
  for (const [k, source] of r.sources.entries()) {
    const amount = amountOf(figures[k] ?? "");
    if (amount === 0) continue;
    const l = lineOf(base, source, amount, source);
    // The row is the fiscal year; the column is the source.
    lines.push({ ...l, receipt: { ...l.receipt, row, column: source } });
  }
  return {
    id: base.id,
    measure: base.measure,
    scope: base.scope,
    dimension: base.dimension,
    basisKey: base.basisKey,
    precision: base.precision,
    title,
    total: {
      amount: amountOf(figures[r.sources.length] ?? ""),
      receipt: cite(ctx, doc, r.page, title, row, r.total),
    },
    lines,
  };
}

// ---- snapshots ----

function proposed(ctx: PlaceContext, b: Biennium, i: 0 | 1): BudgetSnapshot {
  const g = b.governor;
  for (const d of [g.gf.doc, g.all.doc, g.status.doc]) {
    const stage = editionStage(ctx.pageText(d.id, 1));
    if (stage !== "proposed") throw new Error(`${d.id}: the edition is ${stage}, not proposed`);
  }
  const year = b.years[i];
  const yearLabel = g.years[i];
  const column = `${yearLabel} Governor's Recommendation`;
  checkedHeader(ctx, g.gf.doc.id, g.gf.pages[0] ?? 1, [yearLabel, "Governor's", "Recommendation"]);
  checkedHeader(ctx, g.all.doc.id, g.all.pages[0] ?? 1, [
    yearLabel,
    "Governor's",
    "Recommendation",
  ]);
  const all = governorTable(ctx, b, "all", i, column);
  const gf = governorTable(ctx, b, "gf", i, column);

  const statusText = ctx.pageText(g.status.doc.id, g.status.page);
  const statusYear = g.status.years[i];
  checkedHeader(ctx, g.status.doc.id, g.status.page, ["General Fund Financial Status", statusYear]);
  const net = readStatusRow(statusText, /^\s*8\s+Net Receipts/);
  if (net.figures.length !== 5)
    throw new Error(`${g.status.doc.id}: Net Receipts prints ${net.figures.length} figures`);
  const revenue: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: BASIS_KEY.governorRevenue,
    basis: BASIS.governorRevenue("General Fund Financial Status, Net Receipts"),
    value: {
      amount: amountOf(net.figures[i + 1] ?? ""),
      receipt: cite(
        ctx,
        g.status.doc.id,
        g.status.page,
        "General Fund Financial Status",
        net.label,
        statusYear,
      ),
    },
  };
  return {
    id: `fy${year}-proposed`,
    fiscalYear: year,
    stage: "proposed",
    stageLabel: g.stageLabel,
    role: "biennium_year",
    columnLabel: column,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: BASIS_KEY.governor,
        basis: BASIS.governorAll,
        value: all.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY.governor,
        basis: BASIS.governorGeneral,
        value: gf.total,
      },
      revenue,
    ],
    tables: [all, gf],
    notes: [
      `Read from the Governor's executive budget for ${b.label}: the "Agency Operations and Aid Totals by Fund Type" tables (All Funds and General Funds by agency), the "${yearLabel} Governor's Recommendation" column, and the General Fund Financial Status's net receipts (the budgeted revenue estimate).`,
      "The Governor's tables cover agency operations and state aid; the capital construction recommendations are listed separately in the executive budget and are not in these figures, while the enacted figures include capital construction.",
      "Not recorded: positions (no statewide count is printed) and revenue by source (the Financial Status prints net receipts as one line).",
      ...b.notes.proposed,
    ],
  };
}

function adopted(ctx: PlaceContext, b: Biennium, i: 0 | 1): BudgetSnapshot {
  const doc = b.lfo.doc.id;
  const stage: Stage = editionStage(ctx.pageText(doc, 1));
  if (stage !== "adopted") throw new Error(`${doc}: the edition is ${stage}, not adopted`);
  const year = b.years[i];
  const gfHeader = b.lfo.gf.headers[i];
  const allHeader = b.lfo.all.headers[i];
  // The table's title (its subtitle where the place file joins a heading and subtitle) and the
  // column header's words are printed on the table's first page.
  const words = (title: string, header: string) => [
    (title.split(": ").at(-1) ?? title).trim(),
    ...header.split(" "),
  ];
  checkedHeader(ctx, doc, b.lfo.gf.pages[0] ?? 1, words(b.lfo.gf.title, gfHeader));
  checkedHeader(ctx, doc, b.lfo.all.pages[0] ?? 1, words(b.lfo.all.title, allHeader));
  // A column is named with its table's title, which names the edition ("as Enacted"), and its header.
  const gfColumn = `${b.lfo.gf.title}: ${gfHeader}`;
  const allColumn = `${b.lfo.all.title}: ${allHeader}`;
  const gf = gfTables(ctx, b, i, gfColumn);
  const all = allFundsTables(ctx, b, i, allColumn);
  const revenue = revenueTable(ctx, b, i);
  return {
    id: `fy${year}-adopted`,
    fiscalYear: year,
    stage: "adopted",
    stageLabel: `Enacted budget (${b.session} session, as reported by the Legislative Fiscal Office)`,
    role: "biennium_year",
    columnLabel: gfColumn,
    totals: [
      {
        measure: "spending",
        scope: "all_funds",
        basisKey: BASIS_KEY.enacted,
        basis: BASIS.enactedAll,
        value: all.funds.total,
      },
      {
        measure: "spending",
        scope: "general_fund",
        basisKey: BASIS_KEY.enacted,
        basis: BASIS.enactedGeneral,
        value: gf.agencies.total,
      },
      {
        measure: "revenue",
        scope: "general_fund",
        basisKey: BASIS_KEY.enactedRevenue,
        basis: b.lfo.revenue.basis,
        value: revenue.total,
      },
    ],
    tables: [
      ...(all.agencies ? [all.agencies] : []),
      all.funds,
      gf.agencies,
      gf.categories,
      revenue,
    ],
    notes: [
      `Read from the Legislative Fiscal Office's report on the ${b.label} biennial budget as enacted in the ${b.session} session: appropriations by agency, all funds (with the State Totals by fund type), General Fund appropriations by agency and by operations, state aid and construction, and General Fund revenue by source (the budgeted revenue estimate). Each fiscal year is read from its own column.`,
      ...b.vetoes(ctx, b),
      ...(b.lfo.all.missing ? [b.lfo.all.missing.note] : []),
      "Appropriations enacted in later sessions (mid-biennium adjustments, deficit appropriations) are not included.",
      "Not recorded: positions (the bills set personal service limitations in dollars, and LFO prints no statewide count of positions).",
      ...b.notes.adopted,
    ],
  };
}

function cycle(ctx: PlaceContext, b: Biennium): CycleDraft {
  const [first, second] = b.years;
  return {
    cycle: b.cycle,
    cycleLabel: `Fiscal years ${first} and ${second}, the ${b.label} biennium (July 1, ${first - 1} to June 30, ${second})`,
    cadence: "biennial",
    events: b.events(ctx, b).sort((x, y) => x.date.localeCompare(y.date)),
    snapshots: [proposed(ctx, b, 0), adopted(ctx, b, 0), proposed(ctx, b, 1), adopted(ctx, b, 1)],
    notes: [
      "Each fiscal year of the biennium is its own snapshot, read from its own column; the two years are never added together.",
      "Proposed figures are the Governor's recommendations for agency operations and aid; adopted figures are the Legislative Fiscal Office's enacted appropriations, which include capital construction. The two are on different bases and are not compared.",
      ...b.notes.cycle,
    ],
  };
}

export const NEBRASKA: PlaceBudgetSpec = {
  placeId: "31",
  placeName: "Nebraska",
  fiscalYearStartMonth: 7,
  documents: [
    LFO_2025,
    BRIEF_2025,
    LB261,
    LFO_2023,
    BRIEF_2023,
    LB814,
    LFO_2021,
    GOV_2021_ALL,
    GOV_2021_GF,
    GOV_2021_STATUS,
    LB380,
    LFO_2019,
    GOV_2019_ALL,
    GOV_2019_GF,
    GOV_2019_STATUS,
    LB294,
    LFO_2017,
    GOV_2017_ALL,
    GOV_2017_GF,
    GOV_2017_STATUS,
    LB327,
  ],
  cycles: (ctx) => BIENNIA.map((b) => cycle(ctx, b)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024-2025",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the appropriations were enacted in 2023; Census counts what was spent in fiscal 2024.",
          "The appropriations are spending authority, not all of which is spent; Census counts what was actually spent.",
          "The University of Nebraska and the State Colleges: the budget appropriates their General Fund support and the cash, federal and revolving funds the Legislature appropriates to them; Census counts all of their spending as state government spending.",
          "Revolving funds (internal service charges, such as the Department of Administrative Services' services to other agencies) are appropriated both in the agency that pays and in the fund that provides the service; Census counts each dollar once.",
          "Deficit appropriations made in the 2024 session, and spending of appropriations carried over from earlier years, are in Census's spending and not in the 2023 session's budget.",
          "Spending outside the appropriation process (some trust and non-appropriated funds) is in Census's figures; retirement systems and the unemployment trust fund are insurance trusts, outside Census general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
