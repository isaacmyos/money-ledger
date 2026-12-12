// Readers for Pennsylvania's budget documents, published by the Governor's Office of the Budget:
//
// - the Governor's Executive Budget book, whose summary tables print each row's label followed by
//   leader dots ("Corrections ........ $ 3,378,726"), sometimes a footnote letter, then one figure
//   per column. `bookTable` drops the leader dots and footnote letters and reads the rows with the
//   shared layout reader, after confirming the chosen column is the budget year's.
// - the General Fund tracking runs (the proposed and the enacted General Fund appropriations, line
//   by line): each department prints its appropriations and, for most departments, a
//   "<Department> Total" row; a department with a single appropriation may print no total row.
//   `trackingRunDepartments` reads one figure per department from those rows, checks each
//   department total against its appropriations, and reads the run's grand total.
//
// Every figure in these documents is in thousands of dollars.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { cellValue, figureValue, parseLayoutTable, totalRowOf } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";

export type PageText = (page: number) => string;

const THOUSAND = 1000;

/** A printed figure: "$1,234", "(1,234)", "-1,234", "2.0%", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const isFigure = (word: string) => FIGURE.test(word.replace(/\$/g, ""));

/**
 * A book page with the leader dots and the footnote letters that follow them removed, so each row
 * reads "<label>  <figures>". "Executive Offices ....... a  3,322" becomes "Executive Offices  3,322".
 */
export function withoutLeaders(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/\s*\.{3,}(\s+[a-z](?=\s))?/g, "   "))
    .join("\n");
}

export interface BookTableSpec {
  /** The line just above the first row (the lower line of the column header). */
  start: RegExp;
  /** The total row's label. */
  end: RegExp;
  /** Figures per row. */
  columns: number;
  /** The 0-based column read. */
  column: number;
  /** Lines inside the table to pass over (subtotals, group headings). */
  skip?: RegExp;
  /**
   * The budget year's label as printed above the column ("2026-27"), checked against the year
   * header line; null where the header prints no years (Department Funding Summary).
   */
  year: string | null;
}

/** The figures of the year header line above a table: "2024-25 2025-26 2026-27 ...". */
function yearHeader(lines: string[], startAt: number): string[] {
  for (let i = startAt; i >= 0; i--) {
    const years = lines[i]?.match(/\b(19|20)\d{2}-\d{2}\b/g) ?? [];
    if (years.length >= 3) return years;
  }
  throw new Error("no year header line above the table");
}

/**
 * The rows of a book table, the total row last. Throws if the chosen column is not headed by the
 * budget year.
 */
export function readBookRows(pageText: string, spec: BookTableSpec) {
  const text = withoutLeaders(pageText);
  const lines = text.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  if (spec.year !== null) {
    const years = yearHeader(lines, startAt);
    if (years.length !== spec.columns || years[spec.column] !== spec.year)
      throw new Error(
        `column ${spec.column} is headed ${years[spec.column] ?? "nothing"}, expected ${spec.year} (header: ${years.join(" ")})`,
      );
    if (!/\bBudget\b/.test(lines.slice(0, startAt + 1).join(" ")))
      throw new Error("no Budget column header above the table");
  }
  return parseLayoutTable(text, {
    start: spec.start,
    end: spec.end,
    columns: spec.columns,
    ...(spec.skip ? { skip: spec.skip } : {}),
  });
}

