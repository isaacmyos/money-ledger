// A reader for the City of Charleston's budget documents (pdftotext -layout text of one page).
//
// Two kinds of table are read:
//
// - The budget book's Comparative Revenue Summary, Comparative Expenditure Summary and Personnel
//   Summary: four figures a row (actual, budget, estimate, budget year), rows grouped under
//   headings ("GENERAL FUND", "ENTERPRISE FUNDS", "SPECIAL REVENUE FUNDS"), each group closed by a
//   subtotal ("GENERAL FUND TOTAL"), the table by "TOTAL" or "CITYWIDE TOTAL".
// - The General Fund and Enterprise Funds budget's summary page ("Annual General Fund and
//   Enterprise Fund(s) Budgets (Summary)"): one figure a row, in four blocks (General Fund revenue
//   and expenditure, Enterprise Funds revenue and expenditure), each closed by a "Total" row.
//
// Rules, from the documents' own layout:
//
// - A row is a line ending in figures ("1,234", "(40)", "-", "—", "1,905.74"); the label is the
//   text before them.
// - A line with no figures is a heading when it matches the table's `sections`; otherwise it
//   continues the label of the row above it ("Municipal Accom Fee - Capital" / " Improvements").
//   A line with no figures before the first row, and not a heading, is refused.
// - Every row must print exactly `columns` figures, or the table is refused.
// - The table ends at the row whose label matches `end`.
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "1,234", "(1,234)", "-1,234", "1,905.74", ".50", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;

export interface BookRow {
  label: string;
  figures: string[];
  /** 1-based line within the page text. */
  line: number;
  /** The heading the row is printed under, as printed; null before any heading. */
  section: string | null;
}

export interface RowSpec {
  /** Read only after the first line matching this (a block heading such as "Enterprise Funds"). */
  after?: RegExp;
  /** The column header line (the lowest one); rows start on the next line. */
  start: RegExp;
  /** The closing row's label. */
  end: RegExp;
  columns: number;
  /** Figure-less lines that are headings, not parts of a label. */
  sections?: RegExp;
  /** Lines to pass over. */
  skip?: RegExp;
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

function split(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(words.at(-1) ?? "")) figures.unshift(words.pop() ?? "");
  return { label: words.join(" "), figures };
}

