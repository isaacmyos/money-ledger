// City of Sacramento (0664000). The fiscal year runs July 1 to June 30 and is named for the year it
// ends: FY2026/27 (fiscal year 2027) is July 1, 2026 to June 30, 2027. The City Manager releases
// the Proposed Budget in late April or early May; the Budget and Audit Committee and the City
// Council hold hearings in May and early June, and the Council adopts the budget by resolution in
// June. The Department of Finance then publishes the Approved Budget.
//
// Source: the Department of Finance's budget books on cityofsacramento.gov (each one PDF). Read
// with ./books.ts, from each book's Budget Schedules section (figures in thousands):
// - Schedule 1A, Current Operations - Appropriations by Fund: all funds, by fund;
// - Schedule 1B, Current Operations - Appropriations by Department: all funds, by department;
// - Schedule 1C, Staffing by Department: FTE positions, all funds, by department;
// - Schedule 1D, Staffing by Fund: the General Fund's FTE (its "Subtotal General Fund" row);
// - Schedule 2A, Summary of Revenues, Appropriations, & Changes in Fund Balance: revenue and
//   current operations by category, for all funds (Gross Total) and for the General Fund and
//   Measure U Fund together (the "Governmental Funds" column), and the total with the CIP;
// - Schedule 2B, Detail of Revenues, Appropriations, and Changes in Fund Balance: revenue by fund.
// Dates come from the Approved Budget of each year: the Budget Overview (proposal, first public
// hearing, as scheduled) and the budget resolution reprinted at the back (adoption).
//
// The stage comes from the book's edition, which the running head of every page read names
// ("FY2026/27 Approved Budget", "FY2026/27 Proposed Budget"; `editionStage` in ./books.ts), and the
// budget year's column is checked against the header printed above it ("FY2026/27" over
// "Approved"). The general stage words read "Approved" and "Proposed", so there is no aliases.ts.
//
// Not recorded, and why:
// - The open data portal's "City of Sacramento Approved Budgets" feature service
//   (services5.arcgis.com/54falWtcpty3V47Z, item 7b8b3680603c4894bd3faaa41c986c7c): its rows
//   (Fiscal_Year, Department, Fund, CATEGORY, Amount, ExpenseRevenue) carry no edition, so a row
//   cannot be shown to be the approved rather than the proposed or an amended figure, and the
//   portal has no proposed budget. The books are read instead. (Its FY 2027 expense rows add up to
//   $1,599,421,675 and its revenue rows to $1,656,205,163, Schedule 1A's and 2B's totals within
//   rounding.)
// - Proposed budgets before FY 2026/27: cityofsacramento.gov keeps only the current Proposed
//   Budget; earlier proposed books are attachments in the City's Legistar system
//   (sacramento.legistar.com), which answers HTTP 403 to the workspace, robots.txt included.
// - General Fund spending by department: no schedule prints it (the department sections print
//   each department's funds separately, and a table summed from them would be this pipeline's
//   own); the General Fund's total is recorded from Schedules 1A and 2B.
// - Schedule 6 (Revenue Budget, line-item detail) and the Capital Improvement Program book: the
//   revenue categories of Schedule 2A and the CIP total of Schedule 2A are recorded instead.
import type {
  BudgetEvent,
  BudgetSnapshot,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { quotedEvent, totalOf } from "../lib/build.ts";
import type { CycleDraft, DocumentSpec, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import {
  editionOf,
  editionStage,
  pageLabelOf,
  scheduleFigure,
  scheduleTable,
  yearColumn,
  type BookTableMeta,
  type ColumnSpec,
  type LabelRepair,
  type ScheduleSpec,
} from "./books.ts";
import { itemAt } from "../../../shared/must.ts";

const FINANCE = "City of Sacramento Department of Finance";
const TERMS =
  "Public record published by the City of Sacramento on cityofsacramento.gov; no license stated, reused as a public record with attribution";
const DAM = "https://www.cityofsacramento.gov/content/dam/portal/finance/Budget/";

/** Where each schedule is printed in a book: PDF page indexes. */
interface BookPages {
  s1a: number[];
  s1b: number;
  s1c: number;
  s1d: number;
  s2a: number;
  s2b: number[];
}

type SpecKey = "s1a" | "s1b" | "s1c" | "s1d" | "s2aRevenue" | "s2aSpending" | "s2aTotal" | "s2b";

interface Book {
  /** The edition as the running head of each page names it. */
  edition: string;
  url: string;
  pages: BookPages;
  /** Rows whose label stray text overlaps in the PDF's text layer (see ./books.ts). */
  repairs?: Partial<Record<SpecKey, LabelRepair[]>>;
  /** Tables left out of the snapshot, with the reason (a printed table that does not add up). */
  omit?: { table: string; note: string }[];
  /** Tables whose total row the book prints without a label (see ./books.ts). */
  unlabeledTotals?: { table: SpecKey; note: string }[];
}

const thousand = (n: number) => `$${n.toLocaleString("en-US")} thousand`;

/**
 * Schedule 2B's revenue by fund, left out where its Other Governmental Funds rows do not add up to
 * the subtotal it prints (by about $500 thousand in FY2023/24 to FY2025/26, a fund the schedule
 * counts in the subtotal but prints no row for). The figures are the schedule's own, checked when
 * the place file was written; the omitted table is still read, and its grand total must equal
 * Schedule 2A's (see `snapshotOf`).
 */
function byFundShort(
  fy: string,
  pages: string,
  rows: number,
  subtotal: number,
  grandTotal: number,
): { table: string; note: string } {
  return {
    table: "revenue-all-funds-by-fund",
    note: `Revenue by fund (Schedule 2B, printed pages ${pages}) is left out for ${fy}: the Total Revenues printed for the Other Governmental Funds add up to ${thousand(rows)}, ${thousand(subtotal - rows)} less than the subtotal the schedule prints (${thousand(subtotal)}, which Schedule 2A's Other Gov't Funds column also prints), so the table does not add up to its own total. All-funds revenue is recorded from Schedule 2A, whose categories add up to its total of ${thousand(grandTotal)}, the same grand total Schedule 2B prints.`,
  };
}

const BOOKS: Book[] = [
  {
    edition: "FY2026/27 Approved Budget",
    url: `${DAM}fy26-27-budget-development/FY2026-27%20Approved%20Operating%20Budget_for%20Web.pdf`,
    pages: { s1a: [154, 155], s1b: 156, s1c: 157, s1d: 158, s2a: 161, s2b: [162, 163] },
  },
  {
    edition: "FY2026/27 Proposed Budget",
    url: `${DAM}26-27-proposed/FY2026_27_Proposed_Operating_Budget_Web_v2.pdf`,
    pages: { s1a: [138, 139], s1b: 140, s1c: 141, s1d: 142, s2a: 145, s2b: [146, 147] },
    unlabeledTotals: [
      {
        table: "s2b",
        note: 'Schedule 2B of the FY2026/27 Proposed Budget (printed page 146) prints "Total" on its own line above the grand total figures and labels the Other Governmental Funds subtotal "Funds"; the figures under "Total" are read as the total, and its Total Revenues figure ($1,636,904 thousand) equals Schedule 2A\'s Total Current Resources.',
      },
    ],
    repairs: {
      s2aRevenue: [
        {
          page: 145,
          read: "Licenses es, o and e tuPermits es, a d",
          printed: "Licenses and Permits",
        },
        { page: 145, read: "Penalties , ,", printed: "Penalties" },
      ],
    },
  },
  {
    edition: "FY2025/26 Approved Budget",
    url: `${DAM}fy2025-26-approved/FY2025_26%20Approved%20Operating%20Budget.pdf`,
    pages: { s1a: [152, 153], s1b: 154, s1c: 155, s1d: 156, s2a: 159, s2b: [160, 161] },
    omit: [byFundShort("FY2025/26", "159 and 160", 163_845, 164_345, 1_566_968)],
    repairs: {
      s2aRevenue: [
        { page: 159, read: "Licenses , and Permits ,", printed: "Licenses and Permits" },
      ],
    },
  },
  {
    edition: "FY2024/25 Approved Budget",
    url: `${DAM}FY2024_25_Approved_Operating_Budget_4.3_Web.pdf`,
    pages: { s1a: [150, 151], s1b: 152, s1c: 153, s1d: 154, s2a: 157, s2b: [158, 159] },
    omit: [byFundShort("FY2024/25", "157 and 158", 157_328, 157_829, 1_515_522)],
    unlabeledTotals: [
      {
        table: "s2b",
        note: 'Schedule 2B of the FY2024/25 Approved Budget (printed page 158) prints its grand total row without the label "Total"; the row under "Subtotal Other Governmental Funds" is read as the total, and its Total Revenues figure ($1,515,522 thousand) equals Schedule 2A\'s Total Current Resources.',
      },
    ],
  },
  {
    edition: "FY2023/24 Approved Budget",
    url: `${DAM}approved-24/FY2023_24_Approved_Operating_Budget.pdf`,
    pages: { s1a: [110, 111], s1b: 112, s1c: 113, s1d: 114, s2a: 117, s2b: [118, 119] },
    omit: [byFundShort("FY2023/24", "117 and 118", 146_235, 146_735, 1_434_032)],
  },
  {
    edition: "FY2022/23 Approved Budget",
    url: `${DAM}22-23-Approved-Budget-and-CIP/FY202223ApprovedBudgetRevisedWEB2723.pdf`,
    pages: { s1a: [98, 99], s1b: 100, s1c: 101, s1d: 102, s2a: 105, s2b: [106, 107] },
  },
  {
    edition: "FY2021/22 Approved Budget",
    url: `${DAM}Approved_22/FY2021_22-Approved-Operating-Budget_for-Web.pdf`,
    pages: { s1a: [96, 97], s1b: 98, s1c: 99, s1d: 100, s2a: 103, s2b: [104, 105] },
  },
];

const bookOf = (b: Book) => editionStage(b.edition);
const docId = (b: Book) => `fy${bookOf(b).fiscalYear}-${bookOf(b).stage}`;
/** "FY2026/27" */
const fyLabel = (b: Book) => itemAt(b.edition.split(" "), 0);
/** "Approved" or "Proposed" */
const word = (b: Book) => itemAt(b.edition.split(" "), 1);

const DOCUMENTS: DocumentSpec[] = BOOKS.map((b) => ({
  id: docId(b),
  title: `City of Sacramento ${word(b)} Budget, Fiscal Year ${fyLabel(b).slice(2)}`,
  publisher: FINANCE,
  url: b.url,
  format: "pdf" as const,
  file: `${docId(b)}.pdf`,
  coversYear: bookOf(b).fiscalYear,
  terms: TERMS,
}));

// ---- names ----

/**
 * Renames, keyed by the tidied name as lib/normalize.ts looks them up. The text layer splits some
 * words after a "w" or "m" ("Cityw ide", "Governm ental"); each split name maps to the name as
 * the other books print it.
 */
const ALIASES: Readonly<Record<string, string>> = {
  // Split by the text layer.
  "Cityw ide and Community Support": "Citywide and Community Support",
  "Cityw ide Low Income Housing": "Citywide Low Income Housing",
  "Wastew ater": "Wastewater",
  "Wastew ater Development Fees": "Wastewater Development Fees",
  "Dow ntow n Impact Fee": "Downtown Impact Fee",
  "Dow ntow n Management District": "Downtown Management District",
  "Innovation and Grow th": "Innovation and Growth",
  "Fairytale Tow n": "Fairytale Town",
  "Sunset, Meadow s A/D Maint": "Sunset, Meadows A/D Maint",
  "Willow creek Fee District": "Willowcreek Fee District",
  "Mayor/ Council": "Mayor/Council",
  // All-capital names the shared tidying would title-case: SHRA (the Sacramento Housing and
  // Redevelopment Agency) and START (the City's after-school program) are names, not words.
  "Shra CDBG": "SHRA CDBG",
  Start: "START",
  // One fund printed two ways in different books.
  "ARPA Reinvestment": "ARPA Reinvestment Fund",
  "Delta Shores PF Impact Fees": "Delta Shores PF Impact Fee",
  "Downtown Mgmt District": "Downtown Management District",
  "Transportation Dev Impact Fee": "Transportation Development Impact Fee",
  "Ethel Macleod Hart Trust": "Ethel MacLeod Hart Trust",
  GasTax: "Gas Tax",
};

// ---- the schedules ----

/**
 * Group headings and subtotals: not lines of the tables. The FY2026/27 Proposed Budget's Schedule
 * 2B labels its Other Governmental Funds subtotal "Funds" alone (printed page 146).
 */
const GROUPS =
  "Governm ?ental Funds|Enterprise Funds?|Internal Service Funds|Other Governm ?ent(al)? Funds|Mayor Offices|Charter Offices|Operating Offices|Other Offices";
const SKIP = new RegExp(`^((${GROUPS})( \\(continued\\))?|Subtotal .*|Funds)$`);

/**
 * The second line of a schedule's column header, which names each column's version: earlier years
 * (actuals, or amended budgets), the current year (approved, amended), then the budget year
 * ("Actuals Actuals Approved Am ended Approved Approved/Am ended").
 */
const YEARS_HEADER = /^\s*(Actuals|Am ?ended)\s+(Actuals|Am ?ended|Approved)\s/;

/** Schedule 2A's headings, printed alone or with the group's figures. */
const S2A_GROUPS = /^(Revenues|Current Operations)$/;

const SPECS: Record<SpecKey, (doc: string, p: BookPages) => ScheduleSpec> = {
  s1a: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s1a,
    title: /^Current Operations – Appropriations by Fund \(in 000s\)$/,
    start: YEARS_HEADER,
    end: /^Total$/,
    columns: 6,
    skip: SKIP,
  }),
  s1b: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s1b],
    title: /^Current Operations – Appropriations by Department \(in 000s\)$/,
    start: YEARS_HEADER,
    end: /^Total$/,
    columns: 6,
    skip: SKIP,
  }),
  s1c: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s1c],
    title: /^Staffing by Department \(in Full-time Equivalents\)$/i,
    start: YEARS_HEADER,
    end: /^Total$/,
    columns: 6,
    skip: SKIP,
  }),
  s1d: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s1d],
    title: /^Staffing by Fund \(in Full-Time Equivalents\)$/i,
    start: YEARS_HEADER,
    end: /^SubtotalGeneralFund$/,
    columns: 6,
    skip: /^$/,
    squash: true,
  }),
  s2aRevenue: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s2a],
    title: /^Summary of Revenues, Appropriations, & Changes in Fund Balance \(in 000s\)$/,
    start: /^\s*Current Resources\b/,
    end: /^Total Current Resources$/,
    columns: 6,
    skip: S2A_GROUPS,
    headings: S2A_GROUPS,
    labelOnly: "wrap",
  }),
  s2aSpending: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s2a],
    title: /^Summary of Revenues, Appropriations, & Changes in Fund Balance \(in 000s\)$/,
    start: /^\s*Current Requirem ?ents\b/,
    end: /^Subtotal Current Operations$/,
    columns: 6,
    skip: S2A_GROUPS,
    headings: S2A_GROUPS,
    labelOnly: "wrap",
  }),
  s2aTotal: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: [p.s2a],
    title: /^Summary of Revenues, Appropriations, & Changes in Fund Balance \(in 000s\)$/,
    start: /^\s*Current Requirem ?ents\b/,
    end: /^Total Current Requirem ?ents$/,
    columns: 6,
    skip: S2A_GROUPS,
    headings: S2A_GROUPS,
    labelOnly: "wrap",
  }),
  s2b: (doc: string, p: BookPages): ScheduleSpec => ({
    doc,
    pages: p.s2b,
    title: /^Detail of Revenues, Appropriations, and Changes in Fund Balance \(in 000s\)$/,
    start: /^\s*Revenues\s+Operations\s+CIP\s+Total\s+\(Uses\)/,
    end: /^Total$/,
    columns: 8,
    skip: SKIP,
  }),
};