/** A book table in thousands of dollars (or whole positions), with a receipt for every figure. */
export function bookTable(
  pageText: PageText,
  meta: TableMeta & { spec: BookTableSpec; columnLabel: string; unit: "thousands" | "positions" },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a book table needs a page`);
  const rows = readBookRows(pageText(meta.page), meta.spec);
  const scale = meta.unit === "thousands" ? THOUSAND : 1;
  if (meta.precision !== scale)
    throw new Error(`${meta.id}: precision ${meta.precision} for a table in ${meta.unit}`);
  const cite = (row: string) => ({
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row,
    column: meta.columnLabel,
  });
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    const value = cellValue(row, meta.spec.column);
    if (value === null || value === 0) continue;
    // A footnote marker printed after the label ("Executive Offices a", "Executive Offices *")
    // is not part of the name.
    const label = row.label.replace(/\s+([a-z]|\*+)$/, "");
    const { name, key } = normalizeLabel(label, meta.aliases);
    lines.push({
      key,
      name,
      original: label,
      amount: Math.round(value * scale),
      receipt: cite(label),
    });
  }
  const totalRow = totalRowOf(rows);
  const total = cellValue(totalRow, meta.spec.column);
  if (total === null) throw new Error(`${meta.id}: the total row prints a dash`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: Math.round(total * scale), receipt: cite(totalRow.label) },
    lines,
  };
}

// ---- General Fund tracking runs ----

export interface TrackingRunSpec {
  /** Figures per data row. */
  columns: number;
  /** The 0-based column read (the budget year's). */
  column: number;
  /** The column's header as printed, checked on every page that has rows. */
  header: RegExp;
  /** The grand total row's label. */
  total: RegExp;
  pages: { first: number; last: number };
  /** Every row's change column equals the budget column less the earlier year's (within $1,000). */
  change: { from: number; to: number; change: number };
}

interface Row {
  label: string;
  figures: string[];
  starred: boolean;
  /** The nearest heading printed above the row ("The Pennsylvania State University"). */
  under: string | null;
  page: number;
  indent: number;
  /** The line as printed, and where each figure ends on it. */
  text: string;
  ends: number[];
}

/** Lines that repeat the page header, title or column header, or give a page number. */
const PAGE_FURNITURE =
  /Tracking Run|amounts in thousands|Department\/Appropriation|Available with|Supplementals|--Difference--|Budget Over|Enacted Over|^\s*(\d{4}-\d{2}\s+)*\d{4}-\d{2}\s*(\$\s+%)?\s*$|^\s*(Available|Supplemental|Revised|Budget|Enacted|Change|\$|%|\d{4}-\d{2}|\s)+$/i;

/**
 * A tracking-run line as its label and figures. The label and the figures stand apart by two or
 * more spaces (or leader dots), so a label ending in a number ("Annual Fixed Charges - Project
 * 70") keeps it. A footnote star after a figure ("57,710 *", "65.25%*") is dropped, and "-%" (a
 * percent change of nothing) is a dash. Anything else after the first figure is refused.
 */
export function splitRow(line: string): { label: string; figures: string[]; starred: boolean } {
  const chunks = withoutLeaders(line)
    .trim()
    .split(/\s{2,}/)
    // "$ 155,429 $ 145,080" (figures one space apart) is split into figures; a label is not.
    .flatMap((c) => {
      const words = c.split(/\s+/);
      return words.every((w) => w === "$" || isFigure(w.replace(/\*+$/, ""))) ? words : [c];
    })
    .map((c) =>
      c
        .replace(/\*+$/, "")
        .replace(/^\$\s*/, "")
        .trim(),
    )
    .map((c) => (c === "-%" ? "-" : c))
    .filter((c) => c !== "" && c !== "$");
  const label: string[] = [];
  const figures: string[] = [];
  for (const c of chunks) {
    if (figures.length === 0 && !isFigure(c)) label.push(c);
    else if (isFigure(c)) figures.push(c);
    else throw new Error(`"${line.trim()}": "${c}" after the figures`);
  }
  // A star after the figures marks the row with a footnote (the 2023-24 enacted run's
  // "*Requires enactment of non-preferred legislation."); a star before the label is another note.
  const starred = figures.length > 0 && /\d[\d,]*%?\s*\*/.test(line);
  return { label: label.join(" ").replace(/^\*\s*/, ""), figures, starred };
}

export interface DepartmentFigure {
  /** The printed label of the row the figure is on ("Executive Offices Total", or the appropriation). */
  row: string;
  /** The department's name: the total row's label without "Total", or the department heading. */
  department: string;
  /** Thousands of dollars as printed; null for a dash. */
  value: number | null;
  page: number;
  /** The department's appropriations the run marks with a star after their figures. */
  starred: { row: string; under: string | null; value: number | null; page: number }[];
}

export interface TrackingRun {
  departments: DepartmentFigure[];
  total: { row: string; value: number; page: number };
}

const value = (figures: string[], column: number): number | null => {
  const f = figures[column];
  if (f === undefined) throw new Error(`row has no column ${column}`);
  return f === "" ? null : figureValue(f);
};

/** Where each of a line's trailing figures ends (character offset), right to left as printed. */
export function figureEnds(line: string, count: number): number[] {
  const tokens = [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    end: m.index + m[0].length,
  }));
  const ends: number[] = [];
  for (let i = tokens.length - 1; i >= 0 && ends.length < count; i--) {
    const t = (tokens[i] as { text: string; end: number }).text.replace(/\*+$/, "");
    if (t === "" || t === "$") continue;
    const word = t === "-%" ? "-" : t;
    if (!isFigure(word)) break;
    ends.unshift((tokens[i] as { end: number }).end);
  }
  if (ends.length !== count) throw new Error(`"${line.trim()}": cannot place its figures`);
  return ends;
}

/**
 * The row's figures, one per column. A row that prints fewer figures than there are columns (a
 * blank instead of a dash: a new appropriation's earlier year or percent change) has each figure
 * placed in the column whose right edge it lines up with, as the page's full rows set them; a
 * blank column is "" and reads as nothing.
 */
function placeFigures(row: Row, edges: number[] | null, columns: number): string[] {
  if (row.figures.length === columns) return row.figures;
  if (!edges)
    throw new Error(
      `page ${row.page}: "${row.text.trim()}" has blank columns and the page has no full row`,
    );
  const out: string[] = Array.from({ length: columns }, () => "");
  let next = 0;
  for (const [i, end] of row.ends.entries()) {
    let best = -1;
    for (let c = next; c < columns; c++)
      if (
        best < 0 ||
        Math.abs((edges[c] as number) - end) < Math.abs((edges[best] as number) - end)
      )
        best = c;
    if (best < 0 || Math.abs((edges[best] as number) - end) > 4)
      throw new Error(`page ${row.page}: "${row.text.trim()}": a figure lines up with no column`);
    out[best] = row.figures[i] as string;
    next = best + 1;
  }
  return out;
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

/**
 * One figure per department of a General Fund tracking run. A department's figure is its
 * "<Department> Total" row, which must equal the sum of its appropriations (within the rounding
 * of figures printed in thousands); a department printed without a total row must have exactly
 * one appropriation, whose figure is the department's. Every row's change column must equal the
 * difference of its year columns, which confirms each figure was read in its own column.
 */
export function trackingRunDepartments(pageText: PageText, spec: TrackingRunSpec): TrackingRun {
  const departments: DepartmentFigure[] = [];
  const starredOf = (rows: Row[]) =>
    rows
      .filter((r) => r.starred)
      .map((r) => ({
        row: r.label,
        under: r.under,
        value: value(r.figures, spec.column),
        page: r.page,
      }));
  let heading: string | null = null;
  let block: Row[] = [];
  let grand: TrackingRun["total"] | null = null;

  const closeBlock = () => {
    if (block.length === 0) return;
    if (block.length > 1 || heading === null)
      throw new Error(
        `department "${heading}" has ${block.length} appropriations and no total row (page ${block[0]?.page})`,
      );
    const only = block[0] as Row;
    departments.push({
      row: only.label,
      department: heading,
      value: value(only.figures, spec.column),
      page: only.page,
      starred: starredOf([only]),
    });
    block = [];
  };

  for (let page = spec.pages.first; page <= spec.pages.last; page++) {
    const items: (Row | { heading: string; indent: number })[] = [];
    let under: string | null = null;
    let sawHeader = false;
    for (const text of pageText(page).split("\n")) {
      if (text.trim() === "") continue;
      if (spec.header.test(text)) sawHeader = true;
      if (PAGE_FURNITURE.test(text)) continue;
      const { label, figures, starred } = splitRow(text);
      const indent = text.length - text.trimStart().length;
      if (figures.length === 0) {
        if (!text.trimStart().startsWith("*")) {
          items.push({ heading: label, indent });
          under = label;
        }
        continue;
      }
      if (label === "" && figures.length === 1 && /^\d{1,3}$/.test(figures[0] as string)) continue;
      if (!sawHeader) throw new Error(`page ${page}: rows before the column header ${spec.header}`);
      if (figures.length > spec.columns)
        throw new Error(
          `page ${page}: "${text.trim()}" has ${figures.length} figures, expected ${spec.columns}`,
        );
      items.push({
        label,
        figures,
        starred,
        under,
        page,
        indent,
        text,
        ends: figureEnds(text, figures.length),
      });
    }
    const full = items.filter((r): r is Row => "figures" in r && r.figures.length === spec.columns);
    const edges =
      full.length > 0
        ? Array.from({ length: spec.columns }, (_, c) =>
            median(full.map((r) => r.ends[c] as number)),
          )
        : null;

    for (const item of items) {
      if (!("figures" in item)) {
        // A heading at the margin starts a department, unless the department under way has
        // several appropriations and no total yet (a sub-heading printed at the margin, as the
        // state-related universities are on some pages); indented headings (the Legislature's
        // chambers) are passed over.
        if (item.indent === 0 && block.length <= 1) {
          closeBlock();
          heading = item.heading;
        }
        continue;
      }
      const row = { ...item, figures: placeFigures(item, edges, spec.columns) };
      const [from, to, change] = [spec.change.from, spec.change.to, spec.change.change].map(
        (i) => value(row.figures, i) ?? 0,
      ) as [number, number, number];
      // A blank change column (a new appropriation on some pages) cannot be checked.
      if (row.figures[spec.change.change] !== "" && Math.abs(to - from - change) > 1)
        throw new Error(`page ${page}: "${row.text.trim()}": the change column does not match`);
      if (spec.total.test(row.label)) {
        closeBlock();
        const v = value(row.figures, spec.column);
        if (v === null) throw new Error("the grand total prints a dash");
        grand = { row: row.label, value: v, page };
        continue;
      }
      if (/^Subtotal$/i.test(row.label)) continue;
      const totalOf = /^(.+?)\s+Total$/.exec(row.label);
      if (totalOf) {
        const v = value(row.figures, spec.column);
        const sum = block.reduce((acc, r) => acc + (value(r.figures, spec.column) ?? 0), 0);
        const slack = (block.length + 1) / 2;
        if (block.length === 0 || Math.abs(sum - (v ?? 0)) > slack)
          throw new Error(
            `${row.label}: its ${block.length} appropriations add up to ${sum}, the total row prints ${v}`,
          );
        departments.push({
          row: row.label,
          department: totalOf[1] as string,
          value: v,
          page,
          starred: starredOf(block),
        });
        block = [];
        continue;
      }
      block.push(row);
    }
  }
  closeBlock();
  if (!grand) throw new Error(`grand total ${spec.total} not found`);
  return { departments, total: grand };
}

/** A tracking run as a General Fund table by department, in whole dollars. */
export function trackingRunTable(
  run: TrackingRun,
  meta: Omit<TableMeta, "page" | "pageLabel"> & {
    columnLabel: string;
    pageLabel: (page: number) => string;
  },
): BudgetTable {
  const cite = (row: string, page: number) => ({
    doc: meta.doc,
    page,
    pageLabel: meta.pageLabel(page),
    table: meta.title,
    row,
    column: meta.columnLabel,
  });
  const lines: BudgetLine[] = [];
  for (const d of run.departments) {
    if (d.value === null || d.value === 0) continue;
    const { name, key } = normalizeLabel(d.department, meta.aliases);
    lines.push({
      key,
      name,
      original: d.row,
      amount: d.value * THOUSAND,
      receipt: cite(d.row, d.page),
    });
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: run.total.value * THOUSAND, receipt: cite(run.total.row, run.total.page) },
    lines,
  };
}
