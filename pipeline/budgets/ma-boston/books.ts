// Readers for the City of Boston's budget documents (Office of Budget Management): the adopted
// budget book's chapters (Volume I) and the Office of Budget Management's overview deck of the
// Mayor's recommended budget, presented to the City Council's Committee on Ways and Means.
//
// The tables are read from pdftotext -layout text, as the shared layout reader does, with four
// features of these documents handled here, openly:
//
// - The FY 2026 and FY 2027 chapters are exported with a zero-width space (U+200B) around every
//   word, so "3,649.4" is printed as "\u200b3,649.4\u200b". Zero-width characters are removed from
//   the page text before it is read (`cleanPageText`); nothing visible changes.
// - The FY 2027 chapter prints the first letter of some labels as a separate, larger letter that
//   pdftotext puts on the line below the rest of the label ("oston Public Health Commission" over
//   "B   131.6 ..."). A row whose whole label is one capital letter takes it as the first letter of
//   the label-only line just above it (`Boston Public Health Commission`).
// - Footnote markers on a line of their own ("(2)", the note under the Budget Summary) are not
//   rows and are passed over.
// - The FY 2025 chapter's Budget Summary prints some labels on the line below their figures
//   ("3,812.9  4,212.2  4,252.2  4,596.1" over "Total Recurring Revenue"). With `labelBelow`, a
//   line of figures with no label takes the label-only line that follows it.
//
// Nothing here changes a figure: a table's lines must still add up to its printed total, and every
// figure is confirmed by the pdfplumber second reading on the same page.
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { BudgetCite, BudgetEvent, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { collapse } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { z } from "zod";
import { parseJson } from "../../../shared/read-json.ts";
import { itemAt, must } from "../../../shared/must.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

/** Zero-width space, non-joiner, joiner and byte-order mark. */
const ZERO_WIDTH = /\u200b|\u200c|\u200d|\ufeff/g;

/** A page's text with zero-width characters removed (see the header). */
export function cleanPageText(text: string): string {
  return text.replace(ZERO_WIDTH, "");
}

/** A printed figure: "1,234.5", "(52.0)", "-52", "-$40" (the "$" is dropped), "3.6%", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

/** A footnote marker alone on its line: "(2)". */
const FOOTNOTE_LINE = /^\s*\(\d\)\s*$/;

export interface SummaryRow {
  label: string;
  figures: string[];
  /** 1-based line number within the page text. */
  line: number;
}

function splitFigures(text: string): { label: string; figures: string[] } {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "$");
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(itemAt(words, -1).replace(/\$/g, ""))) {
    figures.unshift(must(words.pop(), "an item of words").replace(/\$/g, ""));
  }
  // A label line ending in a footnote marker and no figures ("Boston Public Health Commission (2)").
  if (words.length > 0 && figures.length === 1 && /^\(\d\)$/.test(itemAt(figures, 0)))
    return { label: `${words.join(" ")} ${itemAt(figures, 0)}`, figures: [] };
  return { label: words.join(" "), figures };
}

export interface SummarySpec {
  /** A line matching this opens the table; rows start on the next line. */
  start: RegExp;
  /** The total row's label; it closes the table and is returned last. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** Labels of rows inside the table that are not lines (subtotals). They are dropped. */
  skipLabels?: RegExp;
  /** Labels may be printed on the line below their figures (FY 2025's Budget Summary). */
  labelBelow?: boolean;
  /**
   * Label-only lines that finish the label of the row above them, not the row below ("interest on
   * City funds)" under "Departmental Revenues (incl." in the FY 2026 overview deck).
   */
  continuesAbove?: RegExp;
}

