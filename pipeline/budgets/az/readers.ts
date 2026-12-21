import { itemAt } from "../../../shared/must.ts";
import { errorMessage } from "../../../shared/errors.ts";
// Readers for Arizona's budget tables, as pdftotext -layout prints them.
//
// The Joint Legislative Budget Committee's Appropriations Report and the Governor's Executive
// Budget Summary print their summary tables with blank cells (a fund an agency has no money in,
// a change column left empty), so a row's figures cannot be counted from the right as
// lib/layout.ts does. These readers place each figure by where it ends on the line: a page's
// figures fall into as many right-aligned columns as the table has, and each figure goes to the
// column whose right edge it shares. A page whose figures do not fall into exactly that many
// columns stops the place.
//
// Rows are labeled as printed. The Appropriations Report groups some agencies under a heading
// with no figures (Judiciary, Legislature, Universities) or prints an agency's divisions indented
// under it ("- Automation Projects Fund"); such indented rows are named with their heading or
// agency ("Judiciary: Supreme Court"), while the receipt keeps the label as printed. SUBTOTAL rows
// repeat their parts and are not read as lines.

/** A printed figure: "$1,234", "(1,234)", "14.0", "(50.0)", "$0", or a dash for none. */
const NUMBER = String.raw`(\d{1,3}(,\d{3})+|\d+)(\.\d+)?`;
const FIGURE = new RegExp(String.raw`^\$?(\(\$?${NUMBER}\)|-?${NUMBER})$|^[-–—]$`);

export interface Cell {
  /** The figure as printed. */
  text: string;
  /** Character position just past the figure's last character on the line. */
  end: number;
}

export interface SplitLine {
  /** The words before the figures, single-spaced. */
  label: string;
  /** Characters before the label. */
  indent: number;
  cells: Cell[];
}

/** A line's label and its figures (from the right), each with where it ends on the line. */
export function splitLine(text: string): SplitLine {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const cells: Cell[] = [];
  while (words.length > 0) {
    const last = itemAt(words, -1);
    if (last.text === "$") {
      words.pop(); // a dollar sign set apart from its figure
      continue;
    }
    if (!FIGURE.test(last.text)) break;
    cells.unshift({ text: last.text, end: last.end });
    words.pop();
  }
  return {
    label: words.map((w) => w.text).join(" "),
    indent: words[0]?.start ?? 0,
    cells,
  };
}

/** A printed figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function figure(text: string): number | null {
  const t = text.replace(/\$/g, "");
  if (/^[-–—]$/.test(t)) return null;
  const negative = t.startsWith("(") || t.startsWith("-");
  const digits = t.replace(/[(),-]/g, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) throw new Error(`not a figure: ${text}`);
  return negative ? -Number(digits) : Number(digits);
}

/**
 * The right edges of a page's columns, from the rows that print a figure in every column: for each
 * column, the middle of where those figures end. Throws when no row is full.
 */
export function columnEdges(fullRows: Cell[][], columns: number): number[] {
  if (fullRows.length === 0) throw new Error(`no row prints all ${columns} figures`);
  return Array.from({ length: columns }, (_, i) => {
    const ends = fullRows.map((r) => itemAt(r, i).end).sort((a, b) => a - b);
    return itemAt(ends, Math.floor(ends.length / 2));
  });
}

/**
 * The right edges of the columns from the header line itself, for a page where no row prints a
 * figure in every column: the ends of its last `columns` headings (words set apart by two or more
 * spaces). The tables read here right-align their headings over their figures.
 */
export function headerEdges(header: string, columns: number): number[] {
  const headings = [...header.matchAll(/\S+(?: \S+)*/g)].map((m) => m.index + m[0].length);
  if (headings.length < columns)
    throw new Error(
      `no row prints all ${columns} figures and the header has ${headings.length} headings`,
    );
  return headings.slice(-columns);
}

/** Most characters a figure may end away from its column's edge (pdftotext places proportional type). */
const DRIFT = 6;

/**
 * Which column each figure of a row with blank cells belongs to: figures keep their order, and each
 * goes to the column whose edge is nearest, within DRIFT characters. Throws when a figure lies in
 * no column or two figures would share one.
 */
export function placeCells(cells: Cell[], edges: number[]): (string | null)[] {
  const out: (string | null)[] = edges.map(() => null);
  let from = 0;
  for (const c of cells) {
    let best = -1;
    for (let i = from; i < edges.length; i++)
      if (best < 0 || Math.abs(itemAt(edges, i) - c.end) < Math.abs(itemAt(edges, best) - c.end))
        best = i;
    if (best < 0 || Math.abs(itemAt(edges, best) - c.end) > DRIFT)
      throw new Error(
        `figure ${c.text} ends at ${c.end}, in no column (edges ${edges.join(", ")})`,
      );
    out[best] = c.text;
    from = best + 1;
  }
  return out;
}

