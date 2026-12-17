// City of Phoenix, Arizona (0455000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends: FY 2026-27 is fiscal 2027. Each spring the Budget and Research Department takes
// the budget through three published versions:
//
// 1. the City Manager's Trial Budget (February or March), a City Council policy report that
//    proposes a balanced General Fund budget for community budget hearings. It prints the General
//    Fund's revenue estimate by category as a table (its Attachment C summary, "GF Revenue Category
//    (millions)") but no expenditure tables: its spending is described in words and as additions.
//    Read as a proposed snapshot labeled "Trial Budget", with the revenue table only, and written
//    once the budgets lead approves it (RECORD_TRIAL_BUDGET below); its date is an event already;
// 2. the City Manager's Proposed Budget (late April or May), a City Council report with Schedules
//    1 to 11 for all funds ("PROPOSED BUDGET"). Recorded as a proposed snapshot;
// 3. the budget the City Council adopts: it approves the proposed budget at its "Council Budget
//    Decision" in May, adopts the tentative budget ordinances in late May or June and the final
//    budget ordinances in June. The Summary Budget book, published after adoption, prints the
//    adopted budget in the same numbered schedules, in the budget year's "Budget" column, and tells
//    the dates of every step ("Public Hearings and Budget Adoption"). Recorded as the adopted
//    snapshot.
//
// The stage comes from the edition of each document, never from a column heading: the Summary
// Budget book's "<year> Budget" columns name no stage, so its title (the book, as adopted) does;
// the Proposed Budget report's schedules are headed "PROPOSED"; the Trial Budget's revenue column is
// headed "<year> Estimate", which the general stage words read as "not a budget", so it is named
// with its document and table and matched by a Phoenix alias (./aliases.ts), as the lead's ruling on
// budgeted revenue estimates allows. That alias awaits the budgets lead's approval
// (docs/budgets-requests.md, "Phoenix (0455000)").
//
// What is read (pages differ by year; see YEARS):
// - Schedule 1, Resources and Expenditures by Fund (thousands): total expenditures of every
//   operating fund (operating, pay-as-you-go capital and debt service), the operating funds' total
//   (the City's "total budget"), and the General Funds (General Fund, Library, Parks, Cable
//   Television) with their subtotal;
// - Schedule 2, Revenues by Major Source (thousands): the General Funds' revenue by source and all
//   operating funds' revenue (General Fund sources, then each special revenue and enterprise fund),
//   recorded as "Budgeted revenue estimate (...)" under the lead's ruling;
// - Schedule 3, Operating Expenditures by Department (thousands, grants included): all funds;
// - Schedule 4, Operating Expenditures by Department by Source of Funds: the General Funds column;
// - Schedule 8, Positions by Department (FTE): the budget year's column;
// - Schedule 9 of the adopted books (FY 2024 on), Operating and Capital Resources and Expenditures
//   by Fund Category: all budgeted funds, capital funds included, by category.
//
// Not read, and why (each snapshot's notes repeat what applies to it):
// - Pages printed as pictures with no text layer, which this pipeline does not read (no OCR):
//   Schedules 3, 4 and 8 of the FY 2023 to FY 2025 Summary Budget books (and Schedule 8 of FY 2026,
//   Schedule 4 of FY 2026), and every schedule of the FY 2023-24 Proposed Budget report except the
//   actuals of Schedule 1; and the FY 2023-24 Trial Budget's revenue table.
// - The FY 2021-22 Summary Budget book: its schedules use a font whose text layer is enciphered
//   ("6&+('8/(" for "SCHEDULE"), so no figure can be read; its narrative pages give the dates.
// - Schedule 2 (Continued) of the FY 2022-23 Summary Budget book: several of its budget-year
//   figures print glyphs with no text equivalent ("391,28" for a six-digit figure), so only the
//   General Funds page is read that year.
// - Schedule 4 of the FY 2026-27 Summary Budget book: pdftotext places one digit of the Office of
//   Arts and Culture's General Funds figure in the wrong cell ("39,04"; pdfplumber reads 9,043), so
//   the table cannot be read from the layout text and is left out (the Proposed Budget's is read).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { LayoutTableSpec } from "../lib/layout.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { folioLabel, rowFigures, scheduleTable, trialRevenueTable } from "./books.ts";

const PUBLISHER = "City of Phoenix, Budget and Research Department";
const TERMS =
  "Public record published by the City of Phoenix, Arizona on phoenix.gov; no license stated, reused as a public record with attribution";
const SITE = "https://www.phoenix.gov/content/dam/phoenix/budgetsite";

type Stage = BudgetSnapshot["stage"];

/** Rename that needs judgment: the FY 2022-23 books misspell one fund. */
const ALIASES: Readonly<Record<string, string>> = {
  "Transporation 2050": "Transportation 2050",
};

// ---- the documents ----

interface Schedules {
  /** Schedule 1 for the budget year. */
  s1?: number;
  /** Schedule 2: the General Funds page, the continued page, the figures per row (5 or 7). */
  s2?: {
    pages: [number, number];
    columns: 5 | 7;
    allFunds: boolean;
    /** The schedule's title as printed, when it is not "Revenues by Major Source". */
    printed?: string;
  };
  s3?: [number, number];
  s4?: [number, number];
  s8?: [number, number];
  /** Schedule 9 for the budget year (adopted books, FY 2024 on). */
  s9?: number;
}

