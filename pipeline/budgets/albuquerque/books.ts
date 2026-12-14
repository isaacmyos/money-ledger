// Readers for the City of Albuquerque's budget books (Department of Finance and Administrative
// Services, Office of Management and Budget): the Mayor's Proposed Budget and the Council's
// Approved Budget print the same consolidation tables, in thousands of dollars ($000's):
//
// - "COMBINED APPROPRIATIONS BY FUND GROUP AND DEPARTMENT - <EDITION> BUDGET FY/yy": a row per
//   department, nine columns (TOTAL after the interfund elimination, INTERFUND ELIMINATION,
//   COMBINED TOTAL, GENERAL FUND, the special revenue, debt service, enterprise and internal service
//   fund groups), a "Totals" row, an "Enterprise Interfund Debt Service" row and the "Grand Total".
// - "COMBINED REVENUES BY FUND GROUP AND SOURCE - ...": the same nine columns, revenue sources
//   under group headings (TAXES, INTERGOVERNMENTAL REVENUES, STATE SHARED REVENUE, ENTERPRISE
//   REVENUES, INTERFUND/INTERNAL SERVICE) with "TOTAL ..." subtotals, to TOTAL CURRENT RESOURCES,
//   then appropriated fund balance, adjustments and the GRAND TOTAL.
// - "CONSOLIDATED REVENUES, APPROPRIATIONS AND FUND BALANCES - ...": a row per fund, seven columns
//   (beginning balance, estimated revenue, APPROPRIATION, ...), fund-type subtotals, "Total All
//   Funds".
// - "FULL-TIME PERSONNEL COMPLEMENT BY DEPARTMENT": permanent full-time positions by fund, five
//   columns, the budget year's last, to "TOTAL EMPLOYMENT".
//
// Cells are placed by position where a row prints fewer figures than the table has columns (the
// FY 2027 Proposed Budget leaves Aviation's General Fund cell blank): each figure goes to the column
// whose right edge, taken from the table's total row, is nearest, and the reader stops if two
// figures fall in one column or one is far from every column. A row that prints every column is
// read left to right. Subtotal rows ("Totals", "TOTAL TAXES", "... Subtotal") are not lines; the
// checks require the lines to add up to the printed total, which is how a missed or doubled row
// shows.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { nameKey, tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "1,234", "(1,234)", "0", "-", "1.9%". */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

interface Token {
  text: string;
  /** Column just past the token's last character. */
  end: number;
}

export interface PositionalRow {
  /** The label as printed (one line). */
  label: string;
  /** One cell per column, left to right; null where the row prints nothing in that column. */
  cells: (string | null)[];
  /** 1-based line number in the page text. */
  line: number;
}

export interface ReadLine {
  kind: "row" | "text";
  text: string;
  label: string;
  figures: Token[];
  line: number;
}

/**
 * Split a line into its label (the words before the trailing figures) and its figures, taking at
 * most `maxFigures` from the right: a fund number ending a label ("Aviation Fund - 611",
 * "Senior Services Provider -250") stays in the label.
 */
