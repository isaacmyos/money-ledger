// City of Jackson, Mississippi (2836000): budgets from the Department of Finance and
// Administration's budget books on jacksonms.gov (see ./documents.ts for the URLs and the robots.txt
// reading, and ./books.ts for the readers). The fiscal year runs October 1 to September 30; "FY
// 2023-24" is October 1, 2023 to September 30, 2024, fiscal year 2024 on this site. The Mayor
// proposes the budget in the summer and the City Council adopts it in September.
//
// Stage comes from each book's edition (its title, the Budget Overview's column and the City's own
// listing), never from a column heading alone. The financial system's reports head the budget-year
// column "ADOPTED" in every book, the proposed one included, so the FY 2024-25 Proposed Budget's
// report columns are recorded with the projection's name in front (see ./aliases.ts).
//
// What each snapshot reads:
// - Spending: the Budget Overview, the budget by fund (all funds: TOTAL FINANCIAL BUDGET, the
//   operating and capital budgets together; General Fund: Total General Fund, which adds the G/F -
//   State Tort Fund). Every printed subtotal is checked (books.ts, checkOverview).
// - Revenue, labeled "Budgeted revenue estimate (<table>)" per the lead's ruling: the revenue
//   report's General Fund categories (to TOTAL GENERAL FUND) and its GRAND TOTAL across funds.
// - FY 2021-22 only: spending by department from the expenditure report, whose department totals
//   add up exactly to its GRAND TOTAL (the other books' expenditure reports have pages missing or
//   print no grand total; see CYCLE_NOTES).
import type { BudgetSnapshot, BudgetTable, BudgetTotal } from "../../../schema/budgets.ts";
import { totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  departmentTable,
  generalFundRevenue,
  grandTotal,
  overviewTables,
  type DepartmentTotal,
  type ReportSpec,
} from "./books.ts";
import { BOOKS, DOCUMENTS, fyLabel, type Book } from "./documents.ts";

const REVENUE = (table: string) => `Budgeted revenue estimate (${table})`;

const BASIS = {
  allSpending:
    "The Budget Overview's TOTAL FINANCIAL BUDGET: the operating budget of the General Fund (with the G/F - State Tort Fund), the special revenue funds (parks, zoo, federal and state grants, improvement, disability and relief, library), the debt service fund, the enterprise funds (water/sewer, sewage disposal, sanitation, transportation), the employee benefit internal service fund and (where listed) the unemployment trust fund, plus the capital budget (capital project funds and water/sewage disposal capital). Each fund's budget is counted where it is appropriated, so transfers between funds and the employee benefit fund's charges appear in more than one fund.",
  gfSpending:
    "The Budget Overview's Total General Fund: the General Fund operating budget plus the G/F - State Tort Fund.",
  departmentSpending:
    "Every department of the expenditure report (NEXT YEAR / CURRENT YEAR BUDGET ANALYSIS) in the book's expenditure section, its GRAND TOTAL: all funds the report budgets, including grant, bond and trust funds, the Non-City, Debt Service and Employee Benefits sections and transfers out to other funds. It is a wider total than the Budget Overview's TOTAL FINANCIAL BUDGET, and the book does not reconcile the two.",
  allRevenue:
    "Budgeted revenue estimate of every fund in the book's revenue report, its GRAND TOTAL: taxes, fees, intergovernmental revenue, interest, transfers in from other funds, applied fund balance and debt proceeds. The report counts more funds than the Budget Overview.",
  gfRevenue:
    "Budgeted revenue estimate of the General Fund (fund 0001) in the revenue report, by revenue category (to TOTAL GENERAL FUND), including applied fund balance and operating transfers in. It does not include the G/F - State Tort Fund, which the Budget Overview adds to the General Fund.",
};

const BASIS_KEYS = {
  departments: "jackson-expenditure-report-grand-total",
  allRevenue: "jackson-revenue-report-grand-total",
  gfRevenue: "jackson-revenue-report-general-fund",
};

