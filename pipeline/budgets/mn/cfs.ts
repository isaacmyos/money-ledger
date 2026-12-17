// Minnesota Management and Budget's Consolidated Fund Statement (CFS): the State's all-funds
// budget statement, published with each Governor's recommendation and at the end of each
// legislative session. Every summary page prints the same twelve columns ($ in thousands):
//
//   Actual | Actual | Biennium | Actual | <stage> | Biennium | <stage> Y1 | <stage> Y2 | Biennium | <stage> | <stage> | Biennium
//
// where the seventh and eighth columns (0-based 6 and 7) are the two years of the biennium the
// document is about. The pages this file reads:
//
// - "Revenues and Expenditures by Fund": a table of revenues by fund and one of expenditures by
//   fund, each closed by its printed total ("Total Revenues", "Total Expenditures").
// - "Revenues by Category/Expenditures by Bill Area": the same totals split by revenue category
//   and by appropriation bill area.
// - "Revenues by Category and Expenditures by Bill Area and Agency", and the General Fund's own
//   statement ("General (1000)"): detail rows (revenue types, agencies) in groups, each group
//   closed by a subtotal row named for its category or bill area. Subtotals are recognised by
//   name and must equal the sum of their group in every column, or the page is refused.
//
// Rows are read from pdftotext -layout text. A row is a label followed by exactly twelve figures;
// a line with no figures is a heading and is passed over; any other count stops the read.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

export const CFS_COLUMNS = 12;

/** Column of the biennium's first and second year (0-based). */
export const BIENNIUM_COLUMN = { first: 6, second: 7 } as const;

/** A printed figure: "1,234", "(1,234)", "-12", or a lone dash for none. */
const FIGURE = /^(\(?-?\d[\d,]*\)?|-)$/;
/** The line of years under the column header, the last header line on every page. */
const YEARS_LINE = /^\s*(\(\$ in thousands\))?\s*\d{4}\s+\d{4}\s+\d{4}-\d{2}\s/;
/** The page footer: "January 17, 2025   Minnesota Management and Budget   Page 7 of 105". */
const FOOTER = "Minnesota Management and Budget";

export interface CfsRow {
  label: string;
  /** The twelve figures, a dash or parentheses kept as printed. */
  figures: string[];
  page: number;
  pageLabel: string;
}

export interface CfsReadSpec {
  doc: string;
  /** The pages (1-based PDF indexes, in order) the statement's summary or fund section is on. */
  pages: number[];
  /** Rows start after the first line matching this, on the first of `pages` that has one. */
  startAfter: RegExp;
  /** The total row's label; it closes the read and is returned last. */
  end: RegExp;
}

/** "printed page 7" from the footer ("Page 7 of 105"), or the PDF index when there is none. */
function pageLabelOf(text: string, page: number): string {
  const folio = /Page (\d+) of \d+/.exec(text);
  return folio ? `printed page ${folio[1]}` : `PDF page ${page}`;
}

function splitRow(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(words.at(-1) ?? "")) figures.unshift(words.pop() ?? "");
  return { label: words.join(" "), figures };
}

/** Rows from `startAfter` to the `end` row (returned last), across the listed pages in order. */
export function readCfsRows(ctx: PlaceContext, spec: CfsReadSpec): CfsRow[] {
  const rows: CfsRow[] = [];
  let started = false;
  for (const page of spec.pages) {
    const text = ctx.pageText(spec.doc, page);
    const lines = text.split("\n");
    const pageLabel = pageLabelOf(text, page);
    const at = lines.findIndex((l) => (started ? YEARS_LINE : spec.startAfter).test(l));
    if (at < 0) {
      if (started) throw new Error(`${spec.doc} p${page}: no column header`);
      continue;
    }
    started = true;
    for (const line of lines.slice(at + 1)) {
      if (line.trim() === "" || line.includes(FOOTER)) continue;
      const { label, figures } = splitRow(line);
      if (figures.length === 0) continue;
      if (figures.length !== CFS_COLUMNS || label === "")
        throw new Error(
          `${spec.doc} p${page}: "${line.trim()}" has ${figures.length} figures, expected ${CFS_COLUMNS}`,
        );
      rows.push({ label, figures, page, pageLabel });
      if (spec.end.test(label)) return rows;
    }
  }
  if (!started) throw new Error(`${spec.doc}: no line matches ${spec.startAfter}`);
  throw new Error(`${spec.doc}: total row ${spec.end} not found`);
}

