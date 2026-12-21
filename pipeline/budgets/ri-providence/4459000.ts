// City of Providence, Rhode Island (4459000). The fiscal year runs July 1 to June 30 and is named
// for the year it ends: FY 2026-27 is fiscal 2027. Under the Home Rule Charter the Mayor submits a
// proposed budget in the spring, with the proposed Municipal Appropriation Ordinance; the City
// Council's Finance Committee holds hearings and the Council adopts the ordinance in June (in some
// years July). The Office of Management and Budget publishes both editions as "Ordinance Books"
// on the Controller's Office Financial Reports page (./documents.ts).
//
// The operating budget is the General Fund's alone ("The City's General Fund is the only fund that
// is included in the operating budget", FY 2024 Approved Budget Book). The appropriation ordinance
// prints, for the year:
// - the receipts it estimates, by revenue account, and their total (recorded as "Budgeted revenue
//   estimate (...)" under the lead's revenue ruling);
// - the summary of budgeted expenditures by department (account unit), each with its objects.
//   FY 2021 to 2024 print the budget total; FY 2025 on print none, so the total is the sum of the
//   departments' printed figures (derived, every input cited), and the place file requires it to
//   equal both the sum of the printed objects and the printed receipts total (the budget is
//   balanced; the books of FY 2021 to 2024 print equal totals for both).
//
// The stage comes from the book's edition (`editionStage`), never from a column heading: the cover
// prints "PROPOSED ORDINANCES" or "APPROVED ORDINANCES" (FY 2021 to 2023), "PROPOSED BUDGET"
// (FY 2024), "Approved" (FY 2026), "Proposed" or "Adopted" (FY 2027); where the cover prints no
// edition (FY 2024 approved, FY 2025 both, FY 2026 proposed) the City's own link text names it.
// Two adopted books head a column with the wrong year or stage, and the notes say so: the FY 2023
// approved book prints "Proposed" under its expense summary's title, and the FY 2027 adopted book
// heads its expenditures "FY2026 Adopted Expenditures". In both the figures are the adopted ones:
// each book's departments add up to its own receipts estimate, which differs from the proposed
// book's (and, for FY 2027, from FY 2026's adopted total).
//
// Not read, and why:
// - FY 2018 to 2020: the ordinance books of those years also carry the School Department's
//   ordinances, and their receipts include the School Department's state aid, tuition and Medicaid
//   reimbursements (FY 2020 adopted: $770,169,494 of receipts against the City's $506,060,691
//   budget total), so their figures are on another basis than FY 2021 on. The FY 2017 link on the
//   Financial Reports page serves the FY 2018 approved book.
// - Positions: the Municipal Classification Ordinance fixes the maximum number of employees per
//   class and section, but prints no total.
// - The open-data portal's budget tables (data.providenceri.gov) end with FY 2021 and FY 2024
//   files; the ordinance books cover every year read here on one basis.
// - The budget books (FY 2024 and earlier) repeat the ordinance's General Fund figures beside
//   actuals and forecasts; the ordinance is the legal appropriation.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  readAcctUnitSummary,
  readDepartmentSummary,
  readReceipts,
  type ExpenditureSummary,
  type PageText,
} from "./books.ts";
import { BOOKS, bookFor, type OrdinanceBook } from "./documents.ts";
import { capture } from "../../../shared/must.ts";

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022, 2021] as const;

/** Renames that need judgment: one department printed two ways in one era of the books. */
const ALIASES: Readonly<Record<string, string>> = {};

/**
 * What the books print that does not add up, each checked exactly: any other mismatch, stray figure
 * or malformed figure blocks the year.
 */
interface Errata {
  /** Revenue rows that do not add up to the printed total: the total less the rows' sum. */
  receiptsShortBy?: number;
  /** Departments whose printed objects do not add up to their figure: figure less objects. */
  objectMismatches?: { code: string; difference: number }[];
  /** Figures printed alone on a line, with no label, outside any department (FY 2025 on). */
  unlabeled?: string[];
  /** Figures printed with dots for commas. */
  dotted?: string[];
  notes: string[];
}

