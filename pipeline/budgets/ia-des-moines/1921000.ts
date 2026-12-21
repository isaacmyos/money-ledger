// The City of Des Moines, Iowa (1921000). The fiscal year runs July 1 to June 30 and is named for
// the year it ends: FY 2026-27 is fiscal 2027. The City Manager presents a recommended operating
// budget to the City Council in February; the Council holds the property tax levy and budget
// hearings and adopts the budget in March, before Iowa's certification deadline. The Finance
// Department's Research and Budget Office publishes the books on the City's "CIP and Operating
// Budgets" page (./documents.ts).
//
// What each book gives (./books.ts reads the tables), all in whole dollars:
// - The Budget Summary: expenditure by fund type ("ALL OPERATING FUNDS - EXPENDITURE BUDGET"; "ALL
//   CITY FUNDS", with the Capital Projects funds, in the FY 2020-21 and 2021-22 books) and the
//   General Fund by department, each with its total.
// - Expenditures by Department and Activity: each department's subtotal, all operating funds, to
//   "Total Departmental Expenditures".
//
// The stage comes from each book's edition (`editionStage`): the cover ("Recommended Operating
// Budget" / "Adopted Operating Budget") with the City's link text. A recommended book's figures are
// read from its budget-year column; an adopted book's from a column headed ADOPTED, and never from
// a column headed "RECOMM.". The Adopted Operating Budget books for FY 2023-24 to 2026-27 head
// their budget-year column "<yyyy-yy> RECOMM." in every table, and the next year's adopted book
// restates that year's adopted figures differently (CYCLE_NOTES), so those columns are not taken as
// the adopted budget; each year's adopted figures come from the next book's "<yyyy-yy> ADOPTED"
// column (role prior_year_restated). FY 2026-27 therefore has no adopted figures yet, and no
// recommended book for it is published, so it is not recorded (see docs/budgets-requests.md).
//
// Not recorded, and why: revenue (the books print each department's revenues but no citywide
// revenue table or total, so there is no budgeted revenue estimate to record); positions (each
// department prints its permanent full-time positions, but no book prints a citywide total); the
// Capital Improvement Program books (capital is budgeted there, outside the operating budget).
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  folio,
  readDepartmentSubtotals,
  readSummaryBlock,
  type PageText,
  type Printed,
} from "./books.ts";
import { BOOKS, NOTICES, bookFor, type OperatingBook } from "./documents.ts";
import { itemAt } from "../../../shared/must.ts";

/** Renames that need judgment: none (names are kept as each book prints them). */
const ALIASES: Readonly<Record<string, string>> = {};

const BASIS = {
  operating: {
    key: "dsm-operating-funds",
    text: "All operating funds: the General Fund, special revenue, debt service, enterprise and internal service funds, the reserved General Fund, special assessment and expendable trust funds, as the Budget Summary's ALL OPERATING FUNDS - EXPENDITURE BUDGET and the Expenditures by Department and Activity's Total Departmental Expenditures print them. The Capital Projects funds (the Capital Improvement Program, budgeted separately) are not included. Transfers between funds (road use tax, debt service and TIF transfers in the Finance Department's budget) and internal service charges (health insurance, fleet) count in both the paying and the receiving fund",
  },
  allCity: {
    key: "dsm-all-city-funds",
    text: "All city funds: the Budget Summary's ALL CITY FUNDS - EXPENDITURE BUDGET in the FY 2020-21 and 2021-22 books, the operating funds plus the Capital Projects funds. Transfers between funds and internal service charges count in both the paying and the receiving fund",
  },
  general: {
    key: "dsm-general-fund",
    text: "General Fund expenditures by department, as the Budget Summary's GENERAL FUND table prints them; the Finance Department's General Fund budget holds citywide items (transfers, tort liability and payments to other agencies). The reserved General Fund is not included",
  },
} as const;

const STAGE_WORD: Record<BudgetStage, RegExp> = { proposed: /recommend/i, adopted: /adopt/i };

