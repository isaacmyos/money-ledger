// Read the summary tables of the City of Fresno's budget books (pdftotext -layout text, one page at
// a time). Every Fresno book since FY 2022 prints the same summary schedules in its Section A:
//
// - "Total City Resources": revenue by source, all appropriated funds, with the beginning balance;
// - "Total City Appropriations": appropriations by category, ending in the Net City Budget;
// - "Appropriations Summary by Department/Primary Funding Source": by department, ending in the
//   Net City Budget;
// - "Revenue Summary by Fund Type" ("Revenues Summary by Fund Classification" before FY 2025) and
//   "Appropriations Summary by Fund Type" (or "by Fund Classification");
// - "Authorized Position Detail": FTE by department;
// - the General Fund Overview's table for fund 1000-1001 (10101 before FY 2024), in thousands.
//
// Rows are a label followed by a fixed number of figures (the actual, amended and budget-year
// columns and a percent change). A row is read from the right: exactly `columns` figures, the rest
// is the label, so a label ending in a footnote marker ("City Attorney (2)") keeps it. Group
// headings ("General Fund Departments", "Local Taxes") are skipped; a label printed on two lines
// ("Parks, After School, Recreation & Community" / "Services") is joined. Subtotals are read and
// left out of the lines. Rows labeled "Less: ..." (interdepartmental charges, net interfund
// transfers) are deductions the table prints as positive figures; they are
// recorded as negative lines, so the lines add up to the net total the table prints.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "(.30)", "0", "-" or a percent. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

export interface BookRow {
  label: string;
  figures: string[];
  /** 1-based line number on the page. */
  line: number;
  /** Leading spaces of the row's first line (the General Fund Overview nests its sub-items). */
  indent: number;
}

export interface RowSpec {
  /** The column-header line just above the first row. */
  start: RegExp;
  /** The total row's label; it closes the table and is returned last. */
  end: RegExp;
  /** Figures per row. */
  columns: number;
  /** Group headings and other lines without figures to pass over (matched against the trimmed line). */
  groups?: RegExp;
  /** Rows without figures are skipped rather than joined to the next row's label. */
  noWrap?: boolean;
  /** Footnote markers may stand between a row's figures ("4,817.80 (6) 4,826.80"); they are dropped. */
  innerFootnotes?: boolean;
}

