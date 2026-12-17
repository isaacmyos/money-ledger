// City of Fort Worth, Texas (4827000). The fiscal year runs October 1 to September 30 and is named
// for the year it ends: FY2027 is October 1, 2026 to September 30, 2027. The City Manager presents
// the Recommended Budget to City Council in August; Council holds work sessions and a public
// hearing and adopts the budget by ordinance in September. The FWLab (the City's budget office)
// publishes both editions as books (./documents.ts).
//
// What is read. The stage of every figure comes from the book's edition (its title and the
// City Manager's letter: "Recommended Budget", "Adopted Budget"), never from a column heading; each
// table's budget-year column is also required to carry the book's fiscal year and the edition's
// word ("Adopted", "Rec.", "CMO Recommended"; the recommended books' "Rec." is Fort Worth's
// shorthand, declared in ./aliases.ts). From each book's Budget Highlights and General Fund
// sections, the budget-year column:
// - Expenditures by Fund: every operating fund group, adding up to "Total Operating Funds" (the
//   all-funds spending total), and Expenditures by Type (the same total by category).
// - Total Revenue by Fund and Total Revenue by Source: budgeted revenue estimates for the operating
//   funds, labeled "Budgeted revenue estimate (...)" under the lead's revenue ruling; they include
//   transfers in and the use of fund balance, so they equal the spending total.
// - The General Fund's Revenue and Expenditures: General Fund spending by department (the General
//   Fund total) and budgeted General Fund revenue by source.
// - The Personnel Summary: General Fund full-time equivalents by department and the all-funds FTE
//   total.
// The FY2025 recommended budget was published only as the City Manager's presentation (slides),
// from which the operating funds table and the General Fund revenue table are read (see NOTES).
// Dates come from the adopted books (Schedule of Changes, Financial Management Policy Statements,
// the budget calendar, the appropriation ordinance) and the FY2025 hearing notice.
import type {
  BudgetCite,
  BudgetEvent,
  BudgetLine,
  BudgetSnapshot,
  BudgetStage,
  BudgetTable,
  BudgetTotal,
} from "../../../schema/budgets.ts";
import { lineOf, quotedEvent, totalOf, type TableMeta } from "../lib/build.ts";
import type { CycleDraft, PlaceBudgetSpec, PlaceContext } from "../lib/place.ts";
import { fromRight, readTable, type ReadSpec, type Row } from "./books.ts";
import { DOCUMENTS, NOTICE_FY2025, bookFor, fyLabel, type Book } from "./documents.ts";

/** Renames that need judgment: one fund, source, category or department printed several ways. */
const ALIASES: Readonly<Record<string, string>> = {
  // Funds
  "Debt Service": "Debt Service Funds",
  "Enterprise Service": "Enterprise Service Funds",
  "Internal Service": "Internal Service Funds",
  Fiduciary: "Fiduciary Funds",
  "Gas Lease/ Endowment": "Gas Lease/Endowment",
  // Revenue sources
  "License and Permits": "Licenses and Permits",
  "Charge For Services": "Charges for Services",
  "Charge for Service": "Charges for Services",
  "Use of Money": "Use of Money and Property",
  "Use of Fund Bal/Net Position": "Use of Fund Balance or Net Position",
  "Use of Fund Balance": "Use of Fund Balance or Net Position",
  "Proceeds From Debt": "Proceeds from Debt",
  // Expenditure types
  "Salary and Benefits": "Salaries and Benefits",
  "General Oper and Maintenance": "General Operating and Maintenance",
  "Gen Operating and Maintenance": "General Operating and Maintenance",
  "Cont to Fund Bal/Net Position": "Contribution to Fund Balance or Net Position",
  "Contribution to Fund Balance": "Contribution to Fund Balance or Net Position",
  "Debt Service Accts": "Debt Service",
  "Capital Accts": "Capital",
  // General Fund departments
  "City Attorney Department": "City Attorney",
  "City Attorney's Office": "City Attorney",
  "City Auditor Department": "City Auditor",
  "City Auditor's Office": "City Auditor",
  "City Managers Office Dept": "City Manager's Office",
  "City Manager": "City Manager's Office",
  "*City Manager's Office": "City Manager's Office",
  "City Secretary Department": "City Secretary",
  "City Secretary's Office": "City Secretary",
  "Code Compliance Dept": "Code Compliance",
  "Communications and Public Engage": "Communications and Public Engagement",
  "Comm and Pub Engagem": "Communications and Public Engagement",
  "Communication and Public Engagement": "Communications and Public Engagement",
  "Diversity and Inclusion Dept": "Diversity and Inclusion",
  "Economic Development Dept": "Economic Development",
  "Emergency Mgmt and Comms": "Emergency Management and Communications",
  "*Emergency Management and Communications": "Emergency Management and Communications",
  "Environmental Service": "Environmental Services",
  "Financial Management Dept": "Financial Management Services",
  "Financial Mgmt Services": "Financial Management Services",
  "Fire Department": "Fire",
  "Human Resources Department": "Human Resources",
  "IT Solutions Department": "Information Technology Solutions",
  "Info Tech Services": "Information Technology Solutions",
  "Library Department": "Library",
  "Municipal Court Department": "Municipal Court",
  "Neighborhood Services Dept": "Neighborhood Services",
  "Park and Recreation Department": "Park and Recreation",
  "*Park and Recreation": "Park and Recreation",
  PARD: "Park and Recreation",
  "Planning and Data Analytics Dept": "Planning and Data Analytics",
  "Police Department": "Police",
  "*Police": "Police",
  "Police*": "Police",
  "Property Management Dept": "Property Management",
  "Property Mgmt": "Property Management",
  "Transp and Public Works": "Transportation and Public Works",
};