/**
 * The stage of a book, from its edition: the cover reads "Recommended Operating Budget Department
 * Detail For the Fiscal Year Ending June 30, <yyyy>" or "Adopted Operating Budget ..." (FY 2020-21
 * to 2022-23), or "Finance [Department] Adopted Operating Budget Fiscal Year <yyyy>" (from FY
 * 2023-24). The cover and the City's link text must name the same edition and year.
 */
export function editionStage(ctx: PlaceContext, b: OperatingBook): BudgetStage {
  const cover = ctx.pageText(b.id, 1).replace(/\s+/g, " ").trim();
  const detail =
    /^(Recommended|Adopted) Operating Budget Department Detail For the Fiscal Year Ending June 30, (20\d\d)$/i.exec(
      cover,
    );
  const later = /^FINANCE (?:DEPARTMENT )?(ADOPTED) OPERATING BUDGET FISCAL YEAR (20\d\d)$/i.exec(
    cover,
  );
  const m = detail ?? later;
  if (!m) throw new Error(`${b.id}: the cover reads "${cover.slice(0, 80)}"`);
  const stage: BudgetStage = /recommended/i.test(itemAt(m, 1)) ? "proposed" : "adopted";
  if (Number(m[2]) !== b.fiscalYear)
    throw new Error(`${b.id}: the cover names fiscal ${m[2]}, not ${b.fiscalYear}`);
  if (stage !== b.stage || !STAGE_WORD[stage].test(b.linkText))
    throw new Error(`${b.id}: the cover reads "${cover}", the link "${b.linkText}"`);
  return stage;
}

const fyLabel = (year: number) => `${year - 1}-${String(year).slice(2)}`;

/** The figures one snapshot reads: a book, its column (0-based) and the column's expected label. */
interface SnapshotSpec {
  fiscalYear: number;
  stage: BudgetStage;
  role: BudgetSnapshot["role"];
  book: OperatingBook;
  column: number;
  columnLabel: string;
  stageLabel: string;
  notes: string[];
}

function budgetYear(book: OperatingBook): SnapshotSpec {
  const word = book.stage === "proposed" ? "RECOMM." : "ADOPTED";
  return {
    fiscalYear: book.fiscalYear,
    stage: book.stage,
    role: "budget_year",
    book,
    column: 3,
    columnLabel: `${fyLabel(book.fiscalYear)} ${word}`,
    stageLabel: book.edition,
    notes: [],
  };
}

/** A year's adopted figures as the next year's adopted book prints them ("<yyyy-yy> ADOPTED"). */
function restated(fiscalYear: number, why: string): SnapshotSpec {
  const book = bookFor(fiscalYear + 1, "adopted");
  return {
    fiscalYear,
    stage: "adopted",
    role: "prior_year_restated",
    book,
    column: 1,
    columnLabel: `${fyLabel(fiscalYear)} ADOPTED`,
    stageLabel: `Adopted (as the FY ${fyLabel(fiscalYear + 1)} Adopted Operating Budget restates it)`,
    notes: [
      `${why} The adopted figures are read from the "${fyLabel(fiscalYear)} ADOPTED" column of the FY ${fyLabel(fiscalYear + 1)} Adopted Operating Budget, which restates the year's adopted budget; departments may be restated for later reorganizations (for example, activities moved between the City Manager's Office and Development Services).`,
    ],
  };
}

const RECOMM_IN_ADOPTED = (year: number, detail: string) =>
  `The FY ${fyLabel(year)} Adopted Operating Budget heads the budget year's column "${fyLabel(year)} RECOMM." in every financial table, the City Manager's recommendation, and the next adopted book prints a different "${fyLabel(year)} ADOPTED" budget (${detail}). That column is therefore not recorded as the adopted budget, and, the book's edition being adopted, not as the proposal either.`;

