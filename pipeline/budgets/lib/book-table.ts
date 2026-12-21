// A table read row by row from a budget book's pages. Each place reads its own rows (its books'
// running heads, wrapped labels and footnote marks differ); this turns them into a table whose
// every line cites the page it is printed on.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "./build.ts";
import { figureValue } from "./layout.ts";
import { normalizeLabel, tidyName } from "./normalize.ts";

/** A table row as printed: its label and figures, in column order. */
export interface BookRow {
  label: string;
  figures: string[];
  page: number;
}

/** One page of a table: the rows start after the line matching `start`. */
export interface BookSpan {
  page: number;
  start: RegExp;
}

/** A table's rows and the total row that closes it. */
export interface BookRead<R extends BookRow = BookRow> {
  rows: R[];
  total: R;
}

/** The figure in column `index` (0-based), or null for a dash. */
export function cell(row: BookRow, index: number): number | null {
  const f = row.figures[index];
  if (f === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(f);
}

export interface BookTableSpec {
  id: string;
  title: string;
  measure: TableMeta["measure"];
  scope: TableMeta["scope"];
  dimension: TableMeta["dimension"];
  basisKey: string;
  spans: BookSpan[];
  /** The total row's label, which closes the table. */
  end: RegExp;
  /** Subtotals and headings the table passes over. */
  skip?: RegExp;
  /** Figures per row (the book's usual number unless stated). */
  columns?: number;
  /** 0-based figure column, and its header as printed. */
  column: number;
  columnLabel: string;
  precision?: number;
  /** Renames by tidied label (the printed label stays the line's `original`). */
  aliases?: Readonly<Record<string, string>>;
  /**
   * A prefix the book prints before each name ("Division - ", an account number "430 ", "Total "):
   * the line's name drops it (an alias per label), so the same line matches across books. The
   * printed label stays the line's `original`.
   */
  dropPrefix?: RegExp;
}

export interface BookPages {
  doc: string;
  /** "printed page B-33" for a page of the book. */
  pageLabel: (page: number) => string;
  /** Keep only rows whose label matches. */
  keep?: RegExp | undefined;
  /** A name in place of the printed one for some rows, given every row that makes a line. */
  rename?: ((rows: readonly BookRow[]) => (row: BookRow) => string | null) | undefined;
}

/**
 * The table built from its rows: a line per row with a figure in the spec's column (a dash or a
 * zero makes no line: the line has no budget that year, and leaving it out changes no sum), the
 * total from the total row.
 */
export function bookTableOf(read: BookRead, spec: BookTableSpec, book: BookPages): BudgetTable {
  const aliases: Record<string, string> = { ...spec.aliases };
  if (spec.dropPrefix)
    for (const r of read.rows) {
      const tidy = tidyName(r.label);
      const name = tidy.replace(spec.dropPrefix, "").trim();
      if (name !== tidy) aliases[tidy] = name;
    }
  const precision = spec.precision ?? 1;
  const meta = (page: number): TableMeta => ({
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision,
    doc: book.doc,
    page,
    pageLabel: book.pageLabel(page),
    title: spec.title,
    aliases,
  });
  const figured = read.rows.flatMap((row) => {
    if (book.keep && !book.keep.test(row.label)) return [];
    const amount = cell(row, spec.column);
    return amount === null || amount === 0 ? [] : [{ row, amount }];
  });
  const renamed = book.rename?.(figured.map((f) => f.row));
  const lines = figured.map(({ row, amount }): BudgetLine => {
    const line = lineOf(meta(row.page), row.label, amount, spec.columnLabel);
    const name = renamed?.(row) ?? null;
    return name === null ? line : { ...line, ...normalizeLabel(name, aliases) };
  });
  const total = cell(read.total, spec.column);
  if (total === null) throw new Error(`${book.doc} ${spec.id}: the total row prints a dash`);
  const t = lineOf(meta(read.total.page), read.total.label, total, spec.columnLabel);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision,
    title: spec.title,
    total: { amount: total, receipt: t.receipt },
    lines,
  };
}
