// City of Las Vegas, Nevada (3240000). The fiscal year runs July 1 to June 30 and is named for the
// year it ends: FY 2026-27 is fiscal 2027. Under Nevada's Local Government Budget and Finance Act
// (NRS chapter 354) the budget goes through two versions, both on the Nevada Department of
// Taxation's budget form:
//
// 1. the tentative budget, which the City Manager presents to the City Council in early April and
//    files with the Department of Taxation by April 15 (Nevada's proposed stage);
// 2. the final budget, which the City Council approves at the final budget hearing in May (after a
//    published notice) and the City files with the state by June 1 (the adopted stage).
//
// The City's Finance page (www.lasvegasnevada.gov/Government/Departments/Finance, "Annual
// Budgets") publishes the final budget for each year; it does not publish the tentative budget as
// its own document, and the City Council's agenda portal (lasvegas.primegov.com), where the
// hearing's attachments would be, disallows every path to all robots. The Nevada form prints each
// fund's Schedule B with both budget-year columns, "TENTATIVE APPROVED" and "FINAL APPROVED", so
// the tentative budget is read from the Final Budget's Tentative Approved column, for the General
// Fund only (Schedules S-1 and S-2 print the final budget alone). That column header names both
// stage words, so it is matched by an alias in ./aliases.ts, which the budgets lead approved on
// 2026-12-13 as a labeled restatement (docs/budgets-requests.md, "Las Vegas (3240000)").
//
// The stage comes from the edition: each book's contents page prints "FY <year> FINAL BUDGET"
// (checked by finalBudgetEdition), so its unlabeled columns are the adopted budget; the proposed
// figures come only from the column the form heads TENTATIVE.
//
// What is read from each Final Budget (pages differ by year; see YEARS):
// - Schedule S-1, Budget Summary: expenditures-expenses by function and revenues by type, the
//   "TOTAL (MEMO ONLY) COLUMNS 3+4" column (governmental funds plus proprietary funds). Revenue is
//   recorded as "Budgeted revenue estimate (...)" under the lead's ruling;
// - Schedule S-2, Statistical Data: full-time equivalent employees by function, the budget year;
// - Schedule B, General Fund: the Schedule B Summary's function summary (General Fund spending by
//   function, without transfers out) and the revenue pages' category totals ("Total Taxes" ...,
//   "SUBTOTAL REVENUE ALL SOURCES"), each in the FINAL APPROVED column (adopted) and the TENTATIVE
//   APPROVED column (proposed).
//
// Not read, and why:
// - Departments: the Nevada form budgets by function and activity, not by department; no table in
//   the books prints spending by City department. The General Fund's activities (Police, Fire,
//   Municipal Courts...) are printed function by function with no table of their own.
// - Spending by fund: Schedule A-1 prints each governmental fund's uses with its ending fund
//   balance and no spending total per fund.
// - The open-data portal's Open Budget dataset (Open_Budget FeatureServer): it has one
//   "approved amount" per line, calendar-year stamps and no description, so it does not say
//   which edition (tentative or final) its figures are.
import type { BudgetEvent, BudgetSnapshot, BudgetTable } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  checkScheduleBHeader,
  columnTable,
  finalBudgetEdition,
  formFolio,
  type ColumnTableSpec,
  type PageRef,
} from "./books.ts";
import { itemAt } from "../../../shared/must.ts";

const PUBLISHER = "City of Las Vegas, Nevada, Department of Finance";
const TERMS =
  "Public record published by the City of Las Vegas, Nevada on lasvegasnevada.gov; no license stated, reused as a public record with attribution";
const FILES = "https://files.lasvegasnevada.gov";

/** Renames that need judgment: one row printed two ways across the years. */
const ALIASES: Readonly<Record<string, string>> = {
  "Intergovernmental Resources": "Intergovernmental Revenues",
  "Interest Cost/ Fiscal Charges": "Interest Cost/Fiscal Charges",
  "Total Taxes": "Taxes",
  "Total Licenses and Permits": "Licenses and Permits",
  "Total Intergovernmental Revenues": "Intergovernmental Revenues",
  "Total Charges for Services": "Charges for Services",
  "Total Fines and Forfeits": "Fines and Forfeits",
  "Total Miscellaneous": "Miscellaneous",
};

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  page: number;
  quote: string;
}

