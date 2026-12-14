// City of Charleston, West Virginia (5414600). The fiscal year runs July 1 to June 30. The Mayor
// presents the General Fund budget to City Council in early March; Council approves it in March
// (West Virginia municipalities then file it with the State Auditor's Local Government Services
// Division), and the Coliseum and Convention Center and Parking System funds' budgets later in
// the spring. The Finance Department posts one book a year on charlestonwv.gov. See
// ./documents.ts for the documents, the robots.txt reading and what could not be read.
//
// What each book gives (the budget year's column only, always the last column):
// - General Fund Revenue Summary: every revenue line, the three group subtotals and Total Revenue,
//   recorded as "Budgeted revenue estimate (General Fund Revenue Summary)". The budgeted use of
//   fund balance, printed above the lines and outside Total Revenue, is left out.
// - General Fund Expenditure Summary: the five category totals (Personal Services, Contractual,
//   Commodities, Capital Outlay, Contributions & Other) and TOTAL EXPENDITURES; the reader checks
//   every category's object codes against its total. Its employee counts (Elected Officials,
//   Regular Employees, Total Employees) give the positions.
// - From FY 2025, the General Fund Expenditure Summary by Department: every department.
// - Dates: the cover (the date presented or approved) and the fiscal year it covers.
//
// The stage comes from the cover's edition (./documents.ts, ./aliases.ts): "Presented <date>" is
// the Mayor's proposal, "Approved <date>" is adopted. The column headers do not decide it: the
// approved books head the budget year's spending "Proposed", "Requested" or "Approved FY <yyyy>"
// and its revenue "Estimated FY <yyyy>". Before an approved book is recorded as adopted, its
// budget-year spending must equal the "Original FY <yyyy>" column of the next year's book (the
// budget as originally adopted, restated a year later), so an approved book that merely reprinted
// the proposal could not pass unless Council adopted the proposal unchanged.
//
// Not recorded, and why:
// - FY 2027 adopted: the City's site posts only the edition presented on March 2, 2026; Council's
//   journals are on a host whose robots.txt disallows Claude's agents, and the State Auditor's site
//   reset the connection.
// - Proposals for FY 2021 to 2026: not posted; the site keeps one edition a year.
// - All funds: no book prints a total across funds. The Coal Severance Fund, the Employee
//   Healthcare Reserve Fund, the Coliseum and Convention Center Fund and the Parking System Fund
//   have their own pages; capital project, grant, pension and other funds are outside the book.
//   So the Census cross-check, which needs an all-funds figure, is not made.
// - Positions by department: Section 3 prints each department's authorized positions in two
//   side-by-side panels; only the summary's counts are read.
// - FY 2020 and earlier: another layout (./documents.ts).
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  amount,
  departmentSummary,
  expenditureSummary,
  revenueSummary,
  rowsTable,
  type DepartmentSummary,
  type ExpenditureSummary,
  type RevenueSummary,
} from "./books.ts";
import { DOC, DOCUMENTS, PLACE_ID, inWords } from "./documents.ts";

// ---- bases ----

const GF = "general-fund";
const GF_BASIS =
  "General Fund expenditures as the budget book's General Fund Expenditure Summary totals them (TOTAL EXPENDITURES): every department, including transfers to other funds, contributions to other governments and agencies, retiree health care, debt service and capital outlay. The Coal Severance, Employee Healthcare Reserve, Coliseum and Convention Center and Parking System funds the book also presents are not included";
const GF_REVENUE_BASIS =
  "General Fund revenue as the General Fund Revenue Summary totals it (Total Revenue): taxes, fees and permits, transfers in from other funds, and reimbursements. The budgeted use of fund balance, which the book adds to Total Revenue to make Total Available, is not included";
const EMPLOYEES = "general-fund-employees";
const EMPLOYEES_BASIS =
  "General Fund employees as the General Fund Expenditure Summary counts them (Total Employees): elected officials (the Mayor, City Council and other elected offices) and regular full-time employees, whole positions";

