// A reader for the City of Dallas budget books (the Annual Operating and Capital Budget as adopted,
// and the City Manager's recommended budget briefings), whose summary tables the shared layout
// reader cannot read as they stand: a long label is set in a narrow cell and wraps over two to four
// lines, with the row's figures centred vertically on the cell, so pdftotext -layout prints the
// first part of the label above the figures and the rest below them ("Convention & Event" /
// figures / "Services"; "Dallas Police" with the figures, "Department" below). Read line by line,
// the part below would be taken as the start of the next row's label.
//
// So this file reads the page's words with their positions (pdftotext -bbox) and rebuilds each
// row from the page's geometry:
//
// - words on the same baseline form a line; the run of figures at the end of a line (as many as
//   the table has columns) is the row's figures, the rest of the line is label text;
// - a label line level with a line of figures belongs to that row; the other lines of a wrapped
//   label join the row whose label lines are within the table's line spacing (the lines of a
//   wrapped label are 10 to 13 points apart, rows 14 to 16);
// - section headings ("General Fund", "ENTERPRISE FUNDS") are named by the place file and belong
//   to no row. A label line this reader cannot place (near two rows, or none, and not a heading),
//   a line of figures with no label, or a row with too few figures, above the total row, stops
//   the place.
//
// Every row keeps its page; the figures are then checked against the page by the second reading
// like any other.
import { execFileSync } from "node:child_process";
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "$1,234", "(1,234)", "1,234.56", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const isFigure = (word: string) => FIGURE.test(word.replace(/^\$/, ""));
/** A word that can only be a money or FTE figure, never part of a label ("1,234", "12.50", "$5"). */
const isSurelyFigure = (word: string) => /[,.$]/.test(word) && /\d/.test(word) && isFigure(word);

export interface BoxWord {
  text: string;
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

function decode(text: string): string {
  return text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith("#x")) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith("#")) return String.fromCodePoint(Number(name.slice(1)));
    return ENTITIES[name] ?? whole;
  });
}

/** Parse the word list pdftotext -bbox prints for one page. */
export function parseBboxWords(html: string): BoxWord[] {
  const words: BoxWord[] = [];
  const re =
    /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g;
  for (const m of html.matchAll(re)) {
    const text = decode(m[5] ?? "").trim();
    if (text === "") continue;
    words.push({
      text,
      xMin: Number(m[1]),
      yMin: Number(m[2]),
      xMax: Number(m[3]),
      yMax: Number(m[4]),
    });
  }
  return words;
}

const cache = new Map<string, BoxWord[]>();