interface Year {
  fiscalYear: number;
  url: string;
  pages: {
    /** The contents page, which names the edition. */
    contents: number;
    s1: number;
    s2: number;
    /** The General Fund's Schedule B revenue pages; the last holds SUBTOTAL REVENUE ALL SOURCES. */
    gfRevenue: [number, number, number];
    /** The Schedule B Summary of the General Fund (function summary). */
    gfSummary: number;
  };
  events: EventSpec[];
  notes: string[];
}

const HEARING_LABEL = "Final budget hearing before the City Council";
const ADOPTED_LABEL = "City Council approves the final budget at the final budget hearing";
const NOTICE_LABEL =
  "Notice of the public hearing on the tentative budget published in the Las Vegas Review-Journal";

const YEARS: Year[] = [
  {
    fiscalYear: 2027,
    url: `${FILES}/finance/2027_Fiscal_Year/City-of-LV-FY2027-Final-Budget.pdf`,
    pages: { contents: 9, s1: 11, s2: 13, gfRevenue: [19, 20, 21], gfSummary: 34 },
    events: [
      {
        kind: "proposed_released",
        date: "2026-04-01",
        label: "Tentative budget presented to the City Council",
        status: "held",
        page: 4,
        quote: "a tentative budget was presented to Council on April 1, 2026.",
      },
      {
        kind: "notice_published",
        date: "2026-05-08",
        label: NOTICE_LABEL,
        status: "held",
        page: 179,
        quote: "edition(s) of said newspaper issued from 05/08/2026 to 05/08/2026",
      },
      {
        kind: "hearing",
        date: "2026-05-20",
        label: HEARING_LABEL,
        status: "held",
        page: 4,
        quote:
          "a final budget was developed for approval at a final budget hearing held on May 20, 2026.",
      },
      {
        kind: "adopted",
        date: "2026-05-20",
        label: ADOPTED_LABEL,
        status: "held",
        page: 4,
        quote:
          "final budget hearing held on May 20, 2026. The City will file the City Council approved final budget by June 1",
      },
    ],
    notes: [],
  },
  {
    fiscalYear: 2026,
    url: `${FILES}/finance/2026_Fiscal_Year/CLV-FY2026_Final_Budget.pdf`,
    pages: { contents: 9, s1: 11, s2: 13, gfRevenue: [19, 20, 21], gfSummary: 34 },
    events: [
      {
        kind: "proposed_released",
        date: "2025-04-02",
        label: "Tentative budget presented to the City Council",
        status: "held",
        page: 4,
        quote: "a tentative budget was presented to Council on April 2, 2025.",
      },
      {
        kind: "notice_published",
        date: "2025-05-09",
        label: NOTICE_LABEL,
        status: "held",
        page: 181,
        quote: "edition(s) of said newspaper issued from 05/09/2025",
      },
      {
        kind: "hearing",
        date: "2025-05-21",
        label: HEARING_LABEL,
        status: "held",
        page: 4,
        quote:
          "a final budget was developed for approval at a final budget hearing held on May 21.",
      },
      {
        kind: "adopted",
        date: "2025-05-21",
        label: ADOPTED_LABEL,
        status: "held",
        page: 4,
        quote:
          "final budget hearing held on May 21. The City will file the City Council approved final budget",
      },
    ],
    notes: [
      'The budget message dates the final budget hearing "May 21" without the year; it is the hearing of 2025, the year the FY 2026 budget was adopted (the hearing notice in the book was published on May 9, 2025).',
    ],
  },
  {
    fiscalYear: 2025,
    url: `${FILES}/finance/2025%20Fiscal%20Year/FY25%20Budget.pdf`,
    pages: { contents: 11, s1: 13, s2: 15, gfRevenue: [21, 22, 23], gfSummary: 36 },
    events: [
      {
        kind: "proposed_released",
        date: "2024-04-03",
        label: "Tentative budget presented to the City Council",
        status: "held",
        page: 4,
        quote: "a tentative budget was presented to Council on April 3, 2024.",
      },
      {
        kind: "notice_published",
        date: "2024-05-09",
        label: NOTICE_LABEL,
        status: "held",
        page: 181,
        quote: "edition(s) of said newspaper issued from 05/09/2024",
      },
      {
        kind: "hearing",
        date: "2024-05-21",
        label: HEARING_LABEL,
        status: "held",
        page: 4,
        quote:
          "a final budget was developed for approval at a final budget hearing held on May 21.",
      },
      {
        kind: "adopted",
        date: "2024-05-21",
        label: ADOPTED_LABEL,
        status: "held",
        page: 4,
        quote:
          "final budget hearing held on May 21. The City will file the City Council approved final budget by June 1",
      },
    ],
    notes: [
      'The budget message dates the final budget hearing "May 21" without the year; the hearing notice in the book (page 181) gives May 21, 2024.',
    ],
  },
  {
    fiscalYear: 2024,
    url: `${FILES}/finance/2024_Fiscal_Year/FY-24-CLV-Final-Budget-May-22-2023.pdf`,
    pages: { contents: 11, s1: 13, s2: 15, gfRevenue: [21, 22, 23], gfSummary: 36 },
    events: [
      {
        kind: "notice_published",
        date: "2023-05-05",
        label: NOTICE_LABEL,
        status: "held",
        page: 177,
        quote: "issued from 05/05/2023 to 05/05/2023",
      },
    ],
    notes: [
      "The FY 2024 book's transmittal letter and budget message are scanned pictures with no text layer, so the dates of the tentative budget's presentation, the final budget hearing and the Council's approval are not recorded; the affidavit of publication of the hearing notice is text.",
    ],
  },
  {
    fiscalYear: 2023,
    url: `${FILES}/finance/2023-CLV-Final-Budget-Book.pdf`,
    pages: { contents: 3, s1: 13, s2: 15, gfRevenue: [21, 22, 23], gfSummary: 35 },
    events: [
      {
        kind: "notice_published",
        date: "2022-05-06",
        label: NOTICE_LABEL,
        status: "held",
        page: 163,
        quote: "edition(s) of said newspaper issued from 05/06/2022 to 05/06/2022",
      },
      {
        kind: "hearing",
        date: "2022-05-18",
        label: "Public hearing on the budget, as scheduled on the transmittal letter's budget form",
        status: "scheduled",
        page: 1,
        quote: "Date and Time May 18, 2022",
      },
    ],
    notes: [
      "The FY 2023 book's budget message is a scanned picture with no text layer; the transmittal letter (page 1, read through its text layer) prints the hearing under \"SCHEDULED PUBLIC HEARING\", so the hearing is recorded as scheduled, and the date of the Council's approval is not recorded.",
    ],
  },
  {
    fiscalYear: 2022,
    url: `${FILES}/transparency/City_of_Las_Vegas_FY2022_Budget-final.pdf`,
    pages: { contents: 3, s1: 12, s2: 14, gfRevenue: [19, 20, 21], gfSummary: 33 },
    events: [],
    notes: [
      "The FY 2022 book's transmittal letter, budget message and notice of publication are scanned pictures with no text layer, so no dates are recorded for this cycle.",
    ],
  },
  {
    fiscalYear: 2021,
    url: `${FILES}/finance/CLV-Budget-FY2021.pdf`,
    pages: { contents: 11, s1: 13, s2: 15, gfRevenue: [21, 22, 23], gfSummary: 39 },
    events: [
      {
        kind: "proposed_filed",
        date: "2020-04-15",
        label: "Tentative budget filed with the State of Nevada",
        status: "held",
        page: 4,
        quote: "The tentative budget reflected our assessment at the time of filing on April 15",
      },
      {
        kind: "hearing",
        date: "2020-05-20",
        label: HEARING_LABEL,
        status: "held",
        page: 5,
        quote: "the budget was finalized for approval at a final budget hearing held on May 20.",
      },
      {
        kind: "adopted",
        date: "2020-05-20",
        label: ADOPTED_LABEL,
        status: "held",
        page: 5,
        quote:
          "final budget hearing held on May 20. The City filed the City Council approved final budget on June 1",
      },
    ],
    notes: [
      'The budget message dates the tentative filing "April 15" and the final budget hearing "May 20" without the year; both are in 2020, the spring the FY 2021 budget was prepared. It says the tentative budget was filed before the City had assessed the COVID-19 pandemic\'s effects and that the final budget differs much from it.',
    ],
  },
];

