// City of Oklahoma City, Oklahoma (4055000): budgets from the Finance Department's budget books on
// www.okc.gov (see ./documents.ts for the URLs and the robots.txt reading). Fiscal year July 1 to
// June 30; "FY 2027" is July 1, 2026 to June 30, 2027.
//
// Stage comes from each book's edition, never from a column heading alone:
// - Adopted: the Adopted Budget books for FY 2022 to FY 2027 (the "Budget Book" links on the
//   Budget and Tax Reports page), each read in its own budget year's "Adopted FY.." column. The
//   prior year's "Adopted" column of a later book is not used: each year's own book is read.
// - Proposed: the City Manager's proposed books for FY 2027 (linked from the April 28, 2026 news
//   release) and FY 2026 (fy26-proposed-budget.pdf), read in their "Proposed FY.." column. The FY
//   2026 adopted book (fy26-adopted-budget.pdf) and the FY 2026 proposed book are different files
//   (different sha256 and sizes; the proposed book was made April 29, 2025, the adopted book July
//   22, 2025), and their summary tables head the budget year's column "Proposed FY26" and "Adopted
//   FY26" respectively. The City's June 3, 2025 adoption release links the proposed file as its
//   "2026 budget book"; it is read as the proposal only.
// - No "Amended" or "Estimated" column is read.
//
// Revenue tables are budgeted revenue estimates, labeled "Budgeted revenue estimate (<table>)" per
// the lead's ruling (docs/budgets-requests.md).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import type { BookRow, BookSpan } from "../lib/book-table.ts";
import { bookTable } from "./books.ts";
import { DOCUMENTS as BOOK_DOCUMENTS, TERMS, bookFor, fyLabel } from "./documents.ts";

const REVENUE = (table: string) => `Budgeted revenue estimate (${table})`;

const BASIS = {
  allSpending:
    "Every appropriated City fund in the budget, as the book's Total All Funds: operating funds (the General Fund, internal service funds, special revenue funds and enterprise funds) and non-operating funds (capital improvement funds such as the MAPS 4 Program Fund, the Debt Service Fund, the Grants Management Fund and others), net of the interfund transfers the Expenditure Summary Table subtracts (transfers between operating funds and transfers to non-operating funds). It includes amounts appropriated from fund balance, so capital funds carry their whole available balance. The City's public trusts (water and wastewater, airports, transit and others) adopt their own budgets and are outside it, apart from the City funds' payments to them.",
  allRevenue:
    'Budgeted revenue estimate of every appropriated City fund, as the book\'s Revenue Overview totals it: taxes, fees and charges, transfers in, other revenue and federal grants, plus the fund balance appropriated (its own line, "Fund Balance"). The total equals Total All Funds expenditures.',
  gfSpending:
    "The General Fund's operating budget by department, as the General Fund Budget by Department table prints it, including Non-Departmental Operating (citywide costs and transfers out). The General Fund's non-operating component (\"General Fund - MAPS 4\", the transfer of the MAPS 4 sales tax to the MAPS 4 Program Fund) is outside it.",
  gfRevenue:
    "Budgeted revenue estimate of the General Fund's operating budget, as the Revenue Detail Table's \"Total General Fund - Operating\": its category totals (taxes, franchise and utility fees, licenses and permits, administrative charges, other service charges, fines, other revenue, transfers) plus any fund balance appropriated. The General Fund - MAPS 4 revenue is outside it.",
  positions:
    "Budgeted positions by department, all funds, as the Budgeted Positions by Department table's Subtotal (grant-funded positions of Planning, Police and, where printed, Fire included). Positions are counted in full-time equivalents to the hundredth as printed. Positions frozen or added below the Subtotal in some books are not included.",
};

/** Funds printed under both operating and non-operating funds (marked "*" in the book). */
const STARRED = /\*\s*$/;

