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

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const DASH = /^[-–—]$/;
/** Running feet of the books, never table rows. */
const FOOTER =
  /(\| Memphis\s+Page \d+$|Budget Book 20\d\d\s+Page \d+$|FISCAL YEAR\s+ADOPTED OPERATING BUDGET|^\d{1,2}\/\d{1,2}\/\d{2,4}\s+\d{1,2}:\d\d|Page \d+ of \d+$)/;

/** A row, with the line of the page its figures are printed on. */
export interface Row extends BookRow {
  line: number;
}

const split = (text: string) => splitFigures(text, FIGURE);

/**
 * The rows of a table that starts after `start` on the first span's page and may run on to later
 * spans' pages; the row whose label matches `end` is the total, and closes the table.
 */
export function readTable(
  pageText: (page: number) => string,
  spans: BookSpan[],
  end: RegExp,
  columns: number,
  skip?: RegExp,
): BookRead<Row> {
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

/** "printed page 113" from the book's own running foot, or the PDF index where it prints none. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page);
  const m =
    /\| Memphis\s+Page (\d+)\s*$/m.exec(text) ??
    /Budget Book 20\d\d\s+Page (\d+)\s*$/m.exec(text) ??
    /^\s*(\d+) • 20\d\d FISCAL YEAR/m.exec(text) ??
    /ADOPTED OPERATING BUDGET • (\d+)\s*$/m.exec(text) ??
    /Page (\d+) of \d+\s*$/m.exec(text);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** A table with receipts: each line cites the page it is printed on. */
export function bookTable(ctx: PlaceContext, doc: string, spec: BookTableSpec): BudgetTable {
  const read = readTable(
    (p) => ctx.pageText(doc, p),
    spec.spans,
    spec.end,
    spec.columns ?? 4,
    spec.skip,
  );
  return bookTableOf(read, spec, { doc, pageLabel: (page) => pageLabelOf(ctx, doc, page) });
}