/** Row labels as printed (wrapped lines joined), so wrapped labels resolve the same way each year. */
const FUND_LABELS = [
  "General Fund",
  "Debt Service",
  "Debt Service Funds",
  "Special Revenue",
  "Special Revenue Projects",
  "Gas Lease/Endowment",
  "Gas Lease/ Endowment",
  "Enterprise Service",
  "Enterprise Service Funds",
  "Internal Service",
  "Internal Service Funds",
  "Fiduciary",
  "Fiduciary Funds",
];
const SOURCE_LABELS = [
  "Property Tax",
  "Sales Tax",
  "Other Tax",
  "License & Permits",
  "Intergovernmental",
  "Charge For Services",
  "Charge for Service",
  "Fines & Forfeitures",
  "Use of Money",
  "Use of Money & Property",
  "Other",
  "Non Operating",
  "Proceeds From Debt",
  "Transfer In",
  "Use of Fund Bal/Net Position",
  "Use of Fund Balance",
];
const TYPE_LABELS = [
  "Salary & Benefits",
  "Salaries & Benefits",
  "General Oper & Maintenance",
  "Gen Operating & Maintenance",
  "Capital Accts",
  "Debt Service",
  "Debt Service Accts",
  "Transfer Out",
  "Transfer Out & Other",
  "Contra Accounts",
  "Cont to Fund Bal/Net Position",
  "Contribution to Fund Balance",
];
const DEPARTMENT_LABELS = [
  "City Attorney",
  "City Attorney Department",
  "City Attorney's Office",
  "City Auditor",
  "City Auditor Department",
  "City Auditor's Office",
  "City Manager",
  "City Managers Office Dept",
  "City Manager's Office",
  "*City Manager's Office",
  "City Secretary",
  "City Secretary Department",
  "City Secretary's Office",
  "Code Compliance",
  "Code Compliance Dept",
  "Comm & Pub Engagem",
  "Communications & Public Engage",
  "Communication & Public Engagement",
  "Communications & Public Engagement",
  "Development Services",
  "Diversity & Inclusion",
  "Diversity & Inclusion Dept",
  "Diversity and Inclusion",
  "Economic Development",
  "Economic Development Dept",
  "Emergency Mgmt and Comms",
  "Emergency Management & Communications",
  "*Emergency Management & Communications",
  "Environmental Service",
  "Environmental Services",
  "Financial Management Dept",
  "Financial Mgmt Services",
  "Financial Management Services",
  "Fire",
  "Fire Department",
  "FWLab",
  "Human Resources",
  "Human Resources Department",
  "Information Technology Solutions",
  "IT Solutions Department",
  "Info Tech Services",
  "Library",
  "Library Department",
  "Municipal Court",
  "Municipal Court Department",
  "Neighborhood Services",
  "Neighborhood Services Dept",
  "Non-Departmental",
  "PARD",
  "Park & Recreation",
  "*Park & Recreation",
  "Park and Recreation Department",
  "Planning & Data Analytics Dept",
  "Planning and Data Analytics",
  "Police",
  "*Police",
  "Police*",
  "Police Department",
  "Property Management",
  "Property Management Dept",
  "Property Mgmt",
  "Transp & Public Works",
  "Transportation & Public Works",
];

/** Section headings inside the money tables. */
const SECTION = /^\s*(Revenues|Expenses|Operating Funds)\s*$/;

/**
 * Expenditures by Type also prints a "Project Budget Account" row (wrapped as "Project Budget" /
 * "Account" from FY2024) whose budget-year cell is blank or a dash: it has no budget-year figure
 * and changes no sum, and with its blank cells its figures cannot be counted from the right, so
 * it is passed over (noted on the snapshot).
 */
const TYPE_SKIP = new RegExp(
  `${SECTION.source}|^\\s*Project Budget\\s*$|^\\s*(Project Budget )?Account\\s+[-–—]`,
);

/** Where each table is, by book. Pages are PDF page indexes. */
interface Layout {
  /** The budget-year column's header as printed (year line and stage line joined). */
  column: string;
  /** The stage word the column header ends with. */
  word: string;
  /** The lowest header line of the money tables. */
  header: RegExp;
  revenueByFund: number | null;
  revenueBySource: number | null;
  spendingByFund: number;
  spendingByType: number | null;
  /** The General Fund's Revenue and Expenditures page (null: not printed). */
  generalFund: {
    page: number;
    /** Figures to the right of the budget year's ("%" only: 2; amount and %: 3). */
    fromRight: number;
    /** The line just above the first department. */
    departments: RegExp | null;
  };
  /** The Personnel Summary: General Fund departments, and the page with the all-funds total. */
  positions: { page: number; totalPage: number; column: string; word: string } | { skip: string };
}

const MONEY = /^\s*Final\s+Adopted\s+Adjusted\s+(Adopted|Rec\.|Recommended)(?=\s|$)/;