// ---- tables ----

const S1_COLUMNS = {
  markerLine: /\( ?1 ?\)\s+\( ?2 ?\)\s+\( ?3 ?\)\s+\( ?4 ?\)\s+\( ?5 ?\)/,
  marker: /\( ?\d ?\)/g,
  columns: 5,
} as const;
const B_COLUMNS = {
  markerLine: /\( ?1 ?\)\s+\( ?2 ?\)\s+\( ?3 ?\)\s+\( ?4 ?\)/,
  marker: /\( ?\d ?\)/g,
  columns: 4,
} as const;

const S1_SPENDING: ColumnTableSpec = {
  ...S1_COLUMNS,
  start: /EXPENDITURES - EXPENSES:/,
  end: /^TOTAL EXPENDITURES-EXPENSES$/,
};
const S1_REVENUE: ColumnTableSpec = {
  ...S1_COLUMNS,
  start: /^\s*REVENUES:/,
  end: /^TOTAL REVENUES$/,
};
const S2_FTE: ColumnTableSpec = {
  markerLine: /ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d/,
  marker: /ENDING 06\/30\/\d\d/g,
  columns: 3,
  start: /ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d\s+ENDING 06\/30\/\d\d/,
  end: /^TOTAL$/,
};
const GF_SUMMARY: ColumnTableSpec = {
  ...B_COLUMNS,
  start: /FUNCTION SUMMARY/,
  end: /^TOTAL EXPENDITURES - ALL FUNCTIONS$/,
};
const GF_REVENUE: ColumnTableSpec = {
  ...B_COLUMNS,
  start: /APPROVED\s+APPROVED/,
  end: /^SUBTOTAL REVENUE ALL SOURCES$/,
  foot: /^\s*CITY OF LAS VEGAS\s*$/,
};

