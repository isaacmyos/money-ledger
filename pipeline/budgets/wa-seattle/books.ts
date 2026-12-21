// A reader for the summary tables of the City of Seattle's budget books (the Mayor's Proposed
// Budget and the Adopted Budget, published by the City Budget Office): the Expenditure Summary by
// department (General Fund and All Funds), the General Fund revenue table and the summary of FTE
// changes by department. The shared layout reader cannot read them as they stand:
//
// - a long label wraps, and the books place the figures differently from year to year: on the
//   label's last line (`prefix`: "Department of Education and Early" / "Learning   12,496 ..."), on
//   its first line (`after`: "Office of Arts and   632 ..." / "Culture"), or level with the middle
//   of the label (`centered`: "Office of Arts and" / "   51  19,507 ..." / "Culture"). The place
//   file says which, for each table of each book; a centered label has as many lines above its
//   figures as below them, which is checked;
// - service-area headings ("Arts, Culture & Recreation", sometimes over two or three lines) open
//   each group of departments, and a "Subtotal" row closes it;
// - some revenue rows leave a column blank, so figures are placed in their column by position: the
//   right edge of each figure is matched to the right edges of the column's figures on the rows
//   that print every column.
//
// Every row keeps its PDF page and line. A row with too many figures, a figure that is not under
// any column, a wrapped label whose lines cannot be placed, or a missing total row stops the place.
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** Where the figures sit against a label that wraps onto more than one line. */
export type Wrap = "prefix" | "after" | "centered";

export interface SummarySpec {
  doc: string;
  /** The PDF pages the table is printed on, in order. */
  pages: number[];
  /** The column header's lowest line: rows start on the line below it (on each page and section). */
  start: RegExp;
  /** The row that closes a section (its label, wrapped lines joined): "Total". */
  end: RegExp;
  /** Rows inside a section that add up the rows above them ("Subtotal", "Grants Total"). */
  subtotal?: RegExp;
  /** How many figure columns the table prints. */
  columns: number;
  wrap: Wrap;
  /** Service-area headings that may open a group (after the header or a subtotal), as printed. */
  headings?: readonly string[];
  /** Lines to pass over (page footers, notes under the table). */
  skip?: RegExp;
  /**
   * A page that continues the table without repeating its column header: rows start below the
   * first line matching this (the page's running title).
   */
  continuation?: RegExp;
  /** A page that continues the table with no header or title at all: rows start at its top. */
  continuesAtTop?: boolean;
  /**
   * How a row matching `subtotal` is told from a line. "group" (the default): it always adds up the
   * rows above it. "trailing": it is a subtotal only when the rows just above it add up to it in
   * every column; otherwise it is a line of its own (the revenue tables print a source with no parts
   * as "Total Business & Occupation Tax").
   */
  subtotalRule?: "group" | "trailing";
  /** An account code printed before the label in a column of its own: left out of the label. */
  code?: RegExp;
}

export interface SummaryRow {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** One entry per column, left to right; null where the book leaves the cell blank. */
  cells: (string | null)[];
  page: number;
  /** 1-based line of the row's figures within the page text. */
  line: number;
}

/** One table: its rows (subtotals left out), its subtotal rows and its total row. */
export interface Section {
  rows: SummaryRow[];
  subtotals: SummaryRow[];
  total: SummaryRow;
}

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;

interface Token {
  text: string;
  /** Character index just past the token's end. */
  end: number;
}

interface SplitLine {
  label: string;
  figures: Token[];
}

