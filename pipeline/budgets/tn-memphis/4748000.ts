// City of Memphis, Tennessee (4748000): operating budgets from the Division of Finance's books on
// memphistn.gov (see ./documents.ts for the URLs and the robots.txt reading). Fiscal year July 1 to
// June 30; "FY 2027" is July 1, 2026 to June 30, 2027.
//
// Stage comes from each book's edition, never from a column heading alone:
// - Adopted: the Adopted Budget Books (FY 2023, FY 2024, FY 2025, FY 2027), read in their budget
//   year's "Adopted" column. FY 2026's own adopted book is not posted (the site's document library
//   has none; its "FY26 Proposed Operating Budget" entry links the FY26 proposed CIP book), so FY
//   2026's adopted figures are the FY 2027 Adopted Budget Book's "FY 2026 Adopted" column, a
//   labeled restatement (role prior_year_restated).
// - Proposed: the Mayor's Proposed Operating Budgets (FY 2022, FY 2024, FY 2025, FY 2027), read in
//   their "FY.. Proposed" / "FY.. Proposed Budget" column. They print the General Fund only (by
//   division, by category, revenue by category) plus four other funds' summaries, so the proposed
//   snapshots are General Fund snapshots. The site's "FY22 Adopted Budget Book" entry links a copy of
//   the FY2022 Operating Proposed Budget (the same bytes), so FY 2022 has a proposal only.
//
// Revenue tables are budgeted revenue estimates, labeled "Budgeted revenue estimate (<table>)" per
// the lead's ruling (docs/budgets-requests.md).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import type { BookSpan, BookTableSpec } from "../lib/book-table.ts";
import { bookTable, pageLabelOf } from "./books.ts";
import { DOCUMENTS, HEARING_SCHEDULE_2027, bookFor, fyLabel } from "./documents.ts";

const REVENUE = (table: string) => `Budgeted revenue estimate (${table})`;

const BASIS = {
  allSpending:
    "All appropriated funds in the operating budget (General Fund, special revenue, debt service, enterprise, internal service and fiduciary funds), as the book's Budget Summary All Funds totals them: transfers between funds, internal service funds (fleet, health insurance) and the trust funds' benefit payments are counted in each fund that budgets them, and amounts budgeted as contributed to fund balance are included. The Capital Improvement Program's appropriations are outside it.",
  allRevenue:
    "Budgeted revenue estimate of all appropriated funds in the operating budget, as the book's Budget Summary All Funds totals it: transfers in from other funds, internal service charges, employee and employer contributions to the trust funds and budgeted bond proceeds are included; use of fund balance is not.",
  gfSpending:
    "General Fund expenditures, including its transfers out to other funds and the expense recovery (a negative line) the book nets against them.",
  gfRevenue:
    "Budgeted revenue estimate of the General Fund, including transfers in from other funds (in-lieu-of-tax payments from MLGW and the Sewer fund among them).",
  gfSpendingProposed:
    "General Fund expenditures in the Mayor's proposed operating budget, including transfers out and net of expense recovery.",
  gfRevenueProposed:
    "Budgeted revenue estimate of the General Fund in the Mayor's proposed operating budget, including transfers in and any contribution from fund balance the exhibit lists.",
  positionsAll:
    "Authorized complement (budgeted positions, a count of positions, not FTE hours) of every fund that has staff, as the Authorized Complement Summary lists it: the General Fund by division and the other funds by fund.",
  positionsGf: "Authorized complement of the General Fund, by division.",
};

interface AdoptedLayout {
  doc: string;
  /** The budget year's column (0-based) and its header as printed. */
  column: number;
  columnLabel: string;
  tables: BookTableSpec[];
  positions?: { page: number; column: number; columnLabel: string } | { skip: string };
}

const SKIP_HEADINGS =
  /^(Revenue Source|Expense Objects|Expenditures|Revenues|REVENUE|EXPENDITURES)$/;
const POSITIONS_START = /^Category\s+Adopted\s+Adopted\s+Adopted$/;
const POSITIONS_SUBTOTALS =
  /^(General Fund|Other Funds|Special Revenue Funds|Enterprise Funds|Fiduciary Funds?|Internal Service Funds?)( Total)?$/;