/** Schedule S-1's fifth column, governmental plus proprietary funds, as printed. */
const S1_TOTAL_COLUMN = "TOTAL (MEMO ONLY) COLUMNS 3+4";
/** Schedule B's budget-year columns, recorded with the City's name and the schedule (./aliases.ts). */
const scheduleBColumn = (fy: number, stage: "TENTATIVE" | "FINAL") =>
  `City of Las Vegas, Schedule B: BUDGET YEAR ENDING 6/30/${fy} ${stage} APPROVED`;
/** Schedule B's columns (0-based): (3) TENTATIVE APPROVED, (4) FINAL APPROVED. */
const SCHEDULE_B_INDEX = { TENTATIVE: 2, FINAL: 3 } as const;

const BASIS = {
  s1Spending: {
    key: "clv-s1-expenditures",
    text: "Schedule S-1's total of all funds (memo only): expenditures of the governmental funds (General, special revenue, capital projects, debt service and permanent funds) plus the expenses of the proprietary funds (enterprise and internal service funds), by function, including capital outlay and debt service; operating transfers between funds, contingencies and ending fund balances are not included. Internal service funds' expenses are also budgeted in the funds that pay their charges, so they are counted twice",
  },
  s1Revenue: {
    key: "clv-s1-revenues",
    text: "Budgeted revenue estimate (Schedule S-1, Budget Summary): revenues of the governmental funds plus the proprietary funds' revenues, by type; other financing sources (transfers in, bond proceeds, sales of assets) and beginning fund balances are not included. Internal service funds' charges to the other funds are counted as revenue. An estimate, not actual collections",
  },
  gfSpending: {
    key: "clv-gf-expenditures",
    text: "General Fund expenditures by function (Schedule B Summary, TOTAL EXPENDITURES - ALL FUNCTIONS); operating transfers out to other funds and the ending fund balance are not included",
  },
  gfRevenue: {
    key: "clv-gf-revenues",
    text: "Budgeted revenue estimate (General Fund, Schedule B): the General Fund's revenue from all sources (SUBTOTAL REVENUE ALL SOURCES), by category; operating transfers in, other financing sources and the beginning fund balance are not included. An estimate, not actual collections",
  },
  fte: {
    key: "clv-s2-fte",
    text: "Full-time equivalent employees by function, all funds (Schedule S-2), the budget year's count as the final budget prints it in whole FTE",
  },
} as const;

function pageRef(ctx: PlaceContext, doc: string, page: number): PageRef {
  return { page, pageLabel: formFolio(ctx.pageText(doc, page), page) };
}

const isCategoryTotal = (label: string) => label.startsWith("Total ");

