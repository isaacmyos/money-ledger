// Readers for the City of Oklahoma City's budget books (see ./documents.ts).
//
// Every book from FY 2022 to FY 2027, proposed or adopted, prints the same Financial Summaries
// section (B), each table with three year columns (two years back actual, last year adopted, the
// budget year's proposed or adopted) under a two-line header ("Actual / FY25", "Adopted / FY26",
// "Adopted / FY27"; "Proposed / FY27" in the City Manager's proposed book):
// - B-1, Consolidated Overview: Revenue and Expenditure Summary for All Funds (revenue by type,
//   expenditure by category, each with its total);
// - B-15 to B-17, Revenue Detail Table: the General Fund's operating revenue, source by source under
//   category headings, each category with a "Total ..." row;
// - B-30, Budgeted Positions by Department (five figure columns: three years, change, percent);
// - B-32, General Fund Budget by Department;
// - B-33 and B-34, Expenditure Summary Table: every appropriated fund, operating funds on one page
//   and non-operating funds on the next, with subtotals and two "Less Interfund Transfers" rows.
//
// A line holds a label and, at its end, the row's figures. Lines with no figure are headings (or
// a label that wraps onto the next line). A row with figures but not the table's number of them
// stops the place.
import type { BudgetTable } from "../../../schema/budgets.ts";
import {
  bookTableOf,
  type BookRead,
  type BookRow,
  type BookSpan,
  type BookTableSpec,
} from "../lib/book-table.ts";
import { splitFigures } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A figure, a dash, or "N/A" (printed in the percent column of the positions table). */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)%?\)?%?|[-–—]|N\/A)$/;

const split = (text: string) => splitFigures(text, FIGURE);

/** Running heads and feet: the folio ("B-33", or an unreadable folio) and "Table of Contents". */
const FURNITURE = /^(Table of Contents|[A-F]-\d+(\s+Table of Contents)?|\S{1,3}-\S{1,4})$/;

/**
 * The rows of a table from each span's start line to the row whose label matches `end` (the total,
 * which closes the table). Rows whose label matches `skip` (subtotals, headings) are passed over.
 */
export function readRows(
  pageText: (page: number) => string,
  spans: BookSpan[],
  end: RegExp,
  columns: number,
  skip?: RegExp,
): BookRead {
  const rows: BookRow[] = [];
  for (const span of spans) {
    const lines = pageText(span.page).split("\n");
    const startAt = lines.findIndex((l) => span.start.test(l.trim()));
    if (startAt < 0) throw new Error(`p${span.page}: table header ${span.start} not found`);
    let pending = "";
    for (const [i, raw] of lines.entries()) {
      const text = raw.trim();
      if (i <= startAt || text === "" || FURNITURE.test(text)) continue;
      const parts = split(text);
      let { label } = parts;
      const { figures } = parts;
      // A footnote mark printed after the label ("Less Interfund Transfers (1)") is label text.
      while (figures.length > columns && /^\(\d\)$/.test(figures[0] ?? ""))
        label = `${label} ${figures.shift()}`.trim();
      if (figures.length === 0) {
        if (skip?.test(text)) continue;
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
      const row = { label: full, figures, page: span.page };
      if (end.test(full)) return { rows, total: row };
      if (skip?.test(full)) continue;
      rows.push(row);
    }
  }
  throw new Error(`total row ${end} not found on p${spans.map((s) => s.page).join(", p")}`);
}

/** "printed page B-33" from the book's folio; the PDF index where the folio cannot be read. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  for (const l of lines.slice(-3).reverse()) {
    const m = /^([A-F]-\d+)(\s+Table of Contents)?$/.exec(l);
    if (m) return `printed page ${m[1]}`;
  }
  return `PDF page ${page} (the printed folio is in a font pdftotext cannot read)`;
}

export interface TableSpec extends BookTableSpec {
  /** Keep only rows whose label matches (the category totals of the revenue detail). */
  keep?: RegExp;
  /**
   * Name each line by the section it is printed in, for funds printed in two sections ("Hotel/Motel
   * Tax Fund*" under operating and again under non-operating funds): returns the name's suffix,
   * or null to keep the printed name. `printedTwice` says whether the table lists the fund twice.
   */
  section?: (row: BookRow, printedTwice: boolean) => string | null;
}

/** A fund's label without the stars that mark its footnotes. */
const bare = (r: BookRow) => r.label.replace(/\*+\s*$/, "").trim();

/** A fund printed in both sections is named by section (both of its lines, starred or not). */
function bySection(section: NonNullable<TableSpec["section"]>) {
  return (rows: readonly BookRow[]) => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(bare(r), (seen.get(bare(r)) ?? 0) + 1);
    return (r: BookRow) => {
      const suffix = section(r, (seen.get(bare(r)) ?? 0) > 1);
      return suffix === null ? null : `${bare(r)} (${suffix})`;
    };
  };
}

/** A table with receipts: each line cites the page it is printed on. */
export function bookTable(ctx: PlaceContext, doc: string, spec: TableSpec): BudgetTable {
  const read = readRows(
    (p) => ctx.pageText(doc, p),
    spec.spans,
    spec.end,
    spec.columns ?? 3,
    spec.skip,
  );
  return bookTableOf(read, spec, {
    doc,
    pageLabel: (page) => pageLabelOf(ctx, doc, page),
    keep: spec.keep,
    rename: spec.section && bySection(spec.section),
  });
}