/** The category totals' printed labels and the names they are shown by. */
const CATEGORY_NAMES: Record<string, string> = {
  "TOTAL PERSONAL SERVICES": "Personal Services",
  "TOTAL CONTRACTUAL": "Contractual Services",
  "TOTAL COMMODITIES": "Commodities",
  "TOTAL CAPITAL OUTLAY": "Capital Outlay",
  "TOTAL CONTRIBUTIONS & OTH.": "Contributions and Other",
};
const CATEGORY_ALIASES = Object.fromEntries(
  Object.entries(CATEGORY_NAMES).map(([printed, name]) => [tidyName(printed), name]),
);

// ---- where the summaries are (PDF pages; every book prints its folio one less) ----

interface BookPages {
  revenue: number[];
  expenditure: number[];
  /** The summary by department, printed from FY 2025. */
  department?: number[];
}

const PAGES: Record<number, BookPages> = {
  2027: { revenue: [4, 5], expenditure: [6, 7, 8], department: [9, 10] },
  2026: { revenue: [4, 5], expenditure: [6, 7], department: [8, 9] },
  2025: { revenue: [4, 5], expenditure: [6, 7], department: [8, 9] },
  2024: { revenue: [4, 5], expenditure: [6, 7] },
  2023: { revenue: [4, 5], expenditure: [6, 7] },
  2022: { revenue: [4, 5], expenditure: [6, 7] },
  2021: { revenue: [4], expenditure: [5, 6] },
};

const docId = (fy: number, stage: BudgetStage) => `fy${fy}-${stage}`;

interface Book {
  fy: number;
  stage: BudgetStage;
  doc: string;
  revenue: RevenueSummary;
  expenditure: ExpenditureSummary;
  department: DepartmentSummary | null;
}

function readBook(ctx: PlaceContext, fy: number, stage: BudgetStage): Book {
  const pages = PAGES[fy];
  if (!pages) throw new Error(`no pages for FY ${fy}`);
  const doc = docId(fy, stage);
  if (DOC(doc).stage !== stage) throw new Error(`${doc} is not the ${stage} edition`);
  return {
    fy,
    stage,
    doc,
    revenue: revenueSummary(ctx, doc, pages.revenue, fy),
    expenditure: expenditureSummary(ctx, doc, pages.expenditure, fy),
    department: pages.department ? departmentSummary(ctx, doc, pages.department, fy) : null,
  };
}

/** "Municipal Budget FY 2026, Approved March 17, 2025: General Fund Revenue Summary: Estimated FY 2026". */
function columnOf(b: Book, table: string, header: string): string {
  return `Municipal Budget FY ${b.fy}, ${DOC(b.doc).edition}: ${table}: ${header}`;
}

const REVENUE_TITLE = "General Fund Revenue Summary";
const EXPENDITURE_TITLE = "General Fund Expenditure Summary";
const DEPARTMENT_TITLE = "General Fund Expenditure Summary by Department";

function meta(
  b: Book,
  m: Omit<TableMeta, "doc" | "page" | "pageLabel" | "precision"> & { precision?: number },
): Omit<TableMeta, "page" | "pageLabel"> {
  return { precision: 1, ...m, doc: b.doc };
}

function tables(b: Book): { tables: BudgetTable[]; spendingColumn: string } {
  const e = b.expenditure;
  const spendingColumn = columnOf(b, EXPENDITURE_TITLE, e.column);
  const byCategory = rowsTable(
    meta(b, {
      id: "spending-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: GF,
      title: EXPENDITURE_TITLE,
      aliases: CATEGORY_ALIASES,
    }),
    e.categories,
    e.total,
    spendingColumn,
  );
  const out: BudgetTable[] = [byCategory];
  const d = b.department;
  if (d)
    out.push(
      rowsTable(
        meta(b, {
          id: "spending-by-department",
          measure: "spending",
          scope: "general_fund",
          dimension: "department",
          basisKey: GF,
          title: DEPARTMENT_TITLE,
        }),
        d.departments,
        d.total,
        columnOf(b, DEPARTMENT_TITLE, d.column),
      ),
    );
  const r = b.revenue;
  out.push(
    rowsTable(
      meta(b, {
        id: "revenue-by-source",
        measure: "revenue",
        scope: "general_fund",
        dimension: "source",
        basisKey: GF,
        title: `Budgeted revenue estimate (${REVENUE_TITLE})`,
      }),
      r.lines,
      r.total,
      columnOf(b, REVENUE_TITLE, r.column),
    ),
    rowsTable(
      meta(b, {
        id: "positions",
        measure: "positions",
        scope: "general_fund",
        dimension: "category",
        basisKey: EMPLOYEES,
        precision: 0.01,
        title: `${EXPENDITURE_TITLE} (employees)`,
      }),
      [e.elected, e.regular],
      e.employees,
      spendingColumn,
    ),
  );
  return { tables: out, spendingColumn };
}

