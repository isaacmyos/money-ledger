// Readers for Arizona's official city budget forms (the Auditor General's Schedules A to G) as the
// City of Tucson prints them, one PDF per edition (./documents.ts). Every table is read from the
// budget year's column, the rightmost; the year header above each schedule's figures gives the
// columns' positions, so a row that leaves a cell blank is still read from the right column.
//
// What is read:
// - Schedule A, line 13 "Budgeted Expenditures/Expenses" of the budget year: the General Fund and
//   "Total All Funds" columns (snapshot totals);
// - Schedule E, Expenditures/Expenses by Fund: the fund-type totals ("Total General Fund", "Total
//   Special Revenue Funds" ... "TOTAL ALL FUNDS") and the General Fund's departments;
// - Schedule F, Expenditures/Expenses by Department: each department's "Department Total" and
//   "TOTAL ALL DEPARTMENTS";
// - Schedule C, Revenues Other Than Property Taxes: the fund-type totals and the General Fund's
//   sources, in the budget year's "ESTIMATED REVENUES" column (budgeted revenue estimates);
// - Schedule G, Full-Time Employees and Personnel Compensation: FTE of the General Fund, the
//   fund-type totals and "TOTAL ALL FUNDS".
import type {
  BudgetCite,
  BudgetDimension,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import type { Forms } from "./documents.ts";

/** A printed figure, as lib/layout.ts reads one: "1,234", "(1,234)", "2,640.00", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
/** A year in a schedule's header; FY 2024's recommended Schedule C prints them as "2,024". */
const YEAR = /^(19|20)\d\d$|^2,0\d\d$/;

/** The schedules' footnote, wherever pdftotext puts its asterisk. */
const FOOTNOTE = /^\s*\*?\s*Includes actual (expenditures|revenues)|remainder of the fiscal year/i;

interface Token {
  text: string;
  start: number;
  end: number;
}

function tokensOf(line: string): Token[] {
  const out: Token[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    const text = m[0].replace(/\$/g, "");
    if (text === "") continue; // a lone "$"
    const start = (m.index ?? 0) + (m[0].length - m[0].replace(/^\$+/, "").length);
    out.push({ text, start, end: start + text.length });
  }
  return out;
}

/** One printed line of a schedule, after its year header. */
export interface FormLine {
  page: number;
  /** 1-based line number within the page text. */
  line: number;
  /** The label as printed, single-spaced, "$" signs dropped. */
  label: string;
  /** Leading spaces before the label. */
  indent: number;
  /** The figures as printed, left to right, with where each ends on the line. */
  figures: Token[];
  /** Where the year header puts each column's right edge on this page. */
  columnEnds: number[];
}

/**
 * Every line of a schedule's pages below the year header (a line printing exactly `columns` years
 * and no other figure), up to the page's closing caption ("Schedule F to Resolution No. ...").
 * Blank lines, the footnote and lone page numbers are dropped.
 */
export function scheduleLines(
  ctx: PlaceContext,
  f: Forms,
  pages: [number, number],
  columns: number,
): FormLine[] {
  const out: FormLine[] = [];
  let previous: number[] | null = null;
  for (let page = pages[0]; page <= pages[1]; page++) {
    const lines = ctx.pageText(f.id, page).split("\n");
    const headerAt = lines.findIndex((l) => {
      const t = tokensOf(l);
      const years = t.filter((x) => YEAR.test(x.text));
      return years.length === columns && t.every((x) => YEAR.test(x.text) || !/\d/.test(x.text));
    });
    // A schedule's last page may continue its rows without repeating the header (FY 2024's
    // recommended Schedule G): it is read from the top, with the previous page's columns.
    if (headerAt < 0 && previous === null)
      throw new Error(`${f.id} p${page}: no header of ${columns} years`);
    const columnEnds: number[] =
      headerAt < 0
        ? (previous ?? [])
        : tokensOf(lines[headerAt] ?? "")
            .filter((x) => YEAR.test(x.text))
            .map((x) => x.end);
    previous = columnEnds;
    for (let i = headerAt + 1; i < lines.length; i++) {
      const text = lines[i] ?? "";
      if (/^\s*Schedule [A-H]\b/.test(text)) break; // the closing caption
      // The footnote ("* Includes actual ... for the" / "remainder of the fiscal year."), which some
      // pages print just below the header and pdftotext sometimes splits from its asterisk.
      if (/^\s*\*/.test(text) || FOOTNOTE.test(text)) continue;
      const t = tokensOf(text);
      if (t.length === 0) continue;
      if (t.length === 1 && /^\d{1,3}$/.test(t[0]?.text ?? "")) continue; // page number
      let first = t.length;
      while (first > 0 && FIGURE.test(t[first - 1]?.text ?? "")) first--;
      out.push({
        page,
        line: i + 1,
        label: t
          .slice(0, first)
          .map((x) => x.text)
          .join(" "),
        indent: text.length - text.trimStart().length,
        figures: t.slice(first),
        columnEnds,
      });
    }
  }
  return out;
}

/**
 * The line's figure in column `index` (0-based), null where the cell is blank or a dash. A line
 * printing every column is read in order; a line with blank cells is placed by where each figure
 * ends, against the year header's columns.
 */
export function cellOf(l: FormLine, index: number, where: string): number | null {
  const n = l.columnEnds.length;
  if (l.figures.length > n)
    throw new Error(
      `${where} p${l.page} line ${l.line} ("${l.label}"): ${l.figures.length} figures, ${n} columns`,
    );
  let placed: (Token | null)[];
  if (l.figures.length === n) placed = l.figures;
  else {
    placed = Array.from({ length: n }, () => null);
    let last = -1;
    for (const fig of l.figures) {
      let best = -1;
      for (let c = 0; c < n; c++)
        if (
          best < 0 ||
          Math.abs(fig.end - (l.columnEnds[c] ?? 0)) < Math.abs(fig.end - (l.columnEnds[best] ?? 0))
        )
          best = c;
      if (best <= last || Math.abs(fig.end - (l.columnEnds[best] ?? 0)) > 30)
        throw new Error(
          `${where} p${l.page} line ${l.line} ("${l.label}"): cannot place figure ${fig.text}`,
        );
      placed[best] = fig;
      last = best;
    }
  }
  const cell = placed[index];
  return cell ? figureValue(cell.text) : null;
}

export interface FormTableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  precision: number;
  title: string;
  /** The column header as recorded (see columnLabel in the place file). */
  column: string;
  aliases?: Readonly<Record<string, string>>;
}