/** Where each table is printed in one book (PDF page indexes). */
interface BookLayout {
  summary: number;
  /** The Revenue Detail Table's General Fund pages, first to the "Total General Fund - Operating" page. */
  gfRevenue: number[];
  positions: number;
  gfByDepartment: number;
  /** The Expenditure Summary Table: operating funds, then non-operating funds. */
  funds: [number, number];
}

const LAYOUT: Record<string, BookLayout> = {
  "fy2027-adopted": {
    summary: 36,
    gfRevenue: [50, 51, 52],
    positions: 65,
    gfByDepartment: 67,
    funds: [68, 69],
  },
  "fy2027-proposed": {
    summary: 35,
    gfRevenue: [49, 50, 51],
    positions: 64,
    gfByDepartment: 66,
    funds: [67, 68],
  },
  "fy2026-adopted": {
    summary: 36,
    gfRevenue: [50, 51, 52],
    positions: 65,
    gfByDepartment: 67,
    funds: [68, 69],
  },
  "fy2026-proposed": {
    summary: 35,
    gfRevenue: [49, 50, 51],
    positions: 64,
    gfByDepartment: 66,
    funds: [67, 68],
  },
  "fy2025-adopted": {
    summary: 37,
    gfRevenue: [51, 52, 53],
    positions: 66,
    gfByDepartment: 68,
    funds: [69, 70],
  },
  "fy2024-adopted": {
    summary: 39,
    gfRevenue: [53, 54, 55],
    positions: 68,
    gfByDepartment: 70,
    funds: [71, 72],
  },
  "fy2023-adopted": {
    summary: 38,
    gfRevenue: [52, 53, 54],
    positions: 67,
    gfByDepartment: 69,
    funds: [70, 71],
  },
  "fy2022-adopted": {
    summary: 37,
    gfRevenue: [51, 52, 53],
    positions: 66,
    gfByDepartment: 68,
    funds: [69, 70],
  },
};

const yy = (fy: number) => String(fy).slice(2);
const word = (stage: BudgetStage) => (stage === "adopted" ? "Adopted" : "Proposed");

/** The lower line of the three-column header ("FY25 FY26 FY27"). */
const yearsHeader = (fy: number) =>
  new RegExp(`^FY${yy(fy - 2)}\\s+FY${yy(fy - 1)}\\s+FY${yy(fy)}$`);

const FUND_SUBTOTALS =
  /^(Total (General Operating|Special Revenue|Enterprise|Operating|Capital Improvement|Other Non-Operating|Non-Operating) Funds|Subtotal (Operating|All) Funds)$/;
const FUND_HEADINGS =
  /^(Operating Funds|General Operating Funds|Special Revenue Funds|Enterprise Funds|Non-Operating Funds|Capital Improvement Funds|Other Non-Operating Funds|\* Indicates .*)$/;

