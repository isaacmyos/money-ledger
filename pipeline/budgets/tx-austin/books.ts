// Readers for the City of Austin budget books (the City Manager's Proposed Budget and the Approved
// Budget, both published by Austin Budget and Organizational Excellence). The shared layout reader
// (lib/layout.ts) reads most of their summary tables as they stand; this file adds what it cannot:
//
// - the printed folio of a page, confirmed against the PDF page index, for the receipts' page label;
// - "Major Funding Sources and Expenditure Categories for All Budgeted Funds by Fund Type", which
//   prints one column per fund type (General, Reserves, Enterprise, Internal Service, Special
//   Revenue, Debt Retirement, Total). Its "Total Requirements" and "Net Total Requirements" rows
//   are the only all-funds spending by fund type the books print, so a table is read across one row:
//   each fund type's cell is a line and the row's Total cell is the table's total;
// - the stage of a book, read from its edition ("Proposed Budget" or "Approved Budget"), never from
//   a column heading.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { cellValue, parseLayoutTable, type LayoutTableSpec } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** The fund-type columns of the "by fund type" summary, left to right, as printed. */
export const FUND_TYPE_COLUMNS = [
  "General",
  "Reserves",
  "Enterprise",
  "Internal Service",
  "Special Revenue",
  "Debt Retirement",
  "Total",
] as const;

/**
 * The stage a book's edition names. Austin publishes the City Manager's "Proposed Budget" in July
 * and the "Approved Budget" (the budget the City Council adopted by ordinance) after adoption.
 */
export function editionStage(edition: string): "proposed" | "adopted" {
  if (/^Proposed Budget$/.test(edition)) return "proposed";
  if (/^Approved Budget$/.test(edition)) return "adopted";
  throw new Error(`"${edition}" is not an edition of the City of Austin budget`);
}

/**
 * "printed page N", after confirming that the page's last line (the folio) is N. Austin's books
 * print the folio at the foot of every page, and it equals the PDF page index.
 */
export function folioLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const folio = lines.at(-1)?.split(/\s+/).at(-1);
  if (folio !== String(page))
    throw new Error(`${doc} p${page}: the page's folio is ${folio ?? "missing"}, not ${page}`);
  return `printed page ${page}`;
}

/** A row of a layout table, read with the shared reader, by its label. */
export function layoutRow(
  pageText: string,
  layout: LayoutTableSpec,
  label: RegExp,
  where: string,
): { label: string; figures: string[] } {
  const rows = parseLayoutTable(pageText, layout).filter((r) => label.test(r.label));
  if (rows.length !== 1) throw new Error(`${where}: ${rows.length} rows match ${label}`);
  return itemAt(rows, 0);
}

/**
 * A table read across one printed row of the "by fund type" summary: a line for each fund type's
 * cell (left out where the cell is zero or a dash), and the row's Total cell as the table's total.
 * The figures are printed in thousands.
 */
export function fundTypeRowTable(
  ctx: PlaceContext,
  meta: TableMeta & { layout: LayoutTableSpec; row: RegExp; scale: number },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  if (meta.precision !== meta.scale)
    throw new Error(`${meta.id}: a table printed in units of ${meta.scale} has that precision`);
  const where = `${meta.doc} p${meta.page}`;
  const row = layoutRow(ctx.pageText(meta.doc, meta.page), meta.layout, meta.row, where);
  if (row.figures.length !== FUND_TYPE_COLUMNS.length)
    throw new Error(`${where}: "${row.label}" has ${row.figures.length} figures`);
  const cite = (column: string) => ({
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row: row.label,
    column,
  });
  const dollars = (index: number): number | null => {
    const value = cellValue({ ...row, line: 0 }, index);
    return value === null ? null : Math.round(value * meta.scale);
  };
  const lines: BudgetLine[] = [];
  FUND_TYPE_COLUMNS.slice(0, -1).forEach((column, index) => {
    const amount = dollars(index);
    if (amount === null || amount === 0) return;
    const { name, key } = normalizeLabel(column, meta.aliases);
    lines.push({ key, name, original: column, amount, receipt: cite(column) });
  });
  const total = dollars(FUND_TYPE_COLUMNS.length - 1);
  if (total === null) throw new Error(`${where}: "${row.label}" prints no total`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: total, receipt: cite("Total") },
    lines,
  };
}