function cite(f: Forms, l: FormLine, table: string, row: string, column: string): BudgetCite {
  return {
    doc: f.id,
    page: l.page,
    pageLabel: `${scheduleOf(f, l.page)}, page ${l.page} of the PDF`,
    table,
    row,
    column,
  };
}

function scheduleOf(f: Forms, page: number): string {
  const p = f.pages;
  if (p.A === page) return "Schedule A";
  for (const s of ["C", "E", "F", "G"] as const)
    if (page >= p[s][0] && page <= p[s][1]) return `Schedule ${s}`;
  return "Schedule";
}

function tableFrom(
  f: Forms,
  meta: FormTableMeta,
  lines: { l: FormLine; original: string; name?: string; amount: number }[],
  total: { l: FormLine; amount: number },
): BudgetTable {
  const out: BudgetLine[] = [];
  for (const x of lines) {
    if (x.amount === 0) continue;
    const { name, key } = normalizeLabel(x.name ?? x.original, meta.aliases);
    out.push({
      key,
      name,
      original: x.original,
      amount: x.amount,
      receipt: cite(f, x.l, meta.title, x.original, meta.column),
    });
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: total.amount,
      receipt: cite(f, total.l, meta.title, total.l.label, meta.column),
    },
    lines: out,
  };
}

const FUND_TYPE_TOTAL =
  /^(Total General Fund|Total (Special Revenue|Debt Service|Capital Projects|Permanent|Enterprise|Internal Service|Fiduciary) Funds?)$/;

/** Fund-type names for the fund-type total rows ("Total Enterprise Funds" is "Enterprise Funds"). */
export const FUND_TYPE_NAMES: Readonly<Record<string, string>> = {
  "Total General Fund": "General Fund",
  "Total Special Revenue Funds": "Special Revenue Funds",
  "Total Debt Service Funds": "Debt Service Funds",
  "Total Capital Projects Funds": "Capital Projects Funds",
  "Total Permanent Funds": "Permanent Funds",
  "Total Enterprise Funds": "Enterprise Funds",
  "Total Internal Service Funds": "Internal Service Funds",
  "Total Internal Service Fund": "Internal Service Funds",
  "Total Fiduciary Funds": "Fiduciary Funds",
  "GENERAL FUND": "General Fund",
  "General Fund": "General Fund",
};