/** Display names for the revenue categories the report cuts short. The printed label is kept. */
const CATEGORY_NAMES: Record<string, string> = {
  "Total Intergovernmental-Fe": "Intergovernmental: Federal",
  "Total Intergovernmental-St": "Intergovernmental: State",
  "Total Intergovernmental-Lo": "Intergovernmental: Local",
  "Total Admissions, Fees, Re": "Admissions and Fees",
  "Total Interest Earned on I": "Interest Earned",
  "Total Other Revenues(5400-": "Other Revenues",
  "Total Fines and Forfeiture": "Fines and Forfeitures",
};

/** Department names as the book's table of contents gives them; the report cuts some short. */
const DEPARTMENT_NAMES: Record<string, string> = {
  "Total Human and Cultural Svc": "Human and Cultural Services",
  "Total General Govt": "General Government",
  "Total Planning and Developme": "Planning and Development",
  "Total Personnel": "Human Resources (Personnel)",
  "Total Parks and Rec": "Parks and Recreation",
  "Total Non-City Department": "Non-City Departments",
};

/** "Debit Service Fund" is the FY 2023-24 and 2024-25 books' spelling of the Debt Service Fund. */
const FUND_NAMES: Record<string, string> = {
  "Debit Service Fund": "Debt Service Fund",
};

/** The header of the "nycy" report's budget-year column, as printed on each page. */
const nycyHeader = (fy: number, projection?: string) =>
  new RegExp(
    `${projection ? `${projection}[\\s\\S]*` : ""}^\\s*${fy - 2}\\s+${fy - 1}\\s+${fy - 1}\\s+${fy - 1}\\s+${fy - 1}\\s+${fy}(\\s+PCT)?\\s*\\n.*\\bACTUAL\\s+ORIG BUD\\s+REVISED BUD\\s+ACTUAL\\s+PROJECTION\\s+ADOPTED\\b`,
    "m",
  );

interface RevenueLayout {
  report: ReportSpec;
  /** The General Fund section's pages, from the first page of the revenue report. */
  generalFundPages: number[];
  grandTotalPage: number;
  /** Department levels the FY 2021-22 report prints inside the General Fund section. */
  skip?: RegExp;
}

interface YearLayout {
  stage: "proposed" | "adopted";
  /** The book the Budget Overview column is read from, and whether it is a later book's restatement. */
  overview: { doc: string; page: number; year: string; columnLabel: string; restated: boolean };
  revenue: RevenueLayout;
  departments?: {
    report: ReportSpec;
    departments: DepartmentTotal[];
    grandTotalPage: number;
  };
}