/** Split a line into its label and the run of figures at its right end. */
export function splitLine(text: string): SplitLine {
  const tokens: (Token & { start: number })[] = [];
  for (const m of text.matchAll(/\S+/g))
    tokens.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  let first = tokens.length;
  while (first > 0 && FIGURE.test(tokens[first - 1]?.text ?? "")) first--;
  // The run must stand apart from the label by two spaces or more: "Utilities Business Tax -"
  // ends in a hyphen of the label, not a dash in a column.
  while (first < tokens.length && first > 0) {
    const prev = tokens[first - 1] as Token & { start: number };
    const head = tokens[first] as Token & { start: number };
    if (head.start - prev.end >= 2) break;
    first++;
  }
  const label = tokens
    .slice(0, first)
    .map((t) => t.text)
    .join(" ");
  return { label, figures: tokens.slice(first).map(({ text: t, end }) => ({ text: t, end })) };
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

interface Pending {
  label: string[];
  figures: Token[];
  page: number;
  line: number;
  /** Centered labels: lines still owed below the figures. */
  owed: number;
}

/** The right edges of the columns on each row that prints every column, by line. */
function fullRowsOf(
  rows: { line: number; figures: Token[] }[],
  columns: number,
  where: string,
): { line: number; ends: number[] }[] {
  const full = rows
    .filter((r) => r.figures.length === columns)
    .map((r) => ({ line: r.line, ends: r.figures.map((f) => f.end) }));
  if (full.length === 0) throw new Error(`${where}: no row prints all ${columns} columns`);
  return full;
}

/** Place figures under the columns whose right edges are given, each within 3 characters; null if one fits none. */
function placeWith(figures: Token[], anchors: number[]): (string | null)[] | null {
  const cells: (string | null)[] = anchors.map(() => null);
  let from = 0;
  for (const f of figures) {
    let best = -1;
    for (let j = from; j < anchors.length; j++)
      if (Math.abs(f.end - itemAt(anchors, j)) <= 3) {
        best = j;
        break;
      }
    if (best < 0) return null;
    cells[best] = f.text;
    from = best + 1;
  }
  return cells;
}

/**
 * Put each figure of a row under its column. A row that prints every column needs no placing; a
 * row with blank cells is placed by the right edges of the columns on the nearest row that prints
 * every column (a page's columns can shift a few characters from one block of rows to the next).
 */
export function placeFigures(
  figures: Token[],
  line: number,
  full: { line: number; ends: number[] }[],
  columns: number,
  where: string,
): (string | null)[] {
  if (figures.length === columns) return figures.map((f) => f.text);
  if (figures.length > columns)
    throw new Error(`${where}: ${figures.length} figures, expected ${columns}`);
  const nearest = [...full].sort((a, b) => Math.abs(a.line - line) - Math.abs(b.line - line));
  for (const r of nearest.slice(0, 2)) {
    const cells = placeWith(figures, r.ends);
    if (cells) return cells;
  }
  throw new Error(
    `${where}: a figure of ${figures.map((f) => f.text).join(" ")} is under no column`,
  );
}

/** The sections (tables) printed on the given pages: rows, subtotals and the closing total row. */
export function readSections(ctx: PlaceContext, spec: SummarySpec): Section[] {
  const sections: Section[] = [];
  let open: { rows: SummaryRow[]; subtotals: SummaryRow[] } | null = null;
  /** The first row of the current group (rows since the last subtotal). */
  let groupFrom = 0;
  const where = (page: number, line?: number) =>
    `${spec.doc} p${page}${line === undefined ? "" : ` line ${line}`}`;

  for (const page of spec.pages) {
    const lines = ctx.pageText(spec.doc, page).split("\n");
    // Regions: from each header line to the next one (or the end of the page).
    let headers = lines.flatMap((l, i) => (spec.start.test(l) ? [i] : []));
    if (headers.length === 0 && open && spec.continuation) {
      const at = lines.findIndex((l) => spec.continuation?.test(l));
      if (at >= 0) headers = [at];
    }
    if (headers.length === 0 && open && spec.continuesAtTop) headers = [-1];
    if (headers.length === 0)
      throw new Error(`${where(page)}: table header ${spec.start} not found`);
    for (const [h, headerAt] of headers.entries()) {
      const stop = headers[h + 1] ?? lines.length;
      const body: { text: string; line: number; split: SplitLine }[] = [];
      for (let i = headerAt + 1; i < stop; i++) {
        const text = lines[i] ?? "";
        if (text.trim() === "" || spec.skip?.test(text)) continue;
        body.push({ text, line: i + 1, split: splitLine(text) });
      }
      const full = fullRowsOf(
        body.map((b) => ({ line: b.line, figures: b.split.figures })),
        spec.columns,
        where(page),
      );
      if (!open) {
        open = { rows: [], subtotals: [] };
        groupFrom = 0;
      }
      let prev: Pending | null = null;
      /** Whether the next lines may be a service-area heading: a group starts here. */
      let groupStart = true;
      let buffer: string[] = [];
      let closed = false;

      /** Whether a row labeled as a subtotal adds up rows above it (see `subtotalRule`). */
      const isSubtotal = (pending: SummaryRow[], row: SummaryRow): boolean => {
        if ((spec.subtotalRule ?? "group") === "group") return true;
        for (let k = 1; k <= pending.length; k++) {
          const part = pending.slice(-k);
          const fits = row.cells.every((_, c) => {
            const sum = part.reduce((acc, r) => acc + (cellAmount(r, c) ?? 0), 0);
            return Math.abs(sum - (cellAmount(row, c) ?? 0)) <= (k + 1) / 2 + 1e-9;
          });
          if (fits) return true;
        }
        return false;
      };

      const finish = (p: Pending): void => {
        const label = norm(p.label.join(" "));
        if (label === "") throw new Error(`${where(p.page, p.line)} has figures but no label`);
        const row: SummaryRow = {
          label,
          cells: placeFigures(p.figures, p.line, full, spec.columns, where(p.page, p.line)),
          page: p.page,
          line: p.line,
        };
        const section = open as { rows: SummaryRow[]; subtotals: SummaryRow[] };
        if (spec.end.test(label)) {
          sections.push({ ...section, total: row });
          open = null;
          closed = true;
        } else if (spec.subtotal?.test(label) && isSubtotal(section.rows.slice(groupFrom), row)) {
          section.subtotals.push(row);
          groupFrom = section.rows.length;
          groupStart = true;
        } else {
          section.rows.push(row);
          groupStart = false;
        }
      };

      /** Drop a heading from the front of the buffer, where a group may start. */
      const dropHeading = (): void => {
        if (!groupStart || !spec.headings) return;
        for (let k = Math.min(3, buffer.length); k >= 1; k--) {
          const joined = norm(buffer.slice(0, k).join(" "));
          if (spec.headings.some((hd) => norm(hd) === joined)) {
            buffer = buffer.slice(k);
            return;
          }
        }
      };

      for (const b of body) {
        if (closed) break; // notes after the total row
        if (b.split.figures.length === 0) {
          buffer.push(norm(b.text));
          continue;
        }
        // A figure line: settle the text lines since the last one.
        if (prev && spec.wrap === "centered") {
          if (buffer.length < prev.owed)
            throw new Error(
              `${where(prev.page, prev.line)}: the label has ${prev.owed} line(s) above its figures but fewer below`,
            );
          prev.label.push(...buffer.slice(0, prev.owed));
          buffer = buffer.slice(prev.owed);
          finish(prev);
          prev = null;
        } else if (prev && spec.wrap === "after") {
          // The lines belong to the row above, except a service-area heading that opens the next
          // group after a subtotal.
          const label = norm(prev.label.join(" "));
          let heading: string[] = [];
          if (spec.subtotal?.test(label) && spec.headings)
            for (let k = Math.min(3, buffer.length); k >= 1; k--) {
              const joined = norm(buffer.slice(-k).join(" "));
              if (spec.headings.some((hd) => norm(hd) === joined)) {
                heading = buffer.slice(-k);
                buffer = buffer.slice(0, -k);
                break;
              }
            }
          prev.label.push(...buffer);
          buffer = heading;
          finish(prev);
          prev = null;
        }
        if (closed) break;
        dropHeading();
        const own = spec.code ? b.split.label.replace(spec.code, "") : b.split.label;
        let above: string[] = [];
        if (spec.wrap === "after") {
          if (buffer.length > 0)
            throw new Error(
              `${where(page, b.line)}: text "${buffer.join(" / ")}" stands before the figures of a table whose labels wrap after them`,
            );
        } else above = buffer;
        buffer = [];
        const row: Pending = {
          label: [...above, own].filter((s) => s !== ""),
          figures: b.split.figures,
          page,
          line: b.line,
          // A centered label with its figures on a line of their own has as many lines below as
          // above; one with figures beside its middle line has as many below as above too.
          owed: spec.wrap === "centered" ? above.length : 0,
        };
        // A row is complete now unless lines below its figures still belong to it: a centered label
        // with lines above, or a label wrapping after its figures (never the total row).
        const complete =
          spec.wrap === "prefix" ||
          (spec.wrap === "centered" && row.owed === 0) ||
          (spec.wrap === "after" && spec.end.test(norm(row.label.join(" "))));
        if (complete) finish(row);
        else prev = row;
      }
      if (prev) {
        if (spec.wrap === "centered") {
          if (buffer.length !== prev.owed)
            throw new Error(
              `${where(prev.page, prev.line)}: the label has ${prev.owed} line(s) above its figures and ${buffer.length} below`,
            );
          prev.label.push(...buffer);
        } else if (spec.wrap === "after") prev.label.push(...buffer);
        buffer = [];
        finish(prev);
      }
      if (!closed && open) {
        dropHeading();
        if (buffer.length > 0)
          throw new Error(
            `${where(page)}: text "${buffer.join(" / ")}" is not part of any row of the table`,
          );
      }
    }
  }
  if (open) throw new Error(`${spec.doc}: total row ${spec.end} not found`);
  return sections;
}

/** A cell as a number: null for a blank cell or a dash. */
export function cellAmount(row: SummaryRow, column: number): number | null {
  if (column < 0 || column >= row.cells.length)
    throw new Error(`"${row.label}" has no column ${column}`);
  const cell = row.cells[column];
  if (cell === null || cell === undefined) return null;
  return figureValue(cell);
}

/** The printed page number in the page's footer ("City of Seattle - 2026 Adopted Budget  33"). */
export function folioOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  for (const l of [...lines].reverse()) {
    const m = /^(?:City of Seattle\s*[-–].*?\s+)?(?:- )?(\d{1,4})(?: -)?$/.exec(l);
    if (m) return `printed page ${m[1]}`;
  }
  throw new Error(`${doc} p${page}: no printed page number`);
}

