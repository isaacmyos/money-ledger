// Readers for the City and County of Denver's budget books (the Mayor's Proposed Budget, published
// by the Department of Finance's Budget and Management Office as a "September Draft" and a revised
// "October Draft"). The summary tables read here are:
//
// - Exhibit 1, Appropriated Governmental Funds: financial sources and expenditures of all
//   appropriated governmental funds (the "Total Appropriated Governmental Funds" columns), $000s;
// - Exhibit 2, 2026-2027 Expenditure Summary - Combined Funds by Year: the General Fund by agency
//   group and every fund type's total, with the all-funds total, $000s;
// - General Fund Financial Summary, Schedule 100: General Fund resources by category and uses, $000s;
// - Personnel Comparison: FTE by agency and fund type (Perm, Temp, Total for each year).
//
// Two features of the PDFs' text layer are handled here, openly:
//
// - pdftotext -layout often prints a figure against its label or its neighbour with no space
//   ("Total Operations1,627,925,767", "193,311186,769", "157.388.73"). Figures are therefore read
//   as tokens, not as space-separated words: whole dollars and thousands always print their comma
//   groups ("193,311" then "186,769"), and FTE always prints two decimals ("157.38" then "8.73"),
//   so each run splits one way only. A split that went wrong would fail the table's sums and the
//   pdfplumber second reading, which reads the same pages with properly spaced words.
// - The October drafts carry stray marker glyphs in the text layer (halfwidth forms, specials and,
//   on some pages, single ASCII characters between columns or at the start of a line). Characters
//   outside printable ASCII and typographic quotes and dashes are dropped, and so are lone
//   non-figure characters standing between spaces. A row whose label still does not start like a
//   label (a lowercase letter glued to a capital, "nGeneral Government") is refused, never guessed.
//
// The stage of every figure comes from the book's edition: each page read must print the edition's
// running footer ("2027 Proposed Budget - October Draft"), and the place file names the stage.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** Whole dollars or thousands: comma groups always printed, parentheses for negatives. */
const MONEY = String.raw`\(?\d{1,3}(?:,\d{3})*\)?`;
/** FTE: always two decimals. */
const FTE = String.raw`\(?\d{1,3}(?:,\d{3})*\.\d{2}\)?`;
/** A dash for none, standing alone (or doubled, "--", where two columns touch). */
const DASH = String.raw`(?<=^|[\s$]|[-–—])[-–—](?=$|[\s$]|[-–—])`;

export type FigureMode = "money" | "fte";

const tokenRe = (mode: FigureMode) => new RegExp(`${mode === "money" ? MONEY : FTE}|${DASH}`, "g");

/** Text-layer characters that are not part of the printed page (see the header). */
export function cleanLine(line: string): string {
  const kept = Array.from(line)
    .map((c) => (/[\x20-\x7E‘’“”–—]/.test(c) ? c : " "))
    .join("");
  // Lone characters between spaces that no label or figure in these tables prints: marker glyphs
  // (the October drafts' markers run through the lowercase letters and "{|}~").
  // A marker can also touch the capital that starts a line ("nGeneral Government"); no label in
  // these tables starts with a lowercase letter followed by a capital.
  return kept
    .replace(/(^|\s)[a-z{|}~](?=\s|$)/g, "$1")
    .replace(/(^|\s)[a-z{|}~](?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[a-z{|}~](?=[A-Z])/, "");
}

export interface SplitRow {
  label: string;
  figures: string[];
}

/**
 * A line's label and the figures that end it. The figures are the longest run of figure tokens at
 * the end of the line separated only by spaces or "$"; whatever precedes the run is the label.
 */
export function splitRow(line: string, mode: FigureMode): SplitRow {
  const text = cleanLine(line);
  const tokens = [...text.matchAll(tokenRe(mode))].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  let first = tokens.length;
  let after = text.length;
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    if (!t) break;
    if (!/^[\s$]*$/.test(text.slice(t.end, after))) break;
    first = i;
    after = t.start;
  }
  const figures = tokens.slice(first).map((t) => t.text);
  const label = text
    .slice(0, after)
    .replace(/[\s$]+$/, "")
    .trim();
  return { label, figures };
}

/** A row read from a table: its label, figures, and where it was printed. */
export interface BookRow {
  label: string;
  figures: string[];
  page: number;
}

export interface RowSpec {
  /** A line matching this opens the table on every page read; rows start on the next line. */
  start: RegExp;
  /** The total row's label; it ends the table and is returned last. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  mode: FigureMode;
  /** Label-only lines that are headings, not the first part of a wrapped label. */
  headings?: RegExp;
  /** Lines to pass over (running heads, footers, folios), tested on the cleaned line. */
  skip?: RegExp;
  /**
   * Read only the rows whose label matches (and the total row), passing over every other line
   * without checking it: for a schedule whose detail lines are not read (FTE by department, where
   * only the agency-group subtotals are taken).
   */
  keep?: RegExp;
}

