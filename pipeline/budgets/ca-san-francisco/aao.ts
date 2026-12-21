// Readers for the summary schedules of San Francisco's Budget and Appropriation Ordinance (the
// "AAO"), as the Controller's Budget Office prints them in each edition: the Mayor's proposed
// (interim) ordinance in June and the final ordinance after the Board of Supervisors passes it.
//
// The schedules are right-aligned columns of figures, and some rows leave a cell blank (an
// enterprise department has no General Fund support: "AIR AIRPORT COMMISSION 1,465,583,462
// [blank] 1,465,583,462"). The shared layout reader takes figures from the right end of a line, so
// a blank cell would shift every figure to its left. This reader places each figure in a column
// by where it ends on the line: the column's right edge is where the figures of the table's full
// rows end, and a figure that ends more than a few characters from every edge stops the place.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { capture, itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "7,676.30", "31.7%", "(1.5%)", "-1.8%", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

/** How far (in characters) a figure may end from its column's right edge. */
const TOLERANCE = 4;

export interface GridSpec {
  /** A line matching this (the lowest line of the column header) opens the table. */
  start: RegExp;
  /** The total row's label (anchored); it closes the table and is returned last. */
  end: RegExp;
  /** How many figure columns the table has. */
  columns: number;
  /** Lines inside the table to pass over: section headings, subtotals, page numbers. */
  skip?: RegExp;
  /** The table runs on to the next page: read to the end of this page, with no total row. */
  continues?: boolean;
  /** A section heading inside the table (a line with no figures); its first group names the section. */
  section?: RegExp;
}

export interface GridRow {
  /** The row label as printed, spaces collapsed. */
  label: string;
  /** One cell per column, left to right; null where the row prints nothing in that column. */
  cells: (string | null)[];
  /** 1-based line number within the page text. */
  line: number;
  /** The section heading above the row, where the spec names one. */
  section: string | null;
}

interface Token {
  text: string;
  end: number;
}

function tokens(line: string): { label: string; figures: Token[] } {
  const words: { text: string; start: number; end: number }[] = [];
  for (const m of line.matchAll(/\S+/g))
    words.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  let first = words.length;
  while (first > 0 && FIGURE.test(words[first - 1]?.text ?? "")) first--;
  const figures = words.slice(first).map((w) => ({ text: w.text, end: w.end }));
  const label = words
    .slice(0, first)
    .map((w) => w.text)
    .join(" ");
  return { label, figures };
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return itemAt(s, Math.floor(s.length / 2));
};

/**
 * The rows of a table on one page, the total row last (unless the table continues). A line with
 * no figures is passed over (headings, repeated column headers). A row with figures but no label,
 * a figure that lines up with no column, or more figures than columns stops the place.
 */
