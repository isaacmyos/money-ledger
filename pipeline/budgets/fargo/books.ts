// Readers for the City of Fargo's budget books (see ./documents.ts).
//
// The approved books of 2019 to 2022 print the same summary pages:
// - "Summary of All Budgeted Funds" (PDF page 13): revenues and transfers in by source, then
//   financial uses by function, in seven columns: six fund groups (General Fund, Debt Service,
//   Special Revenue, Water Utility, Non Major Utilities, Pension Funds; 2022 swaps Special Revenue
//   and Debt Service) and Consolidated Totals. Dashes are printed as U+2010 hyphens.
// - "General Fund Revenue Analysis by Source" (four figures: last year's budget, this year's,
//   change and percent change).
// - "General Fund Expenditures by Object" (by Category in 2019): five or six figures, with the
//   subtotals "Major Cost Categories" and "Minor Cost Categories".
// The 2027 Budget Workshop binder prints the preliminary General Fund on one page ("Preliminary
// City of Fargo General Fund 101"): revenue to TOTALS, and expense by object with subtotals and an
// unlabeled total row.
//
// A line holds a label and, at its end, the row's figures. A line with no figure is a heading or the
// first part of a wrapped label. A row with figures but not the table's number of them stops the
// place, unless its label is one the table skips (subtotals, a capital line printing two dashes).
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "$1,234", "(1,234)", "4.8%", or a dash (ASCII, en, em or U+2010 hyphen). */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—‐])$/;
const DASH = /^[-–—‐]$/;

export interface Row {
  label: string;
  /** Figures as printed, left to right; a dash is "-". */
  figures: string[];
  /** 1-based line within the page text. */
  line: number;
}