const GROSS: ColumnSpec = {
  index: 4,
  label: "Gross Total",
  header: /Other Gov't .*Gross\s+Net\*? .*Funds\s+Total\s+Total/,
};
const GOVERNMENTAL: ColumnSpec = {
  index: 0,
  label: "Governmental Funds",
  header: /Governm ?ental\*\* .*Funds .*Total\s+Total/,
};
const TOTAL_REVENUES: ColumnSpec = {
  index: 0,
  label: "Total Revenues",
  header: /Resources\s+Requirem ?ents .*Total\s+Current .*Revenues\s+Operations\s+CIP\s+Total/,
};

const BASIS_KEY = {
  spendingWithCip: "operations-and-cip-gross",
  spendingAll: "current-operations",
  spendingGeneral: "general-fund-operations",
  spendingGmu: "general-and-measure-u-operations",
  revenueAll: "current-resources-gross",
  revenueGeneral: "general-fund-revenue",
  revenueGmu: "general-and-measure-u-revenue",
  positionsAll: "fte-all-funds",
  positionsGeneral: "fte-general-fund",
} as const;

const BASIS = {
  spendingWithCip:
    "Total current requirements of every budgeted fund (Schedule 2A, Gross Total): current operations plus the year's Capital Improvement Program appropriations. The book's headline all-funds figure. Internal service funds (Fleet Management, Risk Management) are included, so their charges are counted in the paying department and again in the fund; transfers between funds are counted in both funds.",
  spendingAll:
    'Current operations appropriations of every budgeted fund (Schedules 1A and 1B): the General Fund, the Measure U Fund, the enterprise funds (water, wastewater, storm drainage, solid waste, parking, community center), the internal service funds and the other governmental funds, without the Capital Improvement Program. Internal service charges and transfers are counted in the paying fund and again in the receiving fund; Schedule 1B\'s "Non-Appropriated" line offsets part of that.',
  spendingGeneral:
    "Current operations appropriations of the General Fund alone (Schedule 1A), without the Measure U Fund and without the Capital Improvement Program.",
  spendingGmu:
    "Current operations appropriations of the General Fund and the Measure U Fund together, which the City budgets and reports as its \"General Fund\" (Schedule 1A's Governmental Funds subtotal; Schedule 2A's Governmental Funds column), without the Capital Improvement Program. Measure U is the City's one-cent general transactions and use tax, accounted for in its own fund.",
  revenueAll:
    "Budgeted revenue estimate of every budgeted fund (Schedules 2A and 2B, total current resources, gross): taxes, licenses and permits, fines, interest and rents, intergovernmental revenue, charges for services, contributions from other funds and miscellaneous revenue, including the internal service funds' charges to other funds. Fund balance used is not included. An estimate, not actual collections.",
  revenueGeneral:
    "Budgeted revenue estimate of the General Fund alone (Schedule 2B, Total Revenues), without the Measure U Fund. An estimate, not actual collections.",
  revenueGmu:
    'Budgeted revenue estimate of the General Fund and the Measure U Fund together (Schedule 2A, Governmental Funds column), which the City budgets as its "General Fund". An estimate, not actual collections.',
  positionsAll:
    "Budgeted full-time equivalent (FTE) positions of every fund, by department (Schedule 1C).",
  positionsGeneral:
    "Budgeted full-time equivalent (FTE) positions paid by the General Fund alone (Schedule 1D's Subtotal General Fund), without the Measure U Fund.",
} as const;

