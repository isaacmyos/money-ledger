// Readers for the Mayor's Operating Budget in Brief (City of Philadelphia), from the
// pdftotext -layout text of its pages:
//
// - the "Summary of Operating Budget" tables (Table I, all funds; Table IA, the General Fund),
//   printed in thousands: revenues by category (lines 1 to 5) and obligations / appropriations by
//   class (lines 8 to 20), with columns FY <y-2> Actual, Fiscal <y-1> Original Budget, Fiscal <y-1>
//   Current Estimate, FY <y> Budget, the change and a percent;
// - the "General Fund Obligation History", whole dollars: each department's classes and its
//   "Total" row, ending with "Total, General Fund".
//
// The readers check what they read: the page's fund and the years in the column headers, every
// summary line number present once, and each department's classes adding to its "Total" row in
// every column. Anything else stops the place.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { firstItems } from "../../../shared/must.ts";

const FIGURE = /^(\(?-?\d[\d,]*\)?|-)$/;
const PERCENT = /^(-?\d[\d,]*(\.\d+)?%|n\/a)$/;

/** "printed page 76": the folio printed alone on the page's last non-empty line. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const last = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  if (!last || !/^\d{1,3}$/.test(last)) throw new Error(`${doc} p${page}: no printed page number`);
  return `printed page ${last}`;
}

// ---- Summary of Operating Budget (Tables I and IA) ---------------------------------------------

export interface SummaryRow {
  line: number;
  label: string;
  /** Actual, original budget, current estimate, budget, change (thousands; null for a dash). */
  figures: (number | null)[];
  printed: string[];
}

export interface SummaryPage {
  /** The three fiscal years in the header: actual, current (original budget), budget year. */
  years: [number, number, number];
  rows: Map<number, SummaryRow>;
}

const FUND_LINES = {
  all_funds: /^\s*Summary\s+All(\s+Funds)?\s+I\s*$/,
  general_fund: /^\s*General\s+010\s+IA\s*$/,
} as const;

export function readSummaryPage(
  text: string,
  scope: keyof typeof FUND_LINES,
  budgetYear: number,
): SummaryPage {
  const lines = text.split("\n");
  if (!text.includes("SUMMARY OF OPERATING BUDGET"))
    throw new Error("not a Summary of Operating Budget");
  if (!text.includes("(Amounts in Thousands)")) throw new Error("summary not in thousands");
  if (!lines.slice(0, 12).some((l) => FUND_LINES[scope].test(l)))
    throw new Error(`summary page is not the ${scope} table`);
  const heading = /FISCAL YEARS (\d{4}), (\d{4}),? AND (\d{4})/.exec(text);
  if (
    !heading ||
    Number(heading[1]) !== budgetYear - 2 ||
    Number(heading[2]) !== budgetYear - 1 ||
    Number(heading[3]) !== budgetYear
  )
    throw new Error(
      `summary heading does not read FISCAL YEARS ${budgetYear - 2} to ${budgetYear}`,
    );
  const yearsAt = lines.findIndex((l) => /SUPP\.\s+FY \d{4}\s+FISCAL \d{4}\s+FY \d{4}/.test(l));
  const m = /SUPP\.\s+FY (\d{4})\s+FISCAL (\d{4})\s+FY (\d{4})/.exec(lines[yearsAt] ?? "");
  if (!m) throw new Error("summary column header not found");
  const years = firstItems([Number(m[1]), Number(m[2]), Number(m[3])], 3);
  if (years[0] !== budgetYear - 2 || years[1] !== budgetYear - 1 || years[2] !== budgetYear)
    throw new Error(`summary header years ${years.join(", ")} are not those of FY ${budgetYear}`);
  if (!/ORIGINAL\s+CURRENT/.test(lines[yearsAt + 1] ?? ""))
    throw new Error("summary header has no Original / Current line");
  if (!/ACTUAL\s+BUDGET\s+ESTIMATE\s+BUDGET\s+AMOUNT\s+%/.test(lines[yearsAt + 2] ?? ""))
    throw new Error("summary header has no Actual / Budget / Estimate / Budget line");
  const rows = new Map<number, SummaryRow>();
  for (const text of lines.slice(yearsAt + 3)) {
    const words = text.trim().split(/\s+/);
    if (words.length < 8 || !/^\d{1,2}$/.test(words[0] ?? "")) continue;
    if (!PERCENT.test(words.at(-1) ?? "")) continue;
    const printed = words.slice(-6, -1);
    if (!printed.every((w) => FIGURE.test(w))) continue;
    let labelWords = words.slice(1, -6);
    if (/^I[A-Z]{0,2}-\d+$/.test(labelWords.at(-1) ?? "")) labelWords = labelWords.slice(0, -1);
    const line = Number(words[0]);
    if (line > 21) continue;
    if (rows.has(line)) throw new Error(`summary line ${line} printed twice`);
    rows.set(line, {
      line,
      label: labelWords.join(" "),
      figures: printed.map((w) => figureValue(w)),
      printed,
    });
  }
  // Lines 6 and 7 (other sources) are not read, and some books print line 6 with no figures.
  for (let n = 1; n <= 20; n++)
    if (n !== 6 && n !== 7 && !rows.has(n)) throw new Error(`summary line ${n} not found`);
  return { years, rows };
}

