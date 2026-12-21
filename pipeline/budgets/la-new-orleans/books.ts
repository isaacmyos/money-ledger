// Readers for the City of New Orleans's annual operating budget books (Chief Administrative
// Office, Budget). The Proposed and Adopted books for 2021 to 2024 print the same summary tables in
// whole dollars, each under a two-line column header: the stage words ("Actual Adopted Proposed
// Adopted") above the years ("2022 2023 2024 2024"), sometimes with "Dollar Change" and "Percent
// Change" columns to the right:
//
// - "Total Revenues by Fund" and "Total Expenditures by Fund Source" (a row per fund);
// - "Statement of Revenues, General Fund" (revenue by source over three pages, with a subtotal for
//   each category: "Total Taxes", "Total Licenses & Permits" ... to "Total General Fund");
// - "Total Departmental Expenditures - General Fund" and "- Non-General Fund", and "Total
//   Expenditures by Department" (all funds), a row per department over two pages;
// - "Detailed Personnel Schedule by Department - General Fund", "- Non-General Fund" and "Total
//   Detailed Personnel Schedule by Department" (adopted books only).
//
// Labels too long for their cell wrap onto two lines. Where the label is centred on its row, the
// figures stand on a line of their own between the label's two halves ("Department of Code" /
// figures / "Enforcement"); where it is set at the top, the first half stands alone above the row
// ("Chief Administrative" / "Office  49,606,464 ..."). A row with no label of its own takes the
// line above and the line below; a row with a label takes the lines above it. The checks require
// each table's lines to add up to its printed total, which is how a misread row shows.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "-", "12.94%", "-%". */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—]%?)$/;

export interface Row {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The row's own label, on the line with the figures ("" for a centred label). */
  own: string;
  figures: string[];
  page: number;
  /** 1-based line number within the page text. */
  line: number;
}

function split(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0) {
    const word = itemAt(words, -1).replace(/\$/g, "");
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

const FOOTER = /^\s*Page \d+\s*$/;

/** The printed folio at the foot of a page ("Page 111"), or null. */
export function folioOf(pageText: string): string | null {
  const m = [...pageText.matchAll(/^\s*Page (\d+)\s*$/gm)].at(-1);
  return m ? itemAt(m, 1) : null;
}

export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const folio = folioOf(ctx.pageText(doc, page));
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

export interface ReadSpec {
  /** A pattern the page's text above the first row must match (title and column header). */
  header: RegExp;
  /** The last header line: rows start on the line after the first line matching it. */
  start: RegExp;
  /** The total row's label; it closes the table on the last page. */
  end: RegExp;
  /** How many figures every row prints. */
  columns: number;
}

/**
 * The rows of a table printed on `pages` (a table runs on to the next page under the same header),
 * the total row last. Throws when a page lacks the header, a row has the wrong number of figures,
 * or the total row is missing.
 */
export function readRows(
  ctx: PlaceContext,
  doc: string,
  pages: readonly number[],
  spec: ReadSpec,
): Row[] {
  const rows: Row[] = [];
  for (const [n, page] of pages.entries()) {
    const last = n === pages.length - 1;
    const lines = ctx.pageText(doc, page).split("\n");
    const startAt = lines.findIndex((l) => spec.start.test(l));
    if (startAt < 0) throw new Error(`${doc} p${page}: table header ${spec.start} not found`);
    const head = lines
      .slice(0, startAt + 1)
      .join(" ")
      .replace(/\s+/g, " ");
    if (!spec.header.test(head))
      throw new Error(`${doc} p${page}: the header does not match ${spec.header}: "${head}"`);
    let pending: string[] = [];
    let closed = false;
    for (let i = startAt + 1; i < lines.length; i++) {
      const text = itemAt(lines, i);
      if (text.trim() === "" || FOOTER.test(text)) continue;
      const { label, figures } = split(text);
      if (figures.length === 0) {
        pending.push(label);
        continue;
      }
      if (figures.length !== spec.columns)
        throw new Error(
          `${doc} p${page} line ${i + 1} ("${text.trim()}") has ${figures.length} figures, expected ${spec.columns}`,
        );
      const parts = [...pending];
      pending = [];
      if (label === "") {
        // A centred label: its second half is the next line, which prints no figures.
        let j = i + 1;
        while (j < lines.length && itemAt(lines, j).trim() === "") j++;
        const next = lines[j];
        if (next !== undefined && !FOOTER.test(next) && split(next).figures.length === 0) {
          parts.push(next.trim());
          i = j;
        }
      } else parts.push(label);
      const joined = parts.join(" ").replace(/\s+/g, " ").trim();
      if (joined === "") throw new Error(`${doc} p${page} line ${i + 1} has figures but no label`);
      rows.push({ label: joined, own: label, figures, page, line: i + 1 });
      if (last && spec.end.test(joined)) {
        closed = true;
        break;
      }
    }
    if (last && !closed) throw new Error(`${doc} p${page}: total row ${spec.end} not found`);
  }
  return rows;
}

export interface TableRead extends ReadSpec {
  pages: readonly number[];
  /** 0-based index of the budget column among the row's figures. */
  column: number;
  /** The budget column's header as printed ("Adopted 2024"). */
  columnLabel: string;
  /** Only rows whose own label matches this are lines (the category subtotals of a statement). */
  lines?: RegExp;
  /** Rows that are subtotals, not lines. */
  subtotal?: RegExp;
}

/**
 * A table: every row except the total (or, with `lines`, only the rows it selects) is a line;
 * rows printing a dash or zero in the budget column are left out (no budget that year).
 */
export function readTable(
  ctx: PlaceContext,
  meta: Omit<TableMeta, "page" | "pageLabel">,
  spec: TableRead,
): BudgetTable {
  const rows = readRows(ctx, meta.doc, spec.pages, spec);
  const total = itemAt(rows, -1);
  const at = (row: Row) => {
    const figure = row.figures[spec.column];
    if (figure === undefined) throw new Error(`"${row.label}" has no column ${spec.column}`);
    return figureValue(figure.replace(/%$/, ""));
  };
  const metaFor = (page: number): TableMeta => ({
    ...meta,
    page,
    pageLabel: pageLabelOf(ctx, meta.doc, page),
  });
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    if (spec.lines && !spec.lines.test(row.own)) continue;
    if (spec.subtotal?.test(row.label)) continue;
    const value = at(row);
    if (value === null || value === 0) continue;
    lines.push(lineOf(metaFor(row.page), row.label, value, spec.columnLabel));
  }
  const amount = at(total);
  if (amount === null) throw new Error(`${meta.id}: the total row prints a dash`);
  const totalLine = lineOf(metaFor(total.page), total.label, amount, spec.columnLabel);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount, receipt: totalLine.receipt },
    lines,
  };
}