const est = (printed: string) => `Budgeted revenue estimate (${printed})`;

const TITLES = {
  s1a: "Schedule 1A - Current Operations – Appropriations by Fund (in 000s)",
  s1b: "Schedule 1B - Current Operations – Appropriations by Department (in 000s)",
  s1c: "Schedule 1C - Staffing by Department (in Full-time Equivalents)",
  s1d: "Schedule 1D - Staffing by Fund (in Full-Time Equivalents)",
  s2a: "Schedule 2A - Summary of Revenues, Appropriations, & Changes in Fund Balance (in 000s)",
  s2b: "Schedule 2B - Detail of Revenues, Appropriations, and Changes in Fund Balance (in 000s)",
} as const;

function agree(a: number, b: number, what: string): void {
  if (a !== b) throw new Error(`${what}: ${a} is not ${b}`);
}

const total = (
  value: BudgetValue,
  measure: BudgetTotal["measure"],
  scope: BudgetTotal["scope"],
  k: keyof typeof BASIS,
): BudgetTotal => ({
  measure,
  scope,
  basisKey: BASIS_KEY[k],
  basis: BASIS[k],
  value,
});

function snapshotOf(ctx: PlaceContext, b: Book): BudgetSnapshot {
  const { stage, fiscalYear } = bookOf(b);
  const doc = docId(b);
  const p = b.pages;
  // Every page read must name this book's edition in its running head.
  for (const page of [...p.s1a, p.s1b, p.s1c, p.s1d, p.s2a, ...p.s2b])
    if (editionOf(ctx, doc, page) !== b.edition)
      throw new Error(`${doc} p${page}: the running head does not name ${b.edition}`);
  const spec = (k: SpecKey): ScheduleSpec => {
    const s = SPECS[k](doc, p);
    const unlabeled = b.unlabeledTotals?.some((u) => u.table === k);
    return {
      ...s,
      repairs: b.repairs?.[k] ?? [],
      ...(unlabeled ? { unlabeledTotal: "Total" } : {}),
    };
  };
  // Schedules 1A to 1D: the budget year's column, found in each schedule's own header.
  const yearSpec = (k: "s1a" | "s1b" | "s1c" | "s1d") => {
    const base = spec(k);
    const { column, columns } = yearColumn(ctx, base, fyLabel(b), word(b));
    return { spec: { ...base, columns }, column };
  };
  const s1a = yearSpec("s1a");
  const s1b = yearSpec("s1b");
  const s1c = yearSpec("s1c");
  const s1d = yearSpec("s1d");
  const meta = (
    m: Omit<BookTableMeta, "aliases" | "precision" | "scale"> & { fte?: boolean },
  ): BookTableMeta => ({
    ...m,
    precision: m.fte ? 0.01 : 1000,
    scale: m.fte ? 1 : 1000,
    aliases: ALIASES,
  });

  const byFund = scheduleTable(
    ctx,
    s1a.spec,
    meta({
      id: "spending-all-funds-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS_KEY.spendingAll,
      title: TITLES.s1a,
      column: s1a.column,
    }),
  );
  const byDepartment = scheduleTable(
    ctx,
    s1b.spec,
    meta({
      id: "spending-all-funds-by-department",
      measure: "spending",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS_KEY.spendingAll,
      title: TITLES.s1b,
      column: s1b.column,
    }),
  );
  const byCategory = scheduleTable(
    ctx,
    spec("s2aSpending"),
    meta({
      id: "spending-all-funds-by-category",
      measure: "spending",
      scope: "all_funds",
      dimension: "category",
      basisKey: BASIS_KEY.spendingAll,
      title: TITLES.s2a,
      column: GROSS,
    }),
  );
  const gmuByCategory = scheduleTable(
    ctx,
    spec("s2aSpending"),
    meta({
      id: "spending-general-and-measure-u-by-category",
      measure: "spending",
      scope: "general_fund",
      dimension: "category",
      basisKey: BASIS_KEY.spendingGmu,
      title: TITLES.s2a,
      column: GOVERNMENTAL,
    }),
  );
  const revenueBySource = scheduleTable(
    ctx,
    spec("s2aRevenue"),
    meta({
      id: "revenue-all-funds-by-source",
      measure: "revenue",
      scope: "all_funds",
      dimension: "source",
      basisKey: BASIS_KEY.revenueAll,
      title: est(TITLES.s2a),
      column: GROSS,
    }),
  );
  const revenueByFund = scheduleTable(
    ctx,
    spec("s2b"),
    meta({
      id: "revenue-all-funds-by-fund",
      measure: "revenue",
      scope: "all_funds",
      dimension: "fund",
      basisKey: BASIS_KEY.revenueAll,
      title: est(TITLES.s2b),
      column: TOTAL_REVENUES,
    }),
  );
  const gmuRevenueBySource = scheduleTable(
    ctx,
    spec("s2aRevenue"),
    meta({
      id: "revenue-general-and-measure-u-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: BASIS_KEY.revenueGmu,
      title: est(TITLES.s2a),
      column: GOVERNMENTAL,
    }),
  );
  const positions = scheduleTable(
    ctx,
    s1c.spec,
    meta({
      id: "positions-all-funds-by-department",
      measure: "positions",
      scope: "all_funds",
      dimension: "department",
      basisKey: BASIS_KEY.positionsAll,
      title: TITLES.s1c,
      column: s1c.column,
      fte: true,
    }),
  );

  const thousands = { scale: 1000 };
  const withCip = scheduleFigure(
    ctx,
    spec("s2aTotal"),
    { ...thousands, title: TITLES.s2a, column: GROSS },
    /^Total Current Requirem ?ents$/,
  );
  const generalSpending = scheduleFigure(
    ctx,
    s1a.spec,
    { ...thousands, title: TITLES.s1a, column: s1a.column },
    /^General Fund$/,
  );
  const gmuSpending = scheduleFigure(
    ctx,
    s1a.spec,
    { ...thousands, title: TITLES.s1a, column: s1a.column },
    /^Subtotal Governm ?ental Funds$/,
  );
  const generalRevenue = scheduleFigure(
    ctx,
    spec("s2b"),
    { ...thousands, title: est(TITLES.s2b), column: TOTAL_REVENUES },
    /^General Fund$/,
  );
  const generalPositions = scheduleFigure(
    ctx,
    s1d.spec,
    { scale: 1, title: TITLES.s1d, column: s1d.column },
    /^SubtotalGeneralFund$/,
    "Subtotal General Fund",
  );

  // The schedules print the same figures in several places; requiring them to agree confirms each
  // was read from the budget year's column of the right table.
  agree(byDepartment.total.amount, byFund.total.amount, `${doc}: Schedule 1B total against 1A`);
  agree(
    byCategory.total.amount,
    byFund.total.amount,
    `${doc}: Schedule 2A current operations against 1A`,
  );
  agree(
    gmuByCategory.total.amount,
    gmuSpending.amount,
    `${doc}: Schedule 2A Governmental Funds operations against 1A`,
  );
  agree(
    revenueBySource.total.amount,
    revenueByFund.total.amount,
    `${doc}: Schedule 2A revenue against 2B`,
  );

  const totals: BudgetTotal[] = [
    total(withCip, "spending", "all_funds", "spendingWithCip"),
    totalOf(byFund, BASIS.spendingAll),
    total(generalSpending, "spending", "general_fund", "spendingGeneral"),
    total(gmuSpending, "spending", "general_fund", "spendingGmu"),
    totalOf(revenueBySource, BASIS.revenueAll),
    total(generalRevenue, "revenue", "general_fund", "revenueGeneral"),
    totalOf(gmuRevenueBySource, BASIS.revenueGmu),
    totalOf(positions, BASIS.positionsAll),
    total(generalPositions, "positions", "general_fund", "positionsGeneral"),
  ];
  const omitted = new Set((b.omit ?? []).map((o) => o.table));
  const tables: BudgetTable[] = [
    byFund,
    byDepartment,
    byCategory,
    gmuByCategory,
    revenueBySource,
    revenueByFund,
    gmuRevenueBySource,
    positions,
  ].filter((t) => !omitted.has(t.id));
  for (const id of omitted)
    if (id !== revenueByFund.id)
      throw new Error(`${doc}: ${id} is not a table that may be left out`);
  const notes = [
    `Read from the City of Sacramento ${word(b)} Budget for ${fyLabel(b)}, Budget Schedules 1A to 1D, 2A and 2B (${pageLabelOf(ctx, doc, itemAt(p.s1a, 0))} onward). Figures are printed in thousands of dollars.`,
    "Revenue figures are budgeted revenue estimates, not collections.",
    "The City budgets the General Fund and the Measure U Fund (its one-cent general transactions and use tax) together and calls them its General Fund; figures for the two together carry their own basis, apart from the General Fund alone.",
    ...(b.unlabeledTotals ?? []).map((u) => u.note),
    ...(b.omit ?? []).map((o) => o.note),
  ];
  return {
    id: `fy${fiscalYear}-${stage}`,
    fiscalYear,
    stage,
    stageLabel: `${word(b)} Budget`,
    role: "budget_year",
    columnLabel: s1a.column.label,
    totals,
    tables,
    notes,
  };
}

