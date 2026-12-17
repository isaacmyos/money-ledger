// Readers for Baltimore City's budget books (Department of Finance, Bureau of the Budget and
// Management Research): the Preliminary Budget, the Executive Summary (Board of Estimates
// Recommendations) and the Summary of the Adopted Budget. All three editions share one layout, read
// here from pdftotext -layout text.
//
// What these books need beyond the shared layout reader (lib/layout.ts), handled openly:
//
// - Percent cells print a space before the sign ("7.4 %", "10.0 %"). The space is closed up
//   ("7.4%") before a row is split, so the cell reads as one figure. No column read here is a
//   percent column.
// - The revenue-by-source tables of the adopted books print stray "0" cells next to the actual
//   and prior-year totals ("Total  4,256,643,152 0  4,209,665,746 ..."). With `extraOnTotal`, a
//   total row may print more figures than the table's columns; its columns are then counted from
//   the right, so the budget-year cell is the one under its header. Other rows must print exactly
//   the table's columns.
// - Tables by agency ("Operating Budget Recommendation by Agency, Service, and Fund" and the
//   permanent full-time positions "By Agency") print each agency's name as a heading at the left
//   margin, then its service and fund rows, then an "Agency Total" row. An agency with a single row
//   prints no Agency Total; its one row is its total. `agencyTable` reads each agency's total, and
//   refuses an agency whose rows do not add up to its printed Agency Total, or that has several rows
//   and no Agency Total.
//
// Nothing here changes a figure: each table's lines must still add up to its printed total, and
// every figure is confirmed by the pdfplumber second reading on its page.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetTotal } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure, as lib/layout.ts reads one: "$1,234", "(1,234)", "-1%", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

/** Close up "7.4 %" to "7.4%" (see the header). */
export function preparePage(text: string): string {
  return text.replace(/(\d|\)) {1,3}%/g, "$1%");
}

export interface Row {
  label: string;
  figures: string[];
  /** Spaces before the first character. */
  indent: number;
  /** 1-based line within the page. */
  line: number;
}

/** A line's label and the figures at its right end. */
export function splitRow(text: string, line = 0): Row {
  const indent = text.length - text.trimStart().length;
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures, indent, line };
}

/** The printed page number at the foot of a page ("printed page 21"), or the PDF page. */
export function pageLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  if (/^(\d{1,3}|[ivxlc]{1,6})$/.test(last)) return `printed page ${last}`;
  return `PDF page ${page}`;
}

export interface BookTableSpec extends TableMeta {
  page: number;
  /** The column-header line just above the first row. */
  start: RegExp;
  /** The total row's label. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** The 0-based column read, and its header as printed. */
  column: number;
  columnLabel: string;
  /** Lines inside the table that are not rows (group headings). */
  skip?: RegExp;
  /** Figures printed in millions (1000000); the precision then states the printed unit. */
  scale?: number;
  /** The total row may print extra cells at its left (see the header). */
  extraOnTotal?: boolean;
}

function cite(
  meta: { doc: string; page: number | null; pageLabel: string; title: string },
  row: string | null,
  column: string | null,
): BudgetCite {
  return {
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row,
    column,
  };
}

