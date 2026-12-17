// A reader for the City of Jacksonville's budget books (the Mayor's Proposed Annual Budget, the
// Council Approved Annual Budget and the Summary of Annual Budget), whose summary tables the shared
// layout reader (lib/layout.ts) cannot read as they stand:
//
// - labels end in numbers ("00112 Mosquito Control State 1", "Court Costs $65 Fee FS: 939 185"),
//   which the shared reader would take for figures;
// - the proposed books leave the "Council Approved" column blank, and some rows leave the prior
//   year blank too (a subfund new in the budget year), so a row may print fewer figures than the
//   table has columns;
// - section headings ("General Fund - Fund", "SPECIAL REVENUE FUNDS") and subtotals sit between
//   the rows.
//
// So a row is read from pdftotext -layout text by its spacing: the layout separates cells by two
// or more spaces and keeps the words of one cell one space apart, so the line is cut into cells at
// runs of two or more spaces, and the figures are the cells at the end of the line that are each
// one figure. A row that prints every column takes its figures in order. A row that prints fewer
// is placed by where each figure ends on the line: each is put in the column whose figures (in the
// page's full rows) end at the same place, within 4 characters, or the place is stopped.
//
// Two layout quirks are handled by name and nothing else: a label set one space from its first
// figure (the total row "TOTAL GENERAL FUND OPERATING EXPENDITURES 1,871,151,158"), whose figures are
// split off only when that makes the row's count; and a page number printed on a row's line, with
// the row's figures on the line below (the FY 2026-27 proposed book, page 15), which is dropped and
// the row joined to the figures below. Footnote marks after a figure ("6,750 (a)") are dropped.
//
// Lines with no digit (headings, column headers) and lines the place file's `skip` matches
// (subtotals, page numbers) belong to no row. Every figure is then checked against the page by
// the second reading like any other.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "1,234", "(1,234)", "0", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

export interface RowSpec {
  /** The lowest line of the column header; rows start on the next line. */
  start: RegExp;
  /** The total row's label; it closes the table. */
  end: RegExp;
  /** How many figures a full row prints. */
  columns: number;
  /** Lines inside the table that are not rows (subtotals, page numbers). */
  skip?: RegExp;
}

export interface Row {
  label: string;
  /** One cell per column, left to right; null where the row prints nothing in that column. */
  cells: (string | null)[];
  /** 1-based line number on the page. */
  line: number;
}

interface Cell {
  text: string;
  /** Character offset just past the cell's last character. */
  end: number;
}