/** The rows of a table on one page, its total row last. */
export function readRows(pageText: string, spec: RowSpec): BookRow[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: BookRow[] = [];
  let pending: { text: string; indent: number } | null = null;
  for (let i = startAt + 1; i < lines.length; i++) {
    const raw = itemAt(lines, i);
    const text = raw.trim();
    if (text === "") continue;
    if (spec.groups?.test(text)) {
      pending = null;
      continue;
    }
    // A footnote marker printed between two figures ("4,817.80 (6) 4,826.80") is not a column.
    const words = text
      .split(/\s+/)
      .filter(
        (w, k, all) =>
          !(
            spec.innerFootnotes &&
            /^\(\d\)$/.test(w) &&
            FIGURE.test(all[k - 1] ?? "") &&
            !/^\(\d\)$/.test(all[k - 1] ?? "") &&
            FIGURE.test(all[k + 1] ?? "")
          ),
      );
    let n = 0;
    while (n < words.length && FIGURE.test(itemAt(words, words.length - 1 - n))) n++;
    const indent = raw.length - raw.trimStart().length;
    if (n === 0) {
      if (spec.noWrap) continue;
      pending = pending
        ? { text: `${pending.text} ${text}`, indent: pending.indent }
        : { text, indent };
      continue;
    }
    if (n < spec.columns)
      throw new Error(`line ${i + 1} ("${text}") has ${n} figures, expected ${spec.columns}`);
    const own = words.slice(0, words.length - spec.columns).join(" ");
    const label = [pending?.text ?? "", own].filter((s) => s !== "").join(" ");
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    rows.push({
      label,
      figures: words.slice(words.length - spec.columns),
      line: i + 1,
      indent: pending?.indent ?? indent,
    });
    pending = null;
    if (spec.end.test(label)) return rows;
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** "City Attorney (2)" -> "City Attorney", "Police Department (6)(7)(9)(10)" -> "Police Department", "Sales Tax(a)" -> "Sales Tax". */
export function withoutFootnotes(label: string): string {
  return label.replace(/(\s?\((\d{1,2}|[a-e])\))+$/, "").trim();
}

/** How a reader finds a page: the folio at its foot ("A-3", "A - 11", "Page 1 of 7"), or else the PDF page. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  const folio = /(?:^|\s)([A-Z]) ?- ?(\d{1,3})(?:\s|$)/.exec(last);
  if (folio) return `printed page ${folio[1]}-${folio[2]}`;
  // The Council's motions lists: "Page 1 of 7" or "1 of 10" in the footer.
  const of = /(?:^|\s)(?:Page )?(\d{1,3}) of (\d{1,3})(?:\s|$)/.exec(last);
  return of ? `printed page ${of[1]} of ${of[2]}` : `PDF page ${page}`;
}

export interface BookTableSpec extends TableMeta {
  page: number;
  rows: RowSpec;
  /** 0-based index of the budget year's column among the row's figures. */
  column: number;
  columnLabel: string;
  /** Rows read but not recorded as lines (subtotals). */
  subtotal?: RegExp;
  /** Rows recorded as deductions (negative lines). */
  less?: RegExp;
  /** Only rows at the table's outer indent are lines (the General Fund Overview's sub-items are not). */
  outerOnly?: boolean;
  /** Figures printed in thousands (1000). */
  scale?: number;
  /** Renames that need judgment, keyed by the tidied name (footnote markers already removed). */
  names?: Readonly<Record<string, string>>;
}

/** A figure printed in thousands as dollars; whole-unit figures (dollars, FTE) as printed. */
const inDollars = (value: number, scale: number) => (scale > 1 ? Math.round(value * scale) : value);

/** A table from one page: lines from the budget year's column, the total from the end row. */
export function bookTable(ctx: PlaceContext, spec: BookTableSpec): BudgetTable {
  const scale = spec.scale ?? 1;
  if (scale > 1 && spec.precision !== scale)
    throw new Error(`${spec.id}: a table printed in units of ${scale} has precision ${scale}`);
  const rows = readRows(ctx.pageText(spec.doc, spec.page), spec.rows);
  const totalRow = itemAt(rows, -1);
  const body = rows.slice(0, -1).filter((r) => !spec.subtotal?.test(r.label));
  const outer = Math.min(...body.map((r) => r.indent));
  // Each line's name: footnote markers removed, then the place's renames.
  const aliases: Record<string, string> = {};
  for (const r of body) {
    const tidy = tidyName(r.label);
    const bare = tidyName(withoutFootnotes(r.label));
    aliases[tidy] = spec.names?.[bare] ?? bare;
  }
  const meta: TableMeta = { ...spec, aliases };
  const lines: BudgetLine[] = [];
  for (const r of body) {
    if (spec.outerOnly && r.indent > outer + 1) continue;
    const value = figureValue(itemAt(r.figures, spec.column));
    if (value === null || value === 0) continue;
    const sign = spec.less?.test(r.label) ? -1 : 1;
    lines.push(lineOf(meta, r.label, sign * inDollars(value, scale), spec.columnLabel));
  }
  const total = figureValue(itemAt(totalRow.figures, spec.column));
  if (total === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: {
      amount: inDollars(total, scale),
      receipt: {
        doc: spec.doc,
        page: spec.page,
        pageLabel: spec.pageLabel,
        table: spec.title,
        row: totalRow.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}

/** One row's figure in the budget year's column, with its receipt (a fund type's total). */
export function rowFigure(
  ctx: PlaceContext,
  spec: Omit<BookTableSpec, "subtotal" | "less" | "outerOnly" | "names"> & { row: RegExp },
): { amount: number; receipt: BudgetTable["total"]["receipt"] } {
  const rows = readRows(ctx.pageText(spec.doc, spec.page), spec.rows).filter((r) =>
    spec.row.test(r.label),
  );
  const row = rows[0];
  if (rows.length !== 1 || row === undefined)
    throw new Error(`${spec.id}: ${rows.length} rows match ${spec.row}, expected 1`);
  const value = figureValue(itemAt(row.figures, spec.column));
  if (value === null) throw new Error(`${spec.id}: ${row.label} prints a dash`);
  return {
    amount: inDollars(value, spec.scale ?? 1),
    receipt: {
      doc: spec.doc,
      page: spec.page,
      pageLabel: spec.pageLabel,
      table: spec.title,
      row: row.label,
      column: spec.columnLabel,
    },
  };
}

/**
 * Confirm the budget year's column header as printed: the header lines just above the first row
 * (from `from` lines above the start line down to it) hold every word of `columnLabel`, and the
 * start line names the stage. Throws otherwise, so a wrong page or edition stops the place.
 */
export function confirmHeader(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
  columnLabel: string,
  stageWord: string,
  from = 3,
): void {
  const lines = ctx.pageText(doc, page).split("\n");
  const at = lines.findIndex((l) => start.test(l));
  if (at < 0) throw new Error(`${doc} p${page}: header ${start} not found`);
  const header = lines.slice(Math.max(0, at - from), at + 1).join(" ");
  if (!new RegExp(`\\b${stageWord}\\b`).test(itemAt(lines, at)) && !header.includes(stageWord))
    throw new Error(`${doc} p${page}: header does not name the ${stageWord} column`);
  for (const word of columnLabel.split(" "))
    if (!header.includes(word))
      throw new Error(`${doc} p${page}: header lacks "${word}" of "${columnLabel}"`);
}
