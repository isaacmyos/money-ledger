// City of New Orleans, Louisiana (2255000). The fiscal year is the calendar year (City Charter,
// Section 6-106). The Mayor submits the proposed operating budget to the City Council by November
// 1 (Charter Section 4-206(1)(f) and 6-102; Executive Order LC 18-06), and the Council adopts it by
// December 1 (Section 3-115(2)). The Chief Administrative Office's budget office publishes the
// Proposed and the Adopted Annual Operating Budget as books, which the Mayor's budget page lists
// by name (./documents.ts).
//
// The stage comes from the edition: each book is the Proposed or the Adopted budget, and the
// budget-year column of every table read is headed with the same word ("Proposed 2024" in the
// proposed book; "Adopted 2024" in the adopted book, which also prints the proposal in a column of
// its own, not read). The place file requires the header on every page it reads.
//
// What is read from each book (whole dollars; see ./books.ts):
// - Total Expenditures by Department (all funds) and Total Expenditures by Fund Source: spending,
//   all funds, by department and by fund, on one basis (their totals must agree);
// - Total Departmental Expenditures - General Fund and - Non-General Fund;
// - Total Revenues by Fund, and the Statement of Revenues for the General Fund (its category
//   subtotals: taxes, licenses and permits, intergovernmental revenue, service charges, fines and
//   forfeits, miscellaneous revenue, other financing sources), recorded as "Budgeted revenue
//   estimate (<table>)" under the lead's revenue ruling;
// - the Detailed Personnel Schedules by Department (adopted books only; the proposed books print
//   only the prior year's adopted positions): positions, General Fund, Non-General Fund and total.
//
// Cycles: 2019 and 2021 to 2024. 2021's proposal is the Proposed Budget in Brief (the City posts
// no 2021 proposed book); 2022's proposed book cannot be read; 2020 is not recorded (its proposed
// book cannot be read and no adopted book is posted; ./documents.ts). The 2019 books print the
// departments and positions in by-fund tables, read with their own layout. Nothing is recorded for
// 2025 to 2027: those budgets are published only in the OpenBook viewer and as Council
// presentations that print no spending total (see the notes on the 2024 cycle).
import type { BudgetSnapshot, BudgetTable, BudgetTotal } from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { pageLabelOf, readTable, type TableRead } from "./books.ts";
import {
  BRIEF_2021,
  bookFor,
  DOCUMENTS,
  type BookPages,
  type BookPages2019,
  type BudgetBook,
  type OmittedTable,
} from "./documents.ts";

const BASIS = {
  allSpending:
    "Appropriations of every fund in the annual operating budget (the General Fund, special revenue, trust and grant funds, the Library, Downtown Development District and housing funds), as Total Expenditures by Department and Total Expenditures by Fund Source print them. Transfers between funds are counted in both funds; capital projects appropriated in the separate capital budget, and the Sewerage and Water Board and other component units, are not included.",
  generalSpending:
    "General Fund appropriations, including the City's payments to the courts, the Sheriff and other outside agencies, as Total Departmental Expenditures - General Fund prints them.",
  otherSpending:
    "Appropriations of every operating fund other than the General Fund, as Total Departmental Expenditures - Non-General Fund prints them.",
  allRevenue:
    'Budgeted revenue estimate: the sources the operating budget expects for every fund (Total Revenues by Fund, "Total Funding"), including the fund balance each fund appropriates. An estimate adopted with the budget, not money collected.',
  generalRevenue:
    "Budgeted revenue estimate: the Revenue Estimating Conference's General Fund estimate by category (Statement of Revenues, General Fund), including transfers from other funds and the fund balance appropriated (Other Financing Sources). An estimate, not money collected.",
  allPositions:
    "Positions budgeted in every fund, as the book's personnel schedule counts them (to the hundredth of a full-time equivalent in the 2019 books, in whole positions from 2021).",
  generalPositions:
    "Positions budgeted in the General Fund (Detailed Personnel Schedule by Department - General Fund).",
  otherPositions:
    "Positions budgeted in funds other than the General Fund (Detailed Personnel Schedule by Department - Non-General Fund).",
} as const;