/** The six summary tables of a digital budget book (FY 2024 to FY 2027). */
function digitalBook(
  header: RegExp,
  p: {
    revenueByFund: number[];
    revenueBySource: number[];
    spendingByFund: number[];
    spendingByFunction: number[];
    gfRevenue: number[];
    gfSpending: number[];
  },
  ends: {
    revenueByFund: RegExp;
    revenueBySource: RegExp;
    spendingByFund: RegExp;
    spending: RegExp;
  },
): Omit<BookTableSpec, "column" | "columnLabel">[] {
  const spans = (pages: number[]): BookSpan[] => pages.map((page) => ({ page, start: header }));
  return [
    {
      id: "spending-by-fund",
      title: "Budget Summary All Funds: Expenditures by Fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "memphis-all-funds",
      spans: spans(p.spendingByFund),
      end: ends.spendingByFund,
      skip: SKIP_HEADINGS,
    },
    {
      id: "spending-by-division",
      title: "Budget Summary All Funds: Expenditures by Function",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: "memphis-all-funds",
      spans: spans(p.spendingByFunction),
      end: ends.spending,
      skip: SKIP_HEADINGS,
    },
    {
      id: "general-fund-by-division",
      title: "General Fund Summary: Expenditures by Function",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: "memphis-general-fund",
      spans: spans(p.gfSpending),
      end: ends.spending,
      skip: SKIP_HEADINGS,
    },
    {
      id: "revenue-by-source",
      title: REVENUE("Budget Summary All Funds: Revenues by Source"),
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: "memphis-all-funds-revenue",
      spans: spans(p.revenueBySource),
      end: ends.revenueBySource,
      skip: SKIP_HEADINGS,
    },
    {
      id: "revenue-by-fund",
      title: REVENUE("Budget Summary All Funds: Revenues by Fund"),
      measure: "revenue",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "memphis-all-funds-revenue",
      spans: spans(p.revenueByFund),
      end: ends.revenueByFund,
      skip: SKIP_HEADINGS,
    },
    {
      id: "general-fund-revenue-by-source",
      title: REVENUE("General Fund Summary: Revenues by Source"),
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "memphis-general-fund-revenue",
      spans: spans(p.gfRevenue),
      end: ends.revenueBySource,
      skip: SKIP_HEADINGS,
    },
  ];
}

const withColumn = (
  tables: Omit<BookTableSpec, "column" | "columnLabel">[],
  column: number,
  columnLabel: string,
): BookTableSpec[] => tables.map((t) => ({ ...t, column, columnLabel }));

const FY27_TABLES = digitalBook(
  /^Category\s+FY 2025 Actual\s+FY 2026 Adopted\s+FY 2026 Estimated\s+FY 2027 Adopted$/,
  {
    revenueByFund: [109, 110],
    revenueBySource: [111, 112],
    spendingByFund: [113, 114],
    spendingByFunction: [115, 116],
    gfRevenue: [121, 122],
    gfSpending: [123, 124],
  },
  {
    revenueByFund: /^Total Revenues$/,
    revenueBySource: /^Total Revenues$/,
    spendingByFund: /^Total Expenditures$/,
    spending: /^Total Expenditures$/,
  },
);

const FY27_POSITIONS_SKIP =
  "Positions are left out of the FY 2027 adopted snapshot: in the FY27 Adopted Budget Book's Authorized Complement Summary (printed page 105) the FY27 Adopted column's General Fund divisions add up to 6,850 and its other funds to 1,217, but the book prints a General Fund Total of 6,854, an Other Funds Total of 1,215 and an All Funds Total of 8,065, so the table does not add up.";