/** Column 1 is the current year's original budget, 3 the budget year's. */
export type SummaryColumn = 1 | 3;

export interface SummaryTablesSpec {
  ctx: PlaceContext;
  doc: string;
  page: number;
  scope: "all_funds" | "general_fund";
  budgetYear: number;
  column: SummaryColumn;
  columnLabel: string;
  /** "Summary of Operating Budget, All Funds (Table I)". */
  title: string;
  basisKey: string;
}

function summaryTable(
  spec: SummaryTablesSpec,
  page: SummaryPage,
  meta: Omit<TableMeta, "doc" | "page" | "pageLabel" | "scope" | "basisKey" | "precision">,
  lineNumbers: number[],
  totalLine: number,
): BudgetTable {
  const tableMeta: TableMeta = {
    ...meta,
    scope: spec.scope,
    basisKey: spec.basisKey,
    precision: 1000,
    doc: spec.doc,
    page: spec.page,
    pageLabel: pageLabelOf(spec.ctx, spec.doc, spec.page),
  };
  const lines: BudgetLine[] = [];
  for (const n of lineNumbers) {
    const row = page.rows.get(n);
    if (!row) throw new Error(`summary line ${n} missing`);
    const value = row.figures[spec.column];
    if (value === null || value === 0 || value === undefined) continue;
    lines.push(lineOf(tableMeta, row.label, value * 1000, spec.columnLabel));
  }
  const total = page.rows.get(totalLine);
  const totalValue = total?.figures[spec.column];
  if (!total || totalValue === null || totalValue === undefined)
    throw new Error(`summary total line ${totalLine} prints no figure`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: spec.scope,
    dimension: meta.dimension,
    basisKey: spec.basisKey,
    precision: 1000,
    title: meta.title,
    total: {
      amount: totalValue * 1000,
      receipt: {
        doc: spec.doc,
        page: spec.page,
        pageLabel: tableMeta.pageLabel,
        table: meta.title,
        row: total.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}

/** Revenues by category (lines 1-4, total line 5) and obligations by class (lines 8-19, total 20). */
export function summaryTables(spec: SummaryTablesSpec): {
  revenue: BudgetTable;
  spending: BudgetTable;
  page: SummaryPage;
} {
  const page = readSummaryPage(spec.ctx.pageText(spec.doc, spec.page), spec.scope, spec.budgetYear);
  if (!/^Total - Revenue$/.test(page.rows.get(5)?.label ?? ""))
    throw new Error(`line 5 is "${page.rows.get(5)?.label}", not Total - Revenue`);
  if (!/^Subtotal - Employee Compensation$/.test(page.rows.get(12)?.label ?? ""))
    throw new Error(`line 12 is "${page.rows.get(12)?.label}", not the compensation subtotal`);
  if (!/^Total Obligations \/ Appropriation$/.test(page.rows.get(20)?.label ?? ""))
    throw new Error(
      `line 20 is "${page.rows.get(20)?.label}", not Total Obligations / Appropriation`,
    );
  const prefix = spec.scope === "all_funds" ? "all-funds" : "general-fund";
  const revenue = summaryTable(
    spec,
    page,
    {
      id: `${prefix}-revenue-by-category`,
      measure: "revenue",
      dimension: "source",
      title: `Budgeted revenue estimate (${spec.title}: Revenues)`,
    },
    [1, 2, 3, 4],
    5,
  );
  const spending = summaryTable(
    spec,
    page,
    {
      id: `${prefix}-by-class`,
      measure: "spending",
      dimension: "category",
      title: `${spec.title}: Obligations / Appropriations`,
    },
    [8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19],
    20,
  );
  return { revenue, spending, page };
}

// ---- General Fund Obligation History -----------------------------------------------------------

export interface HistorySpec {
  ctx: PlaceContext;
  doc: string;
  pages: number[];
  /** Figures each row prints. */
  columns: number;
  /** The header's line of column names, which must match. */
  header: RegExp;
  /** 0-based column read. */
  column: number;
  columnLabel: string;
  basisKey: string;
}

interface Department {
  name: string;
  page: number;
  total: string[];
}

const TITLE = "General Fund Obligation History";

/** Each department's "Total" row, and the "Total, General Fund" row, as printed. */
export function readHistory(
  spec: Pick<HistorySpec, "ctx" | "doc" | "pages" | "columns" | "header">,
): {
  departments: Department[];
  total: { page: number; figures: string[] };
} {
  const departments: Department[] = [];
  let grand: { page: number; figures: string[] } | null = null;
  for (const page of spec.pages) {
    const lines = spec.ctx.pageText(spec.doc, page).split("\n");
    if (!lines.slice(0, 6).join(" ").includes("Obligation History"))
      throw new Error(`${spec.doc} p${page} is not the Obligation History`);
    const headAt = lines.findIndex((l) => l.includes("Department / Agency"));
    if (headAt < 0 || !spec.header.test(lines[headAt - 1] ?? ""))
      throw new Error(`${spec.doc} p${page}: Obligation History header not as expected`);
    let name: string[] = [];
    let classes: number[][] = [];
    for (const text of lines.slice(headAt + 1)) {
      const words = text.trim().split(/\s+/);
      if (words.length === 1 && words[0] === "") continue;
      const figures: string[] = [];
      while (words.length > 0 && FIGURE.test(words.at(-1) ?? ""))
        figures.unshift(words.pop() ?? "");
      if (words.length === 0 && figures.length === 1 && /^\d{1,3}$/.test(figures[0] ?? ""))
        continue; // the printed page number
      // A department name ending in a footnote marker, "City Representative (1)".
      if (figures.length === 1 && /^\(\d{1,2}\)$/.test(figures[0] ?? ""))
        words.push(figures.pop() ?? "");
      const label = words.join(" ");
      if (figures.length === 0) {
        if (/^\d{1,3}$/.test(label)) continue; // the page number
        name.push(label);
        continue;
      }
      if (figures.length !== spec.columns)
        throw new Error(`${spec.doc} p${page}: "${text.trim()}" has ${figures.length} figures`);
      const values = figures.map((f) => figureValue(f) ?? 0);
      if (label === "Total, General Fund") {
        grand = { page, figures };
        continue;
      }
      if (label === "Total") {
        const dept = name
          .join(" ")
          .replace(/\s*\(\d{1,2}\)$/, "")
          .trim();
        if (dept === "" || classes.length === 0)
          throw new Error(`${spec.doc} p${page}: a Total row with no department`);
        for (let c = 0; c < spec.columns; c++) {
          const sum = classes.reduce((s, row) => s + (row[c] ?? 0), 0);
          if (sum !== values[c])
            throw new Error(
              `${spec.doc} p${page}: ${dept}'s classes add to ${sum}, not ${values[c]}`,
            );
        }
        departments.push({ name: dept, page, total: figures });
        name = [];
        classes = [];
        continue;
      }
      if (name.length === 0 && classes.length === 0)
        throw new Error(`${spec.doc} p${page}: class row "${label}" outside a department`);
      classes.push(values);
    }
    if (classes.length > 0)
      throw new Error(`${spec.doc} p${page}: a department runs over the page`);
  }
  if (!grand) throw new Error(`${spec.doc}: no "Total, General Fund" row`);
  return { departments, total: grand };
}

/** General Fund obligations by department, from one column of the Obligation History. */
export function historyTable(spec: HistorySpec): BudgetTable {
  const { departments, total } = readHistory(spec);
  const label = (page: number) => pageLabelOf(spec.ctx, spec.doc, page);
  const metaFor = (page: number): TableMeta => ({
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    doc: spec.doc,
    page,
    pageLabel: label(page),
    title: TITLE,
  });
  const lines: BudgetLine[] = [];
  for (const d of departments) {
    const value = figureValue(d.total[spec.column] ?? "-");
    if (value === null || value === 0) continue;
    lines.push(lineOf(metaFor(d.page), d.name, value, spec.columnLabel));
  }
  const amount = figureValue(total.figures[spec.column] ?? "-");
  if (amount === null) throw new Error(`${spec.doc}: the General Fund total prints a dash`);
  return {
    id: "general-fund-by-department",
    measure: "spending",
    scope: "general_fund",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    title: TITLE,
    total: {
      amount,
      receipt: {
        doc: spec.doc,
        page: total.page,
        pageLabel: label(total.page),
        table: TITLE,
        row: "Total, General Fund",
        column: spec.columnLabel,
      },
    },
    lines,
  };
}