/**
 * Renames that need judgment, keyed by the tidied printed label: the books abbreviate some
 * departments in capitals, and the General Fund revenue statement names each category by its
 * subtotal row ("Total Taxes"), which is recorded as the category.
 */
const ALIASES: Readonly<Record<string, string>> = {
  Cao: "Chief Administrative Office",
  Jjic: "Juvenile Justice Intervention Center",
  Hdlc: "Historic District Landmarks Commission",
  Vcc: "Vieux Carre Commission",
  "Total Taxes": "Taxes",
  "Total Licenses and Permits": "Licenses and Permits",
  "Total Intergovermental Revenue": "Intergovernmental Revenue",
  "Total Services Charges": "Service Charges",
  "Total Fines and Forfeits": "Fines and Forfeits",
  "Total Misc. Revenue": "Miscellaneous Revenue",
  "Total Intergovernmental Revenue": "Intergovernmental Revenue",
  "Total Service Charges": "Service Charges",
  "Total Other Financing": "Other Financing Sources",
};

/** The stage words over each book's year columns. */
const STAGE_WORDS = {
  adopted: "Actual Adopted Proposed Adopted",
  proposed: "Actual Adopted Proposed",
} as const;

type Kind = "departments" | "funds" | "statement" | "positions";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The budget column's header: "Adopted 2024", "Proposed 2024". */
const wordOf = (b: BudgetBook) => (b.stage === "adopted" ? "Adopted" : "Proposed");

/**
 * Read spec for one of a 2021-2024 book's tables. The stage words stand over the years
 * ("Actual Adopted Proposed Adopted" over "2022 2023 2024 2024"); the budget column is the last
 * of them, headed with the book's own edition.
 */
function spec(b: BudgetBook, kind: Kind, pages: number[]): TableRead {
  const stages = b.stage === "adopted" ? 4 : 3;
  const year = "(?:FY)?\\d{2,4}";
  const years = (n: number) => new RegExp(`^\\s*${Array(n).fill(year).join("\\s+")}\\s*$`);
  const columnLabel = `${wordOf(b)} ${b.yearLabel}`;
  if (kind === "positions") {
    // "Adopted Adopted" over "2023 2024": the prior year's and the budget year's adopted.
    return {
      pages,
      header: new RegExp(`Adopted Adopted Department \\S+ ${esc(b.yearLabel)}$`),
      start: years(2),
      end: /^Total$/,
      columns: 2,
      column: 1,
      columnLabel,
    };
  }
  const words = STAGE_WORDS[b.stage];
  const yearsPrinted =
    b.stage === "adopted"
      ? `\\S+ \\S+ ${esc(b.yearLabel)} ${esc(b.yearLabel)}`
      : `\\S+ \\S+ ${esc(b.yearLabel)}`;
  const withChange = kind === "funds";
  return {
    pages,
    header: new RegExp(
      `${words}${b.stage === "proposed" ? "(?! Adopted)" : ""}\\b.*\\b${yearsPrinted}\\b`,
    ),
    start: withChange ? /^\s*FY\d{2}-FY\d{2}\s+FY\d{2}-FY\d{2}\s*$/ : years(stages),
    end:
      kind === "statement"
        ? /^Total General Fund$/
        : kind === "funds"
          ? /^Total (Funding|Expenditures)$/
          : /^Total Expenditures$/,
    columns: stages + (withChange ? 2 : 0),
    column: stages - 1,
    columnLabel,
    ...(kind === "statement" ? { lines: /^Total (?!General Fund$)/ } : {}),
  };
}

type Meta = Omit<TableMeta, "page" | "pageLabel">;

function metaFor(b: BudgetBook) {
  return (
    id: string,
    title: string,
    rest: Pick<TableMeta, "measure" | "scope" | "dimension" | "basisKey" | "precision">,
  ): Meta => ({ id: `${b.id}-${id}`, ...rest, doc: b.id, title, aliases: ALIASES });
}

const SPENDING = { measure: "spending", dimension: "department", precision: 1 } as const;
const POSITIONS = { measure: "positions", dimension: "department", precision: 0.01 } as const;
const REVENUE_BY_FUND = "Budgeted revenue estimate (Total Revenues by Fund)";
const REVENUE_GENERAL =
  "Budgeted revenue estimate (Statement of Revenues, General Fund: category totals)";