const ADOPTED: Record<number, AdoptedLayout> = {
  2027: {
    doc: "fy2027-adopted",
    column: 3,
    columnLabel: "FY 2027 Adopted",
    tables: withColumn(FY27_TABLES, 3, "FY 2027 Adopted"),
    positions: { skip: FY27_POSITIONS_SKIP },
  },
  2026: {
    doc: "fy2027-adopted",
    column: 1,
    columnLabel: "FY 2026 Adopted",
    tables: withColumn(FY27_TABLES, 1, "FY 2026 Adopted"),
    positions: { page: 105, column: 1, columnLabel: "FY26 Adopted" },
  },
  2025: {
    doc: "fy2025-adopted",
    column: 3,
    columnLabel: "FY2025 Adopted",
    tables: withColumn(
      digitalBook(
        /^Name\s+FY2023 Actual\s+FY2024 Adopted\s+FY2024 Estimated\s+FY2025 Adopted$/,
        {
          revenueByFund: [84],
          revenueBySource: [86],
          spendingByFund: [87],
          spendingByFunction: [89],
          gfRevenue: [93],
          gfSpending: [94],
        },
        {
          revenueByFund: /^Total:$/,
          revenueBySource: /^Total Revenue Source:$/,
          spendingByFund: /^Total:$/,
          spending: /^Total Expenditures:$/,
        },
      ),
      3,
      "FY2025 Adopted",
    ),
    positions: { page: 80, column: 2, columnLabel: "FY25 Adopted" },
  },
  2024: {
    doc: "fy2024-adopted",
    column: 3,
    columnLabel: "FY2024 Adopted",
    tables: withColumn(
      digitalBook(
        /^Name\s+FY2022 Actual\s+FY2023 Adopted\s+FY2023 Estimated\s+FY2024 Adopted$/,
        {
          revenueByFund: [81],
          revenueBySource: [82, 83],
          spendingByFund: [84],
          spendingByFunction: [85, 86],
          gfRevenue: [89],
          gfSpending: [90],
        },
        {
          revenueByFund: /^Total:$/,
          revenueBySource: /^Total Revenue Source:$/,
          spendingByFund: /^Total:$/,
          spending: /^Total Expenditures:$/,
        },
      ),
      3,
      "FY2024 Adopted",
    ),
    positions: {
      skip: 'Positions are left out of the FY 2024 adopted snapshot: on the Authorized Complement Summary (printed page 77) the text layer runs the Housing and Community Development label into its first figure ("Housing and Community Development66"), so the row cannot be read with confidence.',
    },
  },
  2023: {
    doc: "fy2023-adopted",
    column: 3,
    columnLabel: "FY23 Adopted",
    tables: [
      {
        id: "spending-by-category",
        title: "Budget Summary All Funds: Expenditures",
        measure: "spending",
        scope: "all_funds",
        dimension: "category",
        basisKey: "memphis-all-funds",
        spans: [{ page: 62, start: /^Total revenues\s/ }],
        // "Pension Expense" prints figures for FY21 to FY22 Forecast only; its FY23 Adopted cell is
        // blank (the column adds up to the printed total without it).
        skip: /^(EXPENDITURES|Pension Expense)$/,
        end: /^Total expenditures$/,
        column: 3,
        columnLabel: "FY23 Adopted",
      },
      {
        id: "general-fund-by-category",
        title: "General Fund Summary: Expenditures",
        measure: "spending",
        scope: "general_fund",
        dimension: "category",
        basisKey: "memphis-general-fund",
        spans: [{ page: 64, start: /^Total revenues\*\s/ }],
        skip: /^EXPENDITURES$/,
        end: /^Total expenditures\*\*$/,
        column: 3,
        columnLabel: "FY23 Adopted",
      },
      {
        id: "revenue-by-source",
        title: REVENUE("Budget Summary All Funds: Revenue"),
        measure: "revenue",
        scope: "all_funds",
        dimension: "source",
        basisKey: "memphis-all-funds-revenue",
        spans: [{ page: 62, start: /^Actual\s+Adopted\s+Forecast\s+Adopted$/ }],
        skip: /^REVENUE$/,
        end: /^Total revenues$/,
        column: 3,
        columnLabel: "FY23 Adopted",
      },
      {
        id: "general-fund-revenue-by-source",
        title: REVENUE("General Fund Summary: Revenue"),
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: "memphis-general-fund-revenue",
        spans: [{ page: 64, start: /^Actual\s+Adopted\s+Forecast\s+Adopted$/ }],
        skip: /^REVENUE$/,
        end: /^Total revenues\*$/,
        column: 3,
        columnLabel: "FY23 Adopted",
      },
    ],
    positions: {
      skip: "Positions are left out of the FY 2023 adopted snapshot: on the Authorized Complement Summary (printed page 103) pdfplumber's second reading does not confirm several of the FY23 Adopted figures (City Council 28, Housing and Community Development 63, Information Technology 80, Healthcare Fund 11), so the table cannot be confirmed by both readings.",
    },
  },
};

