// Turn the rows a place file points at into tables, totals and events with receipts. Every figure
// keeps the document, page, table title, row label and column header it was read from.
import type {
  BudgetCite,
  BudgetDimension,
  BudgetEvent,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetTable,
  BudgetTotal,
  BudgetValue,
} from "../../../schema/budgets.ts";
import {
  cellValue,
  figureValue,
  parseLayoutTable,
  totalRowOf,
  type LayoutRow,
  type LayoutTableSpec,
} from "./layout.ts";
import { normalizeLabel } from "./normalize.ts";
import type { PlaceContext } from "./place.ts";

export interface TableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  /** The printed unit: 1 for whole dollars, 1000 for a table in thousands, 0.01 for FTE. */
  precision: number;
  doc: string;
  page: number | null;
  pageLabel: string;
  /** Spreadsheet documents (xlsx, xls) only: the sheet and cell range, with `page: null`. */
  sheet?: string;
  range?: string;
  title: string;
  aliases?: Readonly<Record<string, string>>;
}

/** Round a figure to the table's printed precision (whole dollars stay integers). */
export function toPrecision(value: number, precision: number): number {
  if (precision >= 1) return Math.round(value / precision) * precision;
  const digits = Math.round(-Math.log10(precision));
  return Number(value.toFixed(digits));
}

function cite(meta: TableMeta, row: string | null, column: string | null): BudgetCite {
  return {
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    ...(meta.sheet !== undefined ? { sheet: meta.sheet } : {}),
    ...(meta.range !== undefined ? { range: meta.range } : {}),
    table: meta.title,
    row,
    column,
  };
}

export function lineOf(
  meta: TableMeta,
  original: string,
  amount: number,
  column: string,
): BudgetLine {
  const { name, key } = normalizeLabel(original, meta.aliases);
  return { key, name, original, amount, receipt: cite(meta, original, column) };
}

/**
 * A table read from a PDF page: rows from `layout`, figures from column `column` (0-based), the
 * total from the layout's end row. A table that runs over several pages lists the later pages in
 * `continuedOn` (each with the same column header); every line cites the page it is printed on.
 * A row printing a dash or zero in the column is left out: the department has no budget in that
 * year, and leaving it out changes no sum.
 */
export function layoutTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    layout: LayoutTableSpec;
    column: number;
    columnLabel: string;
    continuedOn?: { page: number; pageLabel: string }[];
    /** Figures printed in thousands (1000) or millions (1000000), as the table header says. */
    scale?: number;
  },
): BudgetTable {
  const scale = meta.scale ?? 1;
  if (scale > 1 && meta.precision !== scale)
    throw new Error(`${meta.id}: a table printed in units of ${scale} has precision ${scale}`);
  const dollars = (value: number) => (scale > 1 ? Math.round(value * scale) : value);
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const pages = [{ page: meta.page, pageLabel: meta.pageLabel }, ...(meta.continuedOn ?? [])];
  const lines: BudgetLine[] = [];
  let totalRow: LayoutRow | null = null;
  let totalMeta: TableMeta = meta;
  for (const [i, p] of pages.entries()) {
    const last = i === pages.length - 1;
    const rows = parseLayoutTable(ctx.pageText(meta.doc, p.page), {
      ...meta.layout,
      continues: !last,
    });
    const pageMeta = { ...meta, page: p.page, pageLabel: p.pageLabel };
    for (const row of last ? rows.slice(0, -1) : rows) {
      const value = cellValue(row, meta.column);
      if (value === null || value === 0) continue;
      lines.push(lineOf(pageMeta, row.label, dollars(value), meta.columnLabel));
    }
    if (last) {
      totalRow = totalRowOf(rows);
      totalMeta = pageMeta;
    }
  }
  if (!totalRow) throw new Error(`${meta.id}: no total row`);
  const row: LayoutRow = totalRow;
  const total = cellValue(row, meta.column);
  if (total === null) throw new Error(`${meta.id}: the total row prints a dash`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: dollars(total), receipt: cite(totalMeta, row.label, meta.columnLabel) },
    lines,
  };
}