interface Year {
  fiscalYear: number;
  /** The fiscal year as the City writes it ("2026-27"). */
  years: string;
  /** The year before, as written ("2025-26"). */
  prior: string;
  summary: { url: string; schedules: Schedules | null; notes: string[] };
  proposed: { url: string; schedules: Schedules | null; notes: string[] };
  trial: { url: string; page: number | null; notes: string[] };
  events: EventSpec[];
}

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  page: number;
  quote: string;
}

const NOT_TEXT = "printed as pictures with no text layer (no OCR in this pipeline)";

const YEARS: Year[] = [
  {
    fiscalYear: 2027,
    years: "2026-27",
    prior: "2025-26",
    summary: {
      url: `${SITE}/budget-books/2026-27-Summary-Budget.pdf`,
      schedules: {
        s1: 197,
        s2: {
          pages: [198, 199],
          columns: 5,
          allFunds: true,
          printed: "Proposed Revenues by Major Source",
        },
        s3: [200, 201],
        s8: [209, 210],
        s9: 213,
      },
      notes: [
        "Schedule 4 (General Funds by department) is not recorded: pdftotext places one digit of the Office of Arts and Culture's General Funds figure in the wrong cell, so the row cannot be read from the layout text.",
        'Schedule 2 of this book is headed "Proposed Revenues by Major Source"; it is the adopted book\'s schedule, and its "2026-27 Budget" column equals the adopted Schedule 1 revenue.',
      ],
    },
    proposed: {
      url: `${SITE}/documents/2026-27-City-Manager-Proposed-Budget.pdf`,
      schedules: {
        s1: 78,
        s2: { pages: [79, 80], columns: 5, allFunds: true },
        s3: [81, 82],
        s4: [83, 84],
        s8: [90, 91],
      },
      notes: [],
    },
    trial: { url: `${SITE}/documents/2026-27-Trial-Budget.pdf`, page: 20, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2026-03-24",
        label: "The City Manager's 2026-27 Trial Budget is presented to the City Council",
        page: 78,
        quote:
          "On March 24, 2026, staff presented the 2026-27 City Manager’s Trial Budget for City Council and community discussion",
      },
      {
        kind: "hearing",
        date: "2026-03-30",
        label:
          "Community budget hearings on the Trial Budget (12 hearings, March 30 to April 16, 2026)",
        page: 78,
        quote:
          "Resident input was solicited at 12 community budget hearings held between March 30 and April 16, 2026",
      },
      {
        kind: "proposed_released",
        date: "2026-05-05",
        label: "The City Manager's 2026-27 Proposed Budget is presented to the City Council",
        page: 78,
        quote:
          "On May 5, 2026, staff presented a balanced 2026-27 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2026-05-19",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 79,
        quote:
          "The 2026-27 Proposed Budget was presented to the City Council for action on May 19, 2026. The City Council approved the proposed 2026-27 budget as presented.",
      },
      {
        kind: "floor_vote",
        date: "2026-06-03",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 79,
        quote:
          "A public hearing and adoption of the tentative budget ordinances were completed on June 3, 2026",
      },
      {
        kind: "adopted",
        date: "2026-06-17",
        label: "Public hearing and adoption of the final budget ordinances",
        page: 80,
        quote:
          "A public hearing and adoption of the final budget ordinances was completed on June 17, 2026",
      },
    ],
  },
  {
    fiscalYear: 2026,
    years: "2025-26",
    prior: "2024-25",
    summary: {
      url: `${SITE}/budget-books/2025-26-Summary-Budget-Book.pdf`,
      schedules: {
        s1: 193,
        s2: { pages: [194, 195], columns: 7, allFunds: true },
        s3: [196, 197],
        s9: 209,
      },
      notes: [
        `Schedules 4 (General Funds by department) and 8 (positions) are ${NOT_TEXT}, so they are not recorded.`,
      ],
    },
    proposed: {
      url: `${SITE}/documents/2025-26-City-Manager-Proposed-Budget.pdf`,
      schedules: {
        s1: 75,
        s2: { pages: [76, 77], columns: 5, allFunds: true },
        s3: [78, 79],
        s4: [80, 81],
        s8: [87, 88],
      },
      notes: [],
    },
    trial: { url: `${SITE}/documents/2025-26_Trial_Budget.pdf`, page: 40, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2025-03-18",
        label: "The City Manager's 2025-26 Trial Budget is presented to the City Council",
        page: 76,
        quote:
          "On March 18, 2025, staff presented the 2025-26 City Manager’s Trial Budget for City Council and community discussion",
      },
      {
        kind: "hearing",
        date: "2025-04-01",
        label: "Community budget hearings on the Trial Budget (12 hearings, April 1 to 16, 2025)",
        page: 76,
        quote:
          "Resident input was also solicited at 12 community budget hearings held between April 1 and April 16, 2025",
      },
      {
        kind: "proposed_released",
        date: "2025-05-06",
        label: "The City Manager's 2025-26 Proposed Budget is presented to the City Council",
        page: 76,
        quote:
          "On May 6, 2025, staff presented a balanced 2025-26 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2025-05-21",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 76,
        quote:
          "The 2025-26 Proposed Budget was presented to the City Council for action on May 21, 2025. The City Council approved the proposed 2025-26 budget as presented.",
      },
      {
        kind: "floor_vote",
        date: "2025-06-04",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 77,
        quote:
          "A public hearing and adoption of the tentative budget ordinances were completed on June 4, 2025",
      },
      {
        kind: "adopted",
        date: "2025-06-18",
        label: "Public hearing and adoption of the final budget ordinances",
        page: 77,
        quote:
          "A public hearing and adoption of the final budget ordinances was completed on June 18, 2025",
      },
    ],
  },
  {
    fiscalYear: 2025,
    years: "2024-25",
    prior: "2023-24",
    summary: {
      url: `${SITE}/budget-books/2024-25_summary_budget_book.pdf`,
      schedules: {
        s1: 188,
        s2: { pages: [189, 190], columns: 7, allFunds: true },
        s9: 204,
      },
      notes: [
        `Schedules 3 and 4 (departments) are ${NOT_TEXT}, and so is the second page of Schedule 8 (positions), which prints its total; none of them is recorded.`,
      ],
    },
    proposed: {
      url: `${SITE}/budget-books/2024-25_city_manager_proposed_budget.pdf`,
      schedules: {
        s1: 20,
        s2: { pages: [21, 22], columns: 5, allFunds: true },
        s3: [23, 24],
        s4: [25, 26],
        s8: [32, 33],
      },
      notes: [],
    },
    trial: { url: `${SITE}/budget-books/2024-25_trial_budget.pdf`, page: 58, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2024-03-19",
        label: "The City Manager's 2024-25 Trial Budget is presented to the City Council",
        page: 72,
        quote:
          "On March 19, 2024, staff presented a 2024-25 City Manager’s Trial Budget for City Council and community discussion",
      },
      {
        kind: "hearing",
        date: "2024-04-02",
        label: "Community budget hearings on the Trial Budget (11 hearings, April 2 to 16, 2024)",
        page: 72,
        quote:
          "Resident input was solicited at 11 community budget hearings held between April 2 and April 16, 2024",
      },
      {
        kind: "proposed_released",
        date: "2024-05-07",
        label: "The City Manager's 2024-25 Proposed Budget is presented to the City Council",
        page: 72,
        quote:
          "On May 7, 2024, staff presented a balanced 2024-25 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2024-05-21",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 72,
        quote:
          "The 2024-25 City Council Budget Decision was presented to the City Council for action on May 21, 2024. The City Council approved the proposed 2024-25 budget as presented.",
      },
      {
        kind: "floor_vote",
        date: "2024-05-29",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 73,
        quote:
          "A public hearing and adoption of the tentative budget ordinances were completed on May 29, 2024",
      },
      {
        kind: "adopted",
        date: "2024-06-12",
        label: "Public hearing and adoption of the final budget ordinances",
        page: 73,
        quote:
          "A public hearing and adoption of the final budget ordinances was completed on June 12, 2024",
      },
    ],
  },
  {
    fiscalYear: 2024,
    years: "2023-24",
    prior: "2022-23",
    summary: {
      url: `${SITE}/budget-books/2023-24_summary_budget_book.pdf`,
      schedules: {
        s1: 192,
        s2: { pages: [193, 194], columns: 7, allFunds: true },
        s9: 208,
      },
      notes: [
        `Schedules 3, 4 and 8 (departments and positions) are ${NOT_TEXT}, so they are not recorded.`,
      ],
    },
    proposed: {
      url: `${SITE}/budget-books/2023-24_city_manager_proposed_budget.pdf`,
      schedules: null,
      notes: [],
    },
    trial: { url: `${SITE}/budget-books/2023-24_trial_budget.pdf`, page: null, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2023-03-21",
        label: "The City Manager's 2023-24 Trial Budget is presented to the City Council",
        page: 74,
        quote: "On March 21, 2023, staff presented a FY 2023-24 City Manager’s Trial Budget.",
      },
      {
        kind: "hearing",
        date: "2023-04-03",
        label: "Community budget hearings on the Trial Budget (12 hearings, April 3 to 15, 2023)",
        page: 75,
        quote:
          "Resident input was solicited at 12 community budget hearings held between April 3 and April 15, 2023",
      },
      {
        kind: "proposed_released",
        date: "2023-05-02",
        label: "The City Manager's 2023-24 Proposed Budget is presented to the City Council",
        page: 75,
        quote:
          "On May 2, 2023, staff presented a balanced FY 2023-24 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2023-05-16",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 76,
        quote:
          "The City Council approved the proposed 2023-24 budget as presented. The May 16 Council action",
      },
      {
        kind: "floor_vote",
        date: "2023-05-31",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 76,
        quote:
          "A public hearing and adoption of the tentative budget ordinances was completed on May 31, 2023",
      },
      {
        kind: "adopted",
        date: "2023-06-14",
        label: "Public hearing and adoption of the final budget ordinances",
        page: 77,
        quote:
          "A public hearing and adoption of the final budget ordinances was completed on June 14, 2023",
      },
    ],
  },
  {
    fiscalYear: 2023,
    years: "2022-23",
    prior: "2021-22",
    summary: {
      url: `${SITE}/budget-books/2022-23_Summary_Budget_Book.pdf`,
      schedules: {
        s1: 192,
        s2: { pages: [193, 194], columns: 7, allFunds: false },
      },
      notes: [
        `Schedules 3, 4 and 8 (departments and positions) are ${NOT_TEXT}, so they are not recorded.`,
        "Only the General Funds page of Schedule 2 is recorded: on its continued page several budget-year figures print glyphs with no text equivalent, so all operating funds' revenue by source cannot be read.",
      ],
    },
    proposed: {
      url: `${SITE}/budget-books/2022-23_City_Manager_Proposed_Budget.pdf`,
      schedules: {
        s1: 43,
        s2: { pages: [44, 45], columns: 5, allFunds: true },
        s3: [46, 47],
        s4: [48, 49],
        s8: [55, 56],
      },
      notes: [],
    },
    trial: { url: `${SITE}/budget-books/2022-23_Trial_Budget.pdf`, page: 92, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2022-03-29",
        label: "The City Manager's 2022-23 Trial Budget is presented to the City Council",
        page: 77,
        quote: "On March 29, 2022, staff presented the 2022-23 Trial Budget.",
      },
      {
        kind: "hearing",
        date: "2022-04-02",
        label:
          "Community budget hearings on the Trial Budget (11 virtual hearings, April 2 to 15, 2022)",
        page: 77,
        quote:
          "Resident input was solicited at 11 virtual community budget hearings held between April 2 and April 15, 2022",
      },
      {
        kind: "proposed_released",
        date: "2022-05-03",
        label: "The City Manager's 2022-23 Proposed Budget is presented to the City Council",
        page: 77,
        quote:
          "On May 3, 2022, staff presented a balanced FY 2022-23 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2022-05-17",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 79,
        quote:
          "On May 17, 2022, the City Council approved the proposed 2022-23 budget as presented.",
      },
      {
        kind: "floor_vote",
        date: "2022-06-01",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 79,
        quote:
          "A public hearing and adoption of the tentative budget ordinances was completed on June 1, 2022",
      },
      {
        kind: "adopted",
        date: "2022-06-15",
        label: "Public hearing and adoption of the final budget ordinances",
        page: 79,
        quote:
          "A public hearing and adoption of the final budget ordinances was completed on June 15, 2022",
      },
    ],
  },
  {
    fiscalYear: 2022,
    years: "2021-22",
    prior: "2020-21",
    summary: {
      url: `${SITE}/budget-books/2021-22_Summary_Budget_Book.pdf`,
      schedules: null,
      notes: [],
    },
    proposed: {
      url: `${SITE}/budget-books/2021-22_City_Manager_Proposed_Budget.pdf`,
      schedules: {
        s1: 52,
        s2: { pages: [53, 54], columns: 5, allFunds: true },
        s3: [55, 56],
        s4: [57, 58],
        s8: [64, 65],
      },
      notes: [],
    },
    trial: { url: `${SITE}/budget-books/2021-22_trial_budget.pdf`, page: 51, notes: [] },
    events: [
      {
        kind: "proposed_released",
        date: "2021-03-16",
        label: "The City Manager's 2021-22 Trial Budget is presented to the City Council",
        page: 76,
        quote: "On March 16, 2021, staff presented the 2021-22 Trial Budget.",
      },
      {
        kind: "hearing",
        date: "2021-04-02",
        label:
          "Community budget hearings on the Trial Budget (14 virtual hearings, April 2 to 20, 2021)",
        page: 77,
        quote:
          "Resident input was solicited at 14 virtual community budget hearings held between April 2, 2021 and April 20, 2021",
      },
      {
        kind: "proposed_released",
        date: "2021-05-04",
        label: "The City Manager's 2021-22 Proposed Budget is presented to the City Council",
        page: 77,
        quote:
          "On May 4, 2021, staff presented a balanced 2021-22 City Manager’s Proposed Budget to the Mayor and City Council",
      },
      {
        kind: "floor_vote",
        date: "2021-05-18",
        label:
          "Council Budget Decision: the City Council approves the proposed budget as presented",
        page: 77,
        quote:
          "On May 18, 2021, the City Council approved the proposed 2021-22 budget as presented.",
      },
      {
        kind: "floor_vote",
        date: "2021-06-02",
        label: "Public hearing and adoption of the tentative budget ordinances",
        page: 78,
        quote:
          "A public hearing and adoption of the tentative budget ordinances was completed on June 2, 2021",
      },
    ],
  },
];

