// A reader for the City of Charleston, West Virginia's municipal budget books (pdftotext -layout
// text of one page at a time).
//
// The summaries (General Fund Revenue Summary, General Fund Expenditure Summary, and from FY 2025
// the General Fund Expenditure Summary by Department) print six or seven columns: actual, original
// budget, amendments, current budget, year-to-date actual (not in the by-department table) and the
// budget year, which is always the last. Cells are often blank (no amendment, no year-to-date
// figure), so figures are not counted from the right: a row's budget-year figure is its last
// figure only when that figure ends under the budget year's column header (the header line
// "Code Description ... FY <yyyy>" ends three characters before the figures under it). A row whose
// last figure ends elsewhere prints nothing for the budget year.
//
// Rules, from the books' own layout:
// - The two-line column header: the lower line is "Code Description ... FY <yyyy>"; the upper
//   line's last word names the column ("Proposed", "Estimated"). Both are checked.
// - A row is a line ending in figures ("1,234", "(1,234)", "-"); the label is the text before them,
//   less the account or department code that starts it ("4301*", "436904/5", "40900"). A line with
//   no figures is a heading ("Personal Services", "Transfers from Other Funds").
// - A page's rows end at its footer ("FY 2027 - City of Charleston ... 3"), or at the table's
//   closing row.
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "1,234", "(1,234)", "-". */
const FIGURE = /^(\(?\d[\d,]*\)?|[-–—])$/;
const CODE = /^(\d[\d/-]*\**|\d+\*+)$/;
const HEADER = /^\s*(Rev\.\s+|Exp\.\s+)?Code\s+Description\b.*\bFY (20\d\d)\s*$/;
const FOOTER = /City of Charleston|Municipal Budget\s*$/;
/** How far a budget-year figure may end from three characters past the header's end. */
const SLACK = 2;
/** Account codes start within the first few characters of a line; figures start far right of them. */
const CODE_COLUMN_END = 12;

export interface PageRow {
  /** The label as printed, less its code. */
  label: string;
  code: string | null;
  /** The budget year's figure as printed; null where the row prints none in that column. */
  figure: string | null;
  /** Whether the line prints any figure at all (false for a heading). */
  hasFigures: boolean;
  /** Every figure the line prints, left to right (blank cells are not there). */
  figures: string[];
  /** 1-based line within the page text. */
  line: number;
}

export interface PageTable {
  /** The budget year's column header as printed, upper line then lower: "Proposed FY 2027". */
  column: string;
  fiscalYear: number;
  /** How many columns the header names ("FY <yyyy>" and "Amendments"). */
  columns: number;
  /** Whether the second column is the original budget of the year before ("Actual Original ..."). */
  originalSecond: boolean;
  rows: PageRow[];
}

