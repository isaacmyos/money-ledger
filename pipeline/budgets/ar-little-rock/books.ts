// Readers for the City of Little Rock's budget documents: the annual operating budget books
// (Department of Finance) and the City Manager's budget presentation to the Board of Directors.
//
// The tables are read with the shared layout reader (lib/layout.ts) from pdftotext -layout text,
// with three features of these documents handled here, openly:
//
// - The percent-change columns print "N/A" where there is no prior year ("911 Emergency
//   Communications ... 4,758,621 N/A"). The shared reader takes figures from the right end of a
//   line and stops at "N/A", so such a row would lose all its figures. "N/A" standing alone as the
//   last word of a line is read as a dash (no figure); it is never in a column this place reads.
// - The presentation slides number their rows ("1 General Property Taxes $ 39,091,658 ...",
//   "23 Total Expenditures ..."). With `rowNumbers`, a row number of one or two digits at the start
//   of a line is dropped, so the label is the department's name; a label wrapped onto the line
//   above joins it as usual ("EXECUTIVE ADMINISTRATION - GENERAL" + "AND EMPLOYEE BENEFITS").
// - The ClearGov-built 2026 book splits a table across pages, with a different header line on each
//   page; each page of a table therefore names its own `start` pattern.
//
// Nothing here changes a figure: a table's lines must still add up to its printed total, and every
// figure is confirmed by the pdfplumber second reading on the same page.
import type { BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { cellValue, parseLayoutTable, type LayoutRow } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

export interface TablePage {
  page: number;
  pageLabel: string;
  /** The line just above the table's first row on this page. */
  start: RegExp;
}

export interface BookTableSpec extends TableMeta {
  /** The first page, then any pages the table continues on. */
  pages: TablePage[];
  /** The total row (on the last page). */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** The 0-based column read, and its header as printed. */
  column: number;
  columnLabel: string;
  /** Lines inside the table that are not rows: subtotals, headings, repeated headers, footers. */
  skip?: RegExp;
  /** The slides number their rows; drop the number. */
  rowNumbers?: boolean;
  /** A label wraps onto the lines below its row (the draft decks), not above it. */
  wrapAfter?: boolean;
}

/** The page text as the layout reader should see it (see the header). */
/**
 * Labels that end in a number ("Salary Reimbursement 911"): the layout reader would take the number
 * for a figure. Their digits are swapped for fullwidth digits while the page is read and swapped
 * back in the label (`restoreLabel`).
 */
const LABEL_NUMBERS = [/\bSalary Reimbursement 911\b/];

const toFullwidth = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0xff10 + Number(d)));

/** A label as printed: fullwidth digits back to ASCII. */
export function restoreLabel(label: string): string {
  return label.replace(/[\uff10-\uff19]/g, (d) => String(d.charCodeAt(0) - 0xff10));
}

/** A row: its label, then two or more spaces, then only figures to the end of the line. */
const ROW_WITH_FIGURES = /^(.*?\S)(\s{2,}[\s$(),.%\d-]*\d[\s$(),.%\d-]*)$/;

/**
 * The draft decks wrap a long label onto the lines below its row ("1 Executive Administration -
 * General  $42,053,625 ..." over "and Employee Benefits"). Such a line (no digits, at most 40
 * characters, not a heading ending in ":") is joined to the label of the row above it; longer lines
 * are notes and stay where they are.
 */
function joinLabelsBelow(lines: string[]): string[] {
  const out = [...lines];
  let row = -1;
  for (let i = 0; i < out.length; i++) {
    const line = itemAt(out, i);
    if (line.trim() === "") continue;
    if (ROW_WITH_FIGURES.test(line)) {
      row = i;
      continue;
    }
    const text = line.trim();
    if (row >= 0 && !/\d/.test(text) && text.length <= 40 && !text.endsWith(":")) {
      const m = ROW_WITH_FIGURES.exec(itemAt(out, row));
      if (m) {
        out[row] = `${m[1]} ${text}${m[2]}`;
        out[i] = "";
        continue;
      }
    }
    row = -1;
  }
  return out;
}