const summaryId = (y: Year) => `fy${y.fiscalYear}-summary`;
const proposedId = (y: Year) => `fy${y.fiscalYear}-proposed`;
const trialId = (y: Year) => `fy${y.fiscalYear}-trial`;

export const DOCUMENTS: DocumentSpec[] = YEARS.flatMap((y) => [
  {
    id: summaryId(y),
    title: `City of Phoenix Summary Budget ${y.years}, as adopted by the City Council`,
    publisher: PUBLISHER,
    url: y.summary.url,
    format: "pdf" as const,
    file: `fy${y.fiscalYear}-summary-budget.pdf`,
    coversYear: y.fiscalYear,
    terms: TERMS,
  },
  {
    id: proposedId(y),
    title: `Fiscal Year ${y.years} City Manager's Proposed Budget`,
    publisher: PUBLISHER,
    url: y.proposed.url,
    format: "pdf" as const,
    file: `fy${y.fiscalYear}-city-manager-proposed-budget.pdf`,
    coversYear: y.fiscalYear,
    terms: TERMS,
  },
  {
    id: trialId(y),
    title: `Fiscal Year ${y.years} Proposed City Manager's Trial Budget`,
    publisher: PUBLISHER,
    url: y.trial.url,
    format: "pdf" as const,
    file: `fy${y.fiscalYear}-city-manager-trial-budget.pdf`,
    coversYear: y.fiscalYear,
    terms: TERMS,
  },
]);