/** Words of a line with where each ends (0-based, exclusive). */
function words(line: string): { text: string; start: number; end: number }[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** The rows of one summary page, from its column header to its footer or `end`. */
export function readPage(text: string, end?: RegExp): PageTable {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => HEADER.test(l));
  const header = lines[at];
  const upper = lines[at - 1];
  if (at < 1 || header === undefined || upper === undefined)
    throw new Error("no column header (Code Description ... FY <yyyy>) on the page");
  const fiscalYear = Number(HEADER.exec(header)?.[2]);
  const edge = header.trimEnd().length + 3;
  const top = words(upper).at(-1);
  if (!top || Math.abs(top.end - header.trimEnd().length) > 4 || !/^[A-Z][a-z]+$/.test(top.text))
    throw new Error(`no word above the budget year's column header (FY ${fiscalYear})`);
  const column = `${top.text} FY ${fiscalYear}`;
  const columns = (header.match(/\bFY 20\d\d\b|\bAmendments\b/g) ?? []).length;
  const originalSecond = /\bActual\s+Original\b/.test(upper);
  const rows: PageRow[] = [];
  for (let i = at + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "") continue;
    if (FOOTER.test(line)) break;
    const ws = words(line);
    const figures: typeof ws = [];
    for (let w = ws.at(-1); w !== undefined && FIGURE.test(w.text); w = ws.at(-1)) {
      figures.unshift(w);
      ws.pop();
    }
    let labelWords = ws.map((w) => w.text);
    let code: string | null = null;
    if (labelWords.length > 1 && CODE.test(labelWords[0] ?? "")) {
      code = labelWords[0] ?? null;
      labelWords = labelWords.slice(1);
    }
    const label = labelWords.join(" ");
    // An account code printed with no description ("673", "677 - -"), in the code column: it has
    // nothing to read unless it prints a budget figure, which is refused below.
    const lone = label === "" && figures[0] !== undefined && figures[0].start < CODE_COLUMN_END;
    if (lone) {
      const rest = figures.slice(1);
      if (rest.some((f) => (figureValue(f.text) ?? 0) !== 0))
        throw new Error(`line ${i + 1} ("${line.trim()}") has figures but no description`);
      continue;
    }
    const last = figures.at(-1);
    if (figures.length > 0 && label === "")
      throw new Error(`line ${i + 1} ("${line.trim()}") has figures but no label`);
    const figure = last && Math.abs(last.end - edge) <= SLACK ? last.text : null;
    if (last && figure === null && last.end > edge + SLACK)
      throw new Error(`line ${i + 1} ("${line.trim()}") prints a figure right of the budget year`);
    rows.push({
      label,
      code,
      figure,
      hasFigures: figures.length > 0,
      figures: figures.map((f) => f.text),
      line: i + 1,
    });
    if (end?.test(label)) break;
  }
  return { column, fiscalYear, columns, originalSecond, rows };
}

/** A row's budget-year amount; 0 for a blank cell or a dash. */
export function amount(row: PageRow): number {
  return row.figure === null ? 0 : (figureValue(row.figure) ?? 0);
}

export interface Located extends PageRow {
  page: number;
  pageLabel: string;
}

export interface BookTable {
  column: string;
  fiscalYear: number;
  columns: number;
  originalSecond: boolean;
  rows: Located[];
}

/** The pages of one summary read in order, each checked for the same column and year. */
export function readPages(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  fiscalYear: number,
  end: RegExp,
): BookTable {
  let column: string | null = null;
  let shape = { columns: 0, originalSecond: false };
  const rows: Located[] = [];
  for (const [i, page] of pages.entries()) {
    const last = i === pages.length - 1;
    const t = readPage(ctx.pageText(doc, page), last ? end : undefined);
    if (t.fiscalYear !== fiscalYear)
      throw new Error(`${doc} p${page}: the budget year's column is FY ${t.fiscalYear}`);
    if (column !== null && t.column !== column)
      throw new Error(`${doc} p${page}: column "${t.column}", page before "${column}"`);
    column = t.column;
    shape = { columns: t.columns, originalSecond: t.originalSecond };
    const pageLabel = folio(ctx, doc, page);
    for (const r of t.rows) rows.push({ ...r, page, pageLabel });
    if (last && !end.test(rows.at(-1)?.label ?? ""))
      throw new Error(`${doc} p${page}: no closing row ${end}`);
  }
  if (column === null) throw new Error(`${doc}: no pages`);
  return { column, fiscalYear, ...shape, rows };
}

/** "printed page N": every book prints its folio one less than the PDF page, at the foot. */
export function folio(ctx: PlaceContext, doc: string, page: number): string {
  const tail = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "")
    .slice(-3);
  const n = page - 1;
  if (!tail.some((l) => new RegExp(`(^|\\s)${n}\\s*$`).test(l)))
    throw new Error(`${doc} p${page}: the foot does not print page ${n}`);
  return `printed page ${n}`;
}

/**
 * Stop unless `parts` add up to `total` (whole dollars or whole positions), exactly or within
 * `slack`. Returns the difference (rows minus total), so a caller can note a rounding difference.
 */
export function requireSum(what: string, parts: Located[], total: Located, slack = 0): number {
  const sum = parts.reduce((s, r) => s + amount(r), 0);
  const diff = sum - amount(total);
  if (Math.abs(diff) > slack)
    throw new Error(`${what}: the rows add up to ${sum}, the book prints ${amount(total)}`);
  return diff;
}