function one<T>(found: T[], what: string): T {
  if (found.length !== 1 || found[0] === undefined)
    throw new Error(`${what}: found ${found.length}, expected 1`);
  return found[0];
}

/** A total row's figure: it must print one (a dash is not a total). */
function valueAt(l: FormLine, index: number, where: string): number {
  const v = cellOf(l, index, where);
  if (v === null)
    throw new Error(
      `${where} p${l.page} line ${l.line} ("${l.label}"): no figure in the budget year`,
    );
  return v;
}

/** A line's figure; a dash or a blank cell is nothing in that year (left out of the table). */
const amountAt = (l: FormLine, index: number, where: string): number =>
  cellOf(l, index, where) ?? 0;

/**
 * The fund-type totals of Schedule E (spending, four columns) or C (revenue, three columns): each
 * printed "Total ... Funds" row's budget-year figure, with "TOTAL ALL FUNDS" as the table's total.
 * A dash in the budget year is nothing that year.
 */
export function fundTypeTable(
  ctx: PlaceContext,
  f: Forms,
  schedule: "C" | "E",
  meta: FormTableMeta,
): BudgetTable {
  const columns = schedule === "C" ? 3 : 4;
  const where = `${f.id} Schedule ${schedule}`;
  const lines = scheduleLines(ctx, f, f.pages[schedule], columns);
  const rows = lines.filter((l) => FUND_TYPE_TOTAL.test(l.label));
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.label)) throw new Error(`${where}: "${r.label}" printed twice`);
    seen.add(r.label);
  }
  const total = one(
    lines.filter((l) => l.label === "TOTAL ALL FUNDS"),
    `${where} TOTAL ALL FUNDS`,
  );
  return tableFrom(
    f,
    { ...meta, aliases: FUND_TYPE_NAMES },
    rows.map((l) => ({ l, original: l.label, amount: amountAt(l, columns - 1, where) })),
    { l: total, amount: valueAt(total, columns - 1, where) },
  );
}

/**
 * Schedule E's General Fund block: the departments between the "GENERAL FUND" heading and "Total
 * General Fund", in the budget year's column (the fourth).
 */