// ---- the schedules ----

/** Lines that are never rows: no digits (headings), a lone footnote marker, a folio. */
const NOT_ROWS = String.raw`^[^0-9]*$|^\s*\d\/\s*$|^\s*(Page\s+)?\d{1,3}\s*$`;
const FUND_SUBTOTALS = String.raw`^\s*Total (General|Special Revenue|Enterprise) Funds\b`;
const REVENUE_SUBTOTALS = String.raw`^\s*(Subtotal|SUBTOTAL)\b`;
const PROGRAM_SUBTOTALS = String.raw`^\s*Total [A-Z][a-z]`;
const skip = (...parts: string[]) => new RegExp([NOT_ROWS, ...parts].join("|"));

const S1_START = /\bRevenue\b.*\bProceeds\b/;
const S1_END = /^(Total Operating Funds|GRAND TOTAL)$/;
const S2_START = /^\s*Revenue Source\b/;
const S2_GF_END = /^(TOTAL GENERAL FUNDS|Total General Funds)$/;
const S2_ALL_END = /^(TOTAL ALL OPERATING FUNDS|Total All Operating Funds|GRAND TOTAL)$/;
const S3_START = /^\s*Actuals?\s+Budget\s+Estimate\s+Budget\s+Budget\s+Estimate\s*$/;
const S4_START = /^\s*Funds\s+Funds\s*$/;
const S8_START = /^\s*Adopted\s+Estimate\s*$/;
const DEPT_END = /^Total$/;