const SNAPSHOT_NOTES: Record<string, string[]> = {
  "fy2023-adopted": [
    'The FY23 Adopted Budget Book\'s summaries are by category, not by division. Its All Funds expenditures list "Pension Expense" with figures for FY21 to the FY22 forecast and a blank FY23 Adopted cell; the row is read as no FY 2023 amount (the column adds up to the printed total without it).',
    'The FY23 book\'s General Fund totals leave out contributions to and from fund balance (its footnotes: "Total revenues do not include contribution from fund balance", "Total expenditures do not include contribution to fund balance").',
  ],
  "fy2026-adopted": [
    'FY 2026\'s own adopted budget book is not posted on memphistn.gov; these figures are the "FY 2026 Adopted" column of the FY27 Adopted Budget Book (and the "FY26 Adopted" column of its Authorized Complement Summary), as that book restates them. Books restate prior years, so they can differ from the FY 2026 book as adopted: the FY2027 Mayor\'s Proposed Operating Budget\'s "FY26 Adopted Budget" column, for example, prints General Fund expenditures of $887,797,397, which includes $4,662,536 of contribution to fund balance ("Unallocated") that this restatement does not.',
  ],
};

function adoptedSnapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const l = ADOPTED[fy];
  if (!l) throw new Error(`No adopted layout for FY ${fy}`);
  const restated = l.doc !== `fy${fy}-adopted`;
  const book = bookFor(restated ? fy + 1 : fy, "adopted");
  const tables: BudgetTable[] = l.tables.map((t) => bookTable(ctx, l.doc, t));
  const notes = [
    restated
      ? `Adopted figures as restated in the ${book.edition} (${book.title}), column "${l.columnLabel}".`
      : `Read from the ${book.edition} (${book.title}); the stage is the book's edition.`,
  ];
  const pos = l.positions;
  if (pos && "skip" in pos) notes.push(pos.skip);
  else if (pos) {
    const spans = [{ page: pos.page, start: POSITIONS_START }];
    const common = {
      measure: "positions" as const,
      columns: 3,
      column: pos.column,
      columnLabel: pos.columnLabel,
      precision: 0.01,
      spans,
    };
    tables.push(
      bookTable(ctx, l.doc, {
        ...common,
        id: "positions-all-funds",
        title: "Authorized Complement Summary",
        scope: "all_funds",
        dimension: "department",
        basisKey: "memphis-complement",
        end: /^All Funds Total$/,
        skip: POSITIONS_SUBTOTALS,
      }),
      bookTable(ctx, l.doc, {
        ...common,
        id: "positions-general-fund",
        title: "Authorized Complement Summary: General Fund",
        scope: "general_fund",
        dimension: "department",
        basisKey: "memphis-complement-general-fund",
        end: /^General Fund Total$/,
        skip: /^General Fund$/,
      }),
    );
    notes.push(
      "Positions are the Authorized Complement Summary's budgeted positions (a count, not FTE); its all-funds table lists the General Fund by division and the other funds by fund.",
    );
  }
  const basisOf = (t: BudgetTable): string =>
    t.measure === "positions"
      ? t.scope === "all_funds"
        ? BASIS.positionsAll
        : BASIS.positionsGf
      : t.measure === "spending"
        ? t.scope === "all_funds"
          ? BASIS.allSpending
          : BASIS.gfSpending
        : t.scope === "all_funds"
          ? BASIS.allRevenue
          : BASIS.gfRevenue;
  const totals: BudgetTotal[] = [];
  for (const t of tables)
    if (
      !totals.some(
        (x) => x.measure === t.measure && x.scope === t.scope && x.basisKey === t.basisKey,
      )
    )
      totals.push(totalOf(t, basisOf(t)));
  return {
    id: `fy${fy}-adopted`,
    fiscalYear: fy,
    stage: "adopted",
    stageLabel: restated
      ? `Adopted budget as restated in the ${book.edition} ("${l.columnLabel}" column)`
      : book.edition,
    role: restated ? "prior_year_restated" : "budget_year",
    columnLabel: l.columnLabel,
    totals,
    tables,
    notes: [...notes, ...(SNAPSHOT_NOTES[`fy${fy}-adopted`] ?? [])],
  };
}

