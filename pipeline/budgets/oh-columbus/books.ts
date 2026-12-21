// Readers for the City of Columbus's budget documents (Department of Finance and Management).
//
// The Mayor's Proposed Operating Budget prints, in whole dollars or positions, a column per year
// with the budget year last ("2027 / Proposed"):
// - "GENERAL FUND EXPENDITURE AND BUDGET SUMMARY" and "GENERAL FUND PERSONNEL SUMMARY -- FULL-TIME":
//   a department either on one row, or as a heading line with no figures, a row per division and a
//   "Total" row; the table ends with "Total General Operating Fund" / "Total General Fund".
// - "EXPENDITURE AND BUDGET SUMMARY ALL FUNDS" (two pages): "GENERAL FUND" on one row, then fund
//   type headings ("SPECIAL REVENUE FUNDS"...), each fund as a heading with a row per division and,
//   where it has more than one, a "Total ..." row; the table ends with "Grand Total All Funds".
// - The City Auditor's Statement of Available Resources: "ESTIMATED GENERAL OPERATING FUND
//   REVENUE:", a row per source, "TOTAL ESTIMATED RESOURCES FROM REVENUE".
//
// The Adopted Budget summaries print the same department and fund lists with each column twice, as
// proposed and as amended by Council ("TOTAL", "AMENDED TOTAL"), the amended total last on the
// row. Some rows there print figures only in some columns, and stray dashes stand alone at the
// right edge of blank or heading lines, so the adopted reader takes the row's last figure only
// where it stands under the last column (its right edge within RIGHT_EDGE_SLACK characters of the
// table's rightmost figure).
//
// A department's or fund's division rows must add up to its "Total" row, and the lines to the
// table's printed total (the shared checks), which is how a misread row shows.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "1,234.00", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;
const isDash = (f: string) => /^[-–—]$/.test(f);
const RIGHT_EDGE_SLACK = 3;

export interface Row {
  label: string;
  figures: string[];
  /** Character position just after the last figure. */
  rightEdge: number;
  page: number;
  line: number;
}

/** A line's label and trailing figures (a lone "$" before a figure is dropped). */
export function splitLine(text: string): { label: string; figures: string[]; rightEdge: number } {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ word: m[0], at: m.index }));
  const figures: string[] = [];
  let rightEdge = 0;
  while (words.length > 0) {
    const last = itemAt(words, -1);
    const word = last.word.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    if (figures.length === 0) rightEdge = last.at + last.word.length;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.map((w) => w.word).join(" "), figures, rightEdge };
}

/** Lines of the table on each page: after the line matching `start`, up to the `end` row. */
export function tableRows(
  ctx: PlaceContext,
  doc: string,
  pages: number[],
  start: RegExp,
  end: RegExp,
): Row[] {
  const rows: Row[] = [];
  for (const [i, page] of pages.entries()) {
    const lines = ctx.pageText(doc, page).split("\n");
    const at = lines.findIndex((l) => start.test(l));
    if (at < 0) throw new Error(`${doc} p${page}: table header ${start} not found`);
    for (let n = at + 1; n < lines.length; n++) {
      const text = lines[n] ?? "";
      if (text.trim() === "") continue;
      const split = splitLine(text);
      if (split.label === "" && split.figures.every(isDash)) continue; // a stray dash
      if (
        split.label === "" &&
        split.figures.length === 1 &&
        /^\d{1,3}$/.test(split.figures[0] ?? "")
      )
        continue; // the page's folio
      if (split.label === "")
        throw new Error(`${doc} p${page} line ${n + 1}: figures with no label ("${text.trim()}")`);
      rows.push({ ...split, page, line: n + 1 });
      if (end.test(split.label)) return rows;
    }
    if (i === pages.length - 1) throw new Error(`${doc} p${page}: total row ${end} not found`);
  }
  return rows;
}

/** Which figure of a row is the budget column. */
export type ColumnPick =
  | { kind: "index"; columns: number; index: number }
  | { kind: "last"; rightEdge: Record<number, number> };

/** The figure in the budget column, null for a dash, undefined where the row has none there. */
function pick(row: Row, how: ColumnPick): number | null | undefined {
  if (how.kind === "index") {
    if (row.figures.length !== how.columns)
      throw new Error(
        `p${row.page} line ${row.line} ("${row.label}") has ${row.figures.length} figures, expected ${how.columns}`,
      );
    return figureValue(itemAt(row.figures, how.index));
  }
  if (row.rightEdge < edgeOf(how, row.page) - RIGHT_EDGE_SLACK) return undefined;
  return figureValue(itemAt(row.figures, -1));
}

function edgeOf(how: { rightEdge: Record<number, number> }, page: number): number {
  const edge = how.rightEdge[page];
  if (edge === undefined) throw new Error(`no last-column edge for page ${page}`);
  return edge;
}

/** Each page's rightmost figure edge among rows that print the table's full set of columns. */
export function lastColumnEdge(rows: Row[], columns: number): Record<number, number> {
  const edges: Record<number, number> = {};
  for (const r of rows.filter((r) => r.figures.length === columns))
    edges[r.page] = Math.max(edges[r.page] ?? 0, r.rightEdge);
  if (Object.keys(edges).length === 0) throw new Error(`no row prints ${columns} figures`);
  return edges;
}