const BASIS = {
  operatingFunds:
    "Expenditures of the City's operating funds (the General Funds, special revenue funds including grants, and enterprise funds), as Schedule 1 prints them: operating costs, pay-as-you-go capital and debt service. Capital funds (bond and other capital funds) are not included; transfers between funds are resources, not expenditures, and are not counted",
  operating:
    "Operating expenditures of the operating funds by department, grants included, as Schedules 3 and 4 print them: pay-as-you-go capital and debt service are not included",
  allBudgeted:
    "Expenditures of all budgeted funds, operating and capital (Schedule 9): operating costs, debt service and the year's Capital Improvement Program, including bond and other capital funds",
  revenue:
    "Budgeted revenue estimate of the operating funds (Schedule 2): the General Funds' revenue counts the General Fund's share of the City sales tax (budgeted in the Excise Tax fund and transferred) as General Fund revenue; beginning balances, transfers between funds, bond proceeds and recoveries are not included. An estimate, not actual collections",
  trialRevenue:
    "Budgeted revenue estimate of the General Fund in the City Manager's Trial Budget, by category, in millions of dollars as the report's summary table prints it; beginning balance and transfers are not included. An estimate, not actual collections",
  positions: "Full-time equivalent positions of all funds by department (Schedule 8)",
} as const;

interface Edition {
  stage: Stage;
  doc: string;
  years: string;
  /** The words a schedule's title adds for this edition ("Proposed " or ""). */
  heading: string;
}

