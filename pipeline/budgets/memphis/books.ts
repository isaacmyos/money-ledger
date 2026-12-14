// Readers for the City of Memphis's budget books (see ./documents.ts).
//
// Two kinds of book:
// - The adopted budget books (FY 2024, FY 2025, FY 2027), printed from the City's digital budget
//   book: summary tables with a "Category" or "Name" column and four figure columns (two years
//   back actual, last year adopted, last year estimated, budget year adopted), figures with "$".
// - The Mayor's proposed operating budgets (FY 2022, FY 2025, FY 2027), printed from the City's
//   financial system: "Exhibit" pages with four figure columns (actual, adopted budget, forecast,
//   proposed), figures without "$" and negatives in parentheses.
//
// A row's label may wrap over several lines, before or around the line that holds its figures
// ("Sewer Treatment & Collection -" / "Operating Fund" / figures). The shared layout reader would
// take the trailing "-" of such a label for a dash figure, so this reader treats a line whose only
// "figures" are dashes, fewer than the table's columns, as label text. Every other line must hold
// no figure (label text) or exactly the table's number of figures; anything else stops the place.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const DASH = /^[-–—]$/;
/** Running feet of the books, never table rows. */
const FOOTER =
  /(\| Memphis\s+Page \d+$|Budget Book 20\d\d\s+Page \d+$|FISCAL YEAR\s+ADOPTED OPERATING BUDGET|^\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d\d|Page \d+ of \d+$)/;

export interface Row {
  label: string;
  figures: string[];
  page: number;
  line: number;
}

export interface Span {
  page: number;
  /** The column-header line just above the first row on this page. */
  start: RegExp;
}

export interface TableRead {
  rows: Row[];
  total: Row;
}

function split(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/**
 * The rows of a table that starts after `start` on the first span's page and may run on to later
 * spans' pages; the row whose label matches `end` is the total, and closes the table.
 */
export function readTable(
  pageText: (page: number) => string,
  spans: Span[],
  end: RegExp,
  columns: number,
  skip?: RegExp,
): TableRead {
  const rows: Row[] = [];
  let pending = "";
  for (const span of spans) {
    const lines = pageText(span.page).split("\n");
    const startAt = lines.findIndex((l) => span.start.test(l.trim()));
    if (startAt < 0) throw new Error(`p${span.page}: table header ${span.start} not found`);
    for (const [i, raw] of lines.entries()) {
      const text = raw.trim();
      if (i <= startAt || text === "" || FOOTER.test(text) || skip?.test(text)) continue;
      const { label, figures } = split(text);
      // A subtotal or section heading the table passes over, matched by its label.
      if (skip?.test(label)) continue;
      if (
        figures.length === 0 ||
        (label !== "" && figures.length < columns && figures.every((f) => DASH.test(f)))
      ) {
        pending = pending ? `${pending} ${text}` : text;
        continue;
      }
      if (figures.length !== columns)
        throw new Error(
          `p${span.page} line ${i + 1} ("${text}") has ${figures.length} figures, expected ${columns}`,
        );
      const full = [pending, label].filter((s) => s !== "").join(" ");
      pending = "";
      if (full === "") throw new Error(`p${span.page} line ${i + 1} has figures but no label`);
      const row = { label: full, figures, page: span.page, line: i + 1 };
      if (end.test(full)) return { rows, total: row };
      rows.push(row);
    }
    if (pending !== "")
      throw new Error(`p${span.page}: label text "${pending}" has no figures before the page ends`);
  }
  throw new Error(`total row ${end} not found on p${spans.map((s) => s.page).join(", p")}`);
}

/** The figure in column `index` (0-based), or null for a dash. */
export function cell(row: Row, index: number): number | null {
  const f = row.figures[index];
  if (f === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(f);
}

export interface TableSpec {
  id: string;
  title: string;
  measure: TableMeta["measure"];
  scope: TableMeta["scope"];
  dimension: TableMeta["dimension"];
  basisKey: string;
  spans: Span[];
  end: RegExp;
  skip?: RegExp;
  /** Figures per row. */
  columns?: number;
  /** 0-based figure column, and its header as printed. */
  column: number;
  columnLabel: string;
  precision?: number;
  /**
   * A prefix the book prints before each name ("Division - ", an account number "430 "): the line's
   * name drops it (an alias per label), so the same division or source lines up across books. The
   * printed label is kept as the line's `original`.
   */
  dropPrefix?: RegExp;
}

/** "printed page 113" from the book's own running foot, or the PDF index where it prints none. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page);
  const m =
    text.match(/\| Memphis\s+Page (\d+)\s*$/m) ??
    text.match(/Budget Book 20\d\d\s+Page (\d+)\s*$/m) ??
    text.match(/^\s*(\d+) • 20\d\d FISCAL YEAR/m) ??
    text.match(/ADOPTED OPERATING BUDGET • (\d+)\s*$/m) ??
    text.match(/Page (\d+) of \d+\s*$/m);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** A table with receipts: each line cites the page it is printed on. */
export function bookTable(ctx: PlaceContext, doc: string, spec: TableSpec): BudgetTable {
  const read = readTable(
    (p) => ctx.pageText(doc, p),
    spec.spans,
    spec.end,
    spec.columns ?? 4,
    spec.skip,
  );
  const aliases: Record<string, string> = {};
  if (spec.dropPrefix)
    for (const r of read.rows) {
      const tidy = tidyName(r.label);
      const name = tidy.replace(spec.dropPrefix, "").trim();
      if (name !== tidy) aliases[tidy] = name;
    }
  const meta = (page: number): TableMeta => ({
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision ?? 1,
    doc,
    page,
    pageLabel: pageLabelOf(ctx, doc, page),
    title: spec.title,
    aliases,
  });
  const lines: BudgetLine[] = [];
  for (const r of read.rows) {
    const v = cell(r, spec.column);
    if (v === null || v === 0) continue;
    lines.push(lineOf(meta(r.page), r.label, v, spec.columnLabel));
  }
  const total = cell(read.total, spec.column);
  if (total === null) throw new Error(`${doc} ${spec.id}: the total row prints a dash`);
  const t = lineOf(meta(read.total.page), read.total.label, total, spec.columnLabel);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision ?? 1,
    title: spec.title,
    total: { amount: total, receipt: t.receipt },
    lines,
  };
}