interface ProposedLayout {
  /** Exhibit A (revenue), C (expenditure by category), D (expenditure by division) pages. */
  revenue: number;
  category: number;
  division?: number;
  /** The header line of Exhibits A and C, and of Exhibit D. */
  header: RegExp;
  divisionHeader?: RegExp;
  columnLabel: string;
  divisionColumnLabel?: string;
  columns: number;
  column: number;
  revenueEnd: RegExp;
}

const EXHIBIT_HEADER = /^Actual\s+(Adopted\s+)?Budget\s+Forecast\s+Proposed$/;
const EXHIBIT_D_HEADER = /^Actual\s+Adopted Budget\s+Forecast\s+Proposed Budget$/;

const PROPOSED: Record<number, ProposedLayout> = {
  2027: {
    revenue: 7,
    category: 12,
    division: 19,
    header: EXHIBIT_HEADER,
    divisionHeader: EXHIBIT_D_HEADER,
    columnLabel: "FY27 Proposed",
    divisionColumnLabel: "FY27 Proposed Budget",
    columns: 4,
    column: 3,
    revenueEnd: /^Total Revenues$/,
  },
  2025: {
    revenue: 7,
    category: 12,
    division: 18,
    header: EXHIBIT_HEADER,
    divisionHeader: EXHIBIT_D_HEADER,
    columnLabel: "FY25 Proposed",
    divisionColumnLabel: "FY25 Proposed Budget",
    columns: 4,
    column: 3,
    revenueEnd: /^Total Revenues$/,
  },
  2024: {
    revenue: 2,
    category: 6,
    header: /^General Fund (Revenues|Expenditures)\s+FY22 Actuals\s+FY23 Adopted\s+FY24 Proposed$/,
    columnLabel: "FY24 Proposed",
    columns: 3,
    column: 2,
    revenueEnd: /^Total Revenues$/,
  },
  2022: {
    revenue: 7,
    category: 12,
    division: 18,
    header: EXHIBIT_HEADER,
    divisionHeader: EXHIBIT_D_HEADER,
    columnLabel: "FY22 Proposed",
    divisionColumnLabel: "FY22 Proposed Budget",
    columns: 4,
    column: 3,
    revenueEnd: /^Total Revenues$/,
  },
};

const PROPOSED_NOTES: Record<number, string[]> = {
  2025: [
    'This is the FY2025 Operating Proposed Budget posted as "FY25 Proposed Operating and CIP Book" (its exhibits are dated 05/07/2024). The FY25 Adopted Budget Book\'s "FY25 Proposed to Adopted Budget" page starts from a later version of the proposal (General Fund expenditures $880,467,565; the site also posts a "Final Proposed Budget Book as of 6-12-24"), so the two proposals\' figures differ.',
  ],
  2024: [
    'The FY24 Proposed Operating and CIP Book prints General Fund revenue and expenditures by category, and each division\'s detail, but no summary by division. A revised book ("rev20230427 v2") is also posted; the first edition is read. Its General Fund total, $792,000,000, is the "FY24 Proposed" column of the FY24 Adopted Budget Book\'s "FY24 Proposed to Adopted Budget" page.',
  ],
};