// ---- the dates ----

interface EventSpec {
  kind: BudgetEvent["kind"];
  date: string;
  label: string;
  status: BudgetEvent["status"];
  page: number;
  table: string;
  quote: string;
}

/** The steps each year's Approved Budget records. */
const EVENTS: Record<number, EventSpec[]> = {
  2027: [
    {
      kind: "proposed_released",
      date: "2026-04-29",
      label: "City Manager releases the FY2026/27 Proposed Budget",
      status: "held",
      page: 14,
      table: "Budget Message",
      quote: "On April 29, 2026, the City Manager released the Proposed Budget",
    },
    {
      kind: "hearing",
      date: "2026-05-05",
      label: "City Council's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 39,
      table: "Budget Hearings",
      quote: "On May 5, 2026, the Council will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2026-06-09",
      label: "City Council adopts the budget (Resolution No. 2026-0159)",
      status: "held",
      page: 562,
      table: "Resolution",
      quote: "RESOLUTION NO 2026-0159 Adopted by the Sacramento City Council June 09, 2026",
    },
  ],
  2026: [
    {
      kind: "hearing",
      date: "2025-05-13",
      label: "City Council's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 37,
      table: "Budget Hearings",
      quote: "On May 13, 2025, the Council will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2025-06-10",
      label: "City Council adopts the budget (Resolution No. 2025-0162)",
      status: "held",
      page: 544,
      table: "Resolution",
      quote: "RESOLUTION NO 2025-0162 Adopted by the Sacramento City Council June 10, 2025",
    },
  ],
  2025: [
    {
      kind: "hearing",
      date: "2024-05-07",
      label: "Budget and Audit Committee's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 36,
      table: "Budget Hearings",
      quote:
        "On May 7, 2024, the Budget and Audit Committee will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2024-06-11",
      label: "City Council adopts the budget (Resolution No. 2024-0193)",
      status: "held",
      page: 530,
      table: "Resolution",
      quote: "RESOLUTION NO 2024-0193 Adopted by the Sacramento City Council June 11, 2024",
    },
  ],
  2024: [
    {
      kind: "proposed_released",
      date: "2023-05",
      label: "FY2023/24 Proposed Budget release (week of May 1, 2023)",
      status: "scheduled",
      page: 32,
      table: "2023 Budget Hearing Schedule",
      quote: "Week of May 1, 2023 TBD n/a FY2023/24 Budget Release",
    },
    {
      kind: "hearing",
      date: "2023-05-09",
      label: "Budget and Audit Committee's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 32,
      table: "Budget Hearings",
      quote:
        "On May 9, 2023, the Budget and Audit Committee will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2023-06-13",
      label: "City Council adopts the budget (Resolution No. 2023-0205)",
      status: "held",
      page: 478,
      table: "Resolution",
      quote: "RESOLUTION NO 2023-0205 Adopted by the Sacramento City Council June 13, 2023",
    },
  ],
  2023: [
    {
      kind: "proposed_released",
      date: "2022-04-21",
      label: "FY2022/23 Proposed Budget release",
      status: "scheduled",
      page: 32,
      table: "2022 Budget Hearing Schedule",
      quote: "Thursday, April 21, 2022 TBD n/a FY2022/23 Budget Release",
    },
    {
      kind: "hearing",
      date: "2022-05-06",
      label: "Budget and Audit Committee's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 32,
      table: "Budget Hearings",
      quote:
        "On May 6, 2022, the Budget and Audit Committee will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2022-06-14",
      label: "City Council adopts the budget (Resolution No. 2022-0198)",
      status: "held",
      page: 448,
      table: "Resolution",
      quote: "RESOLUTION NO 2022-0198 Adopted by the Sacramento City Council June 14, 2022",
    },
  ],
  2022: [
    {
      kind: "proposed_released",
      date: "2021-04-21",
      label: "FY2021/22 Proposed Budget release",
      status: "scheduled",
      page: 33,
      table: "2021 Budget Hearing Schedule",
      quote: "Wednesday, April 21, 2021 TBD n/a FY2021/22 Budget Release",
    },
    {
      kind: "hearing",
      date: "2021-05-04",
      label: "Budget and Audit Committee's first public hearing on the Proposed Budget",
      status: "scheduled",
      page: 32,
      table: "Budget Hearings",
      quote:
        "On May 4, 2021, the Budget and Audit Committee will hold the first public hearing on the Budget",
    },
    {
      kind: "adopted",
      date: "2021-06-15",
      label: "City Council adopts the budget (Resolution No. 2021-0198)",
      status: "held",
      page: 422,
      table: "Resolution",
      quote: "RESOLUTION NO 2021-0198 Adopted by the Sacramento City Council June 15, 2021",
    },
  ],
};