interface Read {
  allDept: BudgetTable | null;
  byFund: BudgetTable | null;
  general: BudgetTable;
  other: BudgetTable | null;
  revenueAll: BudgetTable;
  revenueGeneral: BudgetTable;
  positions: { all: BudgetTable; general: BudgetTable; other: BudgetTable } | null;
}

/** The 2021 to 2024 books. */
function read2021(ctx: PlaceContext, b: BudgetBook, pages: BookPages): Read {
  const meta = metaFor(b);
  const omitted = (id: OmittedTable) => b.omit.some((o) => o.table === id);
  const pos = pages.positions;
  const positions = (
    id: string,
    page: number,
    title: string,
    scope: BudgetTotal["scope"],
    basisKey: string,
  ) =>
    readTable(
      ctx,
      meta(id, title, { ...POSITIONS, scope, basisKey }),
      spec(b, "positions", [page]),
    );
  return {
    allDept: omitted("departments-all-funds")
      ? null
      : readTable(
          ctx,
          meta("departments-all-funds", "Total Expenditures by Department", {
            ...SPENDING,
            scope: "all_funds",
            basisKey: "operating-budget",
          }),
          spec(b, "departments", pages.allDepartments),
        ),
    byFund: readTable(
      ctx,
      meta("funds", "Total Expenditures by Fund Source", {
        ...SPENDING,
        dimension: "fund",
        scope: "all_funds",
        basisKey: "operating-budget",
      }),
      spec(b, "funds", pages.fundSource),
    ),
    general: readTable(
      ctx,
      meta("departments-general-fund", "Total Departmental Expenditures - General Fund", {
        ...SPENDING,
        scope: "general_fund",
        basisKey: "general-fund",
      }),
      spec(b, "departments", pages.generalFundDepartments),
    ),
    other: omitted("departments-non-general-fund")
      ? null
      : readTable(
          ctx,
          meta(
            "departments-non-general-fund",
            "Total Departmental Expenditures - Non-General Fund",
            {
              ...SPENDING,
              scope: "non_general_fund",
              basisKey: "non-general-funds",
            },
          ),
          spec(b, "departments", pages.otherFundDepartments),
        ),
    revenueAll: readTable(
      ctx,
      meta("revenue-all-funds", REVENUE_BY_FUND, {
        measure: "revenue",
        scope: "all_funds",
        dimension: "fund",
        basisKey: "operating-budget-sources",
        precision: 1,
      }),
      spec(b, "funds", pages.revenueByFund),
    ),
    revenueGeneral: readTable(
      ctx,
      meta("revenue-general-fund", REVENUE_GENERAL, {
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: "general-fund-sources",
        precision: 1,
      }),
      spec(b, "statement", pages.generalFundRevenue),
    ),
    positions: pos
      ? {
          all: positions(
            "positions-all-funds",
            pos.all,
            "Total Detailed Personnel Schedule by Department",
            "all_funds",
            "positions",
          ),
          general: positions(
            "positions-general-fund",
            pos.general,
            "Detailed Personnel Schedule by Department - General Fund",
            "general_fund",
            "general-fund-positions",
          ),
          other: positions(
            "positions-non-general-fund",
            pos.other,
            "Detailed Personnel Schedule by Department - Non-General Fund",
            "non_general_fund",
            "non-general-fund-positions",
          ),
        }
      : null,
  };
}

/**
 * The 2019 books: the years stand over the stage words ("2017 2018 2019 2019" over "Actual
 * Adopted Proposed Adopted"); departments and positions are read from the by-fund tables, whose
 * six columns are the prior year's adopted General Fund, Non-General Fund and total, then the
 * budget year's (headed "General Fund 2019 Adopted", "Non-General Fund 2019 Adopted", "2019
 * Adopted Total").
 */