function proposedSnapshot(ctx: PlaceContext, fy: number): BudgetSnapshot {
  const l = PROPOSED[fy];
  if (!l) throw new Error(`No proposed layout for FY ${fy}`);
  const book = bookFor(fy, "proposed");
  const doc = book.id;
  const common = { columns: l.columns, column: l.column, columnLabel: l.columnLabel };
  const exhibit = (x: string) => (l.division ? `Exhibit ${x}, ` : "");
  const tables: BudgetTable[] = [];
  if (l.division && l.divisionHeader && l.divisionColumnLabel)
    tables.push(
      bookTable(ctx, doc, {
        ...common,
        columnLabel: l.divisionColumnLabel,
        id: "general-fund-by-division",
        title: "Exhibit D, Expenditure By Division (General Fund)",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "memphis-general-fund-proposed",
        spans: [{ page: l.division, start: l.divisionHeader }],
        end: /^Total Expenditures$/,
        dropPrefix: /^Division\s*[-–]\s*/,
      }),
    );
  tables.push(
    bookTable(ctx, doc, {
      ...common,
      id: "general-fund-by-category",
      title: `${exhibit("C")}General Fund Expenditures by category`,
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: "memphis-general-fund-proposed",
      spans: [{ page: l.category, start: l.header }],
      end: /^Total [Ee]xpenditures$/,
      dropPrefix: /^(\d{3} |Total )/,
    }),
    bookTable(ctx, doc, {
      ...common,
      id: "general-fund-revenue-by-source",
      title: REVENUE(`${exhibit("A")}General Fund Revenue Summary`),
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "memphis-general-fund-revenue-proposed",
      spans: [{ page: l.revenue, start: l.header }],
      end: l.revenueEnd,
      dropPrefix: /^(\d{3} |Total )/,
    }),
  );
  const totals: BudgetTotal[] = [];
  for (const t of tables)
    if (!totals.some((x) => x.measure === t.measure && x.basisKey === t.basisKey))
      totals.push(
        totalOf(t, t.measure === "spending" ? BASIS.gfSpendingProposed : BASIS.gfRevenueProposed),
      );
  return {
    id: `fy${fy}-proposed`,
    fiscalYear: fy,
    stage: "proposed",
    stageLabel: `Mayor's ${book.edition}`,
    role: "budget_year",
    columnLabel: l.divisionColumnLabel ?? l.columnLabel,
    totals,
    tables,
    notes: [
      `Read from the ${book.edition} (${book.title}); the stage is the book's edition. The proposed book prints the General Fund (and four other funds' summaries), not all funds, so this snapshot has General Fund figures only.`,
      ...(PROPOSED_NOTES[fy] ?? []),
    ],
  };
}

function quoted(
  ctx: PlaceContext,
  doc: string,
  page: number,
  table: string,
  e: Pick<BudgetEvent, "kind" | "date" | "label" | "status">,
  quote: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    ...e,
    receipt: {
      doc,
      page,
      pageLabel: pageLabelOf(ctx, doc, page),
      table,
      row: null,
      column: null,
      quote,
    },
  });
}

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const fyStart = (doc: string, page: number, quote: string): BudgetEvent =>
    quoted(
      ctx,
      doc,
      page,
      "City Budget Ordinance",
      {
        kind: "fiscal_year_start",
        date: `${fy - 1}-07-01`,
        label: `Fiscal year ${fyLabel(fy)} begins`,
        status: "held",
      },
      quote,
    );
  if (fy === 2027) {
    const sched = HEARING_SCHEDULE_2027.id;
    return [
      quoted(
        ctx,
        sched,
        2,
        "FY27 Budget Hearing Schedule",
        {
          kind: "hearing",
          date: "2026-05-18",
          label:
            "City Council budget hearings begin (Finance's overview of the CIP and operating budget; division presentations)",
          status: "scheduled",
        },
        "May 18, 2026",
      ),
      quoted(
        ctx,
        sched,
        3,
        "FY27 Budget Hearing Schedule",
        {
          kind: "hearing",
          date: "2026-06-02",
          label: "City Council budget hearings: wrap-up session",
          status: "scheduled",
        },
        "WRAP UP June 2, 2026",
      ),
      quoted(
        ctx,
        "fy2027-adopted",
        24,
        "Tax History of the City",
        {
          kind: "adopted",
          date: "2026-06-23",
          label:
            "City Council passes the FY 2027 tax rate (Ordinance No. 5971 adopts the annual budget and tax rate)",
          status: "held",
        },
        "FY27, the tax rate of $2.580810 was passed by City Council on June 23, 2026.",
      ),
      fyStart(
        "fy2027-adopted",
        68,
        "FOR THE FISCAL YEAR BEGINNING JULY 1, 2026 AND ENDING JUNE 30, 2027",
      ),
    ];
  }
  if (fy === 2025)
    return [
      quoted(
        ctx,
        "fy2025-adopted",
        17,
        "Tax History of City",
        {
          kind: "adopted",
          date: "2024-06-25",
          label: "City Council passes the FY 2025 tax rate (with the budget ordinance)",
          status: "held",
        },
        "FY25, the new tax rate of 3.1954 was passed by City Council on June 25, 2024.",
      ),
      fyStart(
        "fy2025-adopted",
        51,
        "FOR THE FISCAL YEAR BEGINNING JULY 1, 2024 AND ENDING JUNE 30, 2025",
      ),
    ];
  if (fy === 2024) return [fyStart("fy2024-adopted", 46, "THE FISCAL YEAR BEGINNING JULY 1, 2023")];
  return [];
}

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "The hearing dates are from the Council's FY27 Budget Hearing Schedule, which calls them tentative, so they are recorded as scheduled. The adoption date is the FY27 Adopted Budget Book's statement that the FY27 tax rate was passed by City Council on June 23, 2026; the tax rate is set by Ordinance No. 5971, which adopts the annual budget and tax rate. The proposal's release date is not printed in the books (the City's charter calendar has the Mayor present it on or before the third Tuesday in April).",
    'The FY27 Adopted Budget Book\'s "FY27 Proposed to Adopted Budget" page (printed page 27) is an image and is not read.',
  ],
  2026: [
    "No FY 2026 operating budget book is posted: the site's \"FY26 Proposed Operating Budget\" entry links the FY26 proposed CIP book, and no FY26 adopted book is listed. The adopted snapshot is the FY 2027 Adopted Budget Book's restatement; there is no proposed snapshot.",
  ],
  2025: [
    "The adoption date is the FY25 Adopted Budget Book's statement that the FY25 tax rate was passed by City Council on June 25, 2024; the budget ordinance sets the tax rate. The proposal's release date is not printed.",
  ],
  2024: ["The proposal's release date and the adoption date are not printed in the books read."],
  2023: [
    "The FY 2023 proposed book is not posted (the site's \"FY21 Proposed Operating Budget\" entry links a file named FY2019, and none is listed for FY23); dates are not printed in the FY23 book's summaries.",
  ],
  2022: [
    "Only the Mayor's proposal is posted for FY 2022: the site's \"FY22 Adopted Budget Book\" entry (FY2022-Adopted-Operating-Budget-Book.pdf) is byte for byte the FY2022 Operating Proposed Budget, whose title page and exhibits say Proposed. No adopted snapshot is recorded.",
  ],
};