const BASIS_OF: Record<string, string> = {
  "spending-by-category": GF_BASIS,
  "revenue-by-source": GF_REVENUE_BASIS,
  positions: EMPLOYEES_BASIS,
};

function snapshot(b: Book, notes: string[]): BudgetSnapshot {
  const { tables: ts, spendingColumn } = tables(b);
  const totals = ts
    .filter((t) => t.id !== "spending-by-department")
    .map((t) => {
      const basis = BASIS_OF[t.id];
      if (!basis) throw new Error(`no basis for ${t.id}`);
      return totalOf(t, basis);
    });
  const rounding = b.expenditure.rounding.map(
    (x) =>
      `In the General Fund Expenditure Summary, the object codes under "${x.label}" add up to ${Math.abs(x.difference)} dollar${Math.abs(x.difference) === 1 ? "" : "s"} ${x.difference > 0 ? "more" : "less"} than the category total the book prints (rounding in the book); the category total is recorded as printed.`,
  );
  const edition = DOC(b.doc).edition;
  return {
    id: `fy${b.fy}-${b.stage}`,
    fiscalYear: b.fy,
    stage: b.stage,
    stageLabel:
      b.stage === "proposed"
        ? `Mayor's proposed budget (${edition.replace(/^Presented/, "presented to City Council")})`
        : `Municipal budget as approved by City Council (${edition.replace(/^Approved (by (City )?Council )?/, "")})`,
    role: "budget_year",
    columnLabel: spendingColumn,
    totals,
    tables: ts,
    notes: [...notes, ...rounding],
  };
}

// ---- events ----

function fiscalYearStart(ctx: PlaceContext, b: Book): BudgetEvent {
  return quotedEvent(ctx, {
    kind: "fiscal_year_start",
    date: `${b.fy - 1}-07-01`,
    label: `Fiscal year ${b.fy} begins on ${inWords(`${b.fy - 1}-07-01`)}`,
    status: "held",
    receipt: {
      doc: b.doc,
      page: 1,
      pageLabel: "cover",
      table: "Cover",
      row: null,
      column: null,
      quote: `July 1, ${b.fy - 1}`,
    },
  });
}

/** The edition's date, from the cover: "Approved March 17, 2025" -> 2025-03-17. */
function editionDate(edition: string): string {
  const m = /([A-Z][a-z]+) (\d{1,2}), (20\d\d)$/.exec(edition);
  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  const month = m ? months.indexOf(m[1] ?? "") + 1 : 0;
  if (!m || month === 0) throw new Error(`no date in "${edition}"`);
  return `${m[3]}-${String(month).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
}

function editionEvent(ctx: PlaceContext, b: Book): BudgetEvent {
  const edition = DOC(b.doc).edition;
  const date = editionDate(edition);
  return quotedEvent(ctx, {
    kind: b.stage === "proposed" ? "proposed_released" : "adopted",
    date,
    label:
      b.stage === "proposed"
        ? `The Mayor presents the FY ${b.fy} budget to City Council on ${inWords(date)}`
        : `City Council approves the FY ${b.fy} General Fund budget on ${inWords(date)}`,
    status: "held",
    receipt: {
      doc: b.doc,
      page: 1,
      pageLabel: "cover",
      table: "Cover",
      row: null,
      column: null,
      quote: edition,
    },
  });
}

// ---- cycles ----

const fmt = (n: number) => `$${n.toLocaleString("en-US")}`;

/**
 * An approved book is recorded as adopted only if its budget-year spending equals the next
 * year's book's "Original FY <yyyy>" column (the original adopted budget, restated): from the
 * summary by department where the next book prints one, else from the expenditure summary.
 */
function confirmAdopted(b: Book, next: Book): string[] {
  const adopted = amount(b.expenditure.total);
  const restated = next.department?.priorOriginal ?? next.expenditure.priorOriginal;
  const where = next.department ? DEPARTMENT_TITLE : EXPENDITURE_TITLE;
  if (adopted !== restated)
    throw new Error(
      `FY ${b.fy}: the approved book's spending ${adopted} is not the ${next.doc} book's original FY ${b.fy} budget ${restated}`,
    );
  const notes = [
    `The approved book heads the budget year's spending column "${b.expenditure.column}"; the stage comes from the book's cover ("${DOC(b.doc).edition}"). Its General Fund spending, ${fmt(adopted)}, equals the "Original FY ${b.fy}" column of the FY ${next.fy} book's ${where}, the budget as originally adopted.`,
  ];
  if (next.department && next.expenditure.priorOriginal !== restated)
    notes.push(
      `The FY ${next.fy} book's ${EXPENDITURE_TITLE} prints the original FY ${b.fy} budget as ${fmt(next.expenditure.priorOriginal)}, against ${fmt(restated)} in its ${DEPARTMENT_TITLE} and in this book; the figures here are this book's.`,
    );
  return notes;
}