/** A ClearGov dynamic table as its API returns it: columns, items and totals. */
export interface ClearGovTable {
  data: {
    value: {
      columns: { title: string }[];
      items: { item: string; type: string; values: (number | null)[] }[];
      totals?: number[];
    };
  };
}

export function readClearGov(json: unknown, label: string): ClearGovTable["data"]["value"] {
  const value = (json as ClearGovTable | undefined)?.data?.value;
  if (!value || !Array.isArray(value.columns) || !Array.isArray(value.items))
    throw new Error(`${label} is not a ClearGov dynamic table`);
  return value;
}

/**
 * A table from a ClearGov budget book's API: the column whose header is `column`. ClearGov stores
 * figures to the cent or finer and the book prints whole dollars, so figures are rounded the way
 * the book shows them.
 */
export function clearGovTable(
  ctx: PlaceContext,
  meta: TableMeta & { column: string; totalLabel: string },
): BudgetTable {
  const value = readClearGov(ctx.json(meta.doc), meta.doc);
  const index = value.columns.findIndex((c) => c.title === meta.column);
  if (index < 0) throw new Error(`${meta.id}: no column "${meta.column}" in ${meta.doc}`);
  const totalValue = value.totals?.[index];
  if (totalValue === undefined)
    throw new Error(`${meta.id}: ${meta.doc} has no total for the column`);
  const lines: BudgetLine[] = [];
  for (const item of value.items) {
    if (item.type !== "statistics") throw new Error(`${meta.id}: unexpected row type ${item.type}`);
    const raw = item.values[index];
    if (raw === null || raw === undefined) continue;
    const amount = toPrecision(raw, meta.precision);
    if (amount === 0) continue;
    lines.push(lineOf(meta, item.item, amount, meta.column));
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
      amount: toPrecision(totalValue, meta.precision),
      receipt: cite(meta, meta.totalLabel, meta.column),
    },
    lines,
  };
}

/** A snapshot total taken from a table's own total. */
export function totalOf(table: BudgetTable, basis: string): BudgetTotal {
  return {
    measure: table.measure,
    scope: table.scope,
    basisKey: table.basisKey,
    basis,
    value: table.total,
  };
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** The last figure on the one line of a page that matches `row`. */
export function printedFigure(
  ctx: PlaceContext,
  at: BudgetCite & { page: number; match: RegExp },
): BudgetValue {
  const lines = ctx
    .pageText(at.doc, at.page)
    .split("\n")
    .filter((l) => at.match.test(l));
  const line = lines[0];
  if (lines.length !== 1 || line === undefined)
    throw new Error(`${at.doc} p${at.page}: ${lines.length} lines match ${at.match}, expected 1`);
  const amount = figureValue(line.trim().split(/\s+/).at(-1) ?? "");
  if (amount === null) throw new Error(`${at.doc} p${at.page}: ${at.match} prints a dash`);
  const receipt: BudgetCite = {
    doc: at.doc,
    page: at.page,
    pageLabel: at.pageLabel,
    table: at.table,
    row: at.row,
    column: at.column,
  };
  return { amount, receipt };
}

/** An event whose quote is checked against the page or HTML text it cites. */
export function quotedEvent(
  ctx: PlaceContext,
  event: Omit<BudgetEvent, "receipt"> & { receipt: BudgetCite & { quote: string } },
): BudgetEvent {
  const { doc, page, quote } = event.receipt;
  const text = page === null ? ctx.htmlText(doc) : collapse(ctx.pageText(doc, page));
  if (!text.includes(collapse(quote)))
    throw new Error(`${event.label}: quote not found in ${doc}${page ? ` p${page}` : ""}`);
  return event;
}