/** The line's cells; a lone "$" before a figure is a blank, and "$" is dropped from a figure ("$1,234"). */
function cellsOf(text: string): Cell[] {
  const out: Cell[] = [];
  for (const m of text.replace(/\$(?=\s)/g, " ").matchAll(/\S+(?: \S+)*/g)) {
    const bare = m[0].replace(/^\$/, "");
    out.push({ text: FIGURE.test(bare) ? bare : m[0], end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] as number) : ((s[mid - 1] as number) + (s[mid] as number)) / 2;
};

/**
 * The rows of one page, the total row last when `continues` is false. Throws on a row with more
 * figures than columns, a figure that fits no column, or a missing header or total row.
 */
export function readRows(pageText: string, page: number, spec: RowSpec, continues = false): Row[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on page ${page}`);
  const raw: { label: string; figures: Cell[]; line: number }[] = [];
  let pending: string | null = null;
  let ended = false;
  for (const [i, text] of lines.entries()) {
    if (i <= startAt || text.trim() === "" || !/\d/.test(text) || spec.skip?.test(text)) continue;
    const cells = cellsOf(text.replace(/ \([a-z]\)(?= |$)/g, ""));
    let figures: Cell[] = [];
    while (cells.length > 0 && FIGURE.test((cells.at(-1) as Cell).text))
      figures.unshift(cells.pop() as Cell);
    // A page number printed on a row's line: the row's figures are on the next line.
    if (figures.length === 1 && cells.length > 0 && figures[0]?.text === String(page)) figures = [];
    // A label set one space from its figures.
    const last = cells.at(-1);
    if (figures.length > 0 && figures.length < spec.columns && last) {
      const words = last.text.split(" ");
      const peeled: string[] = [];
      while (
        words.length > 1 &&
        FIGURE.test(words.at(-1) as string) &&
        figures.length + peeled.length < spec.columns
      )
        peeled.unshift(words.pop() as string);
      if (figures.length + peeled.length === spec.columns) {
        let end = last.end;
        const split: Cell[] = [];
        for (const w of [...peeled].reverse()) {
          split.unshift({ text: w, end });
          end -= w.length + 1;
        }
        cells[cells.length - 1] = { text: words.join(" "), end };
        figures = [...split, ...figures];
      }
    }
    let label = cells.map((c) => c.text).join(" ");
    if (figures.length === 0) {
      pending = label;
      continue;
    }
    if (label === "") {
      if (pending === null) throw new Error(`page ${page} line ${i + 1}: figures with no label`);
      label = pending;
    }
    pending = null;
    if (figures.length > spec.columns)
      throw new Error(
        `page ${page} line ${i + 1} ("${text.trim()}") has ${figures.length} figures, expected ${spec.columns}`,
      );
    raw.push({ label, figures, line: i + 1 });
    if (spec.end.test(label)) {
      ended = true;
      break;
    }
  }
  if (!ended && !continues) throw new Error(`total row ${spec.end} not found on page ${page}`);
  const full = raw.filter((r) => r.figures.length === spec.columns);
  const ends = Array.from({ length: spec.columns }, (_, k) =>
    full.length > 0 ? median(full.map((r) => (r.figures[k] as Cell).end)) : Number.NaN,
  );
  return raw.map((r) => {
    if (r.figures.length === spec.columns)
      return { label: r.label, cells: r.figures.map((f) => f.text), line: r.line };
    if (full.length === 0)
      throw new Error(`page ${page} line ${r.line}: a short row and no full row to place it by`);
    const cells: (string | null)[] = Array.from({ length: spec.columns }, () => null);
    for (const f of r.figures) {
      let best = 0;
      for (let k = 1; k < spec.columns; k++)
        if (Math.abs((ends[k] as number) - f.end) < Math.abs((ends[best] as number) - f.end))
          best = k;
      if (Math.abs((ends[best] as number) - f.end) > 4 || cells[best] !== null)
        throw new Error(
          `page ${page} line ${r.line} ("${r.label}"): figure ${f.text} fits no column`,
        );
      cells[best] = f.text;
    }
    return { label: r.label, cells, line: r.line };
  });
}

/** The value of a cell: null for a blank cell or a dash. */
export function cellAmount(cell: string | null): number | null {
  return cell === null ? null : figureValue(cell);
}

/**
 * A table read from one or more pages (`pages`, each with the same header); figures from column
 * `column` (0-based), the total from the total row on the last page. A row printing nothing, a
 * dash or zero in the column is left out (no budget that year; it changes no sum).
 */
export function bookTable(
  ctx: PlaceContext,
  meta: Omit<TableMeta, "page" | "pageLabel"> & {
    pages: { page: number; pageLabel: string }[];
    spec: RowSpec;
    column: number;
    columnLabel: string;
  },
): BudgetTable {
  const lines: BudgetLine[] = [];
  let total: { row: Row; meta: TableMeta } | null = null;
  for (const [i, p] of meta.pages.entries()) {
    const last = i === meta.pages.length - 1;
    const rows = readRows(ctx.pageText(meta.doc, p.page), p.page, meta.spec, !last);
    const pageMeta: TableMeta = { ...meta, page: p.page, pageLabel: p.pageLabel };
    for (const row of last ? rows.slice(0, -1) : rows) {
      const value = cellAmount(row.cells[meta.column] ?? null);
      if (value === null || value === 0) continue;
      lines.push(lineOf(pageMeta, row.label, value, meta.columnLabel));
    }
    if (last) total = { row: rows.at(-1) as Row, meta: pageMeta };
  }
  if (!total) throw new Error(`${meta.id}: no total row`);
  const amount = cellAmount(total.row.cells[meta.column] ?? null);
  if (amount === null) throw new Error(`${meta.id}: the total row prints nothing in the column`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount,
      receipt: {
        doc: total.meta.doc,
        page: total.meta.page,
        pageLabel: total.meta.pageLabel,
        table: meta.title,
        row: total.row.label,
        column: meta.columnLabel,
      },
    },
    lines,
  };
}