const ERRATA: Partial<Record<string, Errata>> = {
  "fy2023-adopted-ordinances": {
    receiptsShortBy: 20_000,
    objectMismatches: [{ code: "506", difference: -1 }],
    dotted: ["6.344.750"],
    notes: [
      "The approved book's receipts table prints eight revenue accounts that add up to $568,319,683, $20,000 less than its printed Total and the WHEREAS clause's $568,339,683 (which equal the budget total). The table by account is left out; the printed total is recorded.",
      "The approved book prints \"Proposed\" under the title of its expense summary, as the proposed book does. The figures are the approved ones: they add up to the approved book's FISCAL YEAR 2023 BUDGET TOTAL of $568,339,683, which equals its own receipts estimate and differs from the proposed book's $567,341,359.",
      "The approved book prints Grants Commissions & Misc.'s TOTAL as \"6.344.750\", with dots; it is read as $6,344,750, the figure of the unit's one object line (Services) on the same page. Environmental Control's objects add up to $1 more than its TOTAL; the TOTAL is recorded.",
    ],
  },
  "fy2024-adopted-ordinances": {
    objectMismatches: [{ code: "901", difference: 500 }],
    notes: [
      "The approved book prints Recorder of Deeds' TOTAL as $629,488 but omits the $500 Supplies line the proposed book prints under it, so its objects add up to $628,988; the TOTAL, which the budget total adds, is recorded.",
    ],
  },
  "fy2025-adopted-ordinances": {
    unlabeled: ["9,395,797", "5,793,723"],
    notes: [
      "The FY 2025 approved book prints two figures with no label on lines of their own (9,395,797 under the Law Department, 5,793,723 under Planning & Urban Development). They belong to no department: every department's objects add up to its figure, and the departments add up to the receipts estimate. They are not recorded.",
    ],
  },
  "fy2026-proposed-ordinances": {
    unlabeled: ["5,306,725"],
    notes: [
      "The FY 2026 proposed book prints one figure with no label on a line of its own (5,306,725). It belongs to no department: every department's objects add up to its figure, and the departments add up to the receipts estimate. It is not recorded.",
    ],
  },
  "fy2026-adopted-ordinances": {
    objectMismatches: [{ code: "402", difference: 20 }],
    notes: [
      "The FY 2026 approved book prints Structures & Zoning at $2,439,374, $20 more than its two object lines ($2,439,354); the department's figure is recorded, and the departments add up exactly to the receipts estimate.",
    ],
  },
  "fy2027-adopted-ordinances": {
    notes: [
      'The FY 2027 adopted book heads its expenditure column "FY2026 Adopted Expenditures" under the title "Summary of Budgeted Expenditures for Fiscal Year 2027". The figures are FY 2027\'s: they add up to the book\'s receipts estimate for the fiscal year ending June 30, 2027 ($635,828,389), not to FY 2026\'s adopted $624,786,592.',
    ],
  },
};

interface Adoption {
  date: string;
  /** The book that prints the date, and its page. */
  doc: string;
  page: number;
  quote: string;
  chapter: string;
  /** For a date read from the next year's ordinance: the appropriation its title restates, if it agrees. */
  restates?: number;
}

/**
 * When each year's appropriation ordinance was approved: printed under the adopted ordinance's
 * chapter heading (FY 2021 to 2023), or in the title of the next year's proposed ordinance, which
 * amends it (FY 2024 to 2026). The FY 2027 adopted book prints no chapter or date.
 */