/** The rows of one table on one page, the closing row last. */
export function bookRows(pageText: string, spec: RowSpec): BookRow[] {
  const lines = pageText.split("\n");
  let from = 0;
  if (spec.after) {
    from = lines.findIndex((l) => spec.after?.test(l));
    if (from < 0) throw new Error(`block heading ${spec.after} not found on the page`);
  }
  const startAt = lines.findIndex((l, i) => i > from && spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: BookRow[] = [];
  let section: string | null = null;
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (text.trim() === "" || spec.skip?.test(text)) continue;
    const { label, figures } = split(text);
    if (figures.length === 0) {
      if (spec.sections?.test(label)) {
        section = label;
        continue;
      }
      const last = rows.at(-1);
      if (!last || last.section !== section)
        throw new Error(`line ${i + 1} ("${text.trim()}") is neither a heading nor a row's label`);
      last.label = collapse(`${last.label} ${label}`);
      continue;
    }
    if (figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${figures.length} figures, expected ${spec.columns}`,
      );
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    rows.push({ label, figures, line: i + 1, section });
    if (spec.end.test(label)) {
      // A wrapped label of the closing row is not expected; the next line must not continue it.
      return rows;
    }
  }
  throw new Error(`closing row ${spec.end} not found after the table header`);
}

/** The figure in column `index` (0-based); null for a dash. */
export function cell(row: BookRow, index: number): number | null {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(figure);
}

/**
 * The years printed over a book table's four columns: the header line `start` matches, or the
 * nearest of the three lines above it that prints four years.
 */
export function headerYears(pageText: string, start: RegExp, after?: RegExp): number[] {
  const lines = pageText.split("\n");
  const from = after ? lines.findIndex((l) => after.test(l)) : 0;
  const at = lines.findIndex((l, i) => i >= from && start.test(l));
  if (at < 0) throw new Error(`table header ${start} not found on the page`);
  for (let i = at; i >= Math.max(0, at - 3); i--) {
    const years = [...(lines[i] ?? "").matchAll(/\b(20\d\d)\b/g)].map((m) => Number(m[1]));
    if (years.length >= 4) return years.slice(-4);
  }
  throw new Error(`no line of four years over the table header ${start}`);
}

/** "printed page N" when the page's foot prints N, else "PDF page N". */
export function folio(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page).trimEnd();
  const printed = /(\d{1,3})$/.exec(text)?.[1];
  return printed !== undefined && Number(printed) === page
    ? `printed page ${page}`
    : `PDF page ${page}`;
}

/** Whole-dollar or FTE amount of a figure, refusing a dash where a figure is needed. */
export function amountOf(row: BookRow, column: number): number {
  const v = cell(row, column);
  if (v === null) throw new Error(`"${row.label}" prints a dash in column ${column}`);
  return v;
}

/** A table from rows the place file chose, every line and the total citing `meta`'s page. */
export function rowsTable(
  meta: TableMeta,
  lines: BookRow[],
  total: BookRow,
  column: number,
  columnLabel: string,
): BudgetTable {
  const out: BudgetLine[] = [];
  for (const row of lines) {
    const v = cell(row, column);
    if (v === null || v === 0) continue;
    out.push(lineOf(meta, row.label, v, columnLabel));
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
      amount: amountOf(total, column),
      receipt: {
        doc: meta.doc,
        page: meta.page,
        pageLabel: meta.pageLabel,
        table: meta.title,
        row: total.label,
        column: columnLabel,
      },
    },
    lines: out,
  };
}

/** A table whose lines are printed on more than one page: each line carries its own page. */
export function pagedTable(
  meta: Omit<TableMeta, "page" | "pageLabel">,
  lines: { row: BookRow; page: number; pageLabel: string }[],
  total: { row: BookRow; page: number; pageLabel: string },
  column: number,
  columnLabel: string,
): BudgetTable {
  const out: BudgetLine[] = [];
  for (const l of lines) {
    const v = cell(l.row, column);
    if (v === null || v === 0) continue;
    out.push(
      lineOf({ ...meta, page: l.page, pageLabel: l.pageLabel }, l.row.label, v, columnLabel),
    );
  }
  const value: BudgetValue = {
    amount: amountOf(total.row, column),
    receipt: {
      doc: meta.doc,
      page: total.page,
      pageLabel: total.pageLabel,
      table: meta.title,
      row: total.row.label,
      column: columnLabel,
    },
  };
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: value,
    lines: out,
  };
}

/** The one row on a page whose label matches `label` exactly (anchored), with `columns` figures. */
export function rowOn(pageText: string, label: RegExp, columns: number): BookRow {
  const found: BookRow[] = [];
  for (const [i, text] of pageText.split("\n").entries()) {
    const { label: l, figures } = split(text);
    if (figures.length > 0 && label.test(l)) {
      if (figures.length !== columns)
        throw new Error(`"${l}" has ${figures.length} figures, expected ${columns}`);
      found.push({ label: l, figures, line: i + 1, section: null });
    }
  }
  const row = found[0];
  if (found.length !== 1 || row === undefined)
    throw new Error(`${found.length} rows labeled ${label} on the page, expected 1`);
  return row;
}

/** Require rows to add up exactly to a printed subtotal (whole dollars, or FTE to hundredths). */
export function requireSum(what: string, rows: BookRow[], total: BookRow, column: number): void {
  const sum = rows.reduce((acc, r) => acc + (cell(r, column) ?? 0), 0);
  const printed = amountOf(total, column);
  if (Math.abs(sum - printed) > 0.005)
    throw new Error(`${what}: rows add up to ${sum}, "${total.label}" prints ${printed}`);
}
