// A reader for the City of Charlotte's budget books (the City Manager's Proposed Budget and the
// Adopted Budget, published by the Strategy and Budget Department). Their summary tables print in a
// form the shared layout reader cannot read as it stands:
//
// - a long label wraps over two lines, the second part either above the figures ("General Capital"
//   / "Investment Plan $517,076,036 ...") or below them, indented ("Housing and Neighborhood
//   $24,799,706 ..." / "  Grants");
// - percent changes print with a space before the sign ("3.8 %") or as "–%";
// - department labels carry footnote markers, as digits after the name ("General Services1 3 4 6
//   9", "Police6 7") or as superscripts ("Finance²", "48.00⁸" in the position tables);
// - the "By Fund and Activity" table prints an operating, a capital and a total figure, with blank
//   cells where a fund has no operating or capital budget, so rows print two to six figures;
// - the revenue table is grouped under headings ("PROPERTY TAX", "Interlocal Grants and
//   Agreements"), each group closed by a "Total" row, and runs over four or five pages.
//
// The reader takes the page text (pdftotext -layout) and returns the rows with the figure of the
// chosen column. Rules, from the books' own layout:
//
// - A row is a line ending in figures: money ("$1,234", "-$65,717", "($73,001,752)", "$–", "-")
//   or FTE ("1,286.00", "–"). Percent figures are dropped first. The label is the text before them.
// - A line with no figures, indented deeper than the row above it, continues that row's label
//   (unless that row is a subtotal). Otherwise it starts the label of the next row, or, in a table
//   with headings, a line starting in the first column is a heading and belongs to no row (except
//   a line starting "Total", which is the first part of a wrapped total row's label).
// - Subtotal rows (`subtotal`) are checked: each must equal the sum of the rows since the previous
//   heading or subtotal, within the book's rounding, or the table is refused. They are not lines.
// - Rows with fewer figures than the table prints are refused unless the table allows it
//   (`short`, only for tables read from their last column, whose subtotals check every group).
// - The table ends at the row whose label (footnote markers removed) matches `end`; a page that
//   continues the table ends at its last row. The page number printed at the foot is passed over.
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

const SUPERSCRIPTS = /[⁰¹²³⁴⁵⁶⁷⁸⁹˒]/g;

/** "$1,234", "-$65,717", "($73,001,752)", "1,234,567" (grouped), "$–", "–" or "-". */
const MONEY = /^(\(?-?\$?-?\d{1,3}(,\d{3})+\)?|\(?-?\$\d[\d,]*\)?|-?\$?[–-])$/;
/** "1,286.00", "12.50", "–" or "-" (FTE are printed to hundredths). */
const FTE = /^(-?[\d,]*\d\.\d\d|[–-])$/;
/** A percent figure printed as one word ("11.5%", "–%", "1,042.0%"). */
const PERCENT = /^(-?[\d,]*\.?\d+%|[–-]%)$/;
/** A number printed before a lone "%" ("3.8 %"). */
const NUMBER = /^-?[\d,]*\.?\d+$/;

export interface RowTableSpec {
  /** The lowest line of the column header, on every page the table covers; rows start below it. */
  start: RegExp;
  /** The total row's label (footnote markers removed); it closes the table. */
  end: RegExp;
  kind: "money" | "fte";
  /**
   * How many figures each row prints, or "last" where rows print a varying number of figures and
   * the column read is the last one (By Fund and Activity's total column; the letter's one column).
   */
  figures: number | "last";
  /** 0-based column read, when `figures` is a number. */
  column?: number;
  /**
   * Strip footnote markers from labels before naming and matching: digits after the last word
   * ("Police6 7", "Services5,10"); "glued" only digits written onto the last word ("CRVA3"), for
   * tables whose labels may end in a number of their own ("CharMeck 311").
   */
  footnotes?: boolean | "glued";
  /** Lines starting in the first column with no figures are headings (the revenue tables). */
  headings?: boolean;
  /** Subtotal rows, checked against the rows of their group and left out of the lines. */
  subtotal?: RegExp;
  /** Rows left out without a check (a subtotal of several groups). */
  skip?: RegExp;
  /** Allow rows printing fewer figures than `figures` (blank cells); needs `subtotal`. */
  short?: boolean;
  /**
   * FTE figures may carry a footnote marker set as a plain digit after the hundredths ("12.001" is
   * 12.00 with footnote 1: the books print FTE to hundredths, and pdfplumber reads the marker on its
   * own raised line).
   */
  figureFootnotes?: boolean;
  /**
   * Subtotals the book misprints, accepted only at exactly the printed figure (the place file says
   * so in the snapshot's notes). The total row is still checked against every line.
   */
  misprintedSubtotals?: { label: RegExp; printed: number }[];
}