export function splitLine(text: string, line: number, maxFigures = Infinity): ReadLine {
  const tokens: Token[] = [];
  for (const m of text.matchAll(/\S+/g))
    tokens.push({ text: m[0], end: (m.index ?? 0) + m[0].length });
  const figures: Token[] = [];
  while (tokens.length > 0 && figures.length < maxFigures) {
    const last = tokens.at(-1) as Token;
    const word = last.text.replace(/\$/g, "");
    if (word === "") {
      tokens.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift({ text: word, end: last.end });
    tokens.pop();
  }
  const label = tokens.map((t) => t.text).join(" ");
  return { kind: figures.length > 0 ? "row" : "text", text, label, figures, line };
}

/** Right edges of the columns, from a row that prints every column. */
export function anchorsOf(row: ReadLine, columns: number): number[] {
  if (row.figures.length !== columns)
    throw new Error(
      `"${row.label}" prints ${row.figures.length} figures, expected ${columns} to place the columns`,
    );
  return row.figures.map((f) => f.end);
}

/** The cells of a row, placed by position when it prints fewer figures than there are columns. */
export function placeCells(row: ReadLine, anchors: number[], tolerance = 6): (string | null)[] {
  if (row.figures.length === anchors.length) return row.figures.map((f) => f.text);
  if (row.figures.length > anchors.length)
    throw new Error(`line ${row.line} ("${row.text.trim()}") prints more figures than columns`);
  const cells: (string | null)[] = anchors.map(() => null);
  let previous = -1;
  for (const f of row.figures) {
    let best = -1;
    let distance = Infinity;
    for (const [i, a] of anchors.entries()) {
      const d = Math.abs(a - f.end);
      if (d < distance) {
        distance = d;
        best = i;
      }
    }
    if (distance > tolerance || best <= previous || cells[best] !== null)
      throw new Error(
        `line ${row.line} ("${row.text.trim()}"): cannot place ${f.text} in a column (nearest edge ${distance} characters away)`,
      );
    cells[best] = f.text;
    previous = best;
  }
  return cells;
}

/** The page's lines from the one after `start` to the row whose label matches `end`, inclusive. */
export function tableLines(
  pageText: string,
  start: RegExp,
  end: RegExp,
  columns: number,
): ReadLine[] {
  const lines = pageText.split("\n");
  const at = lines.findIndex((l) => start.test(l));
  if (at < 0) throw new Error(`table header ${start} not found on the page`);
  const out: ReadLine[] = [];
  for (let i = at + 1; i < lines.length; i++) {
    const text = lines[i] as string;
    if (text.trim() === "") continue;
    const read = splitLine(text, i + 1, columns);
    out.push(read);
    if (read.kind === "row" && end.test(read.label)) return out;
  }
  throw new Error(`total row ${end} not found after the table header`);
}

/** A page number printed alone on a line ("308"): the book's folio. */
export function folioOf(pageText: string): string | null {
  const folios = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => /^\d{1,3}$/.test(l));
  return folios.length === 1 ? (folios[0] as string) : null;
}

export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const folio = folioOf(ctx.pageText(doc, page));
  return folio ? `printed page ${folio}` : `PDF page ${page} (no printed page number)`;
}

/** The text between the table's title and its first row, whitespace collapsed. */
export function headerText(pageText: string, title: RegExp, start: RegExp): string {
  const lines = pageText.split("\n");
  const from = lines.findIndex((l) => title.test(l));
  const to = lines.findIndex((l, i) => i > from && start.test(l));
  if (from < 0 || to < 0) throw new Error(`table title ${title} or header ${start} not found`);
  return lines
    .slice(from, to + 1)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function amountOf(cell: string | null, scale: number): number | null {
  if (cell === null) return null;
  const value = figureValue(cell);
  return value === null ? null : Math.round(value * scale);
}

function line(meta: TableMeta, original: string, name: string, amount: number, column: string) {
  const l: BudgetLine = {
    key: nameKey(name),
    name,
    original,
    amount,
    receipt: {
      doc: meta.doc,
      page: meta.page,
      pageLabel: meta.pageLabel,
      table: meta.title,
      row: original,
      column,
    },
  };
  return l;
}

function tableOf(
  meta: TableMeta,
  lines: BudgetLine[],
  totalRow: PositionalRow,
  column: number,
  columnLabel: string,
  scale: number,
): BudgetTable {
  const total = amountOf(totalRow.cells[column] ?? null, scale);
  if (total === null) throw new Error(`${meta.id}: the total row prints nothing in the column`);
  const keys = new Set<string>();
  for (const l of lines) {
    if (keys.has(l.key)) throw new Error(`${meta.id}: two lines named "${l.name}"`);
    keys.add(l.key);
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
      amount: total,
      receipt: {
        doc: meta.doc,
        page: meta.page,
        pageLabel: meta.pageLabel,
        table: meta.title,
        row: totalRow.label,
        column: columnLabel,
      },
    },
    lines,
  };
}