function read2019(ctx: PlaceContext, b: BudgetBook, pages: BookPages2019): Read {
  const meta = metaFor(b);
  const word = wordOf(b);
  const y = b.yearLabel;
  const prior = String(b.fiscalYear - 1);
  const byFundSpec = (column: number, columnLabel: string, end: RegExp): TableRead => ({
    pages: [],
    header: new RegExp(
      `Non-General Non-General General Fund ${prior} Adopted General Fund ${y} ${word} Fund Fund ${prior} Fund ${y} ${prior} Adopted Total ${y} ${word} Total Adopted ${word}$`,
    ),
    start: new RegExp(`^\\s*Adopted\\s+${word}\\s*$`),
    end,
    columns: 6,
    column,
    columnLabel,
  });
  const dept = (column: number, columnLabel: string): TableRead => ({
    ...byFundSpec(column, columnLabel, /^Total Expenditures$/),
    pages: [pages.departmentsByFund],
  });
  const pos = (column: number, columnLabel: string): TableRead => ({
    ...byFundSpec(column, columnLabel, /^Total Expenditures$/),
    pages: [pages.positionsByFund],
  });
  const DEPT_TITLE = "Total Departmental Expenditures by Fund";
  const POS_TITLE = "Detailed City-Wide Personnel Schedule by Department";
  const yearsWords =
    b.stage === "adopted"
      ? `\\S+ \\S+ ${y} ${y} Source Actual Adopted Proposed Adopted`
      : `\\S+ \\S+ ${y} Source Actual Adopted Proposed`;
  const revenueHeader =
    b.stage === "adopted"
      ? `\\S+ Actual \\S+ Adopted ${y} Adopted Change Change`
      : `\\S+ Actual \\S+ Adopted ${y} Proposed Change Change`;
  return {
    allDept: readTable(
      ctx,
      meta("departments-all-funds", DEPT_TITLE, {
        ...SPENDING,
        scope: "all_funds",
        basisKey: "operating-budget",
      }),
      dept(5, `${y} ${word} Total`),
    ),
    byFund: null,
    general: readTable(
      ctx,
      meta("departments-general-fund", DEPT_TITLE, {
        ...SPENDING,
        scope: "general_fund",
        basisKey: "general-fund",
      }),
      dept(3, `General Fund ${y} ${word}`),
    ),
    other: readTable(
      ctx,
      meta("departments-non-general-fund", DEPT_TITLE, {
        ...SPENDING,
        scope: "non_general_fund",
        basisKey: "non-general-funds",
      }),
      dept(4, `Non-General Fund ${y} ${word}`),
    ),
    revenueAll: readTable(
      ctx,
      meta("revenue-all-funds", REVENUE_BY_FUND, {
        measure: "revenue",
        scope: "all_funds",
        dimension: "fund",
        basisKey: "operating-budget-sources",
        precision: 1,
      }),
      {
        pages: pages.revenueByFund,
        header: new RegExp(revenueHeader),
        start: /^\s*FY\d{2}-\d{2}\s+FY\d{2}-\d{2}\s*$/,
        end: /^Total Funding$/,
        columns: 5,
        column: 2,
        columnLabel: `${y} ${word}`,
      },
    ),
    revenueGeneral: readTable(
      ctx,
      meta("revenue-general-fund", REVENUE_GENERAL, {
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: "general-fund-sources",
        precision: 1,
      }),
      {
        pages: pages.generalFundRevenue,
        header: new RegExp(yearsWords),
        start: new RegExp(`^\\s*${STAGE_WORDS[b.stage].replace(/ /g, "\\s+")}\\s*$`),
        end: /^TOTAL GENERAL FUND$/,
        columns: b.stage === "adopted" ? 4 : 3,
        column: b.stage === "adopted" ? 3 : 2,
        columnLabel: `${word} ${y}`,
        lines: /^TOTAL (?!GENERAL FUND$)/,
      },
    ),
    positions: {
      all: readTable(
        ctx,
        meta("positions-all-funds", POS_TITLE, {
          ...POSITIONS,
          scope: "all_funds",
          basisKey: "positions",
        }),
        pos(5, `${y} ${word} Total`),
      ),
      general: readTable(
        ctx,
        meta("positions-general-fund", POS_TITLE, {
          ...POSITIONS,
          scope: "general_fund",
          basisKey: "general-fund-positions",
        }),
        pos(3, `General Fund ${y} ${word}`),
      ),
      other: readTable(
        ctx,
        meta("positions-non-general-fund", POS_TITLE, {
          ...POSITIONS,
          scope: "non_general_fund",
          basisKey: "non-general-fund-positions",
        }),
        pos(4, `Non-General Fund ${y} ${word}`),
      ),
    },
  };
}