/** The rows of a one-page table, the total row last. */
export function tableRows(text: string, spec: Omit<BookTableSpec, keyof TableMeta>): Row[] {
  const lines = preparePage(text).split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: Row[] = [];
  let pending = "";
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = lines[i] as string;
    if (text.trim() === "" || spec.skip?.test(text)) continue;
    const row = splitRow(text, i + 1);
    if (row.figures.length === 0) {
      pending = pending ? `${pending} ${row.label}` : row.label;
      continue;
    }
    const label = [pending, row.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    const isTotal = spec.end.test(label);
    let figures = row.figures;
    if (isTotal && spec.extraOnTotal && figures.length > spec.columns)
      figures = figures.slice(-spec.columns);
    if (figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${row.figures.length} figures, expected ${spec.columns}`,
      );
    rows.push({ ...row, label, figures });
    if (isTotal) return rows;
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

function amountOf(figure: string, scale: number): number | null {
  const v = figureValue(figure);
  if (v === null) return null;
  return scale > 1 ? Math.round(v * scale) : v;
}

/** A one-page table: lines from the rows, the total from the total row. */
export function bookTable(ctx: PlaceContext, spec: BookTableSpec): BudgetTable {
  const scale = spec.scale ?? 1;
  const rows = tableRows(ctx.pageText(spec.doc, spec.page), spec);
  const total = rows.at(-1) as Row;
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    const amount = amountOf(row.figures[spec.column] as string, scale);
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(spec, row.label, amount, spec.columnLabel));
  }
  const totalAmount = amountOf(total.figures[spec.column] as string, scale);
  if (totalAmount === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: { amount: totalAmount, receipt: cite(spec, total.label, spec.columnLabel) },
    lines,
  };
}

/** A snapshot total from one printed line of a table (the General Fund's row of a table by fund). */
export function lineTotal(
  table: BudgetTable,
  original: string,
  t: Omit<BudgetTotal, "value" | "measure"> & { measure?: BudgetTotal["measure"] },
): BudgetTotal {
  const line = table.lines.find((l) => l.original === original);
  if (!line) throw new Error(`${table.id}: no line "${original}"`);
  return {
    measure: t.measure ?? table.measure,
    scope: t.scope,
    basisKey: t.basisKey,
    basis: t.basis,
    value: { amount: line.amount, receipt: line.receipt },
  };
}

export interface AgencyTableSpec extends TableMeta {
  /** The pages the table runs over, first to last (`page` is the first). */
  lastPage: number;
  /** The column-header line on each page. */
  start: RegExp;
  columns: number;
  column: number;
  columnLabel: string;
  /** The label of the table's grand total row. */
  total: RegExp;
}

interface Agency {
  name: string;
  rows: { row: Row; page: number }[];
  total: { row: Row; page: number } | null;
  /** The name has been joined with its second line. */
  wrapped: boolean;
}

/** Lines between a page's header and its foot that are not part of the table. */
const NOT_A_ROW =
  /^\s*\(continued\)\s*$|Table in dollars|^\s*\d{1,3}\s*$|^\s*¹|Change is calculated|OPERATING BUDGET RECOMMENDATIONS|^\s*Budget Amount/;

/**
 * A table by agency (see the header): each agency's Agency Total, or its single row. The grand
 * total row closes the table. Each line cites the page and row its figure is printed on.
 */
export function agencyTable(ctx: PlaceContext, spec: AgencyTableSpec): BudgetTable {
  if (spec.page === null) throw new Error(`${spec.id}: an agency table needs a page`);
  const agencies: Agency[] = [];
  let current: Agency | null = null;
  let grand = false;
  let total: { row: Row; page: number } | null = null;
  for (let page = spec.page; page <= spec.lastPage && !total; page++) {
    const lines = preparePage(ctx.pageText(spec.doc, page)).split("\n");
    const startAt = lines.findIndex((l) => spec.start.test(l));
    if (startAt < 0) throw new Error(`${spec.id}: table header ${spec.start} not on page ${page}`);
    for (let i = startAt + 1; i < lines.length && !total; i++) {
      const text = lines[i] as string;
      if (text.trim() === "" || NOT_A_ROW.test(text)) continue;
      const row = splitRow(text, i + 1);
      if (row.figures.length === 0) {
        // Rows are indented; agency names start at the margin (one is printed one space in, the
        // Fiscal 2026 books' " Municipal and Zoning Appeals"). An indented line without figures is
        // a service or fund name wrapped onto a second line.
        if (row.indent > 1) continue;
        if (row.label === "Grand Total") {
          grand = true;
          continue;
        }
        // A long agency name wraps onto a second line at the margin ("M-R: Office of Neighborhood
        // Safety and" over "Engagement"), before any of its rows.
        if (current && current.rows.length === 0 && !current.total && !current.wrapped) {
          current.name = `${current.name} ${row.label}`;
          current.wrapped = true;
          continue;
        }
        current = { name: row.label, rows: [], total: null, wrapped: false };
        agencies.push(current);
        continue;
      }
      if (row.figures.length !== spec.columns)
        throw new Error(
          `${spec.id} p${page} line ${i + 1} ("${text.trim()}") has ${row.figures.length} figures, expected ${spec.columns}`,
        );
      if (spec.total.test(row.label) && (grand || row.indent <= 1)) {
        total = { row, page };
        break;
      }
      if (grand) continue; // "Less Internal Service", "Less PAYGO" after the grand total
      if (!current) throw new Error(`${spec.id} p${page}: a row before the first agency`);
      if (/^Agency Total$/.test(row.label)) current.total = { row, page };
      else if (!/^Service Total$/.test(row.label)) current.rows.push({ row, page });
    }
  }
  if (!total) throw new Error(`${spec.id}: grand total row ${spec.total} not found`);
  const value = (r: Row) => figureValue(r.figures[spec.column] as string) ?? 0;
  const lines: BudgetLine[] = [];
  const keys = new Set<string>();
  const mismatches: string[] = [];
  for (const a of agencies) {
    if (!a.total) continue;
    const sum = a.rows.reduce((acc, r) => acc + value(r.row), 0);
    if (Math.abs(sum - value(a.total.row)) > 1e-9)
      mismatches.push(
        `${a.name}'s rows add up to ${sum}, its Agency Total is ${value(a.total.row)}`,
      );
  }
  if (mismatches.length > 0) throw new Error(`${spec.id}: ${mismatches.join("; ")}`);
  for (const a of agencies) {
    let at: { row: Row; page: number };
    if (a.total) {
      at = a.total;
    } else {
      if (a.rows.length !== 1)
        throw new Error(`${spec.id}: ${a.name} has ${a.rows.length} rows and no Agency Total`);
      at = a.rows[0] as { row: Row; page: number };
    }
    const amount = value(at.row);
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(a.name, spec.aliases);
    if (keys.has(key)) throw new Error(`${spec.id}: ${a.name} printed twice`);
    keys.add(key);
    const pageMeta = { ...spec, page: at.page, pageLabel: pageLabel(ctx, spec.doc, at.page) };
    lines.push({
      key,
      name,
      original: a.name,
      amount,
      receipt: cite(pageMeta, `${a.name}: ${at.row.label}`, spec.columnLabel),
    });
  }
  const totalMeta = { ...spec, page: total.page, pageLabel: pageLabel(ctx, spec.doc, total.page) };
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: {
      amount: value(total.row),
      receipt: cite(totalMeta, total.row.label, spec.columnLabel),
    },
    lines,
  };
}