export interface RowTableSpec {
  /** The last line of the column header (rows start on the next line). */
  start: RegExp;
  /** The total row's label. */
  end: RegExp;
  columns: number;
  /** Rows that are subtotals, not lines. */
  subtotal: RegExp;
}

/**
 * A table whose rows are its lines (departments, funds, positions by fund): every labeled row that
 * prints figures, except subtotals, up to the total row. Text lines without figures (fund-type
 * headings) are passed over. A row printing a dash, a blank or zero in the column is left out.
 */
export function rowTable(
  ctx: PlaceContext,
  meta: TableMeta & { spec: RowTableSpec; column: number; columnLabel: string; scale: number },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const read = tableLines(
    ctx.pageText(meta.doc, meta.page),
    meta.spec.start,
    meta.spec.end,
    meta.spec.columns,
  );
  const totalLine = read.at(-1) as ReadLine;
  const anchors = anchorsOf(totalLine, meta.spec.columns);
  const lines: BudgetLine[] = [];
  for (const r of read.slice(0, -1)) {
    if (r.kind === "text") continue;
    if (r.label === "") {
      // A page number printed between the rows of a landscape table.
      if (r.figures.length === 1 && /^\d{1,3}$/.test(r.figures[0]?.text ?? "")) continue;
      throw new Error(
        `${meta.id}: line ${r.line} ("${r.text.trim()}") prints figures and no label`,
      );
    }
    if (meta.spec.subtotal.test(r.label)) continue;
    const cells = placeCells(r, anchors);
    const amount = amountOf(cells[meta.column] ?? null, meta.scale);
    if (amount === null || amount === 0) continue;
    const name = meta.aliases?.[tidyName(r.label)] ?? tidyName(r.label);
    lines.push(line(meta, r.label, name, amount, meta.columnLabel));
  }
  const totalRow: PositionalRow = {
    label: totalLine.label,
    cells: placeCells(totalLine, anchors),
    line: totalLine.line,
  };
  return tableOf(meta, lines, totalRow, meta.column, meta.columnLabel, meta.scale);
}

/** The Combined Revenues table's columns: TOTAL, the elimination, COMBINED TOTAL, six fund groups. */
export const REVENUE_COLUMNS = 9;

/** "INTERGOVERNMENTAL REVENUES" -> "Intergovernmental": a revenue group's name for its lines. */
export function groupName(heading: string): string {
  return tidyName(heading.replace(/\s+REVENUES?$/i, ""));
}

/**
 * The Combined Revenues table: every revenue source to TOTAL CURRENT RESOURCES. A source under a
 * group heading is named "<group>: <source>" (the book prints "GROSS RECEIPTS" under both TAXES and
 * STATE SHARED REVENUE); the label as printed is kept as `original`. Headings print no figures or
 * only zeros in a few columns; "TOTAL ..." rows are subtotals and close their group, and a subtotal
 * whose label wraps ("TOTAL INTERGOVERNMENTAL" / figures / "REVENUES") is passed over whole.
 */