function schedulesSnapshot(
  ctx: PlaceContext,
  y: Year,
  e: Edition,
  s: Schedules,
  notes: string[],
): BudgetSnapshot {
  const at = (page: number) => ({ page, pageLabel: folioLabel(ctx, e.doc, page) });
  const thousands = { doc: e.doc, precision: 1000, scale: 1000, aliases: ALIASES };
  const budgetColumn = `${e.years} Budget`;
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const add = (table: BudgetTable, basis: string) => {
    tables.push(table);
    const same = totals.some(
      (t) =>
        t.measure === table.measure && t.scope === table.scope && t.basisKey === table.basisKey,
    );
    if (!same) totals.push(totalOf(table, basis));
  };

  if (s.s1) {
    const title = `${e.years} Schedule 1, Resources and Expenditures by Fund, ${e.heading}Budget (in thousands of dollars)`;
    const columnLabel = `${e.years} ${e.heading}Budget: Expenditures, Total`;
    const common = {
      ...thousands,
      ...at(s.s1),
      measure: "spending" as const,
      dimension: "fund" as const,
      basisKey: "operating-funds",
      title,
      column: 9,
      columnLabel,
    };
    const all: LayoutTableSpec = {
      start: S1_START,
      end: S1_END,
      columns: 11,
      skip: skip(FUND_SUBTOTALS),
    };
    add(
      scheduleTable(ctx, { ...common, id: "spending-by-fund", scope: "all_funds", layout: all }),
      BASIS.operatingFunds,
    );
    const general: LayoutTableSpec = {
      start: S1_START,
      end: /^Total General Funds$/,
      columns: 11,
      skip: skip(),
    };
    add(
      scheduleTable(ctx, {
        ...common,
        id: "general-funds-spending-by-fund",
        scope: "general_fund",
        layout: general,
      }),
      `${BASIS.operatingFunds}. General Funds only: the General Fund, Library, Parks and Cable Television funds`,
    );
  }

  if (s.s3) {
    const [first, next] = s.s3;
    add(
      scheduleTable(ctx, {
        ...thousands,
        ...at(first),
        id: "operating-spending-by-department",
        measure: "spending",
        scope: "all_funds",
        dimension: "department",
        basisKey: "operating",
        title: `Schedule 3, ${e.heading}Operating Expenditures by Department (in thousands of dollars)`,
        layout: { start: S3_START, end: DEPT_END, columns: 6, skip: skip(PROGRAM_SUBTOTALS) },
        column: 3,
        columnLabel: budgetColumn,
        continuedOn: [at(next)],
      }),
      BASIS.operating,
    );
  }

  if (s.s4) {
    const [first, next] = s.s4;
    add(
      scheduleTable(ctx, {
        ...thousands,
        ...at(first),
        id: "general-funds-operating-spending-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "operating",
        title: `Schedule 4, ${e.years} ${e.heading}Operating Expenditures by Department by Source of Funds (in thousands of dollars)`,
        layout: { start: S4_START, end: DEPT_END, columns: 4, skip: skip(PROGRAM_SUBTOTALS) },
        column: 1,
        columnLabel: `${e.years} Operating Expenditures by Source of Funds: General Funds`,
        continuedOn: [at(next)],
      }),
      `${BASIS.operating}. General Funds only`,
    );
  }

  if (s.s9) {
    add(
      scheduleTable(ctx, {
        ...thousands,
        ...at(s.s9),
        id: "all-budgeted-funds-spending-by-category",
        measure: "spending",
        scope: "all_funds",
        dimension: "category",
        basisKey: "all-budgeted-funds",
        title: `${e.years} Schedule 9, Operating and Capital Resources and Expenditures by Fund Category, Budget (in thousands of dollars)`,
        layout: {
          start: /^\s*Expenditures\s*$/,
          end: /^Total Expenditures$/,
          columns: 6,
          skip: skip(),
        },
        column: 5,
        columnLabel: `${e.years} Budget: All Budgeted Funds`,
      }),
      BASIS.allBudgeted,
    );
  }

  if (s.s2) {
    const [gfPage, next] = s.s2.pages;
    const column = s.s2.columns === 5 ? 3 : 4;
    const printed = `Schedule 2, ${s.s2.printed ?? `${e.heading}Revenues by Major Source`}`;
    const meta = {
      ...thousands,
      measure: "revenue" as const,
      dimension: "source" as const,
      basisKey: "operating-funds-revenue",
      column,
      columnLabel: budgetColumn,
    };
    add(
      scheduleTable(ctx, {
        ...meta,
        ...at(gfPage),
        id: "general-funds-revenue-by-source",
        scope: "general_fund",
        title: `Budgeted revenue estimate (${printed}, General Funds; in thousands of dollars)`,
        layout: {
          start: S2_START,
          end: S2_GF_END,
          columns: s.s2.columns,
          skip: skip(REVENUE_SUBTOTALS),
        },
      }),
      `${BASIS.revenue}. General Funds only`,
    );
    if (s.s2.allFunds)
      add(
        scheduleTable(ctx, {
          ...meta,
          ...at(gfPage),
          id: "revenue-by-source",
          scope: "all_funds",
          title: `Budgeted revenue estimate (${printed}, all operating funds; in thousands of dollars)`,
          layout: {
            start: S2_START,
            end: S2_ALL_END,
            columns: s.s2.columns,
            skip: skip(
              REVENUE_SUBTOTALS,
              String.raw`^\s*(TOTAL GENERAL FUNDS|Total General Funds)\b`,
            ),
          },
          continuedOn: [at(next)],
        }),
        BASIS.revenue,
      );
  }

  if (s.s8) {
    const [first, next] = s.s8;
    add(
      scheduleTable(ctx, {
        doc: e.doc,
        ...at(first),
        id: "positions-by-department",
        measure: "positions",
        scope: "all_funds",
        dimension: "department",
        basisKey: "fte",
        precision: 0.1,
        title: `Schedule 8, ${e.heading}Positions by Department (number of full time equivalent positions)`,
        layout: { start: S8_START, end: DEPT_END, columns: 6, skip: skip(PROGRAM_SUBTOTALS) },
        column: 4,
        columnLabel: budgetColumn,
        continuedOn: [at(next)],
        aliases: ALIASES,
      }),
      BASIS.positions,
    );
  }

  agreement(ctx, e, s, tables);

  // The operating funds' total (Schedule 1) leads: it is the City's "total budget".
  totals.sort((a, b) => rank(a) - rank(b));
  const proposed = e.stage === "proposed";
  return {
    id: `fy${y.fiscalYear}-${e.stage}`,
    fiscalYear: y.fiscalYear,
    stage: e.stage,
    stageLabel: proposed ? "City Manager's Proposed Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel: proposed
      ? `City Manager's Proposed Budget ${e.years}: ${budgetColumn}`
      : `Summary Budget ${e.years}, as adopted: ${budgetColumn}`,
    totals,
    tables,
    notes,
  };
}

/**
 * The schedules print the same figures in several places; requiring them to agree confirms that
 * each table was read from the budget year's column. Schedule 1's total row splits expenditures into
 * operating, capital and debt service and prints the year's revenue: Schedule 3's total is the
 * operating column, Schedule 4's General Funds total is the General Funds' operating cell, Schedule
 * 2's total is the revenue column; Schedule 9's total expenditures add up across its fund
 * categories, and its operating fund categories equal Schedule 1's; Schedule 8's budget column
 * less its estimate column is its printed change.
 */