const ADOPTIONS: Partial<Record<number, Adoption>> = {
  2021: {
    date: "2021-04-19",
    doc: "fy2021-adopted-ordinances",
    page: 10,
    quote: "Approved April 19, 2021",
    chapter: "Chapter 2021-8, No. 177",
  },
  2022: {
    date: "2021-07-16",
    doc: "fy2022-adopted-ordinances",
    page: 10,
    quote: "Approved July 16, 2021",
    chapter: "Chapter 2021-26, No. 342",
  },
  2023: {
    date: "2022-06-24",
    doc: "fy2023-adopted-ordinances",
    page: 10,
    quote: "Approved June 24, 2022",
    chapter: "Chapter 2022-28, No. 221",
  },
  2024: {
    date: "2023-06-26",
    doc: "fy2025-proposed-ordinances",
    page: 10,
    quote: "CHAPTER 2023-12, NO. 294, APPROVED JUNE 26, 2023",
    chapter: "Chapter 2023-12, No. 294",
    restates: 583_213_211,
  },
  2025: {
    date: "2024-06-28",
    doc: "fy2026-proposed-ordinances",
    page: 10,
    quote: "CHAPTER 2024-36, NO. 321, APPROVED JUNE 28, 2024",
    chapter: "Chapter 2024-36, No. 321",
  },
  2026: {
    date: "2025-07-15",
    doc: "fy2027-proposed-ordinances",
    page: 10,
    quote: "CHAPTER 2025-31, NO. 327, APPROVED JULY 15, 2025",
    chapter: "Chapter 2025-31, No. 327",
    restates: 624_786_592,
  },
};

const BASIS = {
  spending: {
    key: "pvd-general-fund-appropriation",
    text: "The City's General Fund appropriation by department (account unit), as the Municipal Appropriation Ordinance's summary of budgeted expenditures prints it. The operating budget is the General Fund only: it includes the City's own appropriation to the Providence School Department (in Non Departmental), debt service, the pension contribution and the employee benefits budgeted centrally, but not the School Department's state and federal aid and other school funds, the Water Supply Board, special revenue, grant or capital funds",
  },
  revenue: {
    key: "pvd-general-fund-receipts",
    text: "Budgeted revenue estimate (Municipal Appropriation Ordinance): the General Fund receipts the ordinance estimates for the year, by revenue account, including transfers from other funds; the budget is balanced, so they equal the appropriation. An estimate, not actual collections",
  },
} as const;

const WORDS: Record<BudgetStage, RegExp> = {
  proposed: /propos/i,
  adopted: /approv|adopt/i,
};

/**
 * The stage of a book, from its edition: the cover's edition word, where the cover prints one, must
 * be on page 1 and name that stage only; where the cover prints none (the City's link text names
 * the edition), page 1 must name no edition at all.
 */
export function editionStage(ctx: PlaceContext, b: OrdinanceBook): BudgetStage {
  const cover = ctx.pageText(b.id, 1).replace(/\s+/g, " ");
  const other: BudgetStage = b.stage === "proposed" ? "adopted" : "proposed";
  if (b.coverWord !== null) {
    if (!cover.includes(b.coverWord))
      throw new Error(`${b.id}: the cover does not print "${b.coverWord}"`);
    if (WORDS[other].test(cover)) throw new Error(`${b.id}: the cover names the ${other} edition`);
  } else if (WORDS.proposed.test(cover) || WORDS.adopted.test(cover))
    throw new Error(`${b.id}: the cover names an edition; record it from the cover`);
  if (!WORDS[b.stage].test(b.edition))
    throw new Error(`${b.id}: the edition "${b.edition}" does not name the ${b.stage} stage`);
  return b.stage;
}

const pageLabel = (page: number) => `PDF page ${page}`;

function cite(
  b: OrdinanceBook,
  page: number,
  table: string,
  row: string | null,
  column: string,
): BudgetCite {
  return { doc: b.id, page, pageLabel: pageLabel(page), table, row, column };
}

function line(
  b: OrdinanceBook,
  page: number,
  table: string,
  original: string,
  name: string,
  amount: number,
  column: string,
): BudgetLine {
  const { name: tidy, key } = normalizeLabel(name, ALIASES);
  return { key, name: tidy, original, amount, receipt: cite(b, page, table, original, column) };
}