const LAYOUTS: Record<string, Layout> = {
  "fy2027-adopted": {
    column: "FY2027 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 56,
    revenueBySource: 57,
    spendingByFund: 58,
    spendingByType: 59,
    generalFund: { page: 91, fromRight: 3, departments: /^\s*Expenses\s*$/ },
    positions: { page: 82, totalPage: 83, column: "FY2027 Adopted", word: "Adopted" },
  },
  "fy2027-proposed": {
    column: "FY2027 Rec.",
    word: "Rec.",
    header: MONEY,
    revenueByFund: 43,
    revenueBySource: 44,
    spendingByFund: 45,
    spendingByType: 46,
    generalFund: { page: 76, fromRight: 3, departments: /^\s*Expenses\s*$/ },
    positions: { page: 67, totalPage: 68, column: "FY2027 Rec.", word: "Rec." },
  },
  "fy2026-adopted": {
    column: "FY2026 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 51,
    revenueBySource: 52,
    spendingByFund: 53,
    spendingByType: null,
    generalFund: { page: 85, fromRight: 2, departments: /^\s*Expenses\s*$/ },
    positions: { page: 75, totalPage: 76, column: "FY2026 Adopted", word: "Adopted" },
  },
  "fy2026-proposed": {
    column: "FY2026 Rec.",
    word: "Rec.",
    header: MONEY,
    revenueByFund: 38,
    revenueBySource: 39,
    spendingByFund: 40,
    spendingByType: null,
    generalFund: { page: 78, fromRight: 2, departments: /^\s*Expenses\s*$/ },
    positions: { page: 69, totalPage: 70, column: "FY2026 Rec.", word: "Rec." },
  },
  "fy2025-adopted": {
    column: "FY2025 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 45,
    revenueBySource: 46,
    spendingByFund: 47,
    spendingByType: 48,
    generalFund: { page: 120, fromRight: 2, departments: /^\s*Expenses\s*$/ },
    positions: { page: 111, totalPage: 113, column: "FY2025 Adopted", word: "Adopted" },
  },
  "fy2025-proposed": {
    column: "FY2025 Rec.",
    word: "Rec.",
    header: /^\s*(Final\s+)?Adopted\s+Adjusted\s+Rec\.(?=\s|$)/,
    revenueByFund: null,
    revenueBySource: null,
    spendingByFund: 11,
    spendingByType: null,
    generalFund: { page: 13, fromRight: 2, departments: null },
    positions: {
      skip: "The FY2025 recommended budget was published as the City Manager's presentation only; its slides give position changes, not FTE by department, so the proposal's positions are not recorded.",
    },
  },
  "fy2024-adopted": {
    column: "FY2024 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 47,
    revenueBySource: 48,
    spendingByFund: 49,
    spendingByType: 50,
    generalFund: { page: 86, fromRight: 2, departments: /^\s*Expenses\s*$/ },
    positions: { page: 77, totalPage: 79, column: "FY2024 Adopted", word: "Adopted" },
  },
  "fy2023-adopted": {
    column: "FY2023 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 50,
    revenueBySource: 51,
    spendingByFund: 52,
    spendingByType: 53,
    generalFund: { page: 94, fromRight: 2, departments: /^\s*Use of Fund Balance\b/ },
    positions: { page: 82, totalPage: 84, column: "Adopted FY2023", word: "Adopted" },
  },
  "fy2023-proposed": {
    column: "FY2023 CMO Recommended",
    word: "Recommended",
    header: MONEY,
    revenueByFund: 44,
    revenueBySource: 45,
    spendingByFund: 46,
    spendingByType: 47,
    generalFund: { page: 84, fromRight: 2, departments: /^\s*Use of Fund Balance\b/ },
    positions: { page: 72, totalPage: 74, column: "Recommended FY2023", word: "Recommended" },
  },
  "fy2022-adopted": {
    column: "FY2022 Adopted",
    word: "Adopted",
    header: MONEY,
    revenueByFund: 50,
    revenueBySource: 51,
    spendingByFund: 52,
    spendingByType: 53,
    generalFund: { page: 92, fromRight: 2, departments: /^\s*Use of Fund Balance\b/ },
    positions: { page: 80, totalPage: 82, column: "Adopted FY2022", word: "Adopted" },
  },
};