function eventsOf(ctx: PlaceContext, fiscalYear: number): BudgetEvent[] {
  const adopted = BOOKS.find(
    (b) => bookOf(b).fiscalYear === fiscalYear && bookOf(b).stage === "adopted",
  );
  if (!adopted) return [];
  const doc = docId(adopted);
  return (EVENTS[fiscalYear] ?? []).map((e) =>
    quotedEvent(ctx, {
      kind: e.kind,
      date: e.date,
      label: e.label,
      status: e.status,
      receipt: {
        doc,
        page: e.page,
        pageLabel: pageLabelOf(ctx, doc, e.page),
        table: e.table,
        row: null,
        column: null,
        quote: e.quote,
      },
    }),
  );
}

function cycleOf(ctx: PlaceContext, fiscalYear: number): CycleDraft {
  const books = BOOKS.filter((b) => bookOf(b).fiscalYear === fiscalYear);
  const snapshots = books
    .map((b) => snapshotOf(ctx, b))
    .sort((a, b) => (a.stage === b.stage ? 0 : a.stage === "proposed" ? -1 : 1));
  const notes: string[] = [
    "Hearing dates (and, before FY 2026/27, the proposal's release) are recorded as scheduled: the Approved Budget reprints the Proposed Budget's hearing schedule as written before the hearings, and does not give the dates they were held.",
  ];
  if (!snapshots.some((s) => s.stage === "proposed"))
    notes.push(
      `No proposed budget for FY ${fiscalYear}: cityofsacramento.gov keeps only the current year's Proposed Budget, and the City's Legistar system, where earlier proposed books are filed, refuses requests from this pipeline (HTTP 403).`,
    );
  return {
    cycle: `fy${fiscalYear}`,
    cycleLabel: `Fiscal year ${fiscalYear} (July 1, ${fiscalYear - 1} to June 30, ${fiscalYear})`,
    cadence: "annual",
    events: eventsOf(ctx, fiscalYear),
    snapshots,
    notes,
  };
}