function summaryOf(
  ctx: PlaceContext,
  b: OrdinanceBook,
  errata: Errata | undefined,
): ExpenditureSummary {
  const [first, last] = b.summaryPages;
  const pages: PageText[] = [];
  for (let p = first; p <= last; p++) pages.push({ page: p, text: ctx.pageText(b.id, p) });
  const summary =
    b.fiscalYear <= 2024
      ? readAcctUnitSummary(pages, b.fiscalYear, errata?.dotted ?? [])
      : readDepartmentSummary(pages, b.fiscalYear);
  const expected = JSON.stringify(errata?.objectMismatches ?? []);
  if (JSON.stringify(summary.objectMismatches) !== expected)
    throw new Error(
      `${b.id}: departments whose objects do not add up: ${JSON.stringify(summary.objectMismatches)}, expected ${expected}`,
    );
  if (JSON.stringify(summary.unlabeled) !== JSON.stringify(errata?.unlabeled ?? []))
    throw new Error(`${b.id}: unlabeled figures ${JSON.stringify(summary.unlabeled)}`);
  return summary;
}

/** The summary's title as printed on its first page. */
function summaryTitle(ctx: PlaceContext, b: OrdinanceBook): string {
  const text = ctx.pageText(b.id, b.summaryPages[0]).replace(/\s+/g, " ");
  const m =
    /SUMMARY OF CITY BUDGET EXPENSES for FISCAL YEAR \d{4}|Summary of (?:City )?Budgeted Expenditures for Fiscal Year \d{4}/.exec(
      text,
    );
  if (!m?.[0].endsWith(String(b.fiscalYear)))
    throw new Error(
      `${b.id}: no summary title for FY ${b.fiscalYear} on page ${b.summaryPages[0]}`,
    );
  return m[0];
}

function spendingTable(
  ctx: PlaceContext,
  b: OrdinanceBook,
  stage: BudgetStage,
  errata: Errata | undefined,
  receiptsTotal: number,
): { table: BudgetTable; column: string } {
  const summary = summaryOf(ctx, b, errata);
  const title = summaryTitle(ctx, b);
  if (b.columnHeader !== null) {
    // The header is printed under the title, on the title's page or at the top of the next.
    const [p1] = b.summaryPages;
    const head = `${ctx.pageText(b.id, p1)} ${ctx.pageText(b.id, p1 + 1)}`.replace(/\s+/g, " ");
    if (!head.includes(b.columnHeader))
      throw new Error(
        `${b.id}: the column header "${b.columnHeader}" is not on pages ${p1}-${p1 + 1}`,
      );
  }
  const column = `${b.edition}: ${b.columnHeader ?? title}`;
  const lines = summary.lines
    .filter((l) => l.amount !== 0)
    .map((l) => line(b, l.page, title, l.label, l.name, l.amount, column));
  const sum = lines.reduce((acc, l) => acc + l.amount, 0);
  if (sum !== receiptsTotal)
    throw new Error(
      `${b.id}: the departments add up to ${sum}, the receipts estimate is ${receiptsTotal}`,
    );
  if (
    summary.objectSum + (errata?.objectMismatches ?? []).reduce((a, m) => a + m.difference, 0) !==
    sum
  )
    throw new Error(`${b.id}: the objects do not add up to the departments`);
  let total: BudgetTable["total"];
  if (summary.total) {
    total = {
      amount: summary.total.amount,
      receipt: cite(b, summary.total.page, title, summary.total.label, column),
    };
  } else {
    const firstLine = lines[0];
    const lastLine = lines.at(-1);
    if (!firstLine || !lastLine) throw new Error(`${b.id}: no departments`);
    total = {
      amount: sum,
      receipt: {
        doc: b.id,
        page: firstLine.receipt.page,
        pageLabel: `sum of the department figures printed on PDF pages ${firstLine.receipt.page} to ${lastLine.receipt.page}`,
        table: title,
        row: null,
        column,
        derived: {
          method: `${stage} General Fund appropriation = the sum of the ${lines.length} department figures the ordinance's summary prints; the summary prints no total. It equals the sum of the printed objects and the receipts the ordinance estimates ($${receiptsTotal.toLocaleString("en-US")}), as the budget is balanced`,
          inputs: lines.map((l) => ({ ...l.receipt })),
        },
      },
    };
  }
  return {
    column,
    table: {
      id: "general-fund-by-department",
      measure: "spending",
      scope: "general_fund",
      dimension: "department",
      basisKey: BASIS.spending.key,
      precision: 1,
      title,
      total,
      lines,
    },
  };
}

