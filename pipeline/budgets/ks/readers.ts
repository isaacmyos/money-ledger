// Readers for the Kansas Division of the Budget's summary schedules, as printed in the Governor's
// Budget Report (Volume 1) and in the Comparison Report that follows each session. Both books print
// the same schedules in the same layout: a function heading ("General Government"), agencies one
// to a line with a fixed number of figures, a "Total--<function>" subtotal after each function, and
// a grand total ("Total Expenditures", "Total--Positions"). A cell with no amount prints "--", which
// the shared layout reader does not take for a figure, so the rows are split here. Older position
// schedules (FY 2022 to 2025) print an agency that has both kinds of position as a heading, an "FTE
// Positions" row, a "Non-FTE Unclassified Permanent Positions" row and a "Total--<agency>" row; the
// agency's line is its total row, labeled with the heading.
//
// Every row must have exactly the stated number of figures, and every line without figures must be
// a heading the caller expects; anything else stops the place, so a wrapped label or a misread page
// is never passed over.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { itemAt, must } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "(.30)", "3.8", "$10,022,038"; "--" is a cell with no amount. */
const FIGURE = /^\$?\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?$/;
const DASH = /^[-–—]{1,2}$/;

export interface Row {
  label: string;
  /** The figures as printed, "$" and "%" removed; "--" kept as printed. */
  figures: string[];
  /** 1-based line within the page text. */
  line: number;
}