const YEARS = [...new Set(BOOKS.map((b) => bookOf(b).fiscalYear))].sort((a, b) => b - a);

export const SACRAMENTO: PlaceBudgetSpec = {
  placeId: "0664000",
  placeName: "Sacramento",
  fiscalYearStartMonth: 7,
  documents: DOCUMENTS,
  // pdfplumber sets the digits of some small figures apart in the FY2021/22 Approved Budget's
  // schedules ("3 39" for 339, "8 16" for 816, "7 80" for 780); pdftotext -raw prints each of
  // those rows whole.
  secondReadingAlternates: [TITLES.s1a, est(TITLES.s2a), est(TITLES.s2b)].map((table) => ({
    doc: "fy2022-adopted",
    table,
    method: "pdftotext-raw" as const,
    reason:
      'In the FY2021/22 Approved Budget\'s Schedules 1A, 2A and 2B (printed pages 95, 102 and 103) pdfplumber sets the digits of some small figures apart ("3 39" for 339, "8 16" for 816, "7 80" for 780); pdftotext -raw prints each of those rows whole.',
  })),
  cycles: (ctx) => YEARS.map((y) => cycleOf(ctx, y)),
  census: {
    comparisons: [
      {
        fiscalYear: 2024,
        cycle: "fy2024",
        snapshot: "fy2024-adopted",
        differences: [
          "Utilities: the budget includes the Water Fund (water supply), which Census counts as utility expenditure outside general expenditure; wastewater, storm drainage and solid waste are in both.",
          "Internal service funds and transfers: the gross total counts Fleet Management and Risk Management (insurance, workers' compensation) in the departments that pay their charges and again in the funds themselves, and counts transfers in the paying and receiving funds; Census counts each dollar once.",
          "Capital: the budget counts the year's new Capital Improvement Program appropriations; Census counts capital outlay spent in the year, including projects funded by bonds, grants and appropriations of earlier years.",
          "Plan against spending: the budget is set before the year; Census counts what was spent, including mid-year appropriations and multi-year project spending carried over from earlier budgets.",
          "Funds outside the operating budget: Census general expenditure includes spending of funds the annual budget does not appropriate (assessment and community facilities districts, the redevelopment successor agency, grant-funded capital), which the budget leaves out.",
        ],
      },
    ],
    unavailable: null,
  },
};