export function splitRow(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop(); // a lone "$" before its number
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(DASH.test(word) ? "-" : word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** A figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function figureValue(figure: string): number | null {
  if (DASH.test(figure)) return null;
  const text = figure.replace(/%$/, "");
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

export function cell(row: Row, index: number): number | null {
  const f = row.figures[index];
  if (f === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(f);
}

export interface ReadSpec {
  /** The line just above the first row. */
  start: RegExp;
  /** The total row's label; it closes the table. */
  end: RegExp;
  columns: number;
  /** Labels (or lines with no figure) passed over: subtotals and headings. */
  skip?: RegExp;
  /** The label given to a total row printed without one. */
  unlabeledTotal?: string;
}

/** The rows of a table from the line after `start` to the total row (returned apart). */
export function readRows(pageText: string, spec: ReadSpec): { rows: Row[]; total: Row } {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: Row[] = [];
  let pending = "";
  for (const [i, raw] of lines.entries()) {
    const text = raw.trim();
    if (i <= startAt || text === "") continue;
    const parts = splitRow(text);
    if (parts.figures.length === 0) {
      if (spec.skip?.test(text)) continue;
      pending = pending ? `${pending} ${text}` : text;
      continue;
    }
    let label = [pending, parts.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (label === "" && spec.unlabeledTotal) label = spec.unlabeledTotal;
    if (label === "") throw new Error(`line ${i + 1} ("${text}") has figures but no label`);
    if (spec.skip?.test(label)) continue;
    if (parts.figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text}") has ${parts.figures.length} figures, expected ${spec.columns}`,
      );
    const row = { label, figures: parts.figures, line: i + 1 };
    if (spec.end.test(label)) return { rows, total: row };
    rows.push(row);
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** "printed page 9": the folio, the page's last line when it is a number. */
export function pageLabelOf(pageText: string, page: number): string {
  const last = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  return last !== undefined && /^\d{1,3}$/.test(last)
    ? `printed page ${last}`
    : `PDF page ${page} (no printed folio)`;
}

export interface TableSpec {
  id: string;
  title: string;
  measure: TableMeta["measure"];
  scope: TableMeta["scope"];
  dimension: TableMeta["dimension"];
  basisKey: string;
  page: number;
  read: ReadSpec;
  /** 0-based figure column, and the label recorded for it. */
  column: number;
  columnLabel: string;
  aliases?: Readonly<Record<string, string>>;
}

function metaOf(ctx: PlaceContext, doc: string, spec: TableSpec): TableMeta {
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: 1,
    doc,
    page: spec.page,
    pageLabel: pageLabelOf(ctx.pageText(doc, spec.page), spec.page),
    title: spec.title,
    ...(spec.aliases ? { aliases: spec.aliases } : {}),
  };
}

/** A table: one line per row with a figure in the column (dashes and zeros left out). */
export function bookTable(ctx: PlaceContext, doc: string, spec: TableSpec): BudgetTable {
  const { rows, total } = readRows(ctx.pageText(doc, spec.page), spec.read);
  const meta = metaOf(ctx, doc, spec);
  const lines: BudgetLine[] = [];
  for (const r of rows) {
    const v = cell(r, spec.column);
    if (v === null || v === 0) continue;
    lines.push(lineOf(meta, r.label, v, spec.columnLabel));
  }
  const amount = cell(total, spec.column);
  if (amount === null) throw new Error(`${doc} ${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: 1,
    title: spec.title,
    total: { amount, receipt: lineOf(meta, total.label, amount, spec.columnLabel).receipt },
    lines,
  };
}

/** The total row's figure in one column, for cross-checks between books. */
export function totalIn(
  ctx: PlaceContext,
  doc: string,
  page: number,
  read: ReadSpec,
  column: number,
): number {
  const v = cell(readRows(ctx.pageText(doc, page), read).total, column);
  if (v === null) throw new Error(`${doc} p${page}: the total row prints a dash`);
  return v;
}

/** A fund group's column header in the Summary of All Budgeted Funds, printed on two lines. */
export interface FundHeader {
  top: string;
  bottom: string;
}

/** Require the summary's header to print these fund columns, in this order, then Consolidated Totals. */
export function checkFundHeader(pageText: string, funds: FundHeader[]): void {
  const lines = pageText.split("\n");
  const at = lines.findIndex((l) => /^FY \d{4}\s+General\b/.test(l.trim()));
  if (at < 0) throw new Error("Summary of All Budgeted Funds: no fund header line");
  const words = (l: string | undefined) => (l ?? "").trim().split(/\s+/).join(" ");
  const top = words(lines[at]).replace(/^FY \d{4} /, "");
  const bottom = words(lines[at + 1]);
  const wantTop = [...funds.map((f) => f.top), "Consolidated"].join(" ");
  const wantBottom = [...funds.map((f) => f.bottom), "Totals"].join(" ");
  if (top !== wantTop || bottom !== wantBottom)
    throw new Error(
      `Summary of All Budgeted Funds: header "${top}" / "${bottom}", expected "${wantTop}" / "${wantBottom}"`,
    );
}

/**
 * Spending by fund group: the Summary of All Budgeted Funds' "Total Financial Uses" row, one line
 * per fund column, the Consolidated Totals column as the table's total.
 */
export function fundTable(
  ctx: PlaceContext,
  doc: string,
  spec: Omit<TableSpec, "column" | "columnLabel" | "dimension"> & {
    funds: FundHeader[];
    /** The column label for a fund ("<edition>, Summary of All Budgeted Funds: <fund>"). */
    columnOf: (fund: string) => string;
  },
): BudgetTable {
  const text = ctx.pageText(doc, spec.page);
  checkFundHeader(text, spec.funds);
  const { total } = readRows(text, spec.read);
  if (total.figures.length !== spec.funds.length + 1)
    throw new Error(`${doc} ${spec.id}: the total row has ${total.figures.length} figures`);
  const meta = metaOf(ctx, doc, { ...spec, dimension: "fund", column: 0, columnLabel: "" });
  const lines: BudgetLine[] = [];
  for (const [i, f] of spec.funds.entries()) {
    const v = cell(total, i);
    if (v === null || v === 0) continue;
    const fund = `${f.top} ${f.bottom}`;
    const line = lineOf(meta, fund, v, spec.columnOf(fund));
    lines.push({ ...line, receipt: { ...line.receipt, row: total.label } });
  }
  const amount = cell(total, spec.funds.length);
  if (amount === null) throw new Error(`${doc} ${spec.id}: Consolidated Totals prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: "fund",
    basisKey: spec.basisKey,
    precision: 1,
    title: spec.title,
    total: {
      amount,
      receipt: lineOf(meta, total.label, amount, spec.columnOf("Consolidated Totals")).receipt,
    },
    lines,
  };
}

/** The first figure (the "Original Budget" column) of the one line of a page whose label matches. */
export function firstFigure(pageText: string, label: RegExp): number {
  const found = pageText
    .split("\n")
    .map((l) => splitRow(l))
    .filter((r) => label.test(r.label) && r.figures.length > 0);
  const row = found[0];
  if (found.length !== 1 || row === undefined)
    throw new Error(`${found.length} lines match ${label}, expected 1`);
  const v = figureValue(row.figures[0] ?? "-");
  if (v === null) throw new Error(`${label} prints a dash`);
  return v;
}