interface Group {
  name: string;
  /** Where the name is printed. */
  namePage: number;
  rows: { row: Row; value: number | null }[];
}

const cite = (meta: TableMeta, page: number, pageLabel: string, row: string, column: string) => ({
  doc: meta.doc,
  page,
  pageLabel,
  table: meta.title,
  row,
  column,
});

export interface Misprint {
  divisionSum: number;
  totalRow: number;
  /** Which figure the table's grand total adds: the printed total row or the division rows. */
  use: "total" | "divisions";
  /** The snapshot's stage, named in a derived line's method. */
  stage: string;
}

export interface GroupedTableSpec {
  meta: TableMeta;
  /** The printed page label of each page read, by PDF page index. */
  pageLabels: Record<number, string>;
  pages: number[];
  start: RegExp;
  end: RegExp;
  column: ColumnPick;
  columnLabel: string;
  /** A row closing a department or fund: "Total", "Total SCMR". */
  totalRow: RegExp;
  /** A heading with no figures that names a group of funds, not a fund ("SPECIAL REVENUE FUNDS"). */
  categoryHeading?: RegExp;
  /** A heading that is the first half of the next row's label ("Total General"). */
  labelPrefix?: RegExp;
  /** The second half of a wrapped label, after its first half or the previous row ("gf agency bills)"). */
  labelSuffix?: RegExp;
  /** Measure precision used to compare a group's division rows with its total row. */
  tolerance?: number;
  /**
   * Groups whose division rows the book itself adds up wrongly, by group name: the division sum
   * and the total row exactly as found, and which of the two the table's own grand total adds
   * (the shared sum check then confirms the choice). `notes` says so; any other mismatch stops
   * the place.
   */
  misprints?: Record<string, Misprint> | undefined;
  notes?: string[];
}

/**
 * A table of departments (or funds), each printed on one row or as a heading, division rows and a
 * total row. Lines are the departments: a one-row department's own figure, a grouped department's
 * total row (cited by the total row, named by its heading). A grouped department's division rows
 * must add up to its total row; a heading with a single division row and no total row takes that
 * row's figure. Rows printing a dash or zero in the column are left out.
 */