function tables(ctx: PlaceContext, fy: number, stage: BudgetStage): BudgetTable[] {
  const book = bookFor(fy, stage);
  const doc = book.id;
  const l = LAYOUT[doc];
  if (!l) throw new Error(`No layout for ${doc}`);
  const header = yearsHeader(fy);
  const columnLabel = `${word(stage)} FY${yy(fy)}`;
  const common = { column: 2, columnLabel };
  const one = (page: number, start: RegExp = header): BookSpan[] => [{ page, start }];
  const fundSection = (r: BookRow, printedTwice: boolean) =>
    STARRED.test(r.label) || printedTwice
      ? r.page === l.funds[0]
        ? "operating"
        : "non-operating"
      : null;
  return [
    bookTable(ctx, doc, {
      ...common,
      id: "spending-by-category",
      title:
        "Consolidated Overview, Revenue and Expenditure Summary for All Funds: Expenditure Overview",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: "okc-all-funds",
      spans: one(l.summary, /^Expenditure Overview$/),
      end: /^Total Expenditures$/,
    }),
    bookTable(ctx, doc, {
      ...common,
      id: "spending-by-fund",
      title: "Expenditure Summary Table (all funds, by fund)",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "okc-all-funds",
      spans: [
        { page: l.funds[0], start: header },
        { page: l.funds[1], start: header },
      ],
      end: /^Total All Funds$/,
      skip: new RegExp(`${FUND_SUBTOTALS.source}|${FUND_HEADINGS.source}`),
      aliases: {},
      section: fundSection,
    }),
    bookTable(ctx, doc, {
      ...common,
      id: "general-fund-by-department",
      title: "General Fund Budget by Department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "okc-general-fund-operating",
      spans: one(l.gfByDepartment, /^General Fund Expenses$/),
      end: /^Total Expenses$/,
    }),
    bookTable(ctx, doc, {
      ...common,
      id: "revenue-by-source",
      title: REVENUE(
        "Consolidated Overview, Revenue and Expenditure Summary for All Funds: Revenue Overview",
      ),
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "okc-all-funds-revenue",
      spans: one(l.summary, /^Revenue Overview$/),
      end: /^Total Revenue$/,
    }),
    bookTable(ctx, doc, {
      ...common,
      id: "general-fund-revenue-by-source",
      title: REVENUE("Revenue Detail Table: General Fund, operating, by category"),
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "okc-general-fund-operating-revenue",
      spans: l.gfRevenue.map((page) => ({ page, start: header })),
      end: /^Total General Fund - Operating\**$/,
      skip: /^(General Operating Funds|General Fund)$/,
      keep: /^(Total (?!General Fund).*|Fund Balance)$/,
      dropPrefix: /^Total /,
    }),
    bookTable(ctx, doc, {
      id: "positions-by-department",
      title: "Budgeted Positions by Department",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: "okc-positions",
      precision: 0.01,
      columns: 5,
      column: 2,
      columnLabel: `FY${yy(fy)} ${word(stage)}`,
      spans: one(
        l.positions,
        new RegExp(`^Department\\s+Adopted\\s+Adopted\\s+${word(stage)}\\s+Change\\s+%$`),
      ),
      end: /^Subtotal$/,
    }),
  ];
}

const BASIS_OF: Record<string, string> = {
  "okc-all-funds": BASIS.allSpending,
  "okc-all-funds-revenue": BASIS.allRevenue,
  "okc-general-fund-operating": BASIS.gfSpending,
  "okc-general-fund-operating-revenue": BASIS.gfRevenue,
  "okc-positions": BASIS.positions,
};