/** A label that does not start like one: a stray glyph glued to it ("nGeneral Government"). */
const BAD_LABEL = /^[a-z{|}~`^_\\[\]<>=@#&*+;:!?"]/;

function goodLabel(label: string, where: string): string {
  if (BAD_LABEL.test(label) || /[^\x20-\x7E‘’–—]/.test(label))
    throw new Error(`${where}: label "${label}" carries stray text-layer glyphs`);
  return label;
}

const isZero = (f: string) => /^\(?0(\.0+)?\)?$/.test(f) || /^[-–—]$/.test(f);

/**
 * The rows of a table printed on one or more pages, the total row last. Every line after the
 * start line is a row with exactly `columns` figures, a heading, a wrapped label's first part, or
 * a line `skip` names; anything else stops the reading. With `keep`, other lines are passed over.
 */
export function readRows(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  spec: RowSpec,
  footer: string,
): BookRow[] {
  const rows: BookRow[] = [];
  for (const [n, page] of pages.entries()) {
    const text = ctx.pageText(doc, page);
    if (!text.includes(footer))
      throw new Error(`${doc} p${page}: the page does not print "${footer}"`);
    const lines = text.split("\n");
    const startAt = lines.findIndex((l) => spec.start.test(cleanLine(l)));
    if (startAt < 0) throw new Error(`${doc} p${page}: table header ${spec.start} not found`);
    let pending = "";
    for (const [i, raw] of lines.entries()) {
      if (i <= startAt) continue;
      const clean = cleanLine(raw);
      // The running footer and the folio can fall inside a table (sideways pages).
      if (clean === "" || clean.includes(footer) || /^\d{1,3}$/.test(clean)) continue;
      if (spec.skip?.test(clean)) continue;
      const where = `${doc} p${page} line ${i + 1}`;
      const split = splitRow(raw, spec.mode);
      if (split.figures.length === 0) {
        if (spec.headings?.test(split.label)) pending = "";
        else pending = pending ? `${pending} ${split.label}` : split.label;
        continue;
      }
      const label = [pending, split.label].filter((s) => s !== "").join(" ");
      pending = "";
      if (label === "" && split.figures.every(isZero)) continue; // an unlabeled row of zeros
      const isEnd = spec.end.test(label);
      if (spec.keep && !isEnd && !spec.keep.test(label)) continue;
      if (split.figures.length !== spec.columns)
        throw new Error(
          `${where}: "${clean}" has ${split.figures.length} figures, expected ${spec.columns}`,
        );
      if (label === "") throw new Error(`${where}: figures with no label`);
      rows.push({ label: goodLabel(label, where), figures: split.figures, page });
      if (isEnd) {
        if (n !== pages.length - 1)
          throw new Error(`${doc} p${page}: total row found before the last page of the table`);
        return rows;
      }
    }
  }
  throw new Error(`${doc} p${pages.join(",")}: total row ${spec.end} not found`);
}

/** The printed page number: the book's folio equals the PDF page index in these books. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => cleanLine(l));
  const folio = new RegExp(`(^|\\s)${page}($|\\s)`);
  if (!lines.some((l) => folio.test(l) && (/^\d+$/.test(l) || l.includes("Proposed Budget"))))
    throw new Error(`${doc} p${page}: no folio ${page}`);
  return `printed page ${page}`;
}

export interface BookTableSpec extends Omit<TableMeta, "page" | "pageLabel"> {
  pages: number[];
  rows: RowSpec;
  /** 0-based index of the budget year's column among each row's figures. */
  column: number;
  /** The column header as printed, for every receipt. */
  columnLabel: string;
  /** 1000 for a table printed in thousands; 1 for whole dollars and FTE. */
  scale: number;
  /** Rows read that are not lines of the table: subtotals. */
  notLines?: RegExp;
  /** The edition's running footer, printed on every page read. */
  footer: string;
}

function amountOf(row: BookRow, column: number, scale: number, where: string): number | null {
  const figure = row.figures[column];
  if (figure === undefined) throw new Error(`${where}: "${row.label}" has no column ${column}`);
  const value = figureValue(figure);
  if (value === null) return null;
  return scale === 1 ? value : Math.round(value * scale);
}

/** A table from a book: every row but the total and `notLines` is a line; dashes and zeros are left out. */
export function bookTable(ctx: PlaceContext, spec: BookTableSpec): BudgetTable {
  if (spec.scale > 1 && spec.precision !== spec.scale)
    throw new Error(
      `${spec.id}: a table printed in units of ${spec.scale} has precision ${spec.scale}`,
    );
  const rows = readRows(ctx, spec.doc, spec.pages, spec.rows, spec.footer);
  const totalRow = itemAt(rows, -1);
  const meta = (page: number): TableMeta => ({
    ...spec,
    page,
    pageLabel: pageLabelOf(ctx, spec.doc, page),
  });
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    if (spec.notLines?.test(row.label)) continue;
    const amount = amountOf(row, spec.column, spec.scale, spec.id);
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(meta(row.page), row.label, amount, spec.columnLabel));
  }
  const total = amountOf(totalRow, spec.column, spec.scale, spec.id);
  if (total === null) throw new Error(`${spec.id}: the total row prints a dash`);
  const totalMeta = meta(totalRow.page);
  const receipt: BudgetCite = {
    doc: totalMeta.doc,
    page: totalMeta.page,
    pageLabel: totalMeta.pageLabel,
    table: spec.title,
    row: totalRow.label,
    column: spec.columnLabel,
  };
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: { amount: total, receipt },
    lines,
  };
}

/** One row's figure from a table, with its receipt (a total the book prints outside a table read). */
export function bookFigure(ctx: PlaceContext, spec: BookTableSpec, row: RegExp): BudgetValue {
  const rows = readRows(ctx, spec.doc, spec.pages, spec.rows, spec.footer).filter((r) =>
    row.test(r.label),
  );
  const found = rows[0];
  if (rows.length !== 1 || !found)
    throw new Error(`${spec.id}: ${rows.length} rows match ${row}, expected 1`);
  const amount = amountOf(found, spec.column, spec.scale, spec.id);
  if (amount === null) throw new Error(`${spec.id}: "${found.label}" prints a dash`);
  return {
    amount,
    receipt: {
      doc: spec.doc,
      page: found.page,
      pageLabel: pageLabelOf(ctx, spec.doc, found.page),
      table: spec.title,
      row: found.label,
      column: spec.columnLabel,
    },
  };
}