export function groupedTable(ctx: PlaceContext, spec: GroupedTableSpec): BudgetTable {
  const { meta } = spec;
  const rows = tableRows(ctx, meta.doc, spec.pages, spec.start, spec.end);
  const label = (page: number) => {
    const l = spec.pageLabels[page];
    if (!l) throw new Error(`${meta.id}: no page label for page ${page}`);
    return l;
  };
  const lines: BudgetLine[] = [];
  const add = (original: string, amount: number | null, page: number, row: string) => {
    if (amount === null || amount === 0) return;
    const { name, key } = normalizeLabel(original, meta.aliases);
    lines.push({
      key,
      name,
      original,
      amount,
      receipt: cite(meta, page, label(page), row, spec.columnLabel),
    });
  };
  const tolerance = spec.tolerance ?? 0;
  let group: Group | null = null;
  let prefix = "";
  let lastSingle: BudgetLine | null = null;
  const flush = () => {
    if (!group) return;
    if (group.rows.length === 1) {
      const only = group.rows[0] as { row: Row; value: number | null };
      add(group.name, only.value, only.row.page, `${group.name}: ${only.row.label}`);
    } else if (group.rows.length > 1)
      throw new Error(`${meta.id}: "${group.name}" has ${group.rows.length} rows and no total row`);
    group = null;
  };
  for (const row of rows) {
    const heading =
      row.figures.length === 0 ||
      (row.figures.every(isDash) &&
        spec.column.kind === "last" &&
        row.rightEdge >= edgeOf(spec.column, row.page) - RIGHT_EDGE_SLACK &&
        row.figures.length === 1);
    if (heading) {
      if (spec.labelSuffix?.test(row.label) && lastSingle) {
        lastSingle.original = `${lastSingle.original} ${row.label}`;
        const n = normalizeLabel(lastSingle.original, meta.aliases);
        lastSingle.name = n.name;
        lastSingle.key = n.key;
        lastSingle.receipt.row = lastSingle.original;
        continue;
      }
      if (spec.labelPrefix?.test(row.label)) {
        prefix = row.label;
        continue;
      }
      flush();
      lastSingle = null;
      if (spec.categoryHeading?.test(row.label)) continue;
      group = { name: row.label, namePage: row.page, rows: [] };
      continue;
    }
    let rowLabel = prefix ? `${prefix} ${row.label}` : row.label;
    prefix = "";
    // A label wrapped above its figures: "Finance Technology (pays" / "gf agency bills) ...".
    if (spec.labelSuffix?.test(row.label) && group && group.rows.length === 0) {
      rowLabel = `${group.name} ${row.label}`;
      group = null;
    }
    const value = pick(row, spec.column);
    if (spec.end.test(rowLabel)) {
      flush();
      if (value === undefined || value === null)
        throw new Error(`${meta.id}: the total row prints no figure in the column`);
      const page = row.page;
      return {
        id: meta.id,
        measure: meta.measure,
        scope: meta.scope,
        dimension: meta.dimension,
        basisKey: meta.basisKey,
        precision: meta.precision,
        title: meta.title,
        total: {
          amount: value,
          receipt: cite(meta, page, label(page), rowLabel, spec.columnLabel),
        },
        lines,
      };
    }
    if (value === undefined)
      throw new Error(`${meta.id}: p${row.page} "${rowLabel}" prints nothing in the column`);
    if (group && spec.totalRow.test(rowLabel)) {
      const g: Group = group;
      const sum = g.rows.reduce((s, r) => s + (r.value ?? 0), 0);
      const misprint = spec.misprints?.[g.name];
      if (misprint && misprint.divisionSum === sum && misprint.totalRow === value) {
        spec.notes?.push(
          misprint.use === "total"
            ? `${meta.title}, ${spec.columnLabel}: the ${g.name} division rows add up to ${sum}, but the book's "${rowLabel}" row prints ${value}; the line keeps the printed total row, which is what the table's own grand total adds.`
            : `${meta.title}, ${spec.columnLabel}: the book's ${g.name} "${rowLabel}" row prints ${value}, but its division rows add up to ${sum}, which is what the table's own grand total adds; the line is the sum of the division rows (a derived figure citing each).`,
        );
        if (misprint.use === "divisions") {
          const { name, key } = normalizeLabel(g.name, meta.aliases);
          const inputs = g.rows
            .filter((r) => r.value !== null && r.value !== 0)
            .map((r) =>
              cite(
                meta,
                r.row.page,
                label(r.row.page),
                `${g.name}: ${r.row.label}`,
                spec.columnLabel,
              ),
            );
          lines.push({
            key,
            name,
            original: g.name,
            amount: sum,
            receipt: {
              ...cite(meta, row.page, label(row.page), `${g.name}: ${rowLabel}`, spec.columnLabel),
              derived: {
                method: `${misprint.stage} figure: the sum of the department's division rows, because the book's total row misprints it`,
                inputs,
              },
            },
          });
          group = null;
          lastSingle = null;
          continue;
        }
      } else if (Math.abs(sum - (value ?? 0)) > tolerance + 1e-9)
        throw new Error(
          `${meta.doc} ${meta.id}: "${g.name}" division rows add up to ${sum}, its "${rowLabel}" row is ${value}`,
        );
      add(g.name, value, row.page, `${g.name}: ${rowLabel}`);
      group = null;
      lastSingle = null;
      continue;
    }
    if (group) {
      group.rows.push({ row, value });
      continue;
    }
    add(rowLabel, value, row.page, rowLabel);
    lastSingle = lines.at(-1) ?? null;
  }
  throw new Error(`${meta.id}: total row ${spec.end} not reached`);
}

export interface ListTableSpec {
  meta: TableMeta;
  pageLabel: string;
  start: RegExp;
  end: RegExp;
  /** The column's header as recorded, where the statement prints one; null where it prints none. */
  column?: string | null;
}

/**
 * A plain list: one figure per row, the end row last (the City Auditor's statement). Where the
 * statement prints no column header, receipts carry `column: null`.
 */
export function listTable(ctx: PlaceContext, spec: ListTableSpec): BudgetTable {
  const { meta } = spec;
  if (meta.page === null) throw new Error(`${meta.id}: no page`);
  const rows = tableRows(ctx, meta.doc, [meta.page], spec.start, spec.end);
  const lines: BudgetLine[] = [];
  const at = (row: string) => ({
    doc: meta.doc,
    page: meta.page,
    pageLabel: spec.pageLabel,
    table: meta.title,
    row,
    column: spec.column ?? null,
  });
  for (const row of rows) {
    if (row.figures.length !== 1)
      throw new Error(`${meta.id}: "${row.label}" has ${row.figures.length} figures, expected 1`);
    const raw = figureValue(itemAt(row.figures, 0));
    if (raw === null) continue;
    const amount = Math.round(raw);
    if (amount !== raw) throw new Error(`${meta.id}: "${row.label}" is not whole dollars`);
    if (spec.end.test(row.label))
      return {
        id: meta.id,
        measure: meta.measure,
        scope: meta.scope,
        dimension: meta.dimension,
        basisKey: meta.basisKey,
        precision: meta.precision,
        title: meta.title,
        total: { amount, receipt: at(row.label) },
        lines,
      };
    if (amount === 0) continue;
    const { name, key } = normalizeLabel(row.label, meta.aliases);
    lines.push({ key, name, original: row.label, amount, receipt: at(row.label) });
  }
  throw new Error(`${meta.id}: total row ${spec.end} not reached`);
}

/** The printed folio of a page: the last line that is only a number. */
export function folioOf(pageText: string): string | null {
  const lines = pageText.split("\n").map((l) => l.trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i] ?? "";
    if (l === "") continue;
    return /^\d{1,3}$/.test(l) ? l : null;
  }
  return null;
}