export function preparePageText(text: string, rowNumbers = false, wrapAfter = false): string {
  const raw = text.split("\n");
  const lines = (wrapAfter ? joinLabelsBelow(raw) : raw).map((line) => {
    let out = line.replace(/(\s)N\/A\s*$/, "$1-");
    for (const re of LABEL_NUMBERS) out = out.replace(re, (m) => toFullwidth(m));
    if (rowNumbers) out = out.replace(/^(\s*)\d{1,2}\s+(?=\S)/, "$1");
    return out;
  });
  // A wrapped label that breaks after its hyphen ("ALL OTHER -" over "INTERGOVERNMENTAL") would
  // read as a label with one dash figure: join it to the next line, a label without figures too.
  for (let i = 0; i + 1 < lines.length; i++) {
    const line = itemAt(lines, i);
    const next = itemAt(lines, i + 1);
    if (/^\s*[A-Za-z][^\d]*\s-\s*$/.test(line) && /[A-Za-z]/.test(next) && !/\d/.test(next)) {
      lines[i] = `${line.trimEnd()} ${next.trim()}`;
      lines[i + 1] = "";
    }
  }
  return lines.join("\n");
}

/** The rows of one page of a table; the last row is the total when `last`. */
export function pageRows(text: string, spec: BookTableSpec, page: TablePage, last: boolean) {
  return parseLayoutTable(preparePageText(text, spec.rowNumbers, spec.wrapAfter), {
    start: page.start,
    end: spec.end,
    columns: spec.columns,
    ...(spec.skip ? { skip: spec.skip } : {}),
    continues: !last,
  }).map((r) => ({ ...r, label: restoreLabel(r.label) }));
}

/** A table with receipts: every line cites the page it is printed on. */
export function bookTable(ctx: PlaceContext, spec: BookTableSpec): BudgetTable {
  const lines: BudgetTable["lines"] = [];
  let totalRow: LayoutRow | null = null;
  let totalPage: TablePage | null = null;
  for (const [i, p] of spec.pages.entries()) {
    const last = i === spec.pages.length - 1;
    const rows = pageRows(ctx.pageText(spec.doc, p.page), spec, p, last);
    const meta: TableMeta = { ...spec, page: p.page, pageLabel: p.pageLabel };
    for (const row of last ? rows.slice(0, -1) : rows) {
      const value = cellValue(row, spec.column);
      if (value === null || value === 0) continue;
      lines.push(lineOf(meta, row.label, value, spec.columnLabel));
    }
    if (last) {
      totalRow = rows.at(-1) ?? null;
      totalPage = p;
    }
  }
  if (!totalRow || !totalPage) throw new Error(`${spec.id}: no total row`);
  const total = cellValue(totalRow, spec.column);
  if (total === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: {
      amount: total,
      receipt: {
        doc: spec.doc,
        page: totalPage.page,
        pageLabel: totalPage.pageLabel,
        table: spec.title,
        row: totalRow.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}

/**
 * One row's figure in the table's column: a subtotal the table prints inside it ("Sub-total
 * Other Operating Funds"), read on the page the table ends on. The row must be printed once.
 */
export function bookRow(
  ctx: PlaceContext,
  spec: BookTableSpec,
  row: RegExp,
  /** The lines to pass over while looking (the table's own `skip` would hide the subtotal). */
  skip?: RegExp,
): BudgetValue {
  const page = spec.pages.at(-1);
  if (!page) throw new Error(`${spec.id}: no page`);
  const { skip: _tableSkip, ...rest } = spec;
  const rows = pageRows(
    ctx.pageText(spec.doc, page.page),
    skip ? { ...rest, skip } : rest,
    page,
    true,
  ).filter((r) => row.test(r.label));
  const found = rows[0];
  if (rows.length !== 1 || !found)
    throw new Error(`${spec.id}: ${rows.length} rows match ${row}, expected 1`);
  const amount = cellValue(found, spec.column);
  if (amount === null) throw new Error(`${spec.id}: ${row} prints a dash`);
  return {
    amount,
    receipt: {
      doc: spec.doc,
      page: page.page,
      pageLabel: page.pageLabel,
      table: spec.title,
      row: found.label,
      column: spec.columnLabel,
    },
  };
}