function generalFundTables(
  ctx: PlaceContext,
  y: Year,
  doc: string,
  stage: "TENTATIVE" | "FINAL",
): { spending: BudgetTable; revenue: BudgetTable } {
  const columnLabel = scheduleBColumn(y.fiscalYear, stage);
  const column = SCHEDULE_B_INDEX[stage];
  const summary = pageRef(ctx, doc, y.pages.gfSummary);
  const revenuePages = y.pages.gfRevenue.map((p) => pageRef(ctx, doc, p));
  for (const p of [y.pages.gfSummary, ...y.pages.gfRevenue])
    checkScheduleBHeader(ctx.pageText(doc, p), y.fiscalYear);
  const spending = columnTable(ctx, {
    id: "general-fund-by-function",
    measure: "spending",
    scope: "general_fund",
    dimension: "category",
    basisKey: BASIS.gfSpending.key,
    precision: 1,
    doc,
    ...summary,
    title:
      "Schedule B Summary - Expenditures, Other Uses & Fund Balance, 100000: General Fund - All Functions (Function Summary)",
    aliases: ALIASES,
    spec: GF_SUMMARY,
    column,
    columnLabel,
    pages: [summary],
  });
  const revenue = columnTable(ctx, {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.gfRevenue.key,
    precision: 1,
    doc,
    ...itemAt(revenuePages, 0),
    title:
      "Budgeted revenue estimate (Schedule B - 100000: General Fund, Revenues, totals by category)",
    aliases: ALIASES,
    spec: GF_REVENUE,
    column,
    columnLabel,
    pages: revenuePages,
    lines: (row) => isCategoryTotal(row.label),
  });
  if (revenue.lines.length !== 6)
    throw new Error(
      `FY ${y.fiscalYear} ${stage}: ${revenue.lines.length} General Fund revenue categories, expected 6`,
    );
  return { spending, revenue };
}

function adoptedSnapshot(ctx: PlaceContext, y: Year, doc: string): BudgetSnapshot {
  const s1 = pageRef(ctx, doc, y.pages.s1);
  const s2 = pageRef(ctx, doc, y.pages.s2);
  const spending = columnTable(ctx, {
    id: "spending-by-function",
    measure: "spending",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS.s1Spending.key,
    precision: 1,
    doc,
    ...s1,
    title: "Schedule S-1, Budget Summary for City of Las Vegas: Expenditures - Expenses",
    aliases: ALIASES,
    spec: S1_SPENDING,
    column: 4,
    columnLabel: S1_TOTAL_COLUMN,
    pages: [s1],
  });
  const revenue = columnTable(ctx, {
    id: "revenue-by-source",
    measure: "revenue",
    scope: "all_funds",
    dimension: "source",
    basisKey: BASIS.s1Revenue.key,
    precision: 1,
    doc,
    ...s1,
    title:
      "Budgeted revenue estimate (Schedule S-1, Budget Summary for City of Las Vegas: Revenues)",
    aliases: ALIASES,
    spec: S1_REVENUE,
    column: 4,
    columnLabel: S1_TOTAL_COLUMN,
    pages: [s1],
  });
  const fte = columnTable(ctx, {
    id: "positions-by-function",
    measure: "positions",
    scope: "all_funds",
    dimension: "category",
    basisKey: BASIS.fte.key,
    precision: 0.01,
    doc,
    ...s2,
    title: "Schedule S-2, Statistical Data: Full Time Equivalent Employees by Function",
    aliases: ALIASES,
    spec: S2_FTE,
    column: 2,
    columnLabel: `BUDGET YEAR ENDING 06/30/${String(y.fiscalYear).slice(2)}`,
    pages: [s2],
    // "TOTAL GENERAL GOVERNMENT" is a subtotal of the functions above it.
    lines: (row) => row.label !== "TOTAL GENERAL GOVERNMENT",
  });
  const gf = generalFundTables(ctx, y, doc, "FINAL");
  return {
    id: `fy${y.fiscalYear}-adopted`,
    fiscalYear: y.fiscalYear,
    stage: "adopted",
    stageLabel: "Final Budget",
    role: "budget_year",
    columnLabel: scheduleBColumn(y.fiscalYear, "FINAL"),
    totals: [
      totalOf(spending, BASIS.s1Spending.text),
      totalOf(gf.spending, BASIS.gfSpending.text),
      totalOf(revenue, BASIS.s1Revenue.text),
      totalOf(gf.revenue, BASIS.gfRevenue.text),
      totalOf(fte, BASIS.fte.text),
    ],
    tables: [spending, gf.spending, revenue, gf.revenue, fte],
    notes: [
      "The final budget the City Council approved, as the City filed it with the Nevada Department of Taxation on the state's budget form. Schedule S-1 and S-2 figures are from the book's budget-year columns (the book's title names the edition); the General Fund's are from Schedule B's FINAL APPROVED column.",
      "Spending is by function, as Nevada's form budgets it; the books print no table by City department.",
    ],
  };
}