export interface ColumnRow {
  /** The label as printed, wrapped lines joined with one space. */
  printed: string;
  /** The label without footnote markers or a leading dash, named with its heading when indented. */
  name: string;
  /** One entry per column, left to right: the figure as printed, or null for a blank cell. */
  cells: (string | null)[];
  /** 1-based line number on the page. */
  line: number;
}

export interface ColumnTableSpec {
  /** The last line of the column header; rows start on the next line. */
  start: RegExp;
  /** The row that closes the table (matched against its label); omit for a table that runs on. */
  end?: RegExp;
  /** A line that ends the page's part of the table (a footer, a note), when there is no end row. */
  stop?: RegExp;
  columns: number;
  /** What a line without figures is: a heading for the indented rows under it, or the rest of the previous row's label. */
  bare: "heading" | "continuation";
  /** Lines to pass over (repeated headers, section titles). */
  skip?: RegExp;
  /** A total row printed with figures but no label gets this label. */
  unlabeledTotal?: string;
}

/** Footnote markers after a label: "Child Safety, Department of 4/", "Economic Security 5/ 6/". */
const FOOTNOTES = /(\s+\d{1,2}\/)+$/;

export const cleanLabel = (label: string): string =>
  label.replace(FOOTNOTES, "").replace(/^-\s*/, "").trim();

/**
 * The rows of one page of a table, each figure placed in its column. SUBTOTAL rows are dropped.
 * Returns the rows and whether the end row was reached.
 */
export function readColumnTable(
  pageText: string,
  spec: ColumnTableSpec,
  /** The heading in force at the foot of the previous page, for a table that runs on. */
  carried: string | null = null,
): { rows: ColumnRow[]; ended: boolean; heading: string | null } {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const body: { split: SplitLine; line: number }[] = [];
  let ended = false;
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (text.trim() === "" || spec.skip?.test(text)) continue;
    if (spec.stop?.test(text)) break;
    const split = splitLine(text);
    if (split.label === "" && split.cells.length > 0) {
      if (!spec.unlabeledTotal) throw new Error(`line ${i + 1} has figures but no label`);
      split.label = spec.unlabeledTotal;
    }
    body.push({ split, line: i + 1 });
    if (spec.end && split.cells.length > 0 && spec.end.test(cleanLabel(split.label))) {
      ended = true;
      break;
    }
  }
  for (const b of body)
    if (b.split.cells.length > spec.columns)
      throw new Error(
        `line ${b.line} ("${b.split.label}") has ${b.split.cells.length} figures, expected at most ${spec.columns}`,
      );
  const full = body.filter((b) => b.split.cells.length === spec.columns).map((b) => b.split.cells);
  const edges =
    full.length > 0
      ? columnEdges(full, spec.columns)
      : headerEdges(lines[startAt] ?? "", spec.columns);
  const withFigures = body.filter((b) => b.split.cells.length > 0);
  const baseIndent = Math.min(...withFigures.map((b) => b.split.indent));
  const rows: ColumnRow[] = [];
  let heading: string | null = carried; // a heading line, or the last top-level row's label
  let pending = ""; // a heading's or a wrapped label's words, waiting for their row
  for (const b of body) {
    const { split } = b;
    if (split.cells.length === 0) {
      if (spec.bare === "continuation") {
        const prev = rows.at(-1);
        if (prev && pending === "") {
          prev.printed = `${prev.printed} ${split.label}`;
          prev.name = cleanLabel(prev.printed);
        } else pending = pending ? `${pending} ${split.label}` : split.label;
      } else heading = cleanLabel(split.label);
      continue;
    }
    let cells: (string | null)[];
    try {
      cells =
        split.cells.length === spec.columns
          ? split.cells.map((c) => c.text)
          : placeCells(split.cells, edges);
    } catch (e) {
      throw new Error(`line ${b.line} ("${split.label}"): ${errorMessage(e)}`, { cause: e });
    }
    const printed = pending ? `${pending} ${split.label}` : split.label;
    pending = "";
    const own = cleanLabel(printed);
    const indented = split.indent > baseIndent + 1;
    if (/^SUBTOTAL\b/i.test(own)) continue;
    let name = own;
    if (spec.bare === "heading") {
      if (indented && heading) name = `${heading}: ${own}`;
      else heading = own;
    }
    rows.push({ printed, name, cells, line: b.line });
  }
  return { rows, ended, heading };
}

/** The printed folio at the foot of a JLBC page ("BD-13", "BH-2", "406"), or null. */
export function jlbcFolio(pageText: string): string | null {
  const lines = pageText.split("\n").filter((l) => l.trim() !== "");
  for (const l of lines.reverse().slice(0, 4)) {
    const m = /^\s*(B[DH]-\d+)\s*$/.exec(l);
    if (m) return m[1] ?? null;
  }
  return null;
}