export function parseGrid(pageText: string, spec: GridSpec): GridRow[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const raw: { label: string; figures: Token[]; line: number; section: string | null }[] = [];
  let ended = false;
  let section: string | null = null;
  for (const [i, text] of lines.entries()) {
    if (i <= startAt || text.trim() === "") continue;
    const heading = spec.section?.exec(text);
    if (heading) section = capture(heading, 1).replace(/\s+/g, " ").trim();
    if (spec.skip?.test(text)) continue;
    const { label, figures } = tokens(text);
    if (figures.length === 0) continue;
    if (label === "") throw new Error(`line ${i + 1} ("${text.trim()}") has figures but no label`);
    if (figures.length > spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${figures.length} figures, expected at most ${spec.columns}`,
      );
    raw.push({ label, figures, line: i + 1, section });
    if (spec.end.test(label)) {
      ended = true;
      break;
    }
  }
  if (!ended && !spec.continues)
    throw new Error(`total row ${spec.end} not found after the table header`);
  const full = raw.filter((r) => r.figures.length === spec.columns);
  if (full.length === 0) throw new Error(`no row prints all ${spec.columns} columns`);
  const edges = Array.from({ length: spec.columns }, (_, c) =>
    median(full.map((r) => itemAt(r.figures, c).end)),
  );
  return raw.map((r) => {
    const cells: (string | null)[] = Array.from({ length: spec.columns }, () => null);
    let last = -1;
    for (const f of r.figures) {
      let best = -1;
      for (const [c, edge] of edges.entries())
        if (
          Math.abs(edge - f.end) <= TOLERANCE &&
          (best < 0 || Math.abs(edge - f.end) < Math.abs(itemAt(edges, best) - f.end))
        )
          best = c;
      if (best <= last)
        throw new Error(
          `line ${r.line} ("${r.label}"): figure ${f.text} does not line up with a column`,
        );
      cells[best] = f.text;
      last = best;
    }
    return { label: r.label, cells, line: r.line, section: r.section };
  });
}

/** The value of a cell; null for a blank cell or a dash. */
export function cellAmount(row: GridRow, column: number): number | null {
  const cell = row.cells[column];
  if (cell === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  return cell === null ? null : figureValue(cell);
}

/** Every line of `text` before the table header, and the header line itself. */
function headerText(text: string, start: RegExp): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => start.test(l));
  return lines.slice(0, at + 1).join("\n");
}

export interface GridTableMeta extends TableMeta {
  page: number;
  grid: GridSpec;
  /** 0-based figure column holding the budget year's figures. */
  column: number;
  columnLabel: string;
  /** Patterns the page above the table (and its header line) must show: the year, the stage. */
  header: RegExp[];
  /** Patterns each page must show anywhere: its printed page number. */
  onPage?: (page: number) => RegExp[];
  /** Later pages the table runs on to, each with the same column header. */
  continuedOn?: { page: number; pageLabel: string }[];
  /** A display name for a printed label (San Francisco's department code taken off). */
  rename?: (label: string) => string;
}

/**
 * A printed table: one line per row with a figure in `column`, the total from the end row. A blank,
 * dash or zero cell is left out (the department has no budget in that column); it changes no sum.
 */
export function gridTable(ctx: PlaceContext, meta: GridTableMeta): BudgetTable {
  const pages = [{ page: meta.page, pageLabel: meta.pageLabel }, ...(meta.continuedOn ?? [])];
  const body: { row: GridRow; amount: number; page: number; pageLabel: string }[] = [];
  let total: { row: GridRow; page: number; pageLabel: string } | null = null;
  let section: string | null = null;
  for (const [i, p] of pages.entries()) {
    const last = i === pages.length - 1;
    const text = ctx.pageText(meta.doc, p.page);
    const head = headerText(text, meta.grid.start);
    for (const want of meta.header)
      if (!want.test(head))
        throw new Error(`${meta.id}: ${meta.doc} p${p.page} does not show ${want} above the table`);
    for (const want of meta.onPage?.(p.page) ?? [])
      if (!want.test(text))
        throw new Error(`${meta.id}: ${meta.doc} p${p.page} does not show ${want}`);
    const rows = parseGrid(text, { ...meta.grid, continues: !last }).map((r) => {
      // A section that began on an earlier page runs on until the next heading.
      section = r.section ?? section;
      return { ...r, section };
    });
    for (const row of last ? rows.slice(0, -1) : rows) {
      const amount = cellAmount(row, meta.column);
      if (amount === null || amount === 0) continue;
      body.push({ row, amount, page: p.page, pageLabel: p.pageLabel });
    }
    if (last) total = { row: itemAt(rows, -1), page: p.page, pageLabel: p.pageLabel };
  }
  // A name printed in two sections (the Mayor's office under two service areas) is told apart by
  // its section.
  const named = body.map((b) => {
    const name = meta.rename ? meta.rename(b.row.label) : tidyName(b.row.label);
    return { ...b, name };
  });
  const lines: BudgetLine[] = named.map((b) => {
    const twice = named.filter((x) => x.name === b.name).length > 1;
    if (twice && b.row.section === null)
      throw new Error(`${meta.id}: "${b.row.label}" is printed twice and has no section`);
    const name = twice ? `${b.name} (${tidyName(b.row.section as string)})` : b.name;
    const aliases = name === tidyName(b.row.label) ? {} : { [tidyName(b.row.label)]: name };
    return lineOf(
      { ...meta, page: b.page, pageLabel: b.pageLabel, aliases },
      b.row.label,
      b.amount,
      meta.columnLabel,
    );
  });
  if (!total) throw new Error(`${meta.id}: no total row`);
  const amount = cellAmount(total.row, meta.column);
  if (amount === null) throw new Error(`${meta.id}: the total row prints nothing in the column`);
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: total.page,
    pageLabel: total.pageLabel,
    table: meta.title,
    row: total.row.label,
    column: meta.columnLabel,
  };
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount, receipt },
    lines,
  };
}

/**
 * One figure of a full row (every column printed) whose label matches `row` exactly: the
 * Consolidated Schedule's "Uses of Funds Total", read in the column for the year and fund.
 */
export function gridFigure(
  ctx: PlaceContext,
  at: {
    doc: string;
    page: number;
    pageLabel: string;
    table: string;
    row: RegExp;
    columns: number;
    /** 0-based figure column. */
    index: number;
    columnLabel: string;
    header: RegExp[];
  },
): BudgetValue {
  const text = ctx.pageText(at.doc, at.page);
  for (const want of at.header)
    if (!want.test(text)) throw new Error(`${at.doc} p${at.page} does not show ${want}`);
  const found = text
    .split("\n")
    .map((l) => tokens(l))
    .filter((t) => at.row.test(t.label));
  const only = found[0];
  if (found.length !== 1 || only === undefined)
    throw new Error(`${at.doc} p${at.page}: ${found.length} rows match ${at.row}, expected 1`);
  if (only.figures.length !== at.columns)
    throw new Error(
      `${at.doc} p${at.page}: "${only.label}" prints ${only.figures.length} figures, expected ${at.columns}`,
    );
  const amount = figureValue(itemAt(only.figures, at.index).text);
  if (amount === null) throw new Error(`${at.doc} p${at.page}: "${only.label}" prints a dash`);
  return {
    amount,
    receipt: {
      doc: at.doc,
      page: at.page,
      pageLabel: at.pageLabel,
      table: at.table,
      row: only.label,
      column: at.columnLabel,
    },
  };
}