/** A figure's value; null for "--". */
export function figureOf(text: string): number | null {
  if (DASH.test(text)) return null;
  const t = text.replace(/\$/g, "");
  const negative = t.startsWith("(") || t.startsWith("-");
  const digits = t.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${text}`);
  const value = Number(digits);
  return negative ? -value : value;
}

const isFigure = (w: string) => FIGURE.test(w) || DASH.test(w);

/** Split one printed line into its label and its trailing figures. */
export function splitRow(text: string): { label: string; figures: string[] } {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$" && w !== "%" && w !== "");
  const figures: string[] = [];
  while (words.length > 0 && isFigure(itemAt(words, -1)))
    figures.unshift(must(words.pop(), "an item of words").replace(/%$/, ""));
  return { label: words.join(" "), figures };
}

/**
 * The rows of a schedule page, from the line after the column header (`start`, its first match on
 * the page) to the end of the page. With `from`, only the rows after the line matching it (a section
 * heading such as "Expenditures by Fund Class"). Blank lines and the printed folio (a lone page
 * number) are passed over.
 */
export function scheduleRows(
  pageText: string,
  opts: { start: RegExp; from?: RegExp | undefined },
): Row[] {
  const lines = pageText.split("\n");
  const head = lines.findIndex((l) => opts.start.test(l));
  if (head < 0) throw new Error(`column header ${opts.start} not found on the page`);
  let at = head;
  if (opts.from) {
    at = lines.findIndex((l, i) => i > head && (opts.from as RegExp).test(l));
    if (at < 0) throw new Error(`section ${opts.from} not found on the page`);
  }
  const rows: Row[] = [];
  for (let i = at + 1; i < lines.length; i++) {
    const text = itemAt(lines, i);
    if (text.trim() === "" || /^\s*\d{1,3}\s*$/.test(text)) continue;
    const { label, figures } = splitRow(text);
    rows.push({ label, figures, line: i + 1 });
  }
  return rows;
}

/**
 * The page holds the table: its title is printed above the column header, and the header's lines
 * (the two above `start`, and `start` itself) show the fiscal year.
 */
export function checkPage(
  pageText: string,
  spec: { title: string; yearHeader: RegExp; start: RegExp },
): string | null {
  const lines = pageText.split("\n");
  const head = lines.findIndex((l) => spec.start.test(l));
  if (head < 0) return `column header ${spec.start} not found`;
  const above = lines.slice(0, head + 1).map((l) => l.replace(/\s+/g, " "));
  if (!above.some((l) => l.includes(spec.title)))
    return `title "${spec.title}" not printed above the header`;
  if (!lines.slice(Math.max(0, head - 2), head + 1).some((l) => spec.yearHeader.test(l)))
    return `the column header does not show ${spec.yearHeader}`;
  return null;
}

export interface SchedulePage {
  page: number;
  pageLabel: string;
}

export interface ScheduleSpec {
  /** The schedule's title as printed on its first line, checked on every page. */
  title: string;
  /** Text the column-header lines must hold on every page (the fiscal year), checked. */
  yearHeader: RegExp;
  /** The last line of the column header. */
  start: RegExp;
  /** For a section of a page (Schedule 1.1's "Expenditures by Fund Class"): the line it starts at. */
  from?: RegExp;
  /** How many figures every row prints. */
  columns: number;
  /** The figure to read (0-based). */
  column: number;
  /** The grand total's label. */
  end: RegExp;
  /** Subtotal rows, passed over: they repeat lines already read. */
  subtotal: RegExp;
  /** Headings printed without figures (function names, revenue groups). */
  headings: RegExp;
}

/** Position schedules' sub-rows of an agency printed with a heading (FY 2022 to 2025). */
const POSITION_PARTS = /^(FTE Positions|Non-FTE Unclassified Permanent Positions)$/;

export interface ScheduleRead {
  lines: { label: string; value: number | null; page: SchedulePage; row: Row }[];
  total: { label: string; value: number; page: SchedulePage; row: Row };
}

/** Read one schedule over its pages, in order; the grand total is on the last page. */
export function readSchedule(
  pageText: (page: number) => string,
  pages: SchedulePage[],
  spec: ScheduleSpec,
): ScheduleRead {
  const lines: ScheduleRead["lines"] = [];
  let total: ScheduleRead["total"] | null = null;
  for (const [i, p] of pages.entries()) {
    const text = pageText(p.page);
    const where = `${spec.title} p${p.page}`;
    const problem = checkPage(text, spec);
    if (problem) throw new Error(`${where}: ${problem}`);
    const rows = scheduleRows(text, { start: spec.start, from: spec.from });
    const last = i === pages.length - 1;
    let heading: string | null = null;
    let parts: Row[] = [];
    const closeHeading = () => {
      if (heading === null) return;
      // An agency heading must be closed by its own total row (or carry a single part).
      if (parts.length !== 1) throw new Error(`${where}: "${heading}" has no total row`);
      const only = itemAt(parts, 0);
      lines.push({
        label: heading,
        value: figureOf(itemAt(only.figures, spec.column)),
        page: p,
        row: only,
      });
      heading = null;
      parts = [];
    };
    for (const row of rows) {
      if (row.figures.length === 0) {
        if (spec.headings.test(row.label)) {
          closeHeading();
          continue;
        }
        closeHeading();
        heading = row.label;
        continue;
      }
      if (row.figures.length !== spec.columns)
        throw new Error(
          `${where} line ${row.line}: "${row.label}" has ${row.figures.length} figures, expected ${spec.columns}`,
        );
      if (row.label === "") throw new Error(`${where} line ${row.line}: figures with no label`);
      if (spec.end.test(row.label)) {
        closeHeading();
        if (!last) throw new Error(`${where}: the grand total is not on the last page`);
        const value = figureOf(itemAt(row.figures, spec.column));
        if (value === null) throw new Error(`${where}: the grand total prints a dash`);
        total = { label: row.label, value, page: p, row };
        break;
      }
      if (heading !== null && POSITION_PARTS.test(row.label)) {
        parts.push(row);
        continue;
      }
      if (heading !== null && row.label.startsWith("Total--")) {
        lines.push({
          label: heading,
          value: figureOf(itemAt(row.figures, spec.column)),
          page: p,
          row,
        });
        heading = null;
        parts = [];
        continue;
      }
      closeHeading();
      if (spec.subtotal.test(row.label)) continue;
      lines.push({
        label: row.label,
        value: figureOf(itemAt(row.figures, spec.column)),
        page: p,
        row,
      });
    }
    if (heading !== null) throw new Error(`${where}: "${heading}" is not closed on its page`);
    if (last && total === null) throw new Error(`${where}: no grand total ${spec.end}`);
  }
  if (!total) throw new Error(`${spec.title}: no grand total`);
  return { lines, total };
}

/**
 * A schedule as a budget table. A line printing "--" or zero in the column is left out (the agency
 * has no budget in that column); it changes no sum. `scale` converts a table printed in thousands.
 */
export function scheduleTable(
  pageText: (page: number) => string,
  pages: SchedulePage[],
  spec: ScheduleSpec,
  meta: Omit<TableMeta, "page" | "pageLabel">,
  columnLabel: string,
  scale = 1,
): BudgetTable {
  const read = readSchedule(pageText, pages, spec);
  const dollars = (v: number) => (scale === 1 ? v : Math.round(v * scale));
  const out: BudgetLine[] = [];
  for (const l of read.lines) {
    if (l.value === null || l.value === 0) continue;
    out.push(
      lineOf(
        { ...meta, page: l.page.page, pageLabel: l.page.pageLabel },
        l.label,
        dollars(l.value),
        columnLabel,
      ),
    );
  }
  const totalLine = lineOf(
    { ...meta, page: read.total.page.page, pageLabel: read.total.page.pageLabel },
    read.total.label,
    dollars(read.total.value),
    columnLabel,
  );
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: totalLine.amount, receipt: totalLine.receipt },
    lines: out,
  };
}

/** One printed figure of a schedule row (a column other than the one recorded, for a note or a check). */
export function scheduleFigure(
  pageText: string,
  opts: { start: RegExp; from?: RegExp; row: RegExp; columns: number; column: number },
): number | null {
  const rows = scheduleRows(pageText, { start: opts.start, from: opts.from }).filter((r) =>
    opts.row.test(r.label),
  );
  if (rows.length < 1) throw new Error(`no row ${opts.row}`);
  const row = itemAt(rows, 0);
  if (row.figures.length !== opts.columns)
    throw new Error(`row ${opts.row} has ${row.figures.length} figures, expected ${opts.columns}`);
  return figureOf(itemAt(row.figures, opts.column));
}