/** A row's figure in column `index`, in thousands; a dash is zero. */
export function cfsFigure(row: CfsRow, index: number): number {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(figure) ?? 0;
}

export interface CfsGroup {
  /** The subtotal row that closes the group. */
  subtotal: CfsRow;
  details: CfsRow[];
}

/**
 * Split rows (total row last) into groups closed by a subtotal named in `groupNames`. A row named
 * like a group is a subtotal only when rows are pending and it equals their sum in both biennium
 * columns (within rounding: half a thousand per figure); otherwise it is a detail row (Minnesota
 * prints an agency "Transportation" first in the bill area "Transportation"). Rows after the last
 * subtotal, other than the total, stop the read, and the subtotals must add up to the total.
 * Only the biennium columns are compared: they are the ones read, and pdftotext merges stray
 * digits into some actual-year columns (the 2021 recommendation's "Higher Education" biennium).
 */
export function groupCfsRows(
  rows: CfsRow[],
  groupNames: readonly string[],
): { groups: CfsGroup[]; total: CfsRow } {
  const columns = [BIENNIUM_COLUMN.first, BIENNIUM_COLUMN.second];
  const total = rows.at(-1);
  if (!total) throw new Error("no rows");
  const groups: CfsGroup[] = [];
  let pending: CfsRow[] = [];
  for (const row of rows.slice(0, -1)) {
    if (groupNames.includes(row.label) && pending.length > 0) {
      const slack = (pending.length + 1) / 2;
      const matches = columns.every((c) => {
        const sum = pending.reduce((acc, r) => acc + cfsFigure(r, c), 0);
        return Math.abs(sum - cfsFigure(row, c)) <= slack;
      });
      if (matches) {
        groups.push({ subtotal: row, details: pending });
        pending = [];
        continue;
      }
      // An agency named like its bill area comes first in its group, so with more than one row
      // pending a non-matching subtotal means the page was misread.
      if (pending.length > 1)
        throw new Error(`p${row.page}: subtotal "${row.label}" does not equal the rows above it`);
    }
    pending.push(row);
  }
  if (pending.length > 0)
    throw new Error(`rows after the last subtotal: ${pending.map((r) => r.label).join(", ")}`);
  for (const c of columns) {
    const sum = groups.reduce((acc, g) => acc + cfsFigure(g.subtotal, c), 0);
    if (Math.abs(sum - cfsFigure(total, c)) > (groups.length + 1) / 2)
      throw new Error(`"${total.label}" column ${c}: subtotals add up to ${sum}`);
  }
  return { groups, total };
}

export type CfsTableMeta = Omit<TableMeta, "page" | "pageLabel" | "precision"> & {
  /** 0-based column (BIENNIUM_COLUMN.first or .second). */
  column: number;
  /** The column header as printed, e.g. "Governor's Rec 2026". */
  columnLabel: string;
};

const ORDINALS = ["first", "second", "third", "fourth"];

/**
 * A table (whole dollars) from printed rows in thousands. A row printing a dash or zero in the
 * column is left out. Two rows with the same label (Minnesota prints "Cannabis Expungement Board"
 * twice under Public Safety and Judiciary, for two of its accounts) keep their printed label; the
 * later ones are named "(second row)" and so on, so their keys differ.
 */
export function cfsTable(meta: CfsTableMeta, rows: CfsRow[], total: CfsRow): BudgetTable {
  const seen = new Map<string, number>();
  const lines: BudgetLine[] = [];
  for (const row of rows) {
    const thousands = cfsFigure(row, meta.column);
    if (thousands === 0) continue;
    const at = { ...meta, page: row.page, pageLabel: row.pageLabel, precision: 1000 };
    const line = lineOf(at, row.label, thousands * 1000, meta.columnLabel);
    const n = seen.get(line.key) ?? 0;
    seen.set(line.key, n + 1);
    if (n === 0) lines.push(line);
    else {
      const name = `${line.name} (${ORDINALS[n] ?? `${n + 1}th`} row)`;
      lines.push({ ...line, name, key: `${line.key}-${ORDINALS[n] ?? n + 1}-row` });
    }
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: 1000,
    title: meta.title,
    total: {
      amount: cfsFigure(total, meta.column) * 1000,
      receipt: {
        doc: meta.doc,
        page: total.page,
        pageLabel: total.pageLabel,
        table: meta.title,
        row: total.label,
        column: meta.columnLabel,
      },
    },
    lines,
  };
}