function bookSnapshot(ctx: PlaceContext, b: BudgetBook): BudgetSnapshot {
  const r = b.pages.layout === "2019" ? read2019(ctx, b, b.pages) : read2021(ctx, b, b.pages);
  const tables = [r.allDept, r.byFund, r.general, r.other, r.revenueAll, r.revenueGeneral].filter(
    (t): t is BudgetTable => t !== null,
  );
  const spendingAll = r.allDept ?? r.byFund;
  if (!spendingAll) throw new Error(`${b.id}: no all-funds spending table`);
  const totals: BudgetTotal[] = [
    totalOf(spendingAll, BASIS.allSpending),
    totalOf(r.general, BASIS.generalSpending),
    ...(r.other ? [totalOf(r.other, BASIS.otherSpending)] : []),
    totalOf(r.revenueAll, BASIS.allRevenue),
    totalOf(r.revenueGeneral, BASIS.generalRevenue),
  ];
  if (r.positions) {
    tables.push(r.positions.all, r.positions.general, r.positions.other);
    totals.push(
      totalOf(r.positions.all, BASIS.allPositions),
      totalOf(r.positions.general, BASIS.generalPositions),
      totalOf(r.positions.other, BASIS.otherPositions),
    );
  }
  const word = wordOf(b);
  const notes: string[] = b.omit.map((o) => o.why);
  if (b.pages.layout === "2019")
    notes.push(
      `Departments and positions come from the by-fund tables ("${word}" columns for ${b.yearLabel}). The book's Total Expenditures by Fund Source is not read: one of its rows (Self Gen, Spec. Rev., Trust Fund) prints its percent change on the next line, so the row cannot be read whole.`,
    );
  else if (b.stage === "adopted")
    notes.push(
      `Figures are the book's "${word} ${b.yearLabel}" column; the same tables print the Mayor's proposal in a "Proposed ${b.yearLabel}" column, which is not read here (the proposal is read from the proposed book where one is posted).`,
    );
  else
    notes.push(
      "The proposed book prints no positions for the budget year (its Detailed Personnel Schedules show only the prior year's adopted positions), so positions are not recorded for the proposal.",
    );
  return {
    id: `fy${b.fiscalYear}-${b.stage}`,
    fiscalYear: b.fiscalYear,
    stage: b.stage,
    stageLabel:
      b.stage === "adopted"
        ? "Adopted Annual Operating Budget"
        : "Proposed Annual Operating Budget",
    role: "budget_year",
    columnLabel:
      b.pages.layout === "2019" ? `${b.yearLabel} ${word} Total` : `${word} ${b.yearLabel}`,
    totals,
    tables,
    notes,
  };
}