const ADOPTED_YEARS = [2026, 2025, 2024, 2023, 2022, 2021];

function cycles(ctx: PlaceContext): CycleDraft[] {
  const books = new Map<string, Book>();
  const book = (fy: number, stage: BudgetStage) => {
    const key = docId(fy, stage);
    let b = books.get(key);
    if (!b) {
      b = readBook(ctx, fy, stage);
      books.set(key, b);
    }
    return b;
  };
  const label = (fy: number) => `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`;

  const proposed = book(2027, "proposed");
  const out: CycleDraft[] = [
    {
      cycle: "fy2027",
      cycleLabel: label(2027),
      cadence: "annual",
      events: [editionEvent(ctx, proposed), fiscalYearStart(ctx, proposed)],
      snapshots: [
        snapshot(proposed, [
          `The book posted on the City's site for FY 2027 is the edition the Mayor presented to City Council on March 2, 2026 (its cover reads "${DOC(proposed.doc).edition}"), recorded as the proposal. No edition as approved by City Council is posted, so FY 2027 has no adopted figures.`,
          `The ${REVENUE_TITLE} heads the budget year "${proposed.revenue.column}": the proposal's budgeted revenue estimate.`,
        ]),
      ],
      notes: [
        "City Council's approval of the FY 2027 budget is not recorded: the City's site does not post the approved edition, Council's journals since 2019 are on a host (charlestonwv.civicclerk.com) whose robots.txt disallows Claude's agents, and the State Auditor's site (www.wvsao.gov), where approved municipal budgets are filed, reset the connection.",
      ],
    },
  ];
  for (const fy of ADOPTED_YEARS) {
    const b = book(fy, "adopted");
    const next = fy === 2026 ? proposed : book(fy + 1, "adopted");
    out.push({
      cycle: `fy${fy}`,
      cycleLabel: label(fy),
      cadence: "annual",
      events: [editionEvent(ctx, b), fiscalYearStart(ctx, b)],
      snapshots: [
        snapshot(b, [
          ...confirmAdopted(b, next),
          `The ${REVENUE_TITLE} heads the budget year "${b.revenue.column}": the adopted budget's revenue estimate.`,
        ]),
      ],
      notes: [
        `Only the edition approved by City Council is posted for FY ${fy}; the Mayor's proposal is not, so this cycle has no proposed figures.`,
      ],
    });
  }
  return out;
}

export const CHARLESTON_WV: PlaceBudgetSpec = {
  placeId: PLACE_ID,
  placeName: "Charleston",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  cycles,
  census: {
    comparisons: [],
    unavailable:
      "No Charleston budget book prints an all-funds total: each book adopts the General Fund (with the Coal Severance and Employee Healthcare Reserve funds on their own pages) and, separately, the Coliseum and Convention Center and Parking System funds, while capital project, grant, pension and other funds are outside it. The cross-check needs an all-funds figure, so it is not made. For scale only: the General Fund adopted for FY 2024 ($111,573,427) is 0.611 of Census general expenditure for FY 2024 ($182,586,000), which also counts the City's spending outside the General Fund.",
  },
};