const SPECS: SnapshotSpec[] = [
  budgetYear(bookFor(2021, "proposed")),
  restated(
    2021,
    "The City's budget page links no FY 2020-21 adopted book (only the Recommended Operating Budget and the Finance Department's memorandum of adjustments).",
  ),
  budgetYear(bookFor(2022, "adopted")),
  budgetYear(bookFor(2023, "adopted")),
  restated(
    2024,
    RECOMM_IN_ADOPTED(
      2024,
      "ALL OPERATING FUNDS $783,719,066 under RECOMM., $813,985,324 restated as ADOPTED; Debt Service $147,920,753 against $178,320,753",
    ),
  ),
  restated(
    2025,
    RECOMM_IN_ADOPTED(
      2025,
      "ALL OPERATING FUNDS $819,107,453 under RECOMM., $818,900,209 restated as ADOPTED; the General Fund is $257,968,448 in both",
    ),
  ),
  restated(
    2026,
    RECOMM_IN_ADOPTED(
      2026,
      "ALL OPERATING FUNDS $841,014,606 under RECOMM., $840,144,469 restated as ADOPTED; General Fund $245,896,326 against $245,916,326, the difference being Police, $85,668,232 against $85,688,232",
    ),
  ),
];

function cite(
  ctx: PlaceContext,
  b: OperatingBook,
  page: number,
  table: string,
  row: string | null,
  column: string | null,
): BudgetCite {
  return {
    doc: b.id,
    page,
    pageLabel: folio(ctx.pageText(b.id, page), page),
    table,
    row,
    column,
  };
}

function lineOf(
  ctx: PlaceContext,
  b: OperatingBook,
  table: string,
  p: Printed,
  name: string,
  column: string,
): BudgetLine | null {
  if (p.amount === null || p.amount === 0) return null; // a dash: no budget that year
  const { name: tidy, key } = normalizeLabel(name, ALIASES);
  return {
    key,
    name: tidy,
    original: p.label,
    amount: p.amount,
    receipt: cite(ctx, b, p.page, table, p.label, column),
  };
}

function totalOf(t: BudgetTable, basis: string): BudgetTotal {
  return { measure: "spending", scope: t.scope, basisKey: t.basisKey, basis, value: t.total };
}

function tableOf(
  ctx: PlaceContext,
  s: SnapshotSpec,
  meta: Pick<BudgetTable, "id" | "scope" | "dimension" | "basisKey" | "title">,
  rows: { printed: Printed; name: string }[],
  total: Printed,
): BudgetTable {
  const lines = rows
    .map((r) => lineOf(ctx, s.book, meta.title, r.printed, r.name, s.columnLabel))
    .filter((l): l is BudgetLine => l !== null);
  if (total.amount === null) throw new Error(`${meta.id}: the total prints a dash`);
  return {
    ...meta,
    measure: "spending",
    precision: 1,
    total: {
      amount: total.amount,
      receipt: cite(ctx, s.book, total.page, meta.title, null, s.columnLabel),
    },
    lines,
  };
}