/** "printed page 57", from the page's folio ("57", "Page 80 of 581"); slides print their number. */
function pageLabelOf(ctx: PlaceContext, b: Book, page: number): string {
  const lines = ctx
    .pageText(b.id, page)
    .split("\n")
    .filter((l) => l.trim() !== "");
  if (b.id === "fy2025-proposed") return `slide ${page}`;
  const foot = (lines.at(-1) ?? "").trim();
  const m = /^(?:Page )?(\d{1,3})(?: of \d+)?$/.exec(foot);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

const STAGE_WORD = /\b(Adopted|Rec\.|Recommended)(?=\s|$)/g;

/**
 * The column header above a table must name the book's fiscal year as its latest year and end its
 * stage words with the edition's word (the budget year's column is the right-most year column).
 */
function assertHeader(text: string, start: RegExp, b: Book, word: string, where: string): void {
  const lines = text.split("\n");
  let at = lines.findIndex((l) => start.test(l));
  if (at < 0) throw new Error(`${b.id} ${where}: header ${start} not found`);
  // A row (Total All Funds) is checked against the nearest header above it: the nearest line with
  // at least three stage words (a footnote such as "*Restated FY2025 Adopted AP count" has two).
  if (!/FY\d{4}|\b(Adopted|Rec\.|Recommended)(\s|$)/.test(lines[at] ?? ""))
    while (at > 0 && (lines[at]?.match(STAGE_WORD) ?? []).length < 3) at--;
  // "Chg from PY Adopted" heads the change columns, not a budget column.
  const head = lines
    .slice(Math.max(0, at - 4), at + 2)
    .join("\n")
    .replace(/\b(Chg|Change) from (PY )?Adopted\b/g, "")
    // ... also when "Adopted" ends the next line ("Chg from PY" / "... Rec. Adopted").
    .replace(/\b(Chg|Change) from( PY)?[ \t]*\n([^\n]*?)\s+Adopted[ \t]*(?=\n|$)/g, "\n$3");
  const years = [...head.matchAll(/FY(\d{4})\b/g)].map((m) => Number(m[1]));
  const words = [...head.matchAll(STAGE_WORD)].map((m) => m[1]);
  const latest = Math.max(...years);
  if (latest !== b.fiscalYear || words.at(-1) !== word)
    throw new Error(
      `${b.id} ${where}: the budget-year column is "FY${latest} ... ${words.at(-1)}", expected "FY${b.fiscalYear} ... ${word}"`,
    );
}

type Base = Omit<TableMeta, "doc" | "page" | "pageLabel" | "aliases">;

interface Read {
  rows: Row[];
  total: Row;
  page: number;
}

function read(ctx: PlaceContext, b: Book, page: number, spec: ReadSpec, word: string): Read {
  const text = ctx.pageText(b.id, page);
  assertHeader(text, spec.start, b, word, `p${page}`);
  const rows = readTable(text, spec);
  const total = rows.at(-1);
  if (!total) throw new Error(`${b.id} p${page}: no rows`);
  return { rows: rows.slice(0, -1), total, page };
}

function cite(
  ctx: PlaceContext,
  b: Book,
  page: number,
  title: string,
  row: string,
  column: string,
): BudgetCite {
  return {
    doc: b.id,
    page,
    pageLabel: pageLabelOf(ctx, b, page),
    table: title,
    row,
    column,
  };
}

/** A table from rows read: the column `n` places from the right; dashes and zeros are left out. */
function tableOf(
  ctx: PlaceContext,
  b: Book,
  base: Base,
  r: Read,
  n: number,
  column: string,
  scale = 1,
): BudgetTable {
  const meta: TableMeta = {
    ...base,
    doc: b.id,
    page: r.page,
    pageLabel: pageLabelOf(ctx, b, r.page),
    aliases: ALIASES,
  };
  const amount = (row: Row) => {
    const v = fromRight(row, n);
    return v === null ? null : scale === 1 ? v : Math.round(v * 100) / 100;
  };
  const lines: BudgetLine[] = [];
  for (const row of r.rows) {
    const v = amount(row);
    if (v === null || v === 0) continue;
    lines.push(lineOf(meta, row.label, v, column));
  }
  const total = amount(r.total);
  if (total === null) throw new Error(`${b.id} ${base.id}: the total row prints a dash`);
  return {
    id: base.id,
    measure: base.measure,
    scope: base.scope,
    dimension: base.dimension,
    basisKey: base.basisKey,
    precision: base.precision,
    title: base.title,
    total: { amount: total, receipt: cite(ctx, b, r.page, base.title, r.total.label, column) },
    lines,
  };
}

const BASIS = {
  spending:
    'Operating budget, all funds ("Total Operating Funds"): the General Fund, debt service, special revenue, special revenue projects, gas lease/endowment, enterprise, internal service and fiduciary funds. Transfers between funds are counted in both funds (debt service funds are paid by transfers from the special revenue and enterprise funds), and internal service funds are budgeted beside the departments they charge. Asset forfeiture, public improvement district and tax increment reinvestment zone funds, and capital projects appropriated in the Capital Improvement Program, are not included.',
  revenue:
    "Budgeted revenue estimate for the operating funds, all funds (the same funds as the spending total): every source, including transfers in from other funds and the use of fund balance or net position, so it equals the operating budget.",
  generalSpending: "General Fund appropriations by department, including transfers out.",
  generalRevenue:
    "Budgeted revenue estimate for the General Fund: every source including transfers in, excluding the use of fund balance (printed below the total).",
  generalPositions:
    "Full-time equivalent positions budgeted in General Fund departments (Personnel Summary).",
  allPositions:
    "Full-time equivalent positions budgeted in all funds (Personnel Summary, Total All Funds).",
};

function moneySpec(l: Layout, end: RegExp, known: readonly string[]): ReadSpec {
  return {
    start: l.header,
    end,
    minFigures: 4,
    maxFigures: 6,
    skip: SECTION,
    known,
  };
}

function snapshot(ctx: PlaceContext, fy: number, stage: BudgetStage): BudgetSnapshot {
  const b = bookFor(fy, stage);
  const l = LAYOUTS[b.id];
  if (!l) throw new Error(`No layout for ${b.id}`);
  const tables: BudgetTable[] = [];
  const totals: BudgetTotal[] = [];
  const notes: string[] = [];

  // All funds: spending by fund (the total) and by type.
  const byFund = tableOf(
    ctx,
    b,
    {
      id: "spending-by-fund",
      measure: "spending",
      scope: "all_funds",
      dimension: "fund",
      basisKey: "operating-funds",
      precision: 1,
      title: b.id === "fy2025-proposed" ? "Total Operating Budget" : "Expenditures by Fund",
    },
    read(ctx, b, l.spendingByFund, moneySpec(l, /^Total Operating Funds$/, FUND_LABELS), l.word),
    3,
    l.column,
  );
  tables.push(byFund);
  totals.push(totalOf(byFund, BASIS.spending));
  if (l.spendingByType !== null) {
    if (ctx.pageText(b.id, l.spendingByType).includes("Project Budget"))
      notes.push(
        'Expenditures by Type prints a "Project Budget Account" row with a dash in the budget year\'s column (no budget); it is passed over and changes no sum.',
      );
    tables.push(
      tableOf(
        ctx,
        b,
        {
          id: "spending-by-type",
          measure: "spending",
          scope: "all_funds",
          dimension: "category",
          basisKey: "operating-funds",
          precision: 1,
          title: "Expenditures by Type",
        },
        read(
          ctx,
          b,
          l.spendingByType,
          { ...moneySpec(l, /^Total Expenses$/, TYPE_LABELS), skip: TYPE_SKIP },
          l.word,
        ),
        3,
        l.column,
      ),
    );
  }

  // All funds: budgeted revenue by fund and by source.
  let revenueTotal = false;
  for (const [id, page, title, dimension, known, end] of [
    [
      "revenue-by-fund",
      l.revenueByFund,
      "Budgeted revenue estimate (Total Revenue by Fund)",
      "fund",
      FUND_LABELS,
      /^Total Operating Funds$/,
    ],
    [
      "revenue-by-source",
      l.revenueBySource,
      "Budgeted revenue estimate (Total Revenue by Source)",
      "source",
      SOURCE_LABELS,
      /^Total Revenues$/,
    ],
  ] as const) {
    if (page === null) continue;
    const t = tableOf(
      ctx,
      b,
      {
        id,
        measure: "revenue",
        scope: "all_funds",
        dimension,
        basisKey: "operating-funds",
        precision: 1,
        title,
      },
      read(ctx, b, page, moneySpec(l, end, known), l.word),
      3,
      l.column,
    );
    tables.push(t);
    if (!revenueTotal) totals.push(totalOf(t, BASIS.revenue));
    revenueTotal = true;
  }

  // General Fund: spending by department (or, in the FY2025 slides, the General Fund row of the
  // operating funds table) and budgeted revenue by source.
  const gf = l.generalFund;
  const gfText = ctx.pageText(b.id, gf.page);
  if (gf.departments !== null) {
    assertHeader(gfText, l.header, b, l.word, `p${gf.page}`);
    const rows = readTable(gfText, {
      start: gf.departments,
      end: /^Total Expenses$/,
      minFigures: 4,
      maxFigures: 6,
      skip: SECTION,
      known: DEPARTMENT_LABELS,
    });
    const total = rows.at(-1);
    if (!total) throw new Error(`${b.id}: no General Fund departments`);
    const depts = tableOf(
      ctx,
      b,
      {
        id: "general-fund-by-department",
        measure: "spending",
        scope: "general_fund",
        dimension: "department",
        basisKey: "general-fund",
        precision: 1,
        title: "General Fund Revenue and Expenditures: Expenses",
      },
      { rows: rows.slice(0, -1), total, page: gf.page },
      gf.fromRight,
      l.column,
    );
    tables.push(depts);
    totals.push(totalOf(depts, BASIS.generalSpending));
  } else {
    const row = read(
      ctx,
      b,
      l.spendingByFund,
      moneySpec(l, /^Total Operating Funds$/, FUND_LABELS),
      l.word,
    ).rows.find((r) => r.label === "General Fund");
    const amount = row ? fromRight(row, 3) : null;
    if (!row || amount === null) throw new Error(`${b.id}: no General Fund row`);
    totals.push({
      measure: "spending",
      scope: "general_fund",
      basisKey: "general-fund",
      basis: BASIS.generalSpending,
      value: {
        amount,
        receipt: cite(ctx, b, l.spendingByFund, "Total Operating Budget", row.label, l.column),
      },
    });
  }
  const gfRevenue = tableOf(
    ctx,
    b,
    {
      id: "general-fund-revenue-by-source",
      measure: "revenue",
      scope: "general_fund",
      dimension: "source",
      basisKey: "general-fund-revenue",
      precision: 1,
      title:
        b.id === "fy2025-proposed"
          ? "Budgeted revenue estimate (General Fund Revenues Comparison)"
          : "Budgeted revenue estimate (General Fund Revenue and Expenditures: Revenues)",
    },
    read(
      ctx,
      b,
      gf.page,
      { ...moneySpec(l, /^Total Revenues$/, SOURCE_LABELS), maxFigures: 6 },
      l.word,
    ),
    gf.fromRight,
    l.column,
  );
  tables.push(gfRevenue);
  totals.push(totalOf(gfRevenue, BASIS.generalRevenue));

  // Positions: General Fund FTE by department; all-funds FTE total.
  const p = l.positions;
  if ("skip" in p) notes.push(p.skip);
  else {
    const fte = tableOf(
      ctx,
      b,
      {
        id: "general-fund-positions",
        measure: "positions",
        scope: "general_fund",
        dimension: "department",
        basisKey: "general-fund-fte",
        precision: 0.01,
        title: "Personnel Summary: General Fund Departments, Full Time Equivalents (FTE)",
      },
      read(
        ctx,
        b,
        p.page,
        {
          start: /General Fund Departments/,
          end: /^General Fund Total$/,
          minFigures: 4,
          maxFigures: 10,
          skip: /^\s*`\s*$/,
          known: DEPARTMENT_LABELS,
        },
        p.word,
      ),
      2,
      p.column,
      0.01,
    );
    tables.push(fte);
    totals.push(totalOf(fte, BASIS.generalPositions));
    const allText = ctx.pageText(b.id, p.totalPage);
    const all = allText.split("\n").filter((x) => /^\s*Total All Funds\s/.test(x));
    const allRow = all[0]
      ? readTable(`header\n${all[0]}`, {
          start: /^header$/,
          end: /^Total All Funds$/,
          minFigures: 7,
          maxFigures: 10,
        })[0]
      : undefined;
    if (all.length !== 1 || !allRow)
      throw new Error(`${b.id} p${p.totalPage}: no single Total All Funds row`);
    assertHeader(allText, /^\s*Total All Funds\s/, b, p.word, `p${p.totalPage}`);
    const amount = fromRight(allRow, 2);
    if (amount === null) throw new Error(`${b.id}: Total All Funds prints a dash`);
    totals.push({
      measure: "positions",
      scope: "all_funds",
      basisKey: "all-funds-fte",
      basis: BASIS.allPositions,
      value: {
        amount,
        receipt: cite(
          ctx,
          b,
          p.totalPage,
          "Personnel Summary: Full Time Equivalents (FTE)",
          allRow.label,
          p.column,
        ),
      },
    });
  }

  // The budget-year column is counted from the right, so check it against the operating funds
  // tables: the General Fund's spending and revenue totals must equal its row there.
  const gfRow = (t: BudgetTable | undefined) =>
    t?.lines.find((x) => x.original === "General Fund")?.amount;
  const gfSpending = totals.find((t) => t.measure === "spending" && t.scope === "general_fund");
  if (gfRow(byFund) !== gfSpending?.value.amount)
    throw new Error(
      `${b.id}: General Fund spending ${gfSpending?.value.amount} differs from the Expenditures by Fund row ${gfRow(byFund)}`,
    );
  const revenueByFund = tables.find((t) => t.id === "revenue-by-fund");
  if (revenueByFund && gfRow(revenueByFund) !== gfRevenue.total.amount)
    throw new Error(
      `${b.id}: General Fund revenue ${gfRevenue.total.amount} differs from the Total Revenue by Fund row ${gfRow(revenueByFund)}`,
    );
  for (const t of totals.filter((x) => x.measure === "positions"))
    if (t.value.amount < 1000)
      throw new Error(`${b.id}: ${t.scope} FTE ${t.value.amount} is not a position count`);

  return {
    id: `fy${fy}-${stage}`,
    fiscalYear: fy,
    stage,
    stageLabel: stage === "proposed" ? "City Manager's Recommended Budget" : "Adopted Budget",
    role: "budget_year",
    columnLabel: l.column,
    totals,
    tables,
    notes: [...notes, ...(NOTES[b.id] ?? [])],
  };
}

const TYPE_TOTAL_NOTE = (page: number, printed: string, sum: string) =>
  `Expenditures by Type (PDF page ${page}) is not recorded: its five lines add up to ${sum}, the operating budget, but its printed Total Expenses is ${printed}, which leaves out the line "Cont to Fund Bal/Net Position".`;

const NOTES: Record<string, string[]> = {
  "fy2026-adopted": [TYPE_TOTAL_NOTE(54, "$3,022,606,672", "$3,092,223,190")],
  "fy2026-proposed": [TYPE_TOTAL_NOTE(41, "$3,018,907,712", "$3,089,320,138")],
  "fy2025-proposed": [
    "The FY2025 recommended budget is recorded from the City Manager's presentation of August 13, 2024 (slides), the only recommended document posted for FY2025: the Total Operating Budget table (slide 11, spending by fund and the General Fund total) and the General Fund Revenues Comparison (slide 13). The slides' General Fund expenditures by department (slide 28) are printed in two overlapping columns that cannot be read row by row, so General Fund spending by department, all-funds revenue and positions are not recorded for the proposal.",
  ],
  "fy2027-proposed": [
    "The recommended book's all-funds FTE total (Personnel Summary, Total All Funds) is printed in whole FTE (8,592), while its General Fund FTE are printed to the hundredth.",
  ],
};

/** An event quoted from a page of a document. */
function event(
  ctx: PlaceContext,
  doc: string,
  page: number,
  pageLabel: string,
  table: string,
  e: Pick<BudgetEvent, "kind" | "date" | "label" | "status">,
  quote: string,
): BudgetEvent {
  return quotedEvent(ctx, {
    ...e,
    receipt: { doc, page, pageLabel, table, row: null, column: null, quote },
  });
}

function bookEvent(
  ctx: PlaceContext,
  fy: number,
  page: number,
  table: string,
  e: Pick<BudgetEvent, "kind" | "date" | "label" | "status">,
  quote: string,
): BudgetEvent {
  const b = bookFor(fy, "adopted");
  return event(ctx, b.id, page, pageLabelOf(ctx, b, page), table, e, quote);
}

const PRESENTED = "City Manager's Recommended Budget presented to City Council";
const ADOPTED = "City Council adopts the budget";
const HEARING = "Public hearing on the budget";
const START = (fy: number) => `Fiscal year ${fy} begins (October 1, ${fy - 1})`;
const CHANGES = "Schedule of Changes";
const CALENDAR = "Budget Calendar";
const ORDINANCE = "Budget appropriation ordinance";

function events(ctx: PlaceContext, fy: number): BudgetEvent[] {
  const out: BudgetEvent[] = [];
  const held = "held" as const;
  const scheduled = "scheduled" as const;
  const start = (page: number, table: string, quote: string) =>
    bookEvent(
      ctx,
      fy,
      page,
      table,
      { kind: "fiscal_year_start", date: `${fy - 1}-10-01`, label: START(fy), status: held },
      quote,
    );
  switch (fy) {
    case 2027:
      out.push(
        bookEvent(
          ctx,
          fy,
          39,
          CHANGES,
          { kind: "proposed_released", date: "2026-08-12", label: PRESENTED, status: held },
          "Budget that was presented to City Council on August 12, 2026.",
        ),
        bookEvent(
          ctx,
          fy,
          43,
          "Budget Process",
          { kind: "adopted", date: "2026-09-15", label: ADOPTED, status: held },
          "For the FY27 budget, the budget was adopted on 9/15/2026.",
        ),
        start(9, "Reader's Guide", "period of October 1, 2026, to September 30, 2027"),
      );
      break;
    case 2026:
      out.push(
        bookEvent(
          ctx,
          fy,
          298,
          ORDINANCE,
          {
            kind: "proposed_filed",
            date: "2025-08-12",
            label: "City Manager submits the recommended budget to City Council",
            status: held,
          },
          "WHEREAS, on August 12, 2025, the City Manager submitted the recommended Fiscal Year 2026",
        ),
        bookEvent(
          ctx,
          fy,
          337,
          ORDINANCE,
          { kind: "adopted", date: "2025-09-16", label: ADOPTED, status: held },
          "Adopted: September 16, 2025",
        ),
        start(337, ORDINANCE, "Effective: October 1, 2025"),
      );
      break;
    case 2025:
      out.push(
        bookEvent(
          ctx,
          fy,
          319,
          ORDINANCE,
          {
            kind: "proposed_filed",
            date: "2024-08-08",
            label: "City Manager submits the recommended budget to City Council",
            status: held,
          },
          "WHEREAS, on August 8, 2024, the City Manager submitted the recommended Fiscal Year 2025",
        ),
        bookEvent(
          ctx,
          fy,
          33,
          CHANGES,
          { kind: "proposed_released", date: "2024-08-12", label: PRESENTED, status: held },
          "Recommended Budget that was presented to City Council on August 12, 2024.",
        ),
        event(
          ctx,
          NOTICE_FY2025.id,
          1,
          "page 1",
          "Notice of Public Hearing",
          { kind: "hearing", date: "2024-09-10", label: HEARING, status: scheduled },
          "will be held at the City Council meeting on Tuesday, September 10, 2024 at 6:00 p.m.",
        ),
        event(
          ctx,
          NOTICE_FY2025.id,
          1,
          "page 1",
          "Notice of Public Hearing",
          {
            kind: "adopted",
            date: "2024-09-17",
            label: "City Council vote on the budget",
            status: scheduled,
          },
          "The City Council will vote on the recommended budget on Tuesday, September 17, 2024 at 5:00",
        ),
        start(319, ORDINANCE, "beginning October 1, 2024 and ending September 30, 2025"),
      );
      break;
    case 2024:
      out.push(
        bookEvent(
          ctx,
          fy,
          35,
          CHANGES,
          { kind: "proposed_released", date: "2023-08-08", label: PRESENTED, status: held },
          "was presented to City Council on August 08, 2023.",
        ),
        bookEvent(
          ctx,
          fy,
          39,
          CALENDAR,
          { kind: "hearing", date: "2023-09-19", label: HEARING, status: scheduled },
          "September 19: Public Hearing",
        ),
        bookEvent(
          ctx,
          fy,
          42,
          "Financial Management Policy Statements",
          { kind: "adopted", date: "2023-09-19", label: ADOPTED, status: held },
          "was adopted on September 19, 2023 and shall be effective for a fiscal period beginning October 1, 2023",
        ),
        start(10, "Reader's Guide", "period of October 1, 2023, to September 30,"),
      );
      break;
    case 2023:
      out.push(
        bookEvent(
          ctx,
          fy,
          40,
          CALENDAR,
          {
            kind: "proposed_released",
            date: "2022-08-09",
            label: "City Manager delivers the Recommended Budget (budget calendar)",
            status: scheduled,
          },
          "August 9: City Manager Delivers Recommended",
        ),
        bookEvent(
          ctx,
          fy,
          40,
          CALENDAR,
          { kind: "hearing", date: "2022-09-13", label: HEARING, status: scheduled },
          "September 13: Public Hearing",
        ),
        bookEvent(
          ctx,
          fy,
          352,
          ORDINANCE,
          { kind: "adopted", date: "2022-09-27", label: ADOPTED, status: held },
          "Adopted: September 27, 2022",
        ),
        start(35, "Reader's Guide", "period of October 1, 2022, to September 30,"),
      );
      break;
    case 2022:
      out.push(
        bookEvent(
          ctx,
          fy,
          40,
          CALENDAR,
          {
            kind: "proposed_released",
            date: "2021-08-10",
            label: "City Manager delivers the Recommended Budget (budget calendar)",
            status: scheduled,
          },
          "August 10: City Manager Delivers Recommended Annual Budget",
        ),
        bookEvent(
          ctx,
          fy,
          40,
          CALENDAR,
          { kind: "hearing", date: "2021-09-14", label: HEARING, status: scheduled },
          "September 14: Public Hearing",
        ),
        bookEvent(
          ctx,
          fy,
          306,
          ORDINANCE,
          { kind: "adopted", date: "2021-09-21", label: ADOPTED, status: held },
          "Adopted: September 21, 2021",
        ),
        start(306, ORDINANCE, "Effective: October 1, 2021"),
      );
      break;
    default:
      throw new Error(`No dates for FY${fy}`);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const CYCLE_NOTES: Record<number, string[]> = {
  2027: [
    "From the recommendation to the adoption the operating budget rose from $3,324,976,954 to $3,333,870,256 and the General Fund from $1,156,233,728 to $1,160,365,677; the adopted book's Schedule of Changes lists the changes.",
  ],
  2025: [
    "The adopted book's Schedule of Changes says the recommended budget was presented to City Council on August 12, 2024; the City Manager's presentation slides, from which the proposal's figures are read, are dated August 13, 2024. The book's date is recorded.",
    "The hearing and the vote are recorded from the City's notice of public hearing, which announced them ahead, so they are scheduled; the adopted book prints no adoption date.",
  ],
  2024: [
    "No recommended book is posted for FY2024 (the FY2024 budget page links the City Manager's presentation and work-session decks only), so the cycle has no proposed snapshot.",
  ],
  2023: [
    'The adopted book\'s Schedule of Changes says the recommended budget "was provided to City Council on September 23, 2022", after the vote; the date is not used. The proposal and hearing dates come from the budget calendar, which lists them without saying they took place.',
  ],
  2022: [
    "No recommended book is posted for FY2022, so the cycle has no proposed snapshot.",
    'The adopted book\'s Schedule of Changes dates the recommended budget "August 10, 2022", a year after the vote; the proposal and hearing dates come from the budget calendar, which lists them without saying they took place.',
  ],
};

const COMMON_NOTES = [
  "Fort Worth's operating budget does not include the Capital Improvement Program (appropriated in the same ordinance and published as a separate book), asset forfeiture funds, public improvement districts or tax increment reinvestment zones.",
  "Revenue figures are the budget's revenue estimates, not collections.",
];

const YEARS = [2027, 2026, 2025, 2024, 2023, 2022] as const;
const PROPOSED_YEARS = new Set<number>([2027, 2026, 2025, 2023]);

function cycle(ctx: PlaceContext, fy: number): CycleDraft {
  const snapshots = [snapshot(ctx, fy, "adopted")];
  if (PROPOSED_YEARS.has(fy)) snapshots.unshift(snapshot(ctx, fy, "proposed"));
  return {
    cycle: `fy${fy}`,
    cycleLabel: `${fyLabel(fy)} (October 1, ${fy - 1} to September 30, ${fy})`,
    cadence: "annual",
    events: events(ctx, fy),
    snapshots,
    notes: [...COMMON_NOTES, ...(CYCLE_NOTES[fy] ?? [])],
  };
}

export const FORT_WORTH: PlaceBudgetSpec = {
  placeId: "4827000",
  placeName: "Fort Worth",
  fiscalYearStartMonth: 10,
  documents: DOCUMENTS,
  secondReadingFingerprint: true,
  cycles: (ctx) => YEARS.map((fy) => cycle(ctx, fy)),
  census: {
    comparisons: [
      {
        fiscalYear: 2023,
        cycle: "fy2023",
        snapshot: "fy2023-adopted",
        differences: [
          "The budget is a plan adopted before the year; Census counts what was spent.",
          "Water and sewer: the operating budget includes the Water and Sewer Fund and other enterprise funds (solid waste, stormwater, airports, parking); Census reports water utility spending outside general expenditure.",
          "Transfers between funds are counted in both funds in the operating budget (the debt service funds are paid by transfers from the special revenue and enterprise funds); Census counts each dollar once.",
          "Internal service funds (fleet, IT, risk, group health, capital projects service) are budgeted beside the departments they charge; Census counts the spending once.",
          "Debt service: the budget's debt service funds include principal repayment, which Census does not count as expenditure.",
          "Capital: the operating budget carries only the year's pay-as-you-go transfers; Census counts capital outlay as spent, much of it from bonds appropriated in the Capital Improvement Program in this and earlier years.",
          "Funds outside the operating budget (asset forfeiture, public improvement districts, tax increment reinvestment zones, grants appropriated during the year) are in Census's spending and not in the adopted budget.",
        ],
      },
    ],
    unavailable: null,
  },
};