function nycy(doc: string, fy: number, columnLabel: string, projection?: string): ReportSpec {
  return {
    doc,
    format: "nycy",
    columns: 6,
    column: 5,
    columnLabel,
    header: nycyHeader(fy, projection),
    sign: -1,
  };
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

const LAYOUTS: Record<number, YearLayout> = {
  2025: {
    stage: "proposed",
    overview: {
      doc: "fy2025-proposed",
      page: 5,
      year: "2024-25",
      columnLabel: "Proposed Budget 2024-25",
      restated: false,
    },
    revenue: {
      report: nycy(
        "fy2025-proposed",
        2025,
        "Fiscal Year 2024-2025 Proposed Budget: 2025 ADOPTED",
        "Fiscal Year 2024-2025 Proposed Budget",
      ),
      generalFundPages: range(7, 11),
      grandTotalPage: 137,
    },
  },
  2024: {
    stage: "adopted",
    overview: {
      doc: "fy2024-adopted",
      page: 3,
      year: "2023-24",
      columnLabel: "Adopted Budget 2023-24",
      restated: false,
    },
    revenue: {
      report: nycy("fy2024-adopted", 2024, "2024 ADOPTED"),
      generalFundPages: range(5, 9),
      grandTotalPage: 44,
    },
  },
  2023: {
    stage: "adopted",
    overview: {
      doc: "fy2024-adopted",
      page: 3,
      year: "2022-23",
      columnLabel: "Adopted Budget 2022-23",
      restated: true,
    },
    revenue: {
      report: nycy("fy2023-adopted", 2023, "2023 ADOPTED"),
      generalFundPages: range(6, 10),
      grandTotalPage: 47,
    },
  },
  2022: {
    stage: "adopted",
    overview: {
      doc: "fy2022-adopted",
      page: 7,
      year: "2021-22",
      columnLabel: "Adopted Budget 2021-22",
      restated: false,
    },
    revenue: {
      report: nycy("fy2022-adopted", 2022, "2022 ADOPTED"),
      generalFundPages: range(10, 14),
      grandTotalPage: 68,
      skip: /^TOTAL UNDEFINED (DEPT|DIV_FUNCTION)$/,
    },
    departments: {
      report: { ...nycy("fy2022-adopted", 2022, "2022 ADOPTED"), sign: 1 },
      grandTotalPage: 274,
      departments: [
        { header: "ADMINISTRATION", label: "TOTAL ADMINISTRATION", page: 80 },
        { header: "HUMAN AND CULTURAL SVCS", label: "TOTAL HUMAN AND CULTURAL SVC", page: 99 },
        { header: "FIRE DEPARTMENT", label: "TOTAL FIRE DEPARTMENT", page: 110 },
        { header: "POLICE DEPARTMENT", label: "TOTAL POLICE DEPARTMENT", page: 130 },
        { header: "PUBLIC WORKS", label: "TOTAL PUBLIC WORKS", page: 192 },
        { header: "GENERAL GOVT", label: "TOTAL GENERAL GOVT", page: 214 },
        { header: "MUNICIPAL CLERK", label: "TOTAL MUNICIPAL CLERK", page: 218 },
        // PDF page 255 repeats report page 178 from an earlier run (October 21, 2021) with the same
        // adopted figures; the November 5, 2021 run's page (PDF page 254) is read.
        {
          header: "PLANNING AND DEVELOPMENT",
          label: "TOTAL PLANNING AND DEVELOPME",
          page: 254,
        },
        { header: "PERSONNEL", label: "TOTAL PERSONNEL", page: 259 },
        { header: "PARKS AND REC", label: "TOTAL PARKS AND REC", page: 274 },
        { header: "NON-CITY DEPARTMENT", label: "TOTAL NON-CITY DEPARTMENT", page: 277 },
        // The department's total is the page's last "TOTAL DEBT SERVICE" row; the rows above it
        // are the debt service object totals of single funds.
        { header: "DEBT SERVICE", label: "TOTAL DEBT SERVICE", page: 285, which: "last" },
        { header: "EMPLOYEE BENEFITS", label: "TOTAL EMPLOYEE BENEFITS", page: 288 },
      ],
    },
  },
  2021: {
    stage: "adopted",
    overview: {
      doc: "fy2021-adopted",
      page: 3,
      year: "2020-21",
      columnLabel: "Adopted Budget 2020-21",
      restated: false,
    },
    revenue: {
      report: {
        doc: "fy2021-adopted",
        format: "bb",
        columns: 5,
        column: 4,
        columnLabel: "FY'2 Adopted Bgt",
        header:
          /REPORT TEMPLATE: ADOPTED REVENUE[\s\S]*FY'19\s+FY'20\s+FY'20\s+FY'20\s+FY'2\s*\n\s*Actuals\s+Adopted Budget\s+Final Budget\s+Actuals\s+Adopted Bgt/,
        sign: 1,
      },
      generalFundPages: range(5, 11),
      grandTotalPage: 152,
    },
  },
};

const bookFor = (id: string): Book => {
  const b = BOOKS.find((x) => x.id === id);
  if (!b) throw new Error(`No book ${id}`);
  return b;
};

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2025-proposed": [
    "Every fund this proposal shares with the FY 2025-26 Adopted Budget's revenue report has the same figure there in the \"2025 ORIG BUD\" (original budget) column, the General Fund's $132,988,134 included; the two GRAND TOTALs differ ($341,159,630 here, $340,180,711 there) only because the later report leaves out the NCSC Senior Aides ($545,359) and NLC-Municipal Reimagining ($444,353) funds and restates a bond fund ($10,793). So, as printed, the City Council adopted the revenue estimates of this proposal unchanged. The book's report pages were printed on October 9 and 21, 2024, after the fiscal year began; it is recorded as the proposal because its title, its Budget Overview column and the City's listing all call it the proposed budget.",
    'The revenue report heads its budget-year column "2025 ADOPTED", the financial system\'s fixed name for that column in every book; the stage is the edition\'s (the report\'s projection is named "Fiscal Year 2024-2025 Proposed Budget"), and the column is recorded with that name in front.',
  ],
  "fy2023-adopted": [
    "The FY 2022-23 Adopted Budget's Budget Overview and expenditure pages are scanned images, which this pipeline does not read, so the spending figures are the FY 2023-24 Adopted Budget's Budget Overview, \"Adopted Budget 2022-23\" column: a restatement in the next year's book (role prior_year_restated). The revenue figures are read from the FY 2022-23 book itself, whose revenue report is text.",
    "Both match: the FY 2022-23 book's General Fund revenue ($122,095,358) is the FY 2023-24 book's \"2023 ORIG BUD\" figure.",
  ],
  "fy2024-adopted": [
    'The Budget Overview\'s "Adopted Budget 2023-24" column is the same in the FY 2024-25 Proposed Budget ($422,129,360 in all), and the revenue report\'s General Fund ($122,519,946) is that book\'s "2024 ORIG BUD" figure, so this book holds the adopted figures, not the proposal.',
  ],
  "fy2022-adopted": [
    "The Budget Overview's total ($401,648,838) and the expenditure report's GRAND TOTAL ($517,527,661) are two different totals of the same adopted budget; the book does not reconcile them, so they are recorded on separate bases and never compared. The revenue report's GRAND TOTAL is also $517,527,661.",
    "The revenue report's General Fund ($116,282,002) is the FY 2022-23 book's \"2022 ORIG BUD\" figure, so this book holds the adopted figures.",
  ],
  "fy2021-adopted": [
    'The FY 2020-21 book prints its revenue report in the "BUDGET BOOK" template, whole dollars with each label on its own line; its budget-year column is headed "FY\'2" over "Adopted Bgt" (the year is cut short in the printed header). Its General Fund ($114,977,553) is the FY 2021-22 book\'s "2021 ORIG BUD" figure, and its Budget Overview total ($423,847,140) is that book\'s "Adopted Budget 2020-21" column.',
  ],
};

function snapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const l = LAYOUTS[fy];
  if (!l) throw new Error(`No layout for fiscal year ${fy}`);
  const overview = overviewTables(ctx, { ...l.overview, aliases: FUND_NAMES });
  const tables: BudgetTable[] = [overview.byFund, overview.generalFund];
  const totals: BudgetTotal[] = [
    totalOf(overview.byFund, BASIS.allSpending),
    totalOf(overview.generalFund, BASIS.gfSpending),
  ];
  if (l.departments) {
    const departments = departmentTable(ctx, {
      ...l.departments.report,
      departments: l.departments.departments,
      grandTotalPage: l.departments.grandTotalPage,
      id: "spending-by-department",
      title: "NEXT YEAR / CURRENT YEAR BUDGET ANALYSIS (expenditures by department)",
      basisKey: BASIS_KEYS.departments,
      aliases: DEPARTMENT_NAMES,
    });
    tables.push(departments);
    totals.push(totalOf(departments, BASIS.departmentSpending));
  }
  const r = l.revenue;
  const reportTitle =
    r.report.format === "nycy"
      ? "NEXT YEAR / CURRENT YEAR BUDGET ANALYSIS (revenues)"
      : "BUDGET BOOK REVENUES FY'21";
  const gfRevenue = generalFundRevenue(ctx, {
    ...r.report,
    pages: r.generalFundPages,
    id: "general-fund-revenue-by-category",
    title: REVENUE(`${reportTitle}: General Fund`),
    basisKey: BASIS_KEYS.gfRevenue,
    ...(r.skip ? { skip: r.skip } : {}),
    aliases: CATEGORY_NAMES,
  });
  tables.push(gfRevenue);
  totals.push(totalOf(gfRevenue, BASIS.gfRevenue));
  totals.push({
    measure: "revenue",
    scope: "all_funds",
    basisKey: BASIS_KEYS.allRevenue,
    basis: BASIS.allRevenue,
    value: grandTotal(ctx, {
      ...r.report,
      page: r.grandTotalPage,
      table: REVENUE(`${reportTitle}: GRAND TOTAL`),
    }),
  });

  const id = `fy${fy}-${l.stage}`;
  const overviewBook = bookFor(l.overview.doc);
  const ownBook = bookFor(id);
  const signNote =
    r.report.sign === -1
      ? [
          "The revenue report prints revenue as negative numbers (credits); they are recorded with the sign reversed, as revenue.",
        ]
      : [];
  return {
    id,
    fiscalYear: fy,
    stage: l.stage,
    stageLabel: l.overview.restated
      ? `Adopted budget: spending as restated in the ${overviewBook.edition} for ${fyLabel(overviewBook.fiscalYear)} ("${l.overview.columnLabel}" column), revenue from the ${fyLabel(fy)} ${ownBook.edition}`
      : l.stage === "proposed"
        ? `Mayor's ${ownBook.edition}`
        : `${ownBook.edition} (City Council)`,
    role: l.overview.restated ? "prior_year_restated" : "budget_year",
    columnLabel: l.overview.columnLabel,
    totals,
    tables,
    notes: [...(SNAPSHOT_NOTES[id] ?? []), ...signNote],
  };
}