function revenue(
  ctx: PlaceContext,
  b: OrdinanceBook,
  errata: Errata | undefined,
): { table: BudgetTable | null; total: BudgetTotal; amount: number } {
  const r = readReceipts(ctx.pageText(b.id, b.receiptsPage));
  if (r.fiscalYear !== b.fiscalYear) throw new Error(`${b.id}: receipts for FY ${r.fiscalYear}`);
  const column = `${b.edition}: ${r.column}`;
  if (/propos|adopt|approv/i.test(r.column) && !WORDS[b.stage].test(r.column))
    throw new Error(`${b.id}: the receipts column "${r.column}" names the other stage`);
  const title = `Budgeted revenue estimate (Municipal Appropriation Ordinance: receipts for the fiscal year ending June 30, ${b.fiscalYear})`;
  const short = r.total.amount - r.linesSum;
  if (short !== (errata?.receiptsShortBy ?? 0))
    throw new Error(
      `${b.id}: the receipts add up to ${r.linesSum}, the total is ${r.total.amount}`,
    );
  const totalValue = {
    amount: r.total.amount,
    receipt: cite(b, b.receiptsPage, title, r.total.label, column),
  };
  const totalOnly: BudgetTotal = {
    measure: "revenue",
    scope: "general_fund",
    basisKey: BASIS.revenue.key,
    basis: BASIS.revenue.text,
    value: totalValue,
  };
  if (short !== 0) return { table: null, total: totalOnly, amount: r.total.amount };
  const table: BudgetTable = {
    id: "general-fund-revenue-by-source",
    measure: "revenue",
    scope: "general_fund",
    dimension: "source",
    basisKey: BASIS.revenue.key,
    precision: 1,
    title,
    total: totalValue,
    lines: r.rows
      .filter((row) => row.amount !== 0)
      .map((row) => line(b, b.receiptsPage, title, row.label, row.name, row.amount, column)),
  };
  return { table, total: totalOf(table, BASIS.revenue.text), amount: r.total.amount };
}

function snapshot(ctx: PlaceContext, fy: number, stage: BudgetStage): BudgetSnapshot {
  const b = bookFor(fy, stage);
  if (editionStage(ctx, b) !== stage) throw new Error(`${b.id}: not a ${stage} book`);
  const errata = ERRATA[b.id];
  const rev = revenue(ctx, b, errata);
  const spending = spendingTable(ctx, b, stage, errata, rev.amount);
  const notes = [
    stage === "proposed"
      ? `The Mayor's proposed budget, as the proposed Municipal Appropriation Ordinance prints it (${b.edition}).`
      : `The budget the City Council adopted, as the Municipal Appropriation Ordinance prints it (${b.edition}).`,
    "General Fund only: the City budgets no other fund in its operating budget.",
    ...(b.editionFrom === "link"
      ? [
          `The book's cover names no edition; the City's Financial Reports page links it as "${b.title.replace(/^.*\((.*)\)$/, "$1")}".`,
        ]
      : []),
    ...(spending.table.total.receipt.derived
      ? [
          "The summary prints no total; the spending total is the sum of the departments' printed figures, which equals both the printed objects and the printed receipts estimate.",
        ]
      : []),
    ...(errata?.notes ?? []),
  ];
  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: b.edition,
    role: "budget_year",
    columnLabel: spending.column,
    totals: [totalOf(spending.table, BASIS.spending.text), rev.total],
    tables: rev.table ? [spending.table, rev.table] : [spending.table],
    notes,
  };
}