function snapshotOf(ctx: PlaceContext, s: SnapshotSpec): BudgetSnapshot {
  const stage = editionStage(ctx, s.book);
  if (s.role === "prior_year_restated" && stage !== "adopted")
    throw new Error(`${s.book.id}: a restated adopted year must come from an adopted book`);
  if (s.role === "budget_year" && stage !== s.stage)
    throw new Error(`${s.book.id}: the edition is ${stage}, the snapshot ${s.stage}`);
  const id = `fy${s.fiscalYear}-${s.stage}`;
  const summary: PageText = {
    page: s.book.summaryPage,
    text: ctx.pageText(s.book.id, s.book.summaryPage),
  };
  const funds = readSummaryBlock(
    summary,
    /^ALL (OPERATING|CITY) FUNDS - EXPENDITURE BUDGET$/,
    s.column,
  );
  const general = readSummaryBlock(summary, /^GENERAL FUND$/, s.column);
  const [first, last] = s.book.departmentPages;
  const pages: PageText[] = [];
  for (let p = first; p <= last; p++) pages.push({ page: p, text: ctx.pageText(s.book.id, p) });
  const departments = readDepartmentSubtotals(pages, s.column);
  for (const [what, columns] of [
    ["Budget Summary", funds.columns],
    ["Budget Summary", general.columns],
    ["Expenditures by Department and Activity", departments.columns],
  ] as const)
    if (columns[s.column] !== s.columnLabel)
      throw new Error(
        `${id}: ${what} column ${s.column} is "${columns[s.column]}", not "${s.columnLabel}"`,
      );

  const allCity = funds.heading.startsWith("ALL CITY FUNDS");
  const fundBasis = allCity ? BASIS.allCity : BASIS.operating;
  const fundTable = tableOf(
    ctx,
    s,
    {
      id: `${id}-all-funds-by-fund-type`,
      scope: "all_funds",
      dimension: "fund",
      basisKey: fundBasis.key,
      title: `Budget Summary: ${funds.heading}`,
    },
    funds.rows.map((printed) => ({ printed, name: printed.label })),
    funds.total,
  );
  const generalTable = tableOf(
    ctx,
    s,
    {
      id: `${id}-general-fund-by-department`,
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.general.key,
      title: "Budget Summary: GENERAL FUND",
    },
    general.rows.map((printed) => ({ printed, name: printed.label })),
    general.total,
  );
  const departmentTable = tableOf(
    ctx,
    s,
    {
      id: `${id}-all-funds-by-department`,
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS.operating.key,
      title: "Expenditures by Department and Activity",
    },
    departments.departments.map((printed) => ({
      printed,
      name: printed.label.replace(/^Subtotal /, ""),
    })),
    departments.total,
  );
  // The department table's total carries its own row label.
  departmentTable.total.receipt.row = departments.total.label;

  // The operating total first, on the same basis every year; the FY 2020-21 and 2021-22 books'
  // all-city-funds total (with capital projects) after it.
  const totals: BudgetTotal[] = allCity
    ? [totalOf(departmentTable, BASIS.operating.text), totalOf(fundTable, BASIS.allCity.text)]
    : [totalOf(fundTable, BASIS.operating.text)];
  totals.push(totalOf(generalTable, BASIS.general.text));
  const notes = [...s.notes];
  if (allCity)
    notes.push(
      `The FY ${fyLabel(s.book.fiscalYear)} book's Budget Summary prints ALL CITY FUNDS, Capital Projects included ($${(funds.rows.find((r) => r.label === "Capital Projects")?.amount ?? 0).toLocaleString("en-US")}); its Expenditures by Department and Activity covers the operating funds only. The operating total, on the basis of the later books' ALL OPERATING FUNDS, is listed first.`,
    );
  return {
    id,
    fiscalYear: s.fiscalYear,
    stage: s.stage,
    stageLabel: s.stageLabel,
    role: s.role,
    columnLabel: s.columnLabel,
    totals,
    tables: [fundTable, generalTable, departmentTable],
    notes,
  };
}

// ------------------------------------------------------------------------------------------------
// Dates
// ------------------------------------------------------------------------------------------------

interface EventSpec {
  doc: string;
  page: number;
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  quote: string;
  table: string;
}

const EVENTS: Record<number, EventSpec[]> = {
  2021: [
    {
      doc: "fy2021-budget-memo",
      page: 1,
      kind: "proposed_released",
      date: "2020-02-07",
      label:
        "City Manager's recommended operating budget published and distributed to the City Council",
      status: "held",
      quote:
        "Initially an Operating Budget Document (Amended FY 2020 and FY 2021 Recommended) was published and distributed to City Council and Departments on February 7th.",
      table: "Memorandum: Adjustments to the FY 2020 and FY 2021 Operating and Capital Budgets",
    },
  ],
  2023: [
    {
      doc: "fy2023-max-levy-resolution",
      page: 1,
      kind: "notice_published",
      date: "2022-01-26",
      label: "Notice of the hearing on the total maximum property tax dollars published",
      status: "held",
      quote: "published as provided by law in the Des Moines Register on January 26,2022",
      table:
        "Hearing and Adoption of Resolution Establishing the Total Maximum Property Tax Dollars",
    },
    {
      doc: "fy2023-max-levy-resolution",
      page: 1,
      kind: "hearing",
      date: "2022-02-07",
      label: "City Council public hearing on the total maximum property tax dollars for FY 2022-23",
      status: "held",
      quote:
        "have been given an opportunity to present to the City Council written and oral objections to the proposed maximum property tax dollar amount for consideration at this public hearing",
      table:
        "Hearing and Adoption of Resolution Establishing the Total Maximum Property Tax Dollars",
    },
  ],
  2026: [
    {
      doc: "fy2026-levy-notice",
      page: 1,
      kind: "hearing",
      date: "2025-03-24",
      label:
        "City Council public hearing on the proposed FY 2025-26 property tax levy (as noticed)",
      status: "scheduled",
      quote:
        "The City Council will conduct a public hearing on the proposed Fiscal Year City property tax levy as follows: Meeting Date: 3/24/2025",
      table: "Notice of Public Hearing - City of Des Moines - Proposed Property Tax Levy",
    },
  ],
};