/** 2021 proposed, from the Proposed Budget in Brief. */
function brief2021(ctx: PlaceContext): BudgetSnapshot {
  const doc = BRIEF_2021.id;
  const meta = (
    id: string,
    title: string,
    rest: Pick<TableMeta, "scope" | "basisKey">,
  ): Omit<TableMeta, "page" | "pageLabel"> => ({
    id: `fy2021-proposed-${id}`,
    measure: "spending",
    dimension: "department",
    precision: 1,
    doc,
    title,
    aliases: ALIASES,
    ...rest,
  });
  const agencyHeader: Omit<TableRead, "column" | "columnLabel"> = {
    pages: [65, 66],
    header:
      /^Total Agency Expenditures by Fund Non-General 2020 General Fund Non-General 2021 General Fund Agency Fund 2020 Adopted 2021 Fund 2021 Proposed 2020 Adopted Adopted Total Proposed Proposed Total$/,
    start: /^\s*Adopted\s+Total\s+Proposed\s+Proposed\s+Total\s*$/,
    end: /^Total Expenditures$/,
    columns: 6,
  };
  const all = readTable(
    ctx,
    meta("departments-all-funds", "Total Agency Expenditures by Fund", {
      scope: "all_funds",
      basisKey: "operating-budget",
    }),
    { ...agencyHeader, column: 5, columnLabel: "2021 Proposed Total" },
  );
  const other = readTable(
    ctx,
    meta("departments-non-general-fund", "Total Agency Expenditures by Fund", {
      scope: "non_general_fund",
      basisKey: "non-general-funds",
    }),
    { ...agencyHeader, column: 4, columnLabel: "Non-General Fund 2021 Proposed" },
  );
  const general = readTable(
    ctx,
    meta("departments-general-fund", "Statement of Expenditures, General Fund", {
      scope: "general_fund",
      basisKey: "general-fund",
    }),
    {
      pages: [63],
      header:
        /^Statement of Expenditures General Fund Agency 2019 Actuals\* 2020 Adopted Budget 2021 Proposed Budget$/,
      start: /^\s*Agency\s+2019 Actuals\*\s+2020 Adopted Budget\s+2021 Proposed Budget\s*$/,
      end: /^Total$/,
      columns: 3,
      column: 2,
      columnLabel: "2021 Proposed Budget",
    },
  );
  return {
    id: "fy2021-proposed",
    fiscalYear: 2021,
    stage: "proposed",
    stageLabel: "Proposed Annual Operating Budget (Budget in Brief)",
    role: "budget_year",
    columnLabel: "2021 Proposed Total",
    totals: [
      totalOf(all, BASIS.allSpending),
      totalOf(general, BASIS.generalSpending),
      totalOf(other, BASIS.otherSpending),
    ],
    tables: [all, general, other],
    notes: [
      "Read from the 2021 Proposed Annual Operating Budget in Brief, the only 2021 proposal the City posts. It prints spending by agency (all funds, General Fund and other funds) but no table by fund source and no positions for the budget year, and its General Fund revenue statement sets each category's subtotal on a line without the category's name, so revenue is not recorded for the proposal.",
    ],
  };
}

interface EventSpec {
  kind: CycleDraft["events"][number]["kind"];
  date: string;
  label: string;
  status: "held" | "scheduled";
  doc: string;
  page: number;
  table: string;
  quote: string;
}

const FY_QUOTE =
  "The City Charter, Section 6-106, establishes the fiscal year for the budget as the calendar year.";
const SUBMIT_QUOTE =
  "The Mayor submits the proposed budget to City Council. The City Charter mandates this submission on or before November 1.";

function standardEvents(
  fy: number,
  calendar: { doc: string; page: number },
  policy: { doc: string; page: number },
): EventSpec[] {
  return [
    {
      kind: "proposed_filed",
      date: `${fy - 1}-11-01`,
      label: `Charter deadline for the Mayor to submit the proposed ${fy} budget to the City Council`,
      status: "scheduled",
      doc: calendar.doc,
      page: calendar.page,
      table: "The Budget Calendar",
      quote: SUBMIT_QUOTE,
    },
    {
      kind: "fiscal_year_start",
      date: `${fy}-01-01`,
      label: `Fiscal year ${fy} begins`,
      status: "held",
      doc: policy.doc,
      page: policy.page,
      table: "General Financial Policies",
      quote: FY_QUOTE,
    },
  ];
}