/** The second figure of a row whose every column is printed: the original budget of the year before. */
export function originalOf(t: BookTable, row: Located): number {
  if (!t.originalSecond) throw new Error(`"${row.label}": the second column is not "Original"`);
  const figure = row.figures[1];
  if (row.figures.length !== t.columns || figure === undefined)
    throw new Error(`"${row.label}" prints ${row.figures.length} of ${t.columns} columns`);
  const value = figureValue(figure);
  if (value === null) throw new Error(`"${row.label}" prints a dash for the original budget`);
  return value;
}

/** A table of `lines` (rows printing a budget-year figure other than zero) closed by `total`. */
export function rowsTable(
  meta: Omit<TableMeta, "page" | "pageLabel">,
  lines: Located[],
  total: Located,
  column: string,
): BudgetTable {
  const out: BudgetLine[] = [];
  for (const r of lines) {
    const value = amount(r);
    if (value === 0) continue;
    out.push(lineOf({ ...meta, page: r.page, pageLabel: r.pageLabel }, r.label, value, column));
  }
  if (total.figure === null) throw new Error(`${meta.id}: "${total.label}" prints no figure`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: valueOf(meta, total, column),
    lines: out,
  };
}

/** One row's figure with its receipt. */
export function valueOf(
  meta: Pick<TableMeta, "doc" | "title">,
  row: Located,
  column: string,
): BudgetValue {
  if (row.figure === null) throw new Error(`${meta.doc}: "${row.label}" prints no figure`);
  return {
    amount: amount(row),
    receipt: {
      doc: meta.doc,
      page: row.page,
      pageLabel: row.pageLabel,
      table: meta.title,
      row: row.label,
      column,
    },
  };
}

function lastRow(t: BookTable): Located {
  const row = t.rows.at(-1);
  if (!row) throw new Error("the table has no rows");
  return row;
}

/** The one row labeled `label`; refuses none or several. */
export function rowLabeled(t: BookTable, label: RegExp): Located {
  const found = t.rows.filter((r) => label.test(r.label));
  const only = found[0];
  if (found.length !== 1 || !only) throw new Error(`${found.length} rows match ${label}`);
  return only;
}

// ---- the three summaries ----

export interface RevenueSummary {
  column: string;
  /** Every revenue line with a figure, fund balance and subtotals left out. */
  lines: Located[];
  /** "Taxes, Fees & Permits", "Total Transfers from Other Funds", "Total Reimbursements & Other". */
  subtotals: Located[];
  total: Located;
  fundBalance: Located | null;
}

const REVENUE_SUBTOTAL =
  /^(Taxes, Fees & Permits|Total Transfers from Other Funds|Total Reimbursements & Other)$/;

/**
 * The General Fund Revenue Summary: three groups of revenue lines, each closed by its subtotal,
 * then "Total Revenue". "Fund Balance" (the budgeted use of fund balance) opens the first page and
 * is outside every subtotal and the total; it is returned apart.
 */
export function revenueSummary(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  fiscalYear: number,
): RevenueSummary {
  const t = readPages(ctx, doc, pages, fiscalYear, /^Total Revenue$/);
  const total = lastRow(t);
  const lines: Located[] = [];
  const subtotals: Located[] = [];
  let group: Located[] = [];
  let fundBalance: Located | null = null;
  for (const r of t.rows.slice(0, -1)) {
    if (!r.hasFigures) continue;
    if (/^Fund Balance$/.test(r.label)) {
      if (fundBalance || lines.length > 0) throw new Error(`${doc}: Fund Balance is not first`);
      fundBalance = r;
      continue;
    }
    if (REVENUE_SUBTOTAL.test(r.label)) {
      requireSum(`${doc} p${r.page} ${r.label}`, group, r);
      subtotals.push(r);
      group = [];
      continue;
    }
    if (/^Total\b/i.test(r.label)) throw new Error(`${doc} p${r.page}: unexpected "${r.label}"`);
    group.push(r);
    lines.push(r);
  }
  if (group.length > 0) throw new Error(`${doc}: revenue lines after the last subtotal`);
  if (subtotals.length !== 3) throw new Error(`${doc}: ${subtotals.length} revenue subtotals`);
  requireSum(`${doc} Total Revenue`, subtotals, total);
  return { column: t.column, lines, subtotals, total, fundBalance };
}