export interface BookRow {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The label with footnote markers removed (when the table has them). */
  clean: string;
  /** The column's figure; null for a dash. */
  value: number | null;
  /** The figure as printed. */
  figure: string;
  page: number;
  pageLabel: string;
  role: "item" | "subtotal" | "skip" | "total";
}

interface OpenRow {
  label: string;
  indent: number;
  figures: string[];
  page: number;
  pageLabel: string;
}

/** The label with footnote markers removed: superscripts, and digits after the last word. */
export function cleanLabel(label: string, footnotes: boolean | "glued"): string {
  let text = label.replace(SUPERSCRIPTS, "").replace(/\s+/g, " ").trim();
  if (footnotes === "glued") text = text.replace(/(?<=[A-Za-z])\d{1,2}(?:,\d{1,2})*$/, "");
  else if (footnotes)
    text = text.replace(/(?<=[A-Za-z)'’-])\s?,?\s?\d{1,2}(?:\s?[, ]\s?\d{1,2})*$/, "");
  return text.replace(/[\s,]+$/, "").trim();
}

/** Split a line into its label and figures (left to right), percent figures dropped. */
export function splitRow(
  text: string,
  kind: RowTableSpec["kind"],
  max: number | "last",
  figureFootnotes = false,
): { label: string; figures: string[]; indent: number } {
  const indent = text.length - text.trimStart().length;
  // Two money figures printed without a space between them ("$368,376,608$380,566,561").
  const spaced = kind === "money" ? text.replace(/(\d)(-?\$)/g, "$1 $2") : text;
  const words = spaced.trim().split(/\s+/);
  // Drop percent figures: "11.5%", "–%", and "3.8" followed by a lone "%".
  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = itemAt(words, i);
    if (PERCENT.test(w)) continue;
    if (NUMBER.test(w) && words[i + 1] === "%") {
      i++; // "3.8 %"
      continue;
    }
    if (w === "%" && kept.length > 0 && NUMBER.test(itemAt(kept, -1))) {
      kept.pop();
      continue;
    }
    // A footnote marker printed after a money figure inside the row ("$218,490 2", "-3" for a
    // dash with marker 3): money figures carry "$" or digit groups, so a lone one- or two-digit
    // word after one is the marker, not a figure.
    if (kind === "money" && kept.length > 0 && MONEY.test(itemAt(kept, -1))) {
      if (/^\d{1,2}$/.test(w)) continue;
      if (/^[–-]\d{1,2}$/.test(w)) {
        kept.push(w.charAt(0));
        continue;
      }
    }
    kept.push(w);
  }
  const figures: string[] = [];
  const test = kind === "money" ? MONEY : FTE;
  while (kept.length > 0 && (max === "last" || figures.length < max)) {
    const last = itemAt(kept, -1);
    let word = kind === "fte" ? last.replace(SUPERSCRIPTS, "") : last;
    if (kind === "fte" && figureFootnotes) word = word.replace(/^(-?[\d,]*\d\.\d\d)\d{1,2}$/, "$1");
    if (word === "") {
      kept.pop(); // a footnote superscript standing alone ("12.00 ²")
      continue;
    }
    if (!test.test(word)) break;
    figures.unshift(word);
    kept.pop();
  }
  // A label ending in a hyphen ("Services Provided -") is not a row of dashes: dashes alone count
  // as figures only when the row prints the table's full number of them.
  const dash = (f: string) => /^-?\$?[–-]$/.test(f);
  if (figures.length > 0 && figures.every(dash) && (max === "last" || figures.length < max))
    return { label: [...kept, ...figures].join(" "), figures: [], indent };
  return { label: kept.join(" "), figures, indent };
}

/** The money or FTE value of a printed figure; null for a dash. */
export function valueOf(figure: string, kind: RowTableSpec["kind"]): number | null {
  if (/^-?\$?[–-]$/.test(figure)) return null;
  const digits = figure.replace(/[()$-]/g, "");
  const grouped = kind === "money" ? /^\d{1,3}(,\d{3})*$/ : /^\d{1,3}(,\d{3})*\.\d\d$/;
  if (!grouped.test(digits)) throw new Error(`not a ${kind} figure: ${figure}`);
  return figureValue(figure.replace(/^-\$/, "-").replace(/^\(\$/, "("));
}

const FOLIO = /^\s*(\d{1,3}|[ivxl]{1,5})\s*$/i;

/** The page number printed at the foot of a PDF page ("printed page 12", "printed page iii"). */
export function folio(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .filter((l) => l.trim() !== "");
  const last = lines.at(-1) ?? "";
  if (!FOLIO.test(last)) throw new Error(`${doc} p${page}: no page number at the foot`);
  return `printed page ${last.trim()}`;
}

function slack(kind: RowTableSpec["kind"], n: number): number {
  return (kind === "money" ? 1 : 0.01) * ((n + 1) / 2) + 1e-9;
}

/** The rows of a table that may run over several pages, subtotals checked. */
export function readRows(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  spec: RowTableSpec,
): BookRow[] {
  const max = spec.figures;
  const column = max === "last" ? null : (spec.column ?? max - 1);
  if (spec.short && (max === "last" || column !== max - 1 || !spec.subtotal))
    throw new Error(
      "short rows are allowed only when the last column is read and groups are checked",
    );
  const rows: BookRow[] = [];
  let group: number[] = [];
  let done = false;

  const close = (open: OpenRow | null) => {
    if (!open || done) return;
    const label = open.label.replace(/\s+/g, " ").trim();
    if (label === "") throw new Error(`${doc} p${open.page}: a row of figures has no label`);
    const clean = cleanLabel(label, spec.footnotes ?? false);
    const n = open.figures.length;
    if (max !== "last" && n !== max && !(spec.short && n >= 1))
      throw new Error(`${doc} p${open.page}: "${label}" has ${n} figures, expected ${max}`);
    const figure = (
      column === null || n < (max as number) ? open.figures.at(-1) : open.figures[column]
    ) as string;
    const value = valueOf(figure, spec.kind);
    const base = { label, clean, value, figure, page: open.page, pageLabel: open.pageLabel };
    if (spec.end.test(clean)) {
      if (spec.misprintedSubtotals?.length) {
        const all = rows.filter((r) => r.role === "item").reduce((a, r) => a + (r.value ?? 0), 0);
        const items = rows.filter((r) => r.role === "item").length;
        if (Math.abs(all - (value ?? 0)) > slack(spec.kind, items))
          throw new Error(
            `${doc} p${open.page}: "${label}" is ${value}, its rows add up to ${all}`,
          );
      }
      rows.push({ ...base, role: "total" });
      done = true;
    } else if (spec.subtotal?.test(clean)) {
      const sum = group.reduce((a, b) => a + b, 0);
      const misprint = spec.misprintedSubtotals?.some(
        (m) => m.label.test(clean) && m.printed === value,
      );
      if (!misprint && Math.abs(sum - (value ?? 0)) > slack(spec.kind, group.length))
        throw new Error(
          `${doc} p${open.page}: subtotal "${label}" is ${value}, its ${group.length} rows add up to ${sum}`,
        );
      rows.push({ ...base, role: "subtotal" });
      group = [];
    } else if (spec.skip?.test(clean)) {
      rows.push({ ...base, role: "skip" });
    } else {
      rows.push({ ...base, role: "item" });
      group.push(value ?? 0);
    }
  };

  for (const page of pages) {
    if (done) throw new Error(`${doc}: the table ended before page ${page}`);
    const pageLabel = folio(ctx, doc, page);
    const lines = ctx.pageText(doc, page).split("\n");
    const startAt = lines.findIndex((l) => spec.start.test(l));
    if (startAt < 0) throw new Error(`${doc} p${page}: table header ${spec.start} not found`);
    // The page number printed at the foot; a number on a line of its own elsewhere is text ("311").
    const foot = lines.reduce((last, l, i) => (l.trim() !== "" ? i : last), -1);
    let open: OpenRow | null = null;
    let pending = "";
    let pendingIndent = 0;
    for (const [i, text] of lines.entries()) {
      if (i <= startAt) continue;
      if (done) break;
      if (text.trim() === "" || (i === foot && FOLIO.test(text))) continue;
      const split = splitRow(text, spec.kind, max, spec.figureFootnotes ?? false);
      if (split.figures.length === 0) {
        const subtotalAbove = open !== null && spec.subtotal?.test(cleanLabel(open.label, true));
        if (pending !== "") pending = `${pending} ${split.label}`;
        else if (open && !subtotalAbove && split.indent > open.indent)
          open.label = `${open.label} ${split.label}`;
        else if (spec.headings && split.indent === 0 && !/^Total\b/.test(split.label)) {
          close(open);
          open = null;
          group = [];
        } else {
          close(open);
          open = null;
          pending = split.label;
          pendingIndent = split.indent;
        }
        continue;
      }
      close(open);
      open = {
        label: [pending, split.label].filter((s) => s !== "").join(" "),
        indent: pending !== "" ? pendingIndent : split.indent,
        figures: split.figures,
        page,
        pageLabel,
      };
      pending = "";
      // A total row is closed at once, so notes printed below the table never join its label.
      if (spec.end.test(cleanLabel(open.label, spec.footnotes ?? false))) {
        close(open);
        open = null;
      }
    }
    close(open);
  }
  if (!done) throw new Error(`${doc}: total row ${spec.end} not found`);
  return rows;
}

export interface BookTableMeta extends Omit<TableMeta, "page" | "pageLabel"> {
  pages: number[];
  columnLabel: string;
  spec: RowTableSpec;
}

function lineFrom(meta: BookTableMeta, row: BookRow): BudgetLine {
  const { name, key } = normalizeLabel(row.clean, meta.aliases);
  return {
    key,
    name,
    original: row.label,
    amount: row.value as number,
    receipt: {
      doc: meta.doc,
      page: row.page,
      pageLabel: row.pageLabel,
      table: meta.title,
      row: row.label,
      column: meta.columnLabel,
    },
  };
}

/** The value of one row, with its receipt. */
export function rowValue(meta: BookTableMeta, row: BookRow): BudgetValue {
  if (row.value === null) throw new Error(`${meta.id}: "${row.label}" prints a dash`);
  return { amount: row.value, receipt: lineFrom(meta, row).receipt };
}

/**
 * A table from a book: its item rows (those `pick` keeps, all by default) as lines, its total row
 * as the total. A row printing a dash or zero in the column is left out (no budget that year).
 */
export function bookTable(
  ctx: PlaceContext,
  meta: BookTableMeta,
  pick: (row: BookRow, index: number, rows: BookRow[]) => boolean = (r) => r.role === "item",
  total?: (rows: BookRow[]) => BookRow,
): BudgetTable {
  const rows = readRows(ctx, meta.doc, meta.pages, meta.spec);
  const totalRow = total ? total(rows) : rows.find((r) => r.role === "total");
  if (!totalRow) throw new Error(`${meta.id}: no total row`);
  const lines = rows
    .filter((r, i, all) => pick(r, i, all))
    .filter((r) => r.value !== null && r.value !== 0)
    .map((r) => lineFrom(meta, r));
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: rowValue(meta, totalRow),
    lines,
  };
}

/** Rows of a table, for a figure printed in it (the General Fund's row of By Fund and Activity). */
export function bookRows(ctx: PlaceContext, meta: BookTableMeta): BookRow[] {
  return readRows(ctx, meta.doc, meta.pages, meta.spec);
}
