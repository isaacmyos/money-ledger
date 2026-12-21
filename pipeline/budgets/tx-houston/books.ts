// Readers for the City of Houston budget books (the Finance Department's Proposed Budget and
// Adopted Budget, published on houstontx.gov one section per PDF). The summary sections print
// their tables in a way the shared layout reader cannot read as they stand:
//
// - the General Fund Summary and the Citywide Personnel Summary run over two and three pages, with
//   group headings ("Public Safety", "ENTERPRISE FUNDS") and group subtotals ("Public Safety",
//   "Total Public Safety") among the rows;
// - a row may carry a footnote marker between its label and its figures ("City Council (1)");
// - each page ends in a folio ("II - 2", "15").
//
// So this file reads the page text itself: a line ending in the table's number of figures is a
// row; a line with no figures is a heading (kept, never joined to a label: no label in these
// tables wraps); a folio is passed over. Every row keeps its PDF page, line and the headings above
// it, and a row with the wrong number of figures stops the place. Which rows are a table's lines,
// and which its subtotals, the place file says (`tableRows`); the sum check confirms it.
import type {
  BudgetCite,
  BudgetDimension,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { lineOf, toPrecision, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { must } from "../../../shared/must.ts";

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const isFigure = (word: string) => FIGURE.test(word);

/** A page's folio as these books print it: "II - 2", "XII - 40" or "15". */
const FOLIO = /^(?:[IVX]+ - )?\d{1,3}$/;

export type BookItem =
  | { kind: "heading"; text: string; page: number; line: number }
  | { kind: "row"; label: string; figures: string[]; page: number; line: number };

export type BookRow = Extract<BookItem, { kind: "row" }>;

export interface PageSpec {
  page: number;
  /** The column header's last line; rows start on the next line. */
  start: RegExp;
  /** The last row to read on the page (its label); the notes below it are not read. */
  stop?: RegExp;
}

function words(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "$");
}

/** Split a line into its label and the figures at its right end. */
export function splitLine(
  text: string,
  columns: number,
): { label: string; figures: string[] } | null {
  const w = words(text);
  const figures: string[] = [];
  while (w.length > 0 && isFigure(w.at(-1) ?? "")) figures.unshift(must(w.pop(), "an item of w"));
  if (figures.length === 0) return null;
  // A footnote marker printed between the label and the figures: "City Council (1) 15,049,092 ...".
  if (figures.length === columns + 1 && /^\(\d\)$/.test(figures[0] ?? "") && w.length > 0)
    figures.shift();
  return { label: w.join(" "), figures };
}

/** The headings and rows of a table printed over one or more pages, in order. */
export function readBook(
  ctx: PlaceContext,
  doc: string,
  pages: PageSpec[],
  columns: number,
): BookItem[] {
  const items: BookItem[] = [];
  for (const p of pages) {
    const lines = ctx.pageText(doc, p.page).split("\n");
    const startAt = lines.findIndex((l) => p.start.test(l));
    if (startAt < 0) throw new Error(`${doc} p${p.page}: table header ${p.start} not found`);
    let stopped = false;
    for (let i = startAt + 1; i < lines.length && !stopped; i++) {
      const text = (lines[i] ?? "").trim();
      if (text === "" || FOLIO.test(text)) continue;
      const split = splitLine(text, columns);
      if (split === null) {
        items.push({ kind: "heading", text: words(text).join(" "), page: p.page, line: i + 1 });
        continue;
      }
      if (split.figures.length !== columns)
        throw new Error(
          `${doc} p${p.page} line ${i + 1} ("${text}") has ${split.figures.length} figures, expected ${columns}`,
        );
      if (split.label === "")
        throw new Error(`${doc} p${p.page} line ${i + 1} has figures but no label`);
      items.push({ kind: "row", ...split, page: p.page, line: i + 1 });
      if (p.stop?.test(split.label)) stopped = true;
    }
    if (p.stop && !stopped) throw new Error(`${doc} p${p.page}: row ${p.stop} not found`);
  }
  return items;
}

/**
 * The rows of one table among a page's items: those after the heading (or row) matching `after`
 * (from the first item when there is no `after`), up to the row matching `end` (its total). A row
 * matching `subtotal`, or whose label repeats a heading printed inside the table (Houston prints a
 * group's subtotal under the group's own name), is a subtotal and is not a line.
 */
export function tableRows(
  items: BookItem[],
  spec: { after?: RegExp; end: RegExp; subtotal?: RegExp },
  where: string,
): { lines: BookRow[]; total: BookRow } {
  const after = spec.after;
  const from = after
    ? items.findIndex((x) => after.test(x.kind === "heading" ? x.text : x.label))
    : -1;
  if (after && from < 0) throw new Error(`${where}: ${after} not found`);
  const headings = new Set<string>();
  const lines: BookRow[] = [];
  for (const item of items.slice(from + 1)) {
    if (item.kind === "heading") {
      headings.add(item.text);
      continue;
    }
    if (spec.end.test(item.label)) return { lines, total: item };
    if (headings.has(item.label) || spec.subtotal?.test(item.label)) continue;
    lines.push(item);
  }
  throw new Error(`${where}: total row ${spec.end} not found`);
}

/** The printed folio at the foot of a page ("II - 2", "15"), for the receipt's page label. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const folio = [...lines].reverse().find((l) => FOLIO.test(l));
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

/** A row's figure in the given column (0-based), as a number; null for a dash. */
export function rowFigure(row: BookRow, index: number): number | null {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(figure);
}

export interface BookTableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  /** The printed unit: 1 for whole dollars, 1000000 for millions, 0.1 for FTE to one decimal. */
  precision: number;
  doc: string;
  title: string;
  /** The column's header as printed. */
  column: string;
  /** Its index among the row's figures (0-based). */
  index: number;
  /** 1000000 for a table printed in millions. */
  scale?: number;
  aliases?: Readonly<Record<string, string>>;
}