function agreement(ctx: PlaceContext, e: Edition, s: Schedules, tables: BudgetTable[]): void {
  const fail = (what: string, a: number, b: number) => {
    throw new Error(`${e.doc}: ${what} (${a} against ${b})`);
  };
  const near = (what: string, a: number, b: number, slack: number) => {
    if (Math.abs(a - b) > slack + 1e-9) fail(what, a, b);
  };
  const totalOfTable = (id: string) => tables.find((t) => t.id === id)?.total.amount;
  const n = (x: number | null | undefined) => x ?? 0;
  if (s.s1) {
    const layout: LayoutTableSpec = { start: S1_START, end: S1_END, columns: 11, skip: skip() };
    const all = rowFigures(ctx, e.doc, s.s1, layout, S1_END);
    const general = rowFigures(ctx, e.doc, s.s1, layout, /^Total General Funds$/);
    for (const [what, row] of [
      ["operating funds", all],
      ["General Funds", general],
    ] as const)
      near(
        `Schedule 1 ${what}: total expenditures are operating plus capital plus debt service`,
        n(row[9]),
        n(row[6]) + n(row[7]) + n(row[8]),
        2,
      );
    const s3 = totalOfTable("operating-spending-by-department");
    if (s3 !== undefined)
      near("Schedule 3's total is Schedule 1's operating expenditures", s3, n(all[6]) * 1000, 0);
    const s4 = totalOfTable("general-funds-operating-spending-by-department");
    if (s4 !== undefined)
      near(
        "Schedule 4's General Funds total is Schedule 1's General Funds operating expenditures",
        s4,
        n(general[6]) * 1000,
        0,
      );
    const s2 = totalOfTable("revenue-by-source");
    if (s2 !== undefined)
      near("Schedule 2's total is Schedule 1's revenue", s2, n(all[1]) * 1000, 0);
    if (s.s9) {
      const row = rowFigures(
        ctx,
        e.doc,
        s.s9,
        { start: /^\s*Expenditures\s*$/, end: /^Total Expenditures$/, columns: 6, skip: skip() },
        /^Total Expenditures$/,
      );
      const [gf, sr, ent, bonds, other, total] = row.map(n) as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      near(
        "Schedule 9's total expenditures add up across fund categories",
        total,
        gf + sr + ent + bonds + other,
        3,
      );
      near(
        "Schedule 9's operating fund categories equal Schedule 1's total",
        gf + sr + ent,
        n(all[9]),
        3,
      );
      near("Schedule 9's General column equals Schedule 1's General Funds", gf, n(general[9]), 1);
    }
  }
  if (s.s8) {
    const row = rowFigures(
      ctx,
      e.doc,
      s.s8[1],
      { start: S8_START, end: DEPT_END, columns: 6, skip: skip(PROGRAM_SUBTOTALS) },
      DEPT_END,
    );
    near(
      "Schedule 8: the budget column less the estimate column is the printed change",
      n(row[4]) - n(row[2]),
      n(row[5]),
      0.05,
    );
  }
}

function rank(t: BudgetTotal): number {
  const order = ["operating-funds", "all-budgeted-funds", "operating", "operating-funds-revenue"];
  const i = order.indexOf(t.basisKey);
  return i < 0 ? order.length : i;
}

function trialSnapshot(ctx: PlaceContext, y: Year, page: number): BudgetSnapshot {
  const doc = trialId(y);
  const columnLabel = `City Manager's Trial Budget, GF Revenue Category (millions): ${y.years} Estimate`;
  const table = trialRevenueTable(ctx, {
    id: "general-fund-revenue-by-category",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: "trial-gf-revenue",
    precision: 100_000,
    doc,
    page,
    pageLabel: folioLabel(ctx, doc, page),
    title:
      "Budgeted revenue estimate (General Fund Revenue Estimates report, GF Revenue Category table; in millions of dollars)",
    years: { prior: y.prior, budget: y.years },
    columnLabel,
  });
  return {
    id: `fy${y.fiscalYear}-trial`,
    fiscalYear: y.fiscalYear,
    stage: "proposed",
    stageLabel: "Trial Budget",
    role: "budget_year",
    columnLabel,
    totals: [totalOf(table, BASIS.trialRevenue)],
    tables: [table],
    notes: [
      "The City Manager's Trial Budget proposes the General Fund budget for community budget hearings, months before the City Manager's Proposed Budget. It prints its revenue estimate by category as a table; its spending is described in words and as additions to the current services budget, so no spending is recorded for it.",
      `The revenue column is headed "${y.years} Estimate": the Trial Budget's own estimate of the budget year's General Fund revenue, recorded under the lead's ruling on budgeted revenue estimates. The stage alias that names this column as proposed (pipeline/budgets/az-phoenix/aliases.ts) awaits the budgets lead's approval.`,
    ],
  };
}

/**
 * Whether the Trial Budget snapshots are written. They are read and pass every check of the
 * pipeline (sums, totals, stage with the Phoenix alias, the second reading), but a Trial Budget
 * prints no spending table, and tests/budgets/data.test.ts requires a spending total in every
 * snapshot; with the alias still unapproved, they wait for the budgets lead's ruling
 * (docs/budgets-requests.md, "Phoenix (0455000)"). Set to true once the lead approves both.
 */
export const RECORD_TRIAL_BUDGET = false;

const trialDate = (y: Year): string => {
  const ev = y.events.find((e) => e.kind === "proposed_released");
  if (!ev) throw new Error(`fy${y.fiscalYear}: no Trial Budget event`);
  const [year, month, day] = ev.date.split("-").map(Number) as [number, number, number];
  const name = new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  return name;
};

