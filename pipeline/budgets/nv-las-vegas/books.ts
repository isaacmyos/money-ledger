// Readers for the City of Las Vegas's budget books (./3240000.ts). Each Final Budget is the
// State of Nevada's local-government budget form (Nevada Department of Taxation): Schedule S-1
// (budget summary), Schedule S-2 (statistical data, FTE by function) and, for each fund, Schedule B
// pages whose budget-year columns are headed "TENTATIVE APPROVED" and "FINAL APPROVED".
//
// The form leaves cells blank (a proprietary-funds column with no governmental figure, a function
// with no actuals), so a row's figures cannot be told apart by counting them as the shared layout
// reader does. These readers place each figure in the column whose header marker ("(1)" ... "(5)",
// or "ENDING 06/30/27") it sits under, by its character position in pdftotext -layout text, and
// refuse a row that puts two figures under one marker. Nothing here decides which column or table
// a figure comes from: the place file does.
import type { BudgetCite, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "0.6765", or a dash. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;
/** The form's "not applicable" cell: XXXXXXXXXX. */
const PLACEHOLDER = /^[Xx]{4,}$/;

export interface ColumnRow {
  /** The label as printed; a label set on the line above a figures-only line is joined to it. */
  label: string;
  /** One cell per column marker: the figure as printed, or null where the cell is blank. */
  cells: (string | null)[];
  /** 1-based line number within the page text. */
  line: number;
}

export interface ColumnTableSpec {
  /** The line that holds the column markers. */
  markerLine: RegExp;
  /** Each column's marker on that line (a global regex): "(1)", "ENDING 06/30/27". */
  marker: RegExp;
  /** How many markers the marker line must hold. */
  columns: number;
  /** Rows start after the first line (after the marker line) matching this. */
  start: RegExp;
  /** The last row's label: it closes the table. */
  end: RegExp;
  /** The table runs on to the next page: read to the page's foot (`foot`), with no end row. */
  continues?: boolean;
  /** The first line of the page's foot (the form's footer); rows stop there on a continued page. */
  foot?: RegExp;
}

interface Token {
  text: string;
  start: number;
  end: number;
}

function tokens(line: string): Token[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** The character centre of each column marker on the marker line. */
export function columnCenters(
  lines: string[],
  spec: ColumnTableSpec,
): { at: number; centers: number[] } {
  const at = lines.findIndex((l) => spec.markerLine.test(l));
  if (at < 0) throw new Error(`column marker line ${spec.markerLine} not found on the page`);
  const flags = spec.marker.flags.includes("g") ? spec.marker.flags : `${spec.marker.flags}g`;
  const marker = new RegExp(spec.marker.source, flags);
  const centers = [...itemAt(lines, at).matchAll(marker)].map(
    (m) => m.index + (m[0].length - 1) / 2,
  );
  if (centers.length !== spec.columns)
    throw new Error(
      `the marker line has ${centers.length} column markers, expected ${spec.columns}`,
    );
  return { at, centers };
}

const hasLower = (s: string) => /[a-z]/.test(s);

/**
 * The rows of a table, the `end` row last. A line with a label and no figures is held: it becomes
 * the label of a following figures-only line ("Total Intergovernmental Revenues" over its
 * figures), or is joined to the next row's label when both are printed in capitals ("TOTAL
 * EXPENDITURES - ALL" over "FUNCTIONS 731,932,228 ..."); otherwise it is a row with no figures
 * (a function with no budget, a heading) and is dropped.
 */
export function readColumnRows(pageText: string, spec: ColumnTableSpec): ColumnRow[] {
  const lines = pageText.split("\n");
  const { at, centers } = columnCenters(lines, spec);
  const startAt = lines.findIndex((l, i) => i >= at && spec.start.test(l));
  if (startAt < 0)
    throw new Error(`table start ${spec.start} not found at or after the column markers`);
  const rows: ColumnRow[] = [];
  let pending = "";
  for (let i = startAt + 1; i < lines.length; i++) {
    if (spec.continues && spec.foot?.test(itemAt(lines, i))) return rows;
    const words = tokens(itemAt(lines, i));
    if (words.length === 0) continue;
    const figures: Token[] = [];
    while (words.length > 0) {
      const last = itemAt(words, -1);
      if (!FIGURE.test(last.text) && !PLACEHOLDER.test(last.text)) break;
      figures.unshift(last);
      words.pop();
    }
    const label = words.map((w) => w.text).join(" ");
    if (figures.length === 0) {
      pending = pending ? `${pending} ${label}` : label;
      continue;
    }
    let full = label;
    if (pending !== "") {
      if (label === "") full = pending;
      else if (!hasLower(pending) && !hasLower(label)) full = `${pending} ${label}`;
    }
    pending = "";
    if (full === "") throw new Error(`line ${i + 1} has figures but no label`);
    const cells: (string | null)[] = centers.map(() => null);
    for (const f of figures) {
      const center = f.start + (f.end - f.start - 1) / 2;
      let best = 0;
      for (const [c, x] of centers.entries())
        if (Math.abs(x - center) < Math.abs(itemAt(centers, best) - center)) best = c;
      if (cells[best] !== null)
        throw new Error(`line ${i + 1} ("${full}") puts two figures under column ${best + 1}`);
      cells[best] = PLACEHOLDER.test(f.text) ? null : f.text;
    }
    rows.push({ label: full, cells, line: i + 1 });
    if (spec.end.test(full)) return rows;
  }
  if (spec.continues) return rows;
  throw new Error(`total row ${spec.end} not found after the table start`);
}

/** The whole-dollar (or FTE) value of a cell; a blank cell or a dash is null. */
export function cellAmount(row: ColumnRow, column: number): number | null {
  const cell = row.cells[column];
  if (cell === undefined) throw new Error(`"${row.label}" has no column ${column + 1}`);
  return cell === null ? null : figureValue(cell);
}

/** The printed page number at the foot of a form page ("Page 24"), or the PDF page. */
export function formFolio(pageText: string, page: number): string {
  const m = /^\s*Page (\d{1,3})\s*$/m.exec(pageText);
  return m?.[1] ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/**
 * The edition a Final Budget book prints on its contents page ("FY 2027 FINAL BUDGET"), checked
 * against the fiscal year the place file expects. The books are the City's final budgets only.
 */
export function finalBudgetEdition(pageText: string, fiscalYear: number): void {
  const flat = pageText.replace(/\s+/g, " ");
  if (!new RegExp(`CITY OF LAS VEGAS, NEVADA FY ${fiscalYear} FINAL BUDGET`).test(flat))
    throw new Error(`the contents page does not print "FY ${fiscalYear} FINAL BUDGET"`);
  if (/TENTATIVE BUDGET/i.test(flat.slice(0, 200)))
    throw new Error("the contents page names a tentative budget");
}

/**
 * Check that a Schedule B page heads its budget-year columns as the Nevada form does, for the
 * fiscal year expected: "BUDGET YEAR ENDING 6/30/<year>" over "TENTATIVE" (3) and "FINAL" (4),
 * both "APPROVED". pdftotext splits one book's "TENTATIVE" as "T ENTATIVE".
 */
export function checkScheduleBHeader(pageText: string, fiscalYear: number): void {
  const head = pageText.split("\n").slice(0, 10).join("\n");
  if (!head.includes(`BUDGET YEAR ENDING 6/30/${fiscalYear}`))
    throw new Error(
      `Schedule B page does not head its columns "BUDGET YEAR ENDING 6/30/${fiscalYear}"`,
    );
  if (!/T ?ENTATIVE\s+FINAL/.test(head) || !/APPROVED\s+APPROVED/.test(head))
    throw new Error('Schedule B page does not print "TENTATIVE APPROVED" and "FINAL APPROVED"');
}

export interface PageRef {
  page: number;
  pageLabel: string;
}

/**
 * A table whose lines and total are rows of one column of a form page (or of several pages, the
 * total on the last). `lines` picks the rows that are the table's lines (by default every row but
 * the total); a row printing a blank or zero in the column is left out, as the shared reader does.
 */
export function columnTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    spec: ColumnTableSpec;
    column: number;
    columnLabel: string;
    pages: PageRef[];
    lines?: (row: ColumnRow) => boolean;
  },
): BudgetTable {
  const picked: { row: ColumnRow; at: PageRef }[] = [];
  let total: { row: ColumnRow; at: PageRef } | null = null;
  for (const [i, at] of meta.pages.entries()) {
    const last = i === meta.pages.length - 1;
    const rows = readColumnRows(ctx.pageText(meta.doc, at.page), {
      ...meta.spec,
      continues: !last,
    });
    const body = last ? rows.slice(0, -1) : rows;
    for (const row of body) if (!meta.lines || meta.lines(row)) picked.push({ row, at });
    if (last) total = { row: itemAt(rows, -1), at };
  }
  if (!total) throw new Error(`${meta.id}: no total row`);
  const lines = picked.flatMap(({ row, at }) => {
    const amount = cellAmount(row, meta.column);
    if (amount === null || amount === 0) return [];
    return [lineOf({ ...meta, ...at }, row.label, amount, meta.columnLabel)];
  });
  const amount = cellAmount(total.row, meta.column);
  if (amount === null) throw new Error(`${meta.id}: the total row prints no figure in the column`);
  const receipt: BudgetCite = {
    doc: meta.doc,
    page: total.at.page,
    pageLabel: total.at.pageLabel,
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