export function revenueTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    start: RegExp;
    column: number;
    columnLabel: string;
    scale: number;
    /** The table's columns; the books print REVENUE_COLUMNS. */
    columns?: number;
  },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const columns = meta.columns ?? REVENUE_COLUMNS;
  const read = tableLines(
    ctx.pageText(meta.doc, meta.page),
    meta.start,
    /^TOTAL CURRENT RESOURCES$/,
    columns,
  );
  const totalLine = read.at(-1) as ReadLine;
  const anchors = anchorsOf(totalLine, columns);
  const lines: BudgetLine[] = [];
  let group: string | null = null;
  let headingOpen = false;
  let wrappedTotal: "label" | "figures" | null = null;
  const isZeroHeading = (r: ReadLine) =>
    r.figures.length < columns &&
    r.figures.every((f) => f.text === "0") &&
    /^[A-Z][A-Z/&' ]+$/.test(r.label);
  // A subtotal whose label is printed under its figures ("545,583 ... " / "TOTAL TAXES").
  let unlabeled: ReadLine | null = null;
  for (const r of read.slice(0, -1)) {
    if (unlabeled !== null) {
      if (r.kind !== "text" || !/^TOTAL\b/.test(r.label))
        throw new Error(
          `${meta.id}: line ${unlabeled.line} ("${unlabeled.text.trim()}") prints figures and no label`,
        );
      unlabeled = null;
      group = null;
      headingOpen = false;
      continue;
    }
    if (r.kind === "text") {
      if (/^TOTAL\b/.test(r.label)) {
        wrappedTotal = "label";
        continue;
      }
      if (wrappedTotal === "figures") {
        // The rest of a wrapped subtotal's label ("REVENUES", "SERVICE REVENUES").
        wrappedTotal = null;
        continue;
      }
      if (headingOpen && group !== null) group = `${group} ${r.label}`;
      else group = r.label;
      headingOpen = true;
      continue;
    }
    if (r.label === "") {
      if (r.figures.length === 1 && /^\d{1,3}$/.test(r.figures[0]?.text ?? "")) continue; // folio
      if (wrappedTotal === "label" && r.figures.length === columns) {
        wrappedTotal = "figures";
        group = null;
        headingOpen = false;
        continue;
      }
      if (wrappedTotal === null && r.figures.length === columns) {
        unlabeled = r;
        continue;
      }
      throw new Error(
        `${meta.id}: line ${r.line} ("${r.text.trim()}") prints figures and no label`,
      );
    }
    wrappedTotal = null;
    if (isZeroHeading(r)) {
      group = r.label;
      headingOpen = true;
      continue;
    }
    headingOpen = false;
    if (/^TOTAL\b/.test(r.label)) {
      group = null;
      continue;
    }
    const cells = placeCells(r, anchors);
    const amount = amountOf(cells[meta.column] ?? null, meta.scale);
    if (amount === null || amount === 0) continue;
    const source = meta.aliases?.[tidyName(r.label)] ?? tidyName(r.label);
    const name = group ? `${groupName(group)}: ${source}` : source;
    lines.push(line(meta, r.label, name, amount, meta.columnLabel));
  }
  const totalRow: PositionalRow = {
    label: totalLine.label,
    cells: placeCells(totalLine, anchors),
    line: totalLine.line,
  };
  return tableOf(meta, lines, totalRow, meta.column, meta.columnLabel, meta.scale);
}

/** The one row of a table whose label matches, its cells placed against the total row's columns. */
export function rowOf(
  pageText: string,
  spec: RowTableSpec,
  label: RegExp,
): { row: PositionalRow; anchors: number[] } {
  const read = tableLines(pageText, spec.start, spec.end, spec.columns);
  const anchors = anchorsOf(read.at(-1) as ReadLine, spec.columns);
  const found = read.filter((r) => r.kind === "row" && label.test(r.label));
  if (found.length !== 1) throw new Error(`${found.length} rows match ${label}, expected 1`);
  const r = found[0] as ReadLine;
  return { row: { label: r.label, cells: placeCells(r, anchors), line: r.line }, anchors };
}

/**
 * The first column's header in a Combined table, as printed: the words of the header lines that
 * stand left of the INTERFUND ELIMINATION column ("TOTAL", "TOTAL PROPOSED", "TOTAL
 * APPROPRIATIONS").
 */
export function firstColumnHeader(pageText: string): string {
  const lines = pageText.split("\n");
  const at = lines.findIndex((l) => /\bELIMINATION\b/.test(l));
  if (at < 0) throw new Error("no INTERFUND ELIMINATION column header on the page");
  const edge = (lines[at] as string).indexOf("ELIMINATION") - 2;
  const words = lines
    .slice(Math.max(0, at - 4), at + 1)
    .filter((l) => !/\(\$000/i.test(l) && !/^\s*COMBINED (APPROPRIATIONS|REVENUES)/.test(l))
    .map((l) => l.slice(0, edge).trim())
    .filter((w) => w !== "");
  const header = words.join(" ");
  if (!/^TOTAL\b/.test(header)) throw new Error(`first column header "${header}" is not a TOTAL`);
  return header;
}