function cycleOf(ctx: PlaceContext, y: Year): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const notes: string[] = [];
  if (y.trial.page === null)
    notes.push(
      `The ${y.years} Trial Budget's General Fund revenue table is ${NOT_TEXT}; no Trial Budget snapshot could be read.`,
    );
  else if (RECORD_TRIAL_BUDGET) snapshots.push(trialSnapshot(ctx, y, y.trial.page));
  else
    notes.push(
      `The ${y.years} City Manager's Trial Budget (presented ${trialDate(y)}) is not yet recorded as a snapshot: it prints only its General Fund revenue estimate as a table, the shared data tests require spending in every snapshot, and its revenue column needs a stage alias that awaits the budgets lead's approval (docs/budgets-requests.md, "Phoenix (0455000)"). Its date is recorded as an event.`,
    );
  if (y.proposed.schedules)
    snapshots.push(
      schedulesSnapshot(
        ctx,
        y,
        { stage: "proposed", doc: proposedId(y), years: y.years, heading: "Proposed " },
        y.proposed.schedules,
        y.proposed.notes,
      ),
    );
  else
    notes.push(
      `The ${y.years} City Manager's Proposed Budget report prints its schedules as pictures with no text layer (no OCR in this pipeline); no proposed snapshot is recorded besides the Trial Budget.`,
    );
  if (y.summary.schedules)
    snapshots.push(
      schedulesSnapshot(
        ctx,
        y,
        { stage: "adopted", doc: summaryId(y), years: y.years, heading: "" },
        y.summary.schedules,
        y.summary.notes,
      ),
    );
  else
    notes.push(
      `The ${y.years} Summary Budget book's schedules use a font whose text layer is enciphered, so no adopted figure can be read; its narrative pages give the dates. No adopted snapshot is recorded.`,
    );
  const doc = summaryId(y);
  const events = y.events.map((ev) =>
    quotedEvent(ctx, {
      kind: ev.kind,
      date: ev.date,
      label: ev.label,
      status: "held",
      receipt: {
        doc,
        page: ev.page,
        pageLabel: folioLabel(ctx, doc, ev.page),
        table: "Public Hearings and Budget Adoption",
        row: null,
        column: null,
        quote: ev.quote,
      },
    }),
  );
  return {
    cycle: `fy${y.fiscalYear}`,
    cycleLabel: `FY ${y.years} (July 1, ${y.fiscalYear - 1} to June 30, ${y.fiscalYear})`,
    cadence: "annual",
    events,
    snapshots,
    notes: [
      "Figures from the numbered schedules are printed in thousands of dollars and recorded in dollars. Spending is recorded on three bases that are never added together: Schedule 1's operating funds (operating, pay-as-you-go capital and debt service; the City's total budget), Schedule 3's operating expenditures by department, and, in adopted books from FY 2023-24, Schedule 9's all budgeted funds including capital funds.",
      "Dates come from the Summary Budget book's account of the budget process (Public Hearings and Budget Adoption).",
      ...notes,
    ],
  };
}

const UNREAD = new Set(
  YEARS.flatMap((y) => [
    ...(y.proposed.schedules ? [] : [proposedId(y)]),
    ...(RECORD_TRIAL_BUDGET && y.trial.page !== null ? [] : [trialId(y)]),
  ]),
);

export const PHOENIX: PlaceBudgetSpec = {
  placeId: "0455000",
  placeName: "Phoenix",
  fiscalYearStartMonth: 7,
  // Only the documents a figure or date is read from: not the FY 2023-24 Proposed Budget (its
  // schedules are pictures), nor the Trial Budget reports while their snapshots wait (see above).
  documents: DOCUMENTS.filter((d) => !UNREAD.has(d.id)),
  secondReadingAlternates: [
    {
      doc: "fy2026-summary",
      table:
        "Budgeted revenue estimate (Schedule 2, Revenues by Major Source, all operating funds; in thousands of dollars)",
      method: "pdftotext-raw",
      reason:
        'pdfplumber spaces the digits of the GRAND TOTAL row on the continued page ("6 , 199,357"), so the total is confirmed by the pdftotext -raw re-read of its row',
    },
  ],
  cycles: (ctx) => YEARS.map((y) => cycleOf(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the adopted budget is the City's spending authority set before the year, including the full year's planned capital program and contingencies; Census counts what was spent.",
          "Capital: the operating funds' total includes $1,749,222,000 of pay-as-you-go capital (2023-24 Schedule 1, Capital column), the whole year's planned Capital Improvement Program financed by operating funds, including projects carried over from earlier years; Census counts capital outlay only as it is spent.",
          "Debt service: the total includes $579,210,000 of debt service (2023-24 Schedule 1), principal included; Census counts interest on debt as expenditure but not the repayment of principal.",
          "Water utility: the Water fund's $668,990,000 (2023-24 Schedule 1) is in the budget; Census puts water supply with utilities, outside general expenditure (sewerage, in the Wastewater fund, stays inside).",
          "Public transit: the Public Transit Department's operations, budgeted in the Transportation 2050, Regional Transit and grant funds, are in the budget; Census counts transit as a utility, outside general expenditure.",
          "Grants: the Grants fund's $797,303,000 (2023-24 Schedule 1) is budgeted at the amounts the City may receive, a ceiling that multi-year and unspent grants make differ from the year's spending.",
        ],
      },
    ],
    unavailable: null,
  },
};