/** The words of one PDF page (1-based) with their positions, in points from the top left. */
export function pageWords(path: string, page: number): BoxWord[] {
  const key = `${path}#${page}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const html = execFileSync(
    "pdftotext",
    ["-bbox", "-f", String(page), "-l", String(page), path, "-"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] },
  );
  const words = parseBboxWords(html);
  cache.set(key, words);
  return words;
}

export interface BoxLine {
  words: BoxWord[];
  yMin: number;
  yMax: number;
  text: string;
}

/**
 * Words on the same baseline (tops within `tolerance` points, 1.5 by default; slides set a few
 * figures a little lower than their label), left to right, lines top to bottom.
 */
export function linesOf(words: BoxWord[], tolerance = 1.5): BoxLine[] {
  const sorted = [...words].sort((a, b) => a.yMin - b.yMin || a.xMin - b.xMin);
  const lines: BoxWord[][] = [];
  for (const w of sorted) {
    const last = lines.at(-1);
    if (last && Math.abs((last[0] as BoxWord).yMin - w.yMin) <= tolerance) last.push(w);
    else lines.push([w]);
  }
  return lines.map((ws) => {
    const line = [...ws].sort((a, b) => a.xMin - b.xMin);
    return {
      words: line,
      yMin: Math.min(...line.map((w) => w.yMin)),
      yMax: Math.max(...line.map((w) => w.yMax)),
      text: line.map((w) => w.text).join(" "),
    };
  });
}

export interface BoxTableSpec {
  /** A line matching this (the lowest line of the column header) opens the table. */
  start: RegExp;
  /** The total row's label; it closes the table and is returned as the last row. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** Row labels to pass over (subtotals inside the table). */
  skip?: RegExp;
  /** Keep only words starting within this horizontal band (points), for a table set beside text. */
  x?: [number, number];
  /** The table continues on the next page: read to the end of this page, with no total row. */
  continues?: boolean;
  /** A wrapped label's lines are at most this far apart, top to top (points; default 11.5). */
  cellGap?: number;
  /** Words whose tops are at most this far apart are on one line (points; default 1.5). */
  lineTolerance?: number;
  /** Lines that are section headings, never part of a row's label ("ENTERPRISE FUNDS"). */
  headings?: RegExp;
}

export interface BoxRow {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The figures as printed, left to right. */
  figures: string[];
}

interface LabelLine {
  yMin: number;
  yMax: number;
  text: string;
}

interface FigureLine {
  yMin: number;
  yMax: number;
  figures: string[];
  text: string;
}

/** The table's rows, headings left out, the total row last. Throws on any row it cannot place. */
export function readBoxTable(words: BoxWord[], spec: BoxTableSpec): BoxRow[] {
  const inBand = spec.x
    ? words.filter(
        (w) =>
          w.xMin >= (spec.x as [number, number])[0] && w.xMin <= (spec.x as [number, number])[1],
      )
    : words;
  const lines = linesOf(inBand, spec.lineTolerance);
  const startAt = lines.findIndex((l) => spec.start.test(l.text));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const labels: LabelLine[] = [];
  const figureLines: FigureLine[] = [];
  // Lines that cannot be read, kept until the end row is known: only those above it matter.
  const problems: { y: number; message: string }[] = [];
  for (const line of lines.slice(startAt + 1)) {
    const ws = line.words.filter((w) => w.text !== "$");
    let run = 0;
    while (run < ws.length && isFigure((ws[ws.length - 1 - run] as BoxWord).text)) run++;
    const trailing = ws.slice(ws.length - run);
    if (run >= spec.columns) {
      const figs = trailing.slice(run - spec.columns);
      const labelWords = ws.slice(0, ws.length - spec.columns);
      figureLines.push({
        yMin: Math.min(...figs.map((w) => w.yMin)),
        yMax: Math.max(...figs.map((w) => w.yMax)),
        figures: figs.map((w) => w.text.replace(/^\$/, "")),
        text: line.text,
      });
      if (labelWords.length > 0)
        labels.push({
          yMin: Math.min(...labelWords.map((w) => w.yMin)),
          yMax: Math.max(...labelWords.map((w) => w.yMax)),
          text: labelWords.map((w) => w.text).join(" "),
        });
      continue;
    }
    if (trailing.some((w) => isSurelyFigure(w.text))) {
      problems.push({
        y: line.yMin,
        message: `line "${line.text}" has ${run} figures, expected ${spec.columns}`,
      });
      continue;
    }
    labels.push({
      yMin: line.yMin,
      yMax: line.yMax,
      text: ws.map((w) => w.text).join(" "),
    });
  }
  // Rows from the geometry. A label line level with a line of figures (overlapping it by more
  // than 30 percent of its height) belongs to that row: a wrapped label centred on its figures
  // has a line level with them, and often two. Every other label line joins the row whose nearest
  // line is at most `cellGap` points above or below it (top to top), unless it is one of the
  // spec's headings. A line near two rows, level with two lines of figures, or near none and not
  // a heading, stops the place (when it is above the total row).
  const gap = spec.cellGap ?? 11.5;
  const level = (l: LabelLine, f: FigureLine) =>
    Math.min(l.yMax, f.yMax) - Math.max(l.yMin, f.yMin) >
    0.3 * Math.min(l.yMax - l.yMin, f.yMax - f.yMin);
  interface Cell {
    lines: LabelLine[];
    figures: FigureLine;
    top: number;
  }
  const cells: Cell[] = figureLines.map((f) => ({ lines: [], figures: f, top: f.yMin }));
  const loose: LabelLine[] = [];
  for (const l of labels) {
    const hits = cells.filter((c) => level(l, c.figures));
    if (hits.length > 1)
      problems.push({
        y: l.yMin,
        message: `label line "${l.text}" is level with ${hits.length} lines of figures`,
      });
    else if (hits.length === 1) (hits[0] as Cell).lines.push(l);
    else loose.push(l);
  }
  // Attach loose lines working outwards from each row, nearest first, so a label wrapped over
  // four lines (two level with the figures, one above, one below) is gathered whole.
  let attached = true;
  while (attached && loose.length > 0) {
    attached = false;
    for (const l of [...loose]) {
      if (spec.headings?.test(l.text.trim())) continue;
      const near = cells.filter((c) => c.lines.some((x) => Math.abs(x.yMin - l.yMin) <= gap));
      if (near.length > 1) {
        problems.push({
          y: l.yMin,
          message: `label line "${l.text}" is near ${near.length} rows; set cellGap`,
        });
        loose.splice(loose.indexOf(l), 1);
        continue;
      }
      if (near.length === 1) {
        (near[0] as Cell).lines.push(l);
        loose.splice(loose.indexOf(l), 1);
        attached = true;
      }
    }
  }
  // A line of figures printed with no label of its own, under a heading that names it (the FY
  // 2020-21 fund balance table prints "GENERAL FUND" above its figures), takes the nearest loose
  // line above it, if that line is at most twice `cellGap` above.
  for (const c of cells.filter((x) => x.lines.length === 0)) {
    const above = loose
      .filter((l) => l.yMin < c.figures.yMin && c.figures.yMin - l.yMin <= 2 * gap)
      .sort((a, b) => b.yMin - a.yMin)[0];
    if (above) {
      c.lines.push(above);
      loose.splice(loose.indexOf(above), 1);
    }
  }
  // Any other line left over inside the table is a label this reader could not place: it must be
  // a heading the place file names, or the place stops (problems below the end row do not count).
  for (const l of loose)
    if (!spec.headings?.test(l.text.trim()))
      problems.push({ y: l.yMin, message: `label line "${l.text}" belongs to no row` });
  for (const c of cells) c.lines.sort((a, b) => a.yMin - b.yMin);
  cells.sort((a, b) => a.top - b.top);
  const rows: BoxRow[] = [];
  for (const c of cells) {
    const label = c.lines
      .map((l) => l.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    if (label === "") throw new Error(`figures "${c.figures.text}" have no label`);
    const row = { label, figures: c.figures.figures };
    if (spec.end.test(label)) {
      const above = problems.filter((p) => p.y < c.figures.yMax);
      if (above.length > 0) throw new Error((above[0] as { message: string }).message);
      rows.push(row);
      return rows;
    }
    if (spec.skip?.test(label)) continue;
    rows.push(row);
  }
  if (spec.continues) {
    const lastFigures = Math.max(...cells.map((c) => c.figures.yMax));
    const above = problems.filter((p) => p.y < lastFigures);
    if (above.length > 0) throw new Error((above[0] as { message: string }).message);
    return rows;
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** The rows of a table on one page of a document. */
export function boxRows(
  ctx: PlaceContext,
  doc: string,
  page: number,
  spec: BoxTableSpec,
): BoxRow[] {
  const d = ctx.doc(doc);
  if (d.spec.format !== "pdf") throw new Error(`${doc} is not a PDF`);
  if (page < 1 || page > (d.document.pages ?? 0)) throw new Error(`${doc} has no page ${page}`);
  try {
    return readBoxTable(pageWords(d.absPath, page), spec);
  } catch (error) {
    throw new Error(`${doc} p${page}: ${(error as Error).message}`, { cause: error });
  }
}

function cellOf(row: BoxRow, column: number): number | null {
  const figure = row.figures[column];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  return figureValue(figure);
}

export interface BoxTableMeta extends TableMeta {
  box: BoxTableSpec;
  /** The figure's column, 0-based among the row's figures. */
  column: number;
  /** The column's header as printed. */
  columnLabel: string;
  /** Later pages the table runs onto, each with the same header. */
  continuedOn?: { page: number; pageLabel: string; box?: Partial<BoxTableSpec> }[];
}

/**
 * A table read with readBoxTable: one line per row (a dash or zero left out: no budget that
 * year), the total from the end row. Every line cites the page it is printed on.
 */
export function boxTable(ctx: PlaceContext, meta: BoxTableMeta): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const pages = [
    { page: meta.page, pageLabel: meta.pageLabel, box: {} as Partial<BoxTableSpec> },
    ...(meta.continuedOn ?? []).map((p) => ({ ...p, box: p.box ?? {} })),
  ];
  const lines: BudgetLine[] = [];
  let total: BudgetValue | null = null;
  for (const [i, p] of pages.entries()) {
    const last = i === pages.length - 1;
    const rows = boxRows(ctx, meta.doc, p.page, { ...meta.box, ...p.box, continues: !last });
    const pageMeta = { ...meta, page: p.page, pageLabel: p.pageLabel };
    for (const row of last ? rows.slice(0, -1) : rows) {
      const value = cellOf(row, meta.column);
      if (value === null || value === 0) continue;
      lines.push(lineOf(pageMeta, row.label, value, meta.columnLabel));
    }
    if (last) {
      const row = rows.at(-1);
      if (!row) throw new Error(`${meta.id}: no total row`);
      const amount = cellOf(row, meta.column);
      if (amount === null) throw new Error(`${meta.id}: the total row prints a dash`);
      total = {
        amount,
        receipt: {
          doc: meta.doc,
          page: p.page,
          pageLabel: p.pageLabel,
          table: meta.title,
          row: row.label,
          column: meta.columnLabel,
        },
      };
    }
  }
  if (!total) throw new Error(`${meta.id}: no total row`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total,
    lines,
  };
}

/** One printed figure: the row matching `row` (read as a table ending at that row), in `column`. */
export function boxFigure(
  ctx: PlaceContext,
  at: {
    doc: string;
    page: number;
    pageLabel: string;
    table: string;
    box: Omit<BoxTableSpec, "end">;
    row: RegExp;
    column: number;
    columnLabel: string;
  },
): BudgetValue {
  const rows = boxRows(ctx, at.doc, at.page, { ...at.box, end: at.row });
  const row = rows.at(-1) as BoxRow;
  const amount = cellOf(row, at.column);
  if (amount === null) throw new Error(`${at.doc} p${at.page}: ${at.row} prints a dash`);
  return {
    amount,
    receipt: {
      doc: at.doc,
      page: at.page,
      pageLabel: at.pageLabel,
      table: at.table,
      row: row.label,
      column: at.columnLabel,
    },
  };
}