/** Subtotals inside Personal Services: wages of non-elected staff, and all salaries and wages. */
const WAGE_SUBTOTALS = /^(Total Salar(y|ies) & Wages|Salaries & Wages: Non-Elect)$/;

export interface ExpenditureSummary {
  column: string;
  /** The year before's original budget, from the same total row (the "Original FY <yyyy>" column). */
  priorOriginal: number;
  /**
   * Categories whose object codes add up to a dollar more or less than the printed category total
   * (the book's rounding): the label and the difference.
   */
  rounding: { label: string; difference: number }[];
  /** "TOTAL PERSONAL SERVICES", "TOTAL CONTRACTUAL", ...: one row per category. */
  categories: Located[];
  total: Located;
  elected: Located;
  regular: Located;
  employees: Located;
}

/**
 * The General Fund Expenditure Summary: the employee counts (Elected Officials, Regular Employees,
 * Total Employees), then the object codes under five category headings, each closed by "TOTAL
 * <category>", then "TOTAL EXPENDITURES". Each category's codes must add up to its total (less
 * the wage subtotals inside Personal Services), and the counts must add up.
 */
export function expenditureSummary(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  fiscalYear: number,
): ExpenditureSummary {
  const t = readPages(ctx, doc, pages, fiscalYear, /^TOTAL EXPENDITURES$/);
  const total = lastRow(t);
  const rounding: ExpenditureSummary["rounding"] = [];
  const elected = rowLabeled(t, /^Elected Officials$/);
  const regular = rowLabeled(t, /^Regular Employees$/);
  const employees = rowLabeled(t, /^Total Employees$/);
  requireSum(`${doc} Total Employees`, [elected, regular], employees);
  const categories: Located[] = [];
  let group: Located[] = [];
  let started = false;
  for (const r of t.rows.slice(0, -1)) {
    if (r === elected || r === regular || r === employees) continue;
    if (!r.hasFigures) {
      started = true;
      continue;
    }
    if (!started) throw new Error(`${doc} p${r.page}: "${r.label}" before the first heading`);
    if (r.label.startsWith("TOTAL ")) {
      const difference = requireSum(`${doc} p${r.page} ${r.label}`, group, r, 1);
      if (difference !== 0) rounding.push({ label: r.label, difference });
      categories.push(r);
      group = [];
      continue;
    }
    if (WAGE_SUBTOTALS.test(r.label)) continue;
    group.push(r);
  }
  if (group.length > 0) throw new Error(`${doc}: object codes after the last category total`);
  requireSum(`${doc} TOTAL EXPENDITURES`, categories, total);
  return {
    column: t.column,
    priorOriginal: originalOf(t, total),
    rounding,
    categories,
    total,
    elected,
    regular,
    employees,
  };
}

export interface DepartmentSummary {
  column: string;
  /** The year before's original budget, from the total row. */
  priorOriginal: number;
  departments: Located[];
  total: Located;
}

/** The General Fund Expenditure Summary by Department (FY 2025 on): one row per department. */
export function departmentSummary(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  fiscalYear: number,
): DepartmentSummary {
  const t = readPages(ctx, doc, pages, fiscalYear, /^TOTAL EXPENDITURES$/);
  const total = lastRow(t);
  const departments = t.rows.slice(0, -1);
  for (const r of departments)
    if (!r.hasFigures || r.code === null || /^total\b/i.test(r.label))
      throw new Error(`${doc} p${r.page}: "${r.label}" is not a department row`);
  requireSum(`${doc} departments`, departments, total);
  return { column: t.column, priorOriginal: originalOf(t, total), departments, total };
}