function tableMeta(ctx: PlaceContext, m: BookTableMeta, page: number): TableMeta {
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    doc: m.doc,
    page,
    pageLabel: pageLabelOf(ctx, m.doc, page),
    title: m.title,
    aliases: m.aliases ?? {},
  };
}

function amountOf(m: BookTableMeta, row: BookRow): number | null {
  const value = rowFigure(row, m.index);
  if (value === null) return null;
  const scale = m.scale ?? 1;
  if (scale > 1 && m.precision !== scale)
    throw new Error(`${m.id}: a table printed in units of ${scale} has precision ${scale}`);
  return scale > 1 ? Math.round(value * scale) : toPrecision(value, m.precision);
}

/** A table from rows: `lines` become its lines (a dash or zero is left out), `total` its total. */
export function bookTable(
  ctx: PlaceContext,
  m: BookTableMeta,
  rows: { lines: BookRow[]; total: BookRow },
): BudgetTable {
  const lines: BudgetLine[] = [];
  for (const row of rows.lines) {
    const amount = amountOf(m, row);
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(tableMeta(ctx, m, row.page), row.label, amount, m.column));
  }
  const total = amountOf(m, rows.total);
  if (total === null) throw new Error(`${m.id}: the total row prints a dash`);
  const receipt: BudgetCite = {
    doc: m.doc,
    page: rows.total.page,
    pageLabel: pageLabelOf(ctx, m.doc, rows.total.page),
    table: m.title,
    row: rows.total.label,
    column: m.column,
  };
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total: { amount: total, receipt },
    lines,
  };
}

/** The stage a book's edition names, from its title on the City's budget pages. */
export function bookStage(title: string): { stage: "proposed" | "adopted"; fiscalYear: number } {
  const m = /^FY ?((?:19|20)\d{2}) (Proposed|Adopted) Budget(?::|$)/.exec(title);
  if (!m) throw new Error(`"${title}" is not a Proposed Budget or Adopted Budget book`);
  return { stage: m[2] === "Proposed" ? "proposed" : "adopted", fiscalYear: Number(m[1]) };
}