function snapshot(ctx: PlaceContext, fy: number, stage: BudgetStage): BudgetSnapshot {
  const book = bookFor(fy, stage);
  const ts = tables(ctx, fy, stage);
  const totals: BudgetTotal[] = [];
  for (const t of ts)
    if (!totals.some((x) => x.measure === t.measure && x.basisKey === t.basisKey)) {
      const basis = BASIS_OF[t.basisKey];
      if (!basis) throw new Error(`No basis for ${t.basisKey}`);
      totals.push(totalOf(t, basis));
    }
  const stageLabel =
    stage === "adopted"
      ? `${fyLabel(fy)} Adopted Budget (adopted by the City Council)`
      : `${fyLabel(fy)} City Manager's Proposed Budget`;
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel,
    role: "budget_year",
    columnLabel: `${word(stage)} FY${yy(fy)}`,
    totals,
    tables: ts,
    notes: [
      `Read from ${book.title}; the stage is the book's edition. Every figure is from the budget year's "${word(stage)} FY${yy(fy)}" column (the header prints "${word(stage)}" over "FY${yy(fy)}"); the positions table heads it "FY${yy(fy)} ${word(stage)}".`,
      'The all-funds tables (the Consolidated Overview and the Expenditure Summary Table) print the same total. The Expenditure Summary Table lists each fund once for its operating part and, for funds marked "*", again for its non-operating part (named "(operating)" and "(non-operating)" here); its two "Less Interfund Transfers" rows are negative lines, as printed.',
      "The book prints no all-funds table by department: the General Fund is shown by department and all funds by fund and by category.",
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// Dates: the City's news releases on www.okc.gov.

const NEWS = "https://www.okc.gov/News-articles";

function news(id: string, fy: number, title: string, path: string): DocumentSpec {
  return {
    id,
    title: `City of Oklahoma City news release: ${title}`,
    publisher: "City of Oklahoma City, Oklahoma (Office of Public Information and Marketing)",
    url: `${NEWS}/${path}`,
    format: "html",
    file: `${id}.html`,
    coversYear: fy,
    terms: TERMS,
  };
}

const NEWS_DOCS = {
  hearings2027: news(
    "news-fy2027-hearings",
    2027,
    "Oklahoma City budget hearings begin April 28 (April 24, 2026)",
    "Oklahoma-City-budget-hearings-begin-April-28",
  ),
  proposed2027: news(
    "news-fy2027-proposed",
    2027,
    "Residents can weigh in on OKC's proposed 2027 budget through May 19 (April 28, 2026)",
    "Residents-can-weigh-in-on-OKC%E2%80%99s-proposed-2027-budget-through-May-19",
  ),
  adopted2027: news(
    "news-fy2027-adopted",
    2027,
    "Oklahoma City Council adopts 2027 budget (June 2, 2026)",
    "Oklahoma-City-Council-adopts-2027-budget",
  ),
  adopted2026: news(
    "news-fy2026-adopted",
    2026,
    "Oklahoma City Council adopts 2026 budget (June 3, 2025)",
    "Oklahoma-City-Council-adopts-2026-budget",
  ),
  hearings2025: news(
    "news-fy2025-hearings",
    2025,
    "Oklahoma City budget hearings begin April 30 (April 25, 2024)",
    "Oklahoma-City-budget-hearings-begin-April-30",
  ),
  proposed2025: news(
    "news-fy2025-proposed",
    2025,
    "Residents can weigh in on OKC's proposed 2025 budget through June 4 (April 30, 2024)",
    "Residents-can-weigh-in-on-OKC%E2%80%99s-proposed-2025-budget-through-June-4",
  ),
  adopted2025: news(
    "news-fy2025-adopted",
    2025,
    "Oklahoma City Council adopts 2025 budget (June 4, 2024)",
    "Oklahoma-City-Council-adopts-2025-budget",
  ),
  proposed2024: news(
    "news-fy2024-proposed",
    2024,
    "Residents have through June 4 to weigh in on OKC's proposed 2024 budget (May 31, 2023)",
    "Residents-have-through-June-4-to-weigh-in-on-OKC%E2%80%99s-proposed-2024-budget",
  ),
  adopted2024: news(
    "news-fy2024-adopted",
    2024,
    "Oklahoma City Council adopts 2024 budget (June 6, 2023)",
    "Oklahoma-City-Council-adopts-2024-budget",
  ),
} satisfies Record<string, DocumentSpec>;

function ev(
  ctx: PlaceContext,
  doc: DocumentSpec,
  e: Pick<BudgetEvent, "kind" | "date" | "label" | "status">,
  quote: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    ...e,
    receipt: {
      doc: doc.id,
      page: null,
      pageLabel: "news release",
      table: doc.title.replace(/^City of Oklahoma City news release: /, ""),
      row: null,
      column: null,
      quote,
    },
  });
}

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const n = NEWS_DOCS;
  if (fy === 2027)
    return [
      ev(
        ctx,
        n.proposed2027,
        {
          kind: "proposed_released",
          date: "2026-04-28",
          label:
            "City Manager Craig Freeman's proposed budget presented to the City Council (budget hearings begin; proposed budget book posted)",
          status: "held",
        },
        "proposed budget was presented to the City Council on April 28",
      ),
      ev(
        ctx,
        n.proposed2027,
        {
          kind: "hearing",
          date: "2026-05-12",
          label:
            "City Council budget presentations: Development Services, Parks and Recreation and Public Works",
          status: "scheduled",
        },
        "May 12: Development Services, Parks and Recreation and Public Works",
      ),
      ev(
        ctx,
        n.proposed2027,
        {
          kind: "hearing",
          date: "2026-05-26",
          label:
            "City Council budget presentations: Information Technology, Municipal Courts, Utilities and Airports",
          status: "scheduled",
        },
        "May 26: Information Technology, Municipal Courts, Utilities and Airports",
      ),
      ev(
        ctx,
        n.adopted2027,
        {
          kind: "adopted",
          date: "2026-06-02",
          label:
            'City Council adopts the FY 2027 budget (the release, published Tuesday, June 2, 2026, says the Council adopted it "on Tuesday")',
          status: "held",
        },
        "On Tuesday, the Oklahoma City Council adopted City Manager Craig Freeman",
      ),
      ev(
        ctx,
        n.hearings2027,
        {
          kind: "fiscal_year_start",
          date: "2026-07-01",
          label: "Fiscal year 2027 begins",
          status: "scheduled",
        },
        "FY 2027 begins July 1.",
      ),
    ];
  if (fy === 2026)
    return [
      ev(
        ctx,
        n.adopted2026,
        {
          kind: "adopted",
          date: "2025-06-03",
          label:
            'City Council adopts the FY 2026 budget (the release, published Tuesday, June 3, 2025, says the Council adopted it "on Tuesday")',
          status: "held",
        },
        "On Tuesday, the Oklahoma City Council adopted City Manager Craig Freeman",
      ),
    ];
  if (fy === 2025)
    return [
      ev(
        ctx,
        n.proposed2025,
        {
          kind: "proposed_released",
          date: "2024-04-30",
          label:
            "City Manager Craig Freeman's proposed budget presented to the City Council (budget hearings begin; proposed budget book posted)",
          status: "held",
        },
        "were presented to Oklahoma City Council on April 30.",
      ),
      ev(
        ctx,
        n.proposed2025,
        {
          kind: "hearing",
          date: "2024-05-28",
          label: "Public hearing on the budget at the City Council",
          status: "scheduled",
        },
        "A public hearing on the budget will also take place on May 28.",
      ),
      ev(
        ctx,
        n.adopted2025,
        {
          kind: "adopted",
          date: "2024-06-04",
          label:
            'City Council adopts the FY 2025 budget (the release, published Tuesday, June 4, 2024, says the Council adopted it "on Tuesday")',
          status: "held",
        },
        "The Oklahoma City Council on Tuesday adopted the City Manager",
      ),
      ev(
        ctx,
        n.hearings2025,
        {
          kind: "fiscal_year_start",
          date: "2024-07-01",
          label: "Fiscal year 2025 begins",
          status: "scheduled",
        },
        "FY 2025 begins July 1.",
      ),
    ];
  if (fy === 2024)
    return [
      ev(
        ctx,
        n.proposed2024,
        {
          kind: "proposed_released",
          date: "2023-05-02",
          label: "City Manager Craig Freeman's proposed budget presented to the City Council",
          status: "held",
        },
        "proposed budget was presented to Oklahoma City Council on May 2.",
      ),
      ev(
        ctx,
        n.adopted2024,
        {
          kind: "adopted",
          date: "2023-06-06",
          label:
            'City Council adopts the FY 2024 budget (the release is posted 06/06/2023, a Tuesday, and says the Council adopted it "on Tuesday")',
          status: "held",
        },
        "The Oklahoma City Council on Tuesday adopted the City Manager",
      ),
    ];
  return [];
}