export function generalFundDepartments(
  ctx: PlaceContext,
  f: Forms,
  meta: FormTableMeta,
): BudgetTable {
  const where = `${f.id} Schedule E`;
  const lines = scheduleLines(ctx, f, f.pages.E, 4);
  const start = lines.findIndex((l) => l.label === "GENERAL FUND" && l.figures.length === 0);
  if (start < 0) throw new Error(`${where}: no GENERAL FUND heading`);
  const rows: { l: FormLine; original: string; amount: number }[] = [];
  let pending = "";
  for (const l of lines.slice(start + 1)) {
    if (l.figures.length === 0) {
      pending = pending ? `${pending} ${l.label}` : l.label;
      continue;
    }
    const original = [pending, l.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (original === "Total General Fund")
      return tableFrom(f, meta, rows, { l, amount: valueAt(l, 3, where) });
    rows.push({ l, original, amount: amountAt(l, 3, where) });
  }
  throw new Error(`${where}: no Total General Fund row`);
}

/**
 * Schedule F: each department's "Department Total" in the budget year's column (the fourth), named
 * by the department heading printed above its funds, and "TOTAL ALL DEPARTMENTS".
 */
export function departmentTotals(ctx: PlaceContext, f: Forms, meta: FormTableMeta): BudgetTable {
  const where = `${f.id} Schedule F`;
  const lines = scheduleLines(ctx, f, f.pages.F, 4);
  const rows: { l: FormLine; original: string; amount: number }[] = [];
  let department: string | null = null;
  let expecting = true;
  for (const l of lines) {
    if (l.label === "DEPARTMENT/FUND" && l.figures.length === 0) continue;
    if (l.figures.length === 0) {
      if (expecting) {
        department = l.label;
        expecting = false;
      }
      continue;
    }
    if (l.label === "TOTAL ALL DEPARTMENTS")
      return tableFrom(f, meta, rows, { l, amount: valueAt(l, 3, where) });
    if (l.label === "Department Total") {
      if (department === null)
        throw new Error(`${where} p${l.page}: a Department Total with no department`);
      rows.push({ l, original: department, amount: amountAt(l, 3, where) });
      department = null;
      expecting = true;
    } else if (expecting) {
      throw new Error(
        `${where} p${l.page} line ${l.line}: fund row "${l.label}" before any department heading`,
      );
    }
  }
  throw new Error(`${where}: no TOTAL ALL DEPARTMENTS row`);
}

/**
 * Schedule C's General Fund block: each source between the "GENERAL FUND" heading and "Total
 * General Fund", in the budget year's column (the third). Sources print under category headings
 * ("Local taxes", "Charges for Services" ...), and the same name can appear under two of them
 * ("City Attorney" under charges for services and under fines), so each line's name carries its
 * category: "City Attorney (Fines and forfeits)". The printed label is kept as `original`.
 */
export function generalFundSources(ctx: PlaceContext, f: Forms, meta: FormTableMeta): BudgetTable {
  const where = `${f.id} Schedule C`;
  const lines = scheduleLines(ctx, f, f.pages.C, 3);
  const start = lines.findIndex((l) => l.label === "GENERAL FUND" && l.figures.length === 0);
  if (start < 0) throw new Error(`${where}: no GENERAL FUND heading`);
  const rows: { l: FormLine; original: string; name: string; amount: number }[] = [];
  let category = "";
  let pending = "";
  for (const l of lines.slice(start + 1)) {
    if (l.figures.length === 0) {
      // Category headings sit at the margin (two spaces in); sources are indented further.
      if (l.indent <= 4) {
        category = l.label;
        pending = "";
      } else pending = pending ? `${pending} ${l.label}` : l.label;
      continue;
    }
    const original = [pending, l.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (original === "Total General Fund")
      return tableFrom(f, meta, rows, { l, amount: valueAt(l, 2, where) });
    if (category === "")
      throw new Error(`${where} p${l.page} line ${l.line}: a source before any category`);
    rows.push({ l, original, name: `${original} (${category})`, amount: amountAt(l, 2, where) });
  }
  throw new Error(`${where}: no Total General Fund row`);
}

/**
 * Schedule G's FTE (the first of its six columns): the General Fund row, the fund-type totals and
 * "TOTAL ALL FUNDS".
 */
export function positionsByFundType(ctx: PlaceContext, f: Forms, meta: FormTableMeta): BudgetTable {
  const where = `${f.id} Schedule G`;
  const lines = scheduleLines(ctx, f, f.pages.G, 6);
  const rows = lines.filter((l) => l.label === "GENERAL FUND" || FUND_TYPE_TOTAL.test(l.label));
  const total = one(
    lines.filter((l) => l.label === "TOTAL ALL FUNDS"),
    `${where} TOTAL ALL FUNDS`,
  );
  return tableFrom(
    f,
    { ...meta, aliases: FUND_TYPE_NAMES },
    rows.map((l) => ({ l, original: l.label, amount: amountAt(l, 0, where) })),
    { l: total, amount: valueAt(total, 0, where) },
  );
}

/**
 * Schedule A, line 13 of the budget year ("<year> Budgeted Expenditures/Expenses E 13"): the
 * first figure is the General Fund's, the last "Total All Funds".
 */
export function scheduleATotals(
  ctx: PlaceContext,
  f: Forms,
  column: (fundColumn: string) => string,
): { general: BudgetValue; all: BudgetValue } | null {
  const page = f.pages.A;
  if (page === null) return null;
  const where = `${f.id} Schedule A p${page}`;
  const text = ctx.pageText(f.id, page);
  const pattern = new RegExp(
    `^\\s*${f.fiscalYear}\\s+Budgeted Expenditures/Expenses\\s+E\\s+13\\s`,
  );
  const lines = text.split("\n").flatMap((t, i) => (pattern.test(t) ? [{ t, i }] : []));
  const found = one(lines, `${where} line 13`);
  const figures = tokensOf(found.t)
    .map((x) => x.text)
    .filter((x) => FIGURE.test(x));
  // Line number 13 is printed before the figures; the funds follow.
  const funds = figures.slice(figures.indexOf("13") + 1);
  if (funds.length < 2) throw new Error(`${where}: line 13 prints ${funds.length} figures`);
  const value = (fig: string | undefined, fundColumn: string): BudgetValue => {
    const amount = fig === undefined ? null : figureValue(fig);
    if (amount === null) throw new Error(`${where}: no ${fundColumn} figure`);
    return {
      amount,
      receipt: {
        doc: f.id,
        page,
        pageLabel: `Schedule A, page ${page} of the PDF`,
        table: "Summary Schedule of Estimated Revenues and Expenditures/Expenses",
        row: "Budgeted Expenditures/Expenses",
        column: column(fundColumn),
      },
    };
  };
  return { general: value(funds[0], "General Fund"), all: value(funds.at(-1), "Total All Funds") };
}