const CYCLE_NOTES: Record<number, string[]> = {
  2021: [
    "The Finance Department's memorandum of April 15, 2020 lists corrections and COVID-19 adjustments made to the recommended budget after it was published on February 7, 2020, and says \"The City Manager's budget will be presented for consideration at the April 27th City Council Meeting.\" The adoption date is not printed in the documents read.",
  ],
  2022: ["No dated step of the FY 2021-22 budget is printed in the documents read."],
  2023: [
    "The hearing recorded is the one Iowa Code 384.15A requires on the total maximum property tax dollars, held before the budget hearing; the budget's own hearing and adoption dates are not printed in the documents read.",
  ],
  2024: ["No dated step of the FY 2023-24 budget is printed in the documents read."],
  2025: ["No dated step of the FY 2024-25 budget is printed in the documents read."],
  2026: [
    'The levy notice says that after the levy hearing "the City Council will publish notice and hold a hearing on the proposed city budget"; that hearing\'s date and the adoption date are not printed in the documents read.',
  ],
};

function eventsFor(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  return (EVENTS[fiscalYear] ?? []).map((e) => {
    const doc = ctx.doc(e.doc);
    return quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc: e.doc,
        page: e.page,
        pageLabel: doc.document.pages === 1 ? "page 1" : `PDF page ${e.page}`,
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    });
  });
}

const YEARS = [2026, 2025, 2024, 2023, 2022, 2021] as const;

function cycleFor(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fyLabel(fiscalYear)} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: eventsFor(ctx, fiscalYear),
    snapshots: SPECS.filter((s) => s.fiscalYear === fiscalYear)
      .sort((a, b) => (a.stage === "proposed" ? -1 : 1) - (b.stage === "proposed" ? -1 : 1))
      .map((s) => snapshotOf(ctx, s)),
    notes: CYCLE_NOTES[fiscalYear] ?? [],
  };
}

const DIFFERENCES = [
  "Plan against spending: the adopted budget is set before the year; Census counts what was spent.",
  "The operating budget counts transfers between funds in both funds (the Finance Department's budget holds road use tax, debt service and TIF transfers), and internal service funds (employee health insurance, fleet, fuel, radio) budget again what the departments pay them; Census counts each dollar once.",
  "The budget's debt service funds pay principal as well as interest; Census general expenditure counts interest on general debt and not principal repayment.",
  "The sanitary sewer, stormwater, solid waste and parking enterprise funds are budgeted with their debt service, reserves and transfers; Census counts their spending once, as it is made.",
  "Capital is budgeted in the Capital Improvement Program, outside the operating budget; Census counts capital outlay when it is spent.",
];

export const DES_MOINES: PlaceBudgetSpec = {
  placeId: "1921000",
  placeName: "Des Moines",
  fiscalYearStartMonth: 7,
  documents: [...BOOKS, ...NOTICES],
  cycles: (ctx) => YEARS.map((fy) => cycleFor(ctx, fy)),
  census: {
    comparisons: [2024, 2023, 2022].map((fy) => ({
      fiscalYear: fy,
      cycle: `fy${fy}`,
      snapshot: `fy${fy}-adopted`,
      differences: DIFFERENCES,
    })),
    unavailable: null,
  },
};