const CYCLES: Record<number, BudgetStage[]> = {
  2027: ["proposed", "adopted"],
  2026: ["proposed", "adopted"],
  2025: ["adopted"],
  2024: ["adopted"],
  2023: ["adopted"],
  2022: ["adopted"],
};

const COMMON_NOTES = [
  "Oklahoma City's budget is proposed by the City Manager and adopted by the City Council for every appropriated City fund, operating and non-operating (capital funds included), under the Oklahoma Municipal Budget Act. The City's public trusts adopt their own budgets and are outside these figures.",
  'The books\' "operating budget" (the Expenditure Summary Table\'s "Total Operating Funds", after transfers between operating funds), which the City\'s releases quote, is a part of the all-funds total recorded here; it is not recorded separately.',
  "Revenue tables are the books' budgeted revenue estimates, recorded under the lead's ruling and labeled \"Budgeted revenue estimate (...)\"; the all-funds revenue includes the fund balance appropriated, as the book prints it. They are not collections.",
];

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "The proposal and adoption dates are from the City's news releases. The proposal's all-funds total equals the adopted total ($2,116,632,648); the adopted book moves amounts between categories and raises the General Fund operating budget from $638,929,915 to $638,945,486.",
  ],
  2026: [
    "The FY 2026 Adopted Budget book prints the same figures as the City Manager's proposed book in every table read here (only the column headings and the typesetting differ), so the proposed and adopted snapshots are equal; each is read from its own edition.",
    'The City\'s June 3, 2025 release "Oklahoma City Council adopts 2026 budget" links fy26-proposed-budget.pdf as its "2026 budget book"; that file is the City Manager\'s proposal (its tables print "Proposed FY26") and is read only for the proposed snapshot. The adopted snapshot is read from fy26-adopted-budget.pdf (the Budget and Tax Reports page\'s FY 2026 Budget Book), whose tables print "Adopted FY26". No City release dated the FY 2026 proposal was found, so the proposal\'s date is not recorded.',
  ],
  2025: [
    "Only the adopted book is posted for FY 2025; the proposed book is not linked from the City's pages read.",
  ],
  2024: [
    "Only the adopted book is posted for FY 2024; the proposed book is not linked from the City's pages read.",
  ],
  2023: [
    'Only the adopted book is posted for FY 2023. The City\'s adoption release ("Oklahoma City Council adopts 2023 budget", published June 8, 2022) says the Council adopted the budget "on Tuesday" without a date; no date is recorded.',
  ],
  2022: [
    "Only the adopted book is posted for FY 2022, and no City release about its adoption was found; no dates are recorded.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const stages = CYCLES[fy];
  if (!stages) throw new Error(`No cycle for FY ${fy}`);
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots: stages.map((s) => snapshot(ctx, fy, s)),
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const DOCUMENTS: DocumentSpec[] = [...BOOK_DOCUMENTS, ...Object.values(NEWS_DOCS)];

export const OKLAHOMA_CITY: PlaceBudgetSpec = {
  placeId: "4055000",
  placeName: "Oklahoma City",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) =>
    Object.keys(CYCLES)
      .map(Number)
      .sort((a, b) => b - a)
      .map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "The budget is a plan adopted before the year; Census counts what was spent.",
          "The all-funds budget appropriates fund balance (FY 2024 adopted: $558,435,577, the Revenue Overview's \"Fund Balance\" line), so capital funds such as the MAPS 4 Program Fund carry their whole available balance as budget authority, much of it spent in later years; Census counts the year's spending only.",
          "Transfers: the budget subtracts the interfund transfers its Expenditure Summary Table lists (among operating funds, including the payments into the internal service fund, and to non-operating funds), as Census also counts each dollar once.",
          "Debt service: the Debt Service Fund's principal payments are in the budget; Census counts interest as expenditure and principal outside it.",
          "The City's public trusts (Oklahoma City Water Utilities Trust, Oklahoma City Airport Trust, the Central Oklahoma Transportation and Parking Authority and others) adopt their own budgets outside this book; Census may count some of their spending as the City's, and reports water supply and transit outside general expenditure.",
        ],
      },
    ],
    unavailable: null,
  },
};