const COMMON_NOTES = [
  "Jackson's budget books print no hearing, vote or adoption dates, and the City Council's posted agendas and minutes start in September 2025, after these budgets were adopted, so no dates are recorded. The Mayor presents the budget in the summer and the City Council adopts it by September; the fiscal year starts October 1.",
  "Revenue figures are the books' budgeted revenue estimates, recorded under the lead's ruling and labeled \"Budgeted revenue estimate (...)\"; they are not collections. The General Fund revenue report counts the General Fund alone, while the Budget Overview's Total General Fund adds the G/F - State Tort Fund, so the two General Fund figures are on different bases.",
  "The books print no position counts (FTE), so positions are not recorded.",
];

const CYCLE_NOTES: Record<number, string[]> = {
  2025: [
    "Only the Mayor's proposal is posted for FY 2024-25; the City's listing says \"The FY 2024-25 file is the proposed budget book.\" Its expenditure section has report pages missing (report pages 103 to 124, 128, 129 and 170) and prints no grand total, so spending by department is not recorded.",
  ],
  2024: [
    "The expenditure report's department totals are not recorded: report page 165 (the rest of Human Resources) is missing from the posted book, so the departments do not add up to the report's GRAND TOTAL ($560,855,089).",
  ],
  2023: [
    "The FY 2022-23 Adopted Budget's Budget Overview and its expenditure section are scanned images; see the snapshot's notes.",
  ],
  2021: [
    "The FY 2020-21 expenditure report prints no grand total, so spending by department is not recorded.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (October 1, ${fy - 1} to September 30, ${fy})`,
    cadence: "annual",
    events: [],
    snapshots: [snapshot(ctx, fy)],
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const JACKSON_MS: PlaceBudgetSpec = {
  placeId: "2836000",
  placeName: "Jackson",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) =>
    Object.keys(LAYOUTS)
      .map(Number)
      .sort((a, b) => b - a)
      .map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "The budget is a plan adopted before the year; Census counts what was spent.",
          "The Total Financial Budget includes the water and sewer system (Water/Sewer $56,074,260 operating and Water/Sewage Disposal $59,475,695 capital in the 2022-23 column) and the Transportation Fund ($15,362,896, the City's transit); Census reports water supply and transit as utility spending, outside general expenditure.",
          "The capital budget ($117,951,037 in all, with Capital Project Funds $58,475,342) appropriates projects for the year; Census counts capital outlay when it is spent, and bond and grant funds often carry over.",
          "Federal Grants ($56,173,506) are budgeted at the full award; Census counts only what was spent in the year.",
          "The Employee Benefit Fund ($16,946,573) is an internal service fund whose charges are also budgeted in the funds that pay them, and transfers between funds are budgeted in each fund; Census counts each dollar once.",
          "The Debt Service Fund ($15,792,646) budgets principal as well as interest; Census counts interest as expenditure and principal repayment outside it.",
          "The spending figure is the FY 2023-24 book's restatement of the 2022-23 adopted budget (the FY 2022-23 book's own overview is an image).",
        ],
      },
    ],
    unavailable: null,
  },
};
