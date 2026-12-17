// Readers for the City of Sioux Falls' budget books (see ./documents.ts).
//
// The books come in two typesettings:
// - 2022 to 2025 (InDesign books): the "All Funds Breakdown by Category" page prints revenue and
//   expenditure by category with a column per fund group and a "Total Revenue" / "Total
//   Expenditures" column; the "General Fund (Expenditures by Department Comparison)" page prints
//   four years and the change in dollars and percent, under department-group headings ("General
//   Government:") with subtotals; "Fulltime Positions by Department" prints new-position columns
//   that are blank where none were added, and the budget year's count last.
// - 2026 and 2027 (ClearGov books printed to PDF): "All Funds Breakdown by Category" and the
//   General Fund Summary's tables print the budget year's column ("FY 2027 Budgeted") with labels
//   that may wrap onto the lines above their figures; "Full-Time Positions" prints the budget
//   year's count last.
//
// A line holds a label and, at its end, the row's figures. The reader takes one figure from each
// row: a fixed column counted from the left (`pick`), or the last figure (`pick: "last"`, for the
// positions tables, whose earlier columns are blank where nothing changed). A row whose number of
// figures is not one the table prints (`counts`) stops the place.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/**
 * A printed figure: "$1,234", "-$1,234", "(1,234)", "4.5%", or a dash for none. The 2023 book's
 * positions table marks positions added mid-year with an asterisk ("1*"); such a figure is
 * recognised as a figure so it does not join the label, but it is never read (pickFigure).
 */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?\*?|[-–—])$/;

export interface Row {
  label: string;
  figures: string[];
  page: number;
}

export function splitLine(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop(); // a lone "$" before its number
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** The ClearGov books' running foot: "2027 City of Sioux Falls Budget | Sioux Falls   Page 199". */
const FOOT = /Sioux Falls Budget \| Sioux Falls\s+Page \d+\s*$|^\s*PAGE \d+\b|^\s*\d+\s+[A-Z &]+$/;

export interface Span {
  page: number;
  pageLabel: string;
  /** The line just above the table's first row on this page. */
  start: RegExp;
}

export interface ReadSpec {
  spans: Span[];
  /** The total row's label: it closes the table. */
  end: RegExp;
  /** How many figures a row may print. */
  counts: number[];
  /** The figure to read: a 0-based column from the left, or the row's last figure. */
  pick: number | "last";
  /** Lines to pass over (headings, subtotals, notes); tested on the trimmed line. */
  skip?: RegExp;
  /**
   * Lines without figures are the start of a label wrapped onto the next line (ClearGov books).
   * When false they are headings and are dropped.
   */
  wrapped: boolean;
}

/** The table's rows, the total row last, from each span's start line. */
export function readRows(ctx: PlaceContext, doc: string, spec: ReadSpec): Row[] {
  const rows: Row[] = [];
  for (const [i, span] of spec.spans.entries()) {
    const last = i === spec.spans.length - 1;
    const lines = ctx.pageText(doc, span.page).split("\n");
    const startAt = lines.findIndex((l) => span.start.test(l.trim()));
    if (startAt < 0) throw new Error(`${doc} p${span.page}: header ${span.start} not found`);
    let pending = "";
    let closed = false;
    for (const text of lines.slice(startAt + 1)) {
      const trimmed = text.trim();
      if (trimmed === "" || FOOT.test(text) || spec.skip?.test(trimmed)) continue;
      const { label, figures } = splitLine(trimmed);
      if (figures.length === 0) {
        if (spec.wrapped) pending = pending ? `${pending} ${label}` : label;
        continue;
      }
      const full = [pending, label].filter((s) => s !== "").join(" ");
      pending = "";
      if (!spec.counts.includes(figures.length))
        throw new Error(
          `${doc} p${span.page}: "${trimmed}" has ${figures.length} figures, expected ${spec.counts.join(" or ")}`,
        );
      if (full === "") throw new Error(`${doc} p${span.page}: "${trimmed}" has no label`);
      rows.push({ label: full, figures, page: span.page });
      if (spec.end.test(full)) {
        closed = true;
        break;
      }
    }
    if (closed && !last)
      throw new Error(`${doc} p${span.page}: the table ends before its last page`);
    if (closed) return rows;
  }
  throw new Error(`${doc}: total row ${spec.end} not found`);
}

export function pickFigure(row: Row, pick: number | "last"): number | null {
  const figure = pick === "last" ? row.figures.at(-1) : row.figures[pick];
  if (figure === undefined) throw new Error(`"${row.label}" has no figure ${pick}`);
  if (figure.endsWith("*"))
    throw new Error(`"${row.label}": the figure read is marked "${figure}"`);
  return figureValue(figure);
}

/**
 * A table with receipts: one line per row (a dash or zero is left out: nothing budgeted), the total
 * from the last row. Each line cites the page it is printed on.
 */
export function bookTable(
  ctx: PlaceContext,
  meta: Omit<TableMeta, "page" | "pageLabel"> & { columnLabel: string },
  spec: ReadSpec,
): BudgetTable {
  const rows = readRows(ctx, meta.doc, spec);
  const pageLabel = (page: number) => spec.spans.find((s) => s.page === page)?.pageLabel ?? "";
  const metaAt = (page: number): TableMeta => ({ ...meta, page, pageLabel: pageLabel(page) });
  const totalRow = rows.at(-1);
  if (!totalRow) throw new Error(`${meta.id}: no rows`);
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    const value = pickFigure(row, spec.pick);
    if (value === null || value === 0) continue;
    lines.push(lineOf(metaAt(row.page), row.label, value, meta.columnLabel));
  }
  const total = pickFigure(totalRow, spec.pick);
  if (total === null) throw new Error(`${meta.id}: the total row prints a dash`);
  const at = metaAt(totalRow.page);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: {
      amount: total,
      receipt: {
        doc: at.doc,
        page: at.page,
        pageLabel: at.pageLabel,
        table: at.title,
        row: totalRow.label,
        column: meta.columnLabel,
      },
    },
    lines,
  };
}