function adoptionEvent(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const a = ADOPTIONS[fy];
  if (!a) return [];
  if (a.restates !== undefined) {
    const flat = ctx.pageText(a.doc, a.page).replace(/\s+/g, " ");
    const m =
      /MAKING AN APPROPRIATION OF [^$]*\(\$([\d,]+)\)+,? FOR THE FISCAL YEAR ENDING JUNE 30, (\d{4})/.exec(
        flat,
      );
    if (!m || Number(capture(m, 1).replace(/,/g, "")) !== a.restates || Number(m[2]) !== fy)
      throw new Error(
        `FY ${fy}: ${a.doc}'s title does not restate the FY ${fy} appropriation of ${a.restates}`,
      );
  }
  return [
    quotedEvent(ctx, {
      kind: "adopted",
      date: a.date,
      label: `Municipal Appropriation Ordinance approved (${a.chapter})`,
      status: "held",
      receipt: {
        doc: a.doc,
        page: a.page,
        pageLabel: pageLabel(a.page),
        table: "Municipal Appropriation Ordinance, title",
        row: null,
        column: null,
        quote: a.quote,
      },
    }),
  ];
}

const CYCLE_NOTES: Partial<Record<number, string[]>> = {
  2021: [
    'The FY 2021 appropriation ordinance (Chapter 2021-8) is dated "Approved April 19, 2021", ten months into the fiscal year; the FY 2022 proposed ordinance, which amends it, gives the same date.',
  ],
  2024: [
    "Census cross-check, for scale only: the FY 2024 adopted General Fund appropriation, $583,213,211, is 0.512 of Census general expenditure for FY 2024 ($1,138,637,000). Census counts the School Department's whole budget (its state aid and federal funds, not only the City's appropriation to it), the Water Supply Board, grants and capital spending, which the General Fund budget leaves out. No all-funds budget is published, so census-crosscheck.json records no comparison.",
    'The FY 2024 adoption date is read from the FY 2025 proposed ordinance\'s title, which amends "Chapter 2023-12, No. 294, approved June 26, 2023" and restates its appropriation of $583,213,211, the FY 2024 approved budget total.',
  ],
  2025: [
    "The FY 2025 adoption date is read from the FY 2026 proposed ordinance's title, which amends \"Chapter 2024-36, No. 321, approved June 28, 2024\". That title restates the appropriation as $624,169,330, which is the FY 2026 proposal's own total, not FY 2025's adopted $599,771,876; only the chapter and date are used.",
  ],
  2026: [
    'The FY 2026 adoption date is read from the FY 2027 proposed ordinance\'s title, which amends "Chapter 2025-31, No. 327, approved July 15, 2025" and restates its appropriation of $624,786,592, the FY 2026 adopted total.',
  ],
  2027: [
    "The FY 2027 adopted book prints no chapter number or approval date for the ordinance, so the adoption is not dated here.",
  ],
};

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  return {
    cycle: `fy${fy}`,
    cycleLabel: `Fiscal year ${fy} (July 1, ${fy - 1} to June 30, ${fy})`,
    cadence: "annual",
    events: adoptionEvent(ctx, fy),
    snapshots: [snapshot(ctx, fy, "proposed"), snapshot(ctx, fy, "adopted")],
    notes: [
      "Read from the City's ordinance books: the Mayor's proposed Municipal Appropriation Ordinance and the ordinance as adopted. The books print no date for the Mayor's proposal or the Council's hearings, so the timeline holds the ordinance's approval only.",
      ...(CYCLE_NOTES[fy] ?? []),
    ],
  };
}

export const PROVIDENCE: PlaceBudgetSpec = {
  placeId: "4459000",
  placeName: "Providence",
  fiscalYearStartMonth: 7,
  documents: BOOKS,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [],
    unavailable:
      "Providence's operating budget is the General Fund only (\"The City's General Fund is the only fund that is included in the operating budget\", FY 2024 Approved Budget Book), and the ordinance books print no all-funds total: the School Department's state and federal aid, the Water Supply Board, special revenue, grant and capital funds are not appropriated in them. So there is no adopted all-funds budget for fiscal 2024 (Census's latest year) to set against Census general expenditure ($1,138,637,000). The FY 2024 cycle's notes give the General Fund's ratio for scale (0.512).",
  },
};