/** The lines of a page above and including its column header's lowest line; null if none. */
function headerBlock(ctx: PlaceContext, doc: string, page: number, start: RegExp): string[] | null {
  const lines = ctx.pageText(doc, page).split("\n");
  const at = lines.findIndex((l) => start.test(l));
  return at < 0 ? null : lines.slice(0, at + 1);
}

const PHRASE = /\b((?:19|20)\d{2})\s+(Actuals|Adopted|Endorsed|Proposed|Revised)\b/g;

/**
 * The year-and-version headings over a table whose columns come in pairs (General Fund and All
 * Funds under "2026 Adopted Budget"), left to right as printed: ["2024 Actuals", "2025 Adopted",
 * ...]. Headings printed over two lines are put in order by where they start on the line.
 */
export function pairHeadings(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
): string[] | null {
  const block = headerBlock(ctx, doc, page, start);
  if (!block) return null;
  const found: { at: number; text: string }[] = [];
  for (const line of block)
    for (const m of line.matchAll(PHRASE)) found.push({ at: m.index, text: `${m[1]} ${m[2]}` });
  return found.sort((a, b) => a.at - b.at).map((f) => f.text);
}

const HEAD_WORD =
  /^((?:19|20)\d{2}|Actuals|Adopted|Endorsed|Proposed|Revised|Projected|Total|Changes|Budget)$/;

/**
 * Each column's heading, as printed over a table with one heading per column ("2026" over
 * "Adopted"; "2027 Proposed" over "Budget"): the heading words of every header line that has one
 * (or two) per column, joined top to bottom. Lines with other words (row titles, "(A) (B)") are
 * passed over.
 */
export function columnHeadings(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
  columns: number,
): string[] {
  const block = headerBlock(ctx, doc, page, start);
  if (!block) throw new Error(`${doc} p${page}: column header ${start} not found`);
  const out: string[][] = Array.from({ length: columns }, () => []);
  // The heading sits in the few lines just above the rows; narrative further up is not read.
  for (const line of block.slice(-6)) {
    const words = line
      .trim()
      .split(/\s+/)
      .filter((w) => HEAD_WORD.test(w));
    if (words.length === columns) words.forEach((w, i) => out[i]?.push(w));
    else if (words.length === 2 * columns)
      for (let i = 0; i < columns; i++) out[i]?.push(`${words[2 * i]} ${words[2 * i + 1]}`);
  }
  return out.map((parts) => parts.join(" "));
}