const CYCLES: Record<number, { proposed: boolean; adopted: boolean }> = {
  2027: { proposed: true, adopted: true },
  2026: { proposed: false, adopted: true },
  2025: { proposed: true, adopted: true },
  2024: { proposed: true, adopted: true },
  2023: { proposed: false, adopted: true },
  2022: { proposed: true, adopted: false },
};

const COMMON_NOTES = [
  "Memphis's operating budget is adopted by the City Council in one ordinance for every appropriated fund; the Capital Improvement Program is appropriated separately and is not included.",
  "Revenue tables are the books' budgeted revenue estimates, recorded under the lead's ruling and labeled \"Budgeted revenue estimate (...)\"; they are not collections.",
];

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const which = CYCLES[fy];
  if (!which) throw new Error(`No cycle for FY ${fy}`);
  const snapshots: BudgetSnapshot[] = [];
  if (which.proposed) snapshots.push(proposedSnapshot(ctx, fy));
  if (which.adopted) snapshots.push(adoptedSnapshot(ctx, fy));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const MEMPHIS: PlaceBudgetSpec = {
  placeId: "4748000",
  placeName: "Memphis",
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
          "The all-funds budget counts transfers between funds in both funds (FY 2024 adopted: Transfers In $129,876,894 among its revenues) and budgets the internal service funds (Health Insurance $92,320,488, Fleet Management $34,731,381), whose charges are also budgeted in the paying funds; Census counts each dollar once.",
          "The all-funds budget includes the Sewer Treatment and Collection and Storm Water enterprise funds and the Other Post Employment Benefit and Library Retirement trust funds; Census reports sewerage and stormwater in general expenditure but insurance-trust benefits outside it.",
          "Debt service: the budget includes the Debt Service Fund's principal redemptions (and, in some years, refunding payments); Census counts interest as expenditure and principal outside it.",
          "Capital: the Capital Improvement Program is appropriated outside the operating budget; Census counts the year's capital outlay.",
          "Memphis Light, Gas and Water (the City's electric, gas and water utility) is outside the budget; its in-lieu-of-tax payments are General Fund revenue.",
        ],
      },
    ],
    unavailable: null,
  },
};