/** The rows of one table on a page, the total row last. Throws on a row with the wrong number of figures. */
export function readSummaryRows(pageText: string, spec: SummarySpec): SummaryRow[] {
  const lines = cleanPageText(pageText).split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: SummaryRow[] = [];
  let pending = "";
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = itemAt(lines, i);
    if (text.trim() === "" || FOOTNOTE_LINE.test(text)) continue;
    const split = splitFigures(text);
    // A footnote marker ending the label ("City Appropriations (2)  1,720.8 ...") is not a figure.
    if (split.figures.length === spec.columns + 1 && /^\(\d\)$/.test(itemAt(split.figures, 0)))
      split.label =
        `${split.label} ${must(split.figures.shift(), "an item of split.figures")}`.trim();
    if (split.figures.length === 0 && spec.continuesAbove?.test(split.label)) {
      const last = rows.at(-1);
      if (!last || pending !== "") throw new Error(`line ${i + 1}: no row above to continue`);
      last.label = `${last.label} ${split.label}`;
      continue;
    }
    if (split.figures.length === 0) {
      pending = pending ? `${pending} ${split.label}` : split.label;
      continue;
    }
    let label = split.label;
    if (label === "" && spec.labelBelow) {
      // The label is the next non-blank line, if that line holds a label and no figures.
      let j = i + 1;
      while (j < lines.length && itemAt(lines, j).trim() === "") j++;
      const next = j < lines.length ? splitFigures(itemAt(lines, j)) : null;
      if (next && next.label !== "" && next.figures.length === 0) {
        label = next.label;
        i = j;
      }
    } else if (/^[A-Z]$/.test(label) && pending !== "") {
      // A drop capital printed below the rest of its label (see the header).
      label = `${label}${pending}`;
      pending = "";
    }
    label = [pending, label].filter((s) => s !== "").join(" ");
    pending = "";
    if (split.figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${split.figures.length} figures, expected ${spec.columns}`,
      );
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    if (spec.end.test(label)) {
      rows.push({ label, figures: split.figures, line: i + 1 });
      return rows;
    }
    if (spec.skipLabels?.test(label)) continue;
    rows.push({ label, figures: split.figures, line: i + 1 });
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

export interface SummaryTableSpec extends TableMeta, SummarySpec {
  /** The 0-based column read, and its header as printed. */
  column: number;
  columnLabel: string;
  /** Figures printed in millions: 1000000. */
  scale: number;
}

/** A dollar amount from a figure printed in units of `scale`. */
function dollars(figure: string, scale: number): number | null {
  const value = figureValue(figure);
  return value === null ? null : Math.round(value * scale);
}

/**
 * A table read from one page: every row but the total is a line (rows printing a dash or zero are
 * left out), the total row is the table's total.
 */
export function summaryTable(ctx: PlaceContext, spec: SummaryTableSpec): BudgetTable {
  if (spec.page === null) throw new Error(`${spec.id}: a PDF table needs a page`);
  const rows = readSummaryRows(ctx.pageText(spec.doc, spec.page), spec);
  const total = itemAt(rows, -1);
  const lines = [];
  for (const row of rows.slice(0, -1)) {
    const amount = dollars(itemAt(row.figures, spec.column), spec.scale);
    if (amount === null || amount === 0) continue;
    lines.push(lineOf(spec, row.label, amount, spec.columnLabel));
  }
  const totalAmount = dollars(itemAt(total.figures, spec.column), spec.scale);
  if (totalAmount === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: {
      amount: totalAmount,
      receipt: {
        doc: spec.doc,
        page: spec.page,
        pageLabel: spec.pageLabel,
        table: spec.title,
        row: total.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}

/**
 * An event whose quote is checked against the cited page, as the shared `quotedEvent` does, after
 * zero-width characters are removed from the page text (see the header).
 */
export function quotedBookEvent(
  ctx: PlaceContext,
  event: Omit<BudgetEvent, "receipt"> & { receipt: BudgetCite & { quote: string } },
): BudgetEvent {
  const { doc, page, quote } = event.receipt;
  const text = page === null ? ctx.htmlText(doc) : collapse(cleanPageText(ctx.pageText(doc, page)));
  if (!text.includes(collapse(quote)))
    throw new Error(`${event.label}: quote not found in ${doc}${page ? ` p${page}` : ""}`);
  return event;
}

/**
 * One printed figure: the figure in column `column` of the one line of the page whose label (the
 * text before its figures) matches `row`, a line printing `columns` figures.
 */
export function rowFigure(
  ctx: PlaceContext,
  at: BudgetCite & { page: number; row: string; match: RegExp; columns: number; index: number },
): BudgetValue {
  const found = cleanPageText(ctx.pageText(at.doc, at.page))
    .split("\n")
    .map(splitFigures)
    .filter((s) => at.match.test(s.label));
  const line = found[0];
  if (found.length !== 1 || line === undefined)
    throw new Error(`${at.doc} p${at.page}: ${found.length} lines match ${at.match}, expected 1`);
  if (line.figures.length !== at.columns)
    throw new Error(`${at.doc} p${at.page}: "${line.label}" has ${line.figures.length} figures`);
  const amount = figureValue(itemAt(line.figures, at.index));
  if (amount === null) throw new Error(`${at.doc} p${at.page}: ${at.match} prints a dash`);
  return {
    amount,
    receipt: {
      doc: at.doc,
      page: at.page,
      pageLabel: at.pageLabel,
      table: at.table,
      row: at.row,
      column: at.column,
    },
  };
}

// ---- department tables, read by word position ----
//
// The "General Fund Appropriations by Cabinet & Department" table prints most department names
// over two or three lines beside a one-line row of figures, and in FY 2026 and FY 2027 with a drop
// capital, which pdftotext -layout splits from its word and interleaves with the figures. The
// table is therefore read from the positions of its words, as pdfplumber gives them (./words.py):
//
// - a row is a line of words (same top, within 3 points) holding exactly `columns` figures (or
//   dashes) right of the department column;
// - each line of words in the department column (from the "Department" header's left edge to the
//   figures) belongs to the row whose figures are nearest it vertically; a line about as near to
//   two rows (within 3 points) stops the reading;
// - the cabinet column, left of the department column, is not read; rows labeled "TOTAL" or
//   "Total" are cabinet subtotals and are passed over; the "GRAND TOTAL" row closes the table.
//
// Every figure read this way must also be a word of the pdftotext -layout text of the same page
// (an independent reading); the lines must still add up to the grand total, and the pipeline's
// second reading confirms each figure on its page.

/** A word as books.py prints it: [x0, x1, top, bottom, text]. */
const word = z.tuple([z.number(), z.number(), z.number(), z.number(), z.string()]);
type Word = z.infer<typeof word>;

const WORD_FIGURE = /^(\(?-?\d[\d,]*\)?|-)$/;

export function pageWords(absPath: string, pages: number[]): Map<number, Word[]> {
  const out = execFileSync(
    "python3",
    ["-I", join(HERE, "words.py"), absPath, ...pages.map(String)],
    {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  const parsed = parseJson(out, z.record(z.string(), z.array(word)), `words of ${absPath}`);
  return new Map(Object.entries(parsed).map(([p, w]) => [Number(p), w]));
}

export interface DepartmentRow {
  label: string;
  figures: string[];
  page: number;
  top: number;
}

/** Lines of words: words whose tops are within `tolerance` points, left to right. */
function wordLines(words: Word[], tolerance = 3): Word[][] {
  const sorted = [...words].sort((a, b) => a[2] - b[2] || a[0] - b[0]);
  const lines: Word[][] = [];
  for (const w of sorted) {
    const line = lines.at(-1);
    if (line && Math.abs(itemAt(line, 0)[2] - w[2]) <= tolerance) line.push(w);
    else lines.push([w]);
  }
  return lines.map((l) => l.sort((a, b) => a[0] - b[0]));
}

export interface DepartmentPageSpec {
  /** Figures per row. */
  columns: number;
  /** The 0-based column read. */
  read: number;
  /** Join a row printed as two partial lines (its last figures, or its zeros, a line lower). */
  mergeSplitRows?: boolean;
  /**
   * Each row's label starts on its line of figures and wraps onto the lines below it (FY 2022 to
   * FY 2025). Without it, a label line belongs to the row nearest it (labels centred on the row).
   */
  wrapBelow?: boolean;
  /**
   * A row printed with no label is a cabinet subtotal whose "Total" the book left out (FY 2024's
   * Worker Empowerment); it is read as "Total". The lines must still add up to the grand total.
   */
  unlabeledSubtotals?: boolean;
}

/** Where the table is on one page. */
export interface DepartmentPageBounds {
  page: number;
  pageLabel: string;
  /**
   * Words above this top (points) are not the table. Leave it out on a page with the table's
   * header line (its first word "Cabinet", with a "Department" word): the table starts below it.
   */
  top?: number;
  /** Words from this top (points) down are the page footer or text after the table. */
  bottom: number;
  /** The department column's left edge, for a page with no header line. */
  deptX?: number;
  /** Tops (points) of footer lines printed inside the table's area; their words are passed over. */
  excludeTops?: number[];
}

const HEADER_FIRST = /^cabinet$/i;
const HEADER_DEPT = /^department$/i;

/** Join a figure printed with its first digits apart ("29 3,490" for 293,490) on one row line. */
function joinSplitFigures(line: Word[], columns: number): Word[] {
  const out = [...line].sort((a, b) => a[0] - b[0]);
  for (let i = 0; out.length > columns && i < out.length - 1; i++) {
    const [a, b] = [itemAt(out, i), itemAt(out, i + 1)];
    const joined = `${a[4]}${b[4]}`;
    if (/^\d{1,2}$/.test(a[4]) && b[0] - a[1] < 3 && /^\d{1,3}(,\d{3})+$/.test(joined)) {
      out.splice(i, 2, [a[0], b[1], Math.min(a[2], b[2]), Math.max(a[3], b[3]), joined]);
      i--;
    }
  }
  return out;
}

/** The rows of the department table on one page (see above). */
export function departmentRows(
  words: Word[],
  bounds: DepartmentPageBounds,
  spec: DepartmentPageSpec,
): DepartmentRow[] {
  const page = bounds.page;
  let deptX = bounds.deptX;
  let top = bounds.top;
  if (top === undefined || deptX === undefined) {
    const header = wordLines(words).find(
      (l) => HEADER_FIRST.test(itemAt(l, 0)[4]) && l.some((w) => HEADER_DEPT.test(w[4])),
    );
    if (!header) throw new Error(`p${page}: no header line (Cabinet ... Department)`);
    const dept = must(
      header.find((w) => HEADER_DEPT.test(w[4])),
      "a match in header",
    );
    deptX ??= dept[0] - 10;
    top ??= Math.max(...header.map((w) => w[3])) - 1;
  }
  const left = deptX;
  const near = (t: number, list: readonly number[] = []) =>
    list.some((x) => Math.abs(x - t) <= 0.3);
  const body = words.filter(
    (w) => w[2] > top && w[2] < bounds.bottom && !near(w[2], bounds.excludeTops),
  );
  const isFigureWord = (w: Word) => WORD_FIGURE.test(w[4]) && w[0] > left + 80;
  const clusters = wordLines(body.filter(isFigureWord)).map((l) =>
    joinSplitFigures(l, spec.columns),
  );
  // Column right edges (figures are right-aligned), from the lines that print every column.
  const full = clusters.filter((c) => c.length === spec.columns);
  if (full.length === 0) throw new Error(`p${page}: no line prints all ${spec.columns} figures`);
  const edges = Array.from({ length: spec.columns }, (_, i) => {
    const xs = full.map((c) => itemAt(c, i)[1]).sort((a, b) => a - b);
    return itemAt(xs, Math.floor(xs.length / 2));
  });
  /**
   * The column whose right edge a word ends under, or -1. A dash may be printed anywhere in its
   * cell: it belongs to the first column whose right edge is at or right of it.
   */
  const columnOf = (w: Word) =>
    w[4] === "-"
      ? edges.findIndex((x, i) => w[1] <= x + 2 && (i === 0 || w[0] > itemAt(edges, i - 1) + 2))
      : edges.findIndex((x) => Math.abs(x - w[1]) <= 12);
  /** Whether a word lies across the column read (a broken figure there stops the reading). */
  const inReadColumn = (w: Word) =>
    w[1] > itemAt(edges, spec.read) - 55 && w[0] < itemAt(edges, spec.read) + 2;
  const figureLeft = Math.min(...full.map((c) => itemAt(c, 0)[0])) - 12;
  // A word in the figure columns that is not a figure is a figure broken by the text layer
  // (",697,853"); one in the column read stops the reading, any other is passed over.
  const broken = body.filter(
    (w) => !isFigureWord(w) && w[0] >= figureLeft && /^[(),.\d-]+$/.test(w[4]),
  );
  // Rows: lines of figure words, each figure in the column its right edge is under; "-" where the
  // cell is blank. With `mergeSplitRows`, a row whose last figures are printed a little lower
  // (beside the second line of a wrapped label) comes as two partial lines within 8 points whose
  // columns do not overlap; they are joined.
  const merged: { cells: string[]; tops: number[]; main: number }[] = [];
  // A cell no figure word ends under is "-" (blank or a dash); a figure word that ends under no
  // column, or two in one cell, is a figure broken by the text layer (usually where a footer
  // overprints the table): outside the column read the cell is marked "?", in it the reading stops.
  const cellsOf = (c: Word[]) => {
    const cells: (string | null)[] = Array.from({ length: spec.columns }, () => null);
    for (const w of c) {
      const i = columnOf(w);
      if (i < 0 || cells[i] !== null) {
        if (inReadColumn(w))
          throw new Error(`p${page}: "${w[4]}" at ${w[2]} is a broken figure in the column read`);
        if (i >= 0) cells[i] = "?";
        continue;
      }
      cells[i] = w[4];
    }
    return cells;
  };
  for (let i = 0; i < clusters.length; i++) {
    const c = itemAt(clusters, i);
    const cTop = Math.min(...c.map((w) => w[2]));
    const cells = cellsOf(c);
    const next = clusters[i + 1];
    if (spec.mergeSplitRows && c.length < spec.columns && next && next.length < spec.columns) {
      const nextTop = Math.min(...next.map((w) => w[2]));
      const nextCells = cellsOf(next);
      if (nextTop - cTop <= 8 && cells.every((x, k) => x === null || nextCells[k] === null)) {
        merged.push({
          cells: cells.map((x, k) => x ?? nextCells[k] ?? "-"),
          tops: [cTop, nextTop],
          // The line printing more of the row's figures is where its label is centred.
          main: c.length >= next.length ? cTop : nextTop,
        });
        i++;
        continue;
      }
    }
    merged.push({ cells: cells.map((x) => x ?? "-"), tops: [cTop], main: cTop });
  }
  for (const w of broken)
    if (merged.some((m) => m.tops.some((t) => Math.abs(t - w[2]) <= 3)) && inReadColumn(w))
      throw new Error(`p${page}: "${w[4]}" at ${w[2]} is a broken figure in the column read`);
  const rows: (DepartmentRow & {
    tops: number[];
    main: number;
    parts: { top: number; text: string }[];
  })[] = merged.map((m) => ({
    label: "",
    figures: m.cells,
    page,
    top: Math.min(...m.tops),
    tops: m.tops,
    main: m.main,
    parts: [],
  }));
  const labelLines = wordLines(
    body.filter((w) => !isFigureWord(w) && w[0] >= left && w[0] < figureLeft),
  ).map((l) => ({
    top: Math.min(...l.map((w) => w[2])),
    text: l.map((w) => w[4]).join(" "),
  }));
  for (const l of labelLines) {
    if (spec.wrapBelow) {
      const own = rows.find((r) => r.tops.some((t) => Math.abs(t - l.top) <= 3));
      const above = rows.filter((r) => r.top < l.top && l.top - r.top <= 16).at(-1);
      const row = own ?? above;
      if (!row) throw new Error(`p${page}: label "${l.text}" has no row on or above its line`);
      row.parts.push(l);
      continue;
    }
    const byDistance = rows
      .map((r) => ({ r, d: Math.abs(r.main - l.top) }))
      .sort((a, b) => a.d - b.d);
    const [first, second] = byDistance;
    if (!first) throw new Error(`p${page}: label "${l.text}" has no row`);
    if (first.d > 16)
      throw new Error(`p${page}: label "${l.text}" is ${first.d} points from any row`);
    if (second && second.d - first.d < 3)
      throw new Error(`p${page}: label "${l.text}" is about as near two rows`);
    first.r.parts.push(l);
  }
  return rows.map(({ parts, tops: _tops, main: _main, ...r }) => {
    const label = parts
      .sort((a, b) => a.top - b.top)
      .map((p) => p.text)
      .join(" ");
    if (label === "" && spec.unlabeledSubtotals) return { ...r, label: "Total" };
    if (label === "") throw new Error(`p${page}: the row at ${r.top} has no label`);
    return { ...r, label };
  });
}

export interface DepartmentTableSpec extends TableMeta, Omit<DepartmentPageSpec, "read"> {
  /** The pages the table is printed on, with their printed folios and the table's bounds. */
  pages: DepartmentPageBounds[];
  /** The 0-based column read, and its header as printed. */
  column: number;
  columnLabel: string;
  /** Cabinet subtotal rows, passed over. */
  subtotal: RegExp;
  /** The total row, which closes the table. */
  end: RegExp;
}

/** The department table (see above), its lines citing the page each is printed on. */
export function departmentTable(ctx: PlaceContext, spec: DepartmentTableSpec): BudgetTable {
  const absPath = ctx.doc(spec.doc).absPath;
  const words = pageWords(
    absPath,
    spec.pages.map((p) => p.page),
  );
  const lines = [];
  let total: { row: DepartmentRow; pageLabel: string } | null = null;
  for (const p of spec.pages) {
    if (total) throw new Error(`${spec.id}: rows after the total row`);
    const tokens = new Set(cleanPageText(ctx.pageText(spec.doc, p.page)).split(/\s+/));
    const pageSpec = {
      columns: spec.columns,
      read: spec.column,
      mergeSplitRows: spec.mergeSplitRows === true,
      wrapBelow: spec.wrapBelow === true,
      unlabeledSubtotals: spec.unlabeledSubtotals === true,
    };
    for (const row of departmentRows(words.get(p.page) ?? [], p, pageSpec)) {
      const f = itemAt(row.figures, spec.column);
      if (f !== "-" && !tokens.has(f))
        throw new Error(
          `${spec.id} p${p.page}: "${f}" (${row.label}) is not in the pdftotext reading`,
        );
      if (spec.end.test(row.label)) {
        total = { row, pageLabel: p.pageLabel };
        continue;
      }
      if (total) throw new Error(`${spec.id}: rows after the total row`);
      if (spec.subtotal.test(row.label)) continue;
      const value = figureValue(itemAt(row.figures, spec.column));
      if (value === null || value === 0) continue;
      lines.push(
        lineOf(
          { ...spec, page: p.page, pageLabel: p.pageLabel },
          row.label,
          value,
          spec.columnLabel,
        ),
      );
    }
  }
  if (!total) throw new Error(`${spec.id}: total row ${spec.end} not found`);
  const amount = figureValue(itemAt(total.row.figures, spec.column));
  if (amount === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: {
      amount,
      receipt: {
        doc: spec.doc,
        page: total.row.page,
        pageLabel: total.pageLabel,
        table: spec.title,
        row: total.row.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}