const EVENTS: Record<number, EventSpec[]> = {
  2019: [
    {
      kind: "proposed_filed",
      date: "2018-11-01",
      label:
        "Charter deadline for the Mayor to submit the proposed 2019 budget to the City Council",
      status: "scheduled",
      doc: "fy2019-proposed",
      page: 43,
      table: "The Budget Calendar",
      quote: "The City Charter mandates this submission on or before November 1.",
    },
    {
      kind: "fiscal_year_start",
      date: "2019-01-01",
      label: "Fiscal year 2019 begins",
      status: "held",
      doc: "fy2019-adopted",
      page: 44,
      table: "General Financial Policies",
      quote: FY_QUOTE,
    },
  ],
  2024: standardEvents(
    2024,
    { doc: "fy2024-proposed", page: 82 },
    { doc: "fy2024-adopted", page: 65 },
  ),
  2023: standardEvents(
    2023,
    { doc: "fy2023-proposed", page: 67 },
    { doc: "fy2023-adopted", page: 52 },
  ),
  2021: [
    {
      kind: "adopted",
      date: "2020-11-19",
      label: "City Council adopts the 2021 operating budget",
      status: "held",
      doc: "fy2021-adopted",
      page: 48,
      table: "Fiscal Year 2021 Budget Highlights",
      quote:
        "The City’s FY2021 annual operating budget was adopted by the City Council on November 19, 2020.",
    },
    {
      kind: "fiscal_year_start",
      date: "2021-01-01",
      label: "Fiscal year 2021 begins",
      status: "held",
      doc: "fy2021-adopted",
      page: 27,
      table: "General Financial Policies",
      quote: FY_QUOTE,
    },
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const snapshots: BudgetSnapshot[] = [];
  const notes: string[] = [];
  if (fy === 2021) snapshots.push(brief2021(ctx));
  const proposed = bookFor(fy, "proposed");
  if (proposed) snapshots.push(bookSnapshot(ctx, proposed));
  const adopted = bookFor(fy, "adopted");
  if (adopted) snapshots.push(bookSnapshot(ctx, adopted));
  if (fy === 2022)
    notes.push(
      'The 2022 Proposed Budget Book (https://nola.gov/nola/media/Mayor-s-Office/Budget/2022/2022-Proposed-Budget-Book.pdf, 271 MB) is posted, but its text is in fonts pdftotext cannot decode, so the proposal is not recorded. The 2022 Adopted Budget Book prints the proposal in a "Proposed 2022" column, which is not used: the stage comes from the book\'s edition.',
    );
  if (fy === 2024)
    notes.push(
      "Later budgets are not recorded. The City publishes its 2025, 2026 and 2027 operating budgets (proposed and adopted) only in its Questica OpenBook viewer (nola.openbook.questica.com, a JavaScript application with no published data files) and in presentations to the City Council, whose all-funds figures are chart labels rounded to $0.1 million and whose General Fund tables by agency print no total. The City's notice of a November 5, 2026 millage hearing states that it adopted a 2026 operating budget of about $1,592,417,236.",
    );
  if (fy === 2019)
    notes.push(
      "2020 is not recorded: the 2020 Proposed Budget Book's tables are in fonts pdftotext cannot decode, no 2020 Adopted Budget Book is posted, and the 2021 Adopted Budget Book's \"Adopted FY20\" column does not add up (its departments sum to $57,393,509 less than its total).",
    );
  if (!EVENTS[fy])
    notes.push(
      fy === 2022
        ? "No dates are recorded: the 2022 Adopted Budget Book's narrative pages are in fonts pdftotext cannot decode."
        : "No dates are recorded.",
    );
  const events = (EVENTS[fy] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: pageLabelOf(ctx, e.doc, e.page),
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (January 1 to December 31, ${fy})`,
    cadence: "annual",
    events,
    snapshots,
    notes,
  };
}

export const NEW_ORLEANS: PlaceBudgetSpec = {
  placeId: "2255000",
  placeName: "New Orleans",
  fiscalYearStartMonth: 1,
  documents: DOCUMENTS,
  cycles: (ctx) => [2024, 2023, 2022, 2021, 2019].map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "Plan versus spending: the operating budget is adopted before the year; Census counts what was spent in 2023.",
          "Capital: the City's capital budget (projects funded by general obligation bonds and other capital funds) is appropriated separately and is not in the operating budget, while Census counts the year's capital outlay.",
          "Component units: the proprietary funds the City operates for its component units (the Sewerage and Water Board, the New Orleans Aviation Board, the Audubon Commission, the French Market Corporation, the Orleans Parish Communications District and others, listed in the 2023 book's fund structure) are outside the operating budget. Census's 2023 record for the City counts $324,506,000 of sewerage and solid waste spending, against $51,760,727 budgeted for the Department of Sanitation.",
          "Transfers between funds are counted in both funds in the operating budget (the 2023 book budgets $16,704,231 of grants, contributions and fund transfers as a fund of its own); Census counts each dollar once.",
          "Grants: the 2023 adopted budget appropriates $303,215,815 of federal grants in the year; Census counts grant-funded spending in the year it is spent.",
          "Outside agencies: the budget includes the City's payments to the Sheriff, the District Attorney, the courts, the Coroner and other agencies; how Census counts them depends on whether it treats each as part of the City government.",
        ],
      },
    ],
    unavailable: null,
  },
};