function proposedSnapshot(ctx: PlaceContext, y: Year, doc: string): BudgetSnapshot {
  const gf = generalFundTables(ctx, y, doc, "TENTATIVE");
  return {
    id: `fy${y.fiscalYear}-proposed`,
    fiscalYear: y.fiscalYear,
    stage: "proposed",
    stageLabel: "Tentative budget, as restated in the Final Budget's 'Tentative Approved' column",
    role: "budget_year",
    columnLabel: scheduleBColumn(y.fiscalYear, "TENTATIVE"),
    totals: [
      totalOf(gf.spending, BASIS.gfSpending.text),
      totalOf(gf.revenue, BASIS.gfRevenue.text),
    ],
    tables: [gf.spending, gf.revenue],
    notes: [
      "The City Manager's tentative budget, filed with the Nevada Department of Taxation in April, as the City's Final Budget prints it in the TENTATIVE APPROVED column of the General Fund's Schedule B pages. The City does not publish the tentative budget as its own document on lasvegasnevada.gov, so these figures are from the final book, not the April filing itself.",
      "General Fund only: Schedules S-1 and S-2 (all funds, FTE) print the final budget alone, so no all-funds or position figures are recorded for the tentative budget.",
    ],
  };
}

function cycle(ctx: PlaceContext, y: Year): CycleDraft {
  const doc = docId(y.fiscalYear);
  finalBudgetEdition(ctx.pageText(doc, y.pages.contents), y.fiscalYear);
  const events = y.events.map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc,
        page: e.page,
        pageLabel: `PDF page ${e.page}`,
        table:
          e.kind === "notice_published" ? "Affidavit of Publication" : "Final Budget front matter",
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
  return {
    cycle: `fy${y.fiscalYear}`,
    cycleLabel: `Fiscal year ${y.fiscalYear} (July 1, ${y.fiscalYear - 1} to June 30, ${y.fiscalYear})`,
    cadence: "annual",
    events,
    snapshots: [proposedSnapshot(ctx, y, doc), adoptedSnapshot(ctx, y, doc)],
    notes: [
      "Read from the City's Final Budget on the Nevada Department of Taxation's local-government budget form. The tentative (proposed) figures are the General Fund's TENTATIVE APPROVED column in the same book; the City does not publish the tentative budget separately on lasvegasnevada.gov.",
      ...y.notes,
    ],
  };
}

const docId = (fy: number) => `final-budget-fy${fy}`;

const DOCUMENTS: DocumentSpec[] = YEARS.map((y) => ({
  id: docId(y.fiscalYear),
  title: `City of Las Vegas, Nevada, FY ${y.fiscalYear} Final Budget`,
  publisher: PUBLISHER,
  url: y.url,
  format: "pdf",
  file: `clv-fy${y.fiscalYear}-final-budget.pdf`,
  coversYear: y.fiscalYear,
  terms: TERMS,
}));

export const LAS_VEGAS: PlaceBudgetSpec = {
  placeId: "3240000",
  placeName: "Las Vegas",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles: (ctx) => YEARS.map((y) => cycle(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Plan versus spending: the final budget is set in May 2023, before the year; Census counts what was spent. The FY 2026 Final Budget's Schedule S-1 prints actual FY 2024 governmental-fund expenditures of $1,169,556,509, against $1,605,077,052 budgeted for them in the FY 2024 Final Budget.",
          "Capital: the budget appropriates each capital project's full cost in the year it is budgeted (Schedule A-1 prints $691,457,159 of governmental-fund capital outlay for FY 2024), while Census counts the capital spending of the year, much of it from earlier years' appropriations.",
          "Proprietary funds: Schedule S-1's total includes $351,878,603 of proprietary-fund expenses (the Sanitation, Municipal Parking, Municipal Golf Course and Building & Safety enterprise funds and nine internal service funds). Internal service funds bill the other funds, so their expenses are counted twice in the budget and once in Census.",
          "Component units: the City's Redevelopment Agency budgets separately and is not in the City's Final Budget; Census may count some of its spending with the City's.",
        ],
      },
    ],
    unavailable: null,
  },
};
