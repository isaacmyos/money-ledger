// Read the summary tables of the City of Bridgeport's General Fund budget books (pdftotext -layout
// text, one page at a time). Every book, proposed and adopted, FY 2022 to FY 2027, prints in its
// Budget Summary:
//
// - "BY AGENCY CATEGORY": General Fund appropriations by the ten function codes (01 General
//   Government ... 10 Other BOE), with a total;
// - "BY APPROPRIATION TYPE": the same appropriations by the six character codes (01 Personnel
//   Services ... 06 Other Financing Uses), with the same total;
// - a revenue table by category ("BY AGENCY TYPE", "BY CATEGORY TYPE" or "SOURCES OF FUNDS"),
//   with a total equal to the appropriations (the book is balanced);
// - a personnel summary of full-time equivalents (FTE) by division (from FY 2022), with a total.
//
// A row is a label followed by exactly `columns` figures, read from the right; a "$" standing apart
// from its figure is dropped. A line without figures is joined to the next row's label, unless it
// matches `wrapAfter` (the end of the previous row's label, printed under it) or `skip`.
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { nameKey, tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "-1,234", ".5", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

export interface Row {
  label: string;
  figures: string[];
  /** 1-based line number on the page. */
  line: number;
}

export interface RowSpec {
  /** The column-header line just above the first row. */
  start: RegExp;
  /** The total row's label; it closes the table and is returned last. */
  end: RegExp;
  /** Figures per row. */
  columns: number;
  /** Lines to pass over (matched against the trimmed line): percent rows, stray chart labels. */
  skip?: RegExp;
  /** A line without figures that ends the label of the row above it ("PERMITS"). */
  wrapAfter?: RegExp;
}

/** A line with control characters (the FY 2027 books' text holds backspaces between columns) as spaces. */
function withoutControls(text: string): string {
  return Array.from(text)
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("");
}

/** The words of a line, with "$" signs removed ("$ 48,383,096", "-$7,108,562"). */
function wordsOf(text: string): string[] {
  return withoutControls(text)
    .trim()
    .split(/\s+/)
    .map((w) => w.replace(/\$/g, ""))
    .filter((w) => w !== "");
}

/** The rows of a table on one page, the total row last. Throws on a row with the wrong number of figures. */
export function readRows(pageText: string, spec: RowSpec): Row[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: Row[] = [];
  let pending = "";
  for (let i = startAt + 1; i < lines.length; i++) {
    const text = withoutControls(itemAt(lines, i)).replace(/\s+/g, " ").trim();
    if (text === "" || spec.skip?.test(text)) continue;
    const words = wordsOf(text);
    let n = 0;
    while (n < words.length && FIGURE.test(itemAt(words, words.length - 1 - n))) n++;
    if (n === words.length && n > 0 && n !== spec.columns)
      throw new Error(`line ${i + 1} ("${text}") has figures but no label`);
    if (n === 0) {
      const last = rows.at(-1);
      if (spec.wrapAfter?.test(text) && last && pending === "") {
        last.label = `${last.label} ${text}`;
        continue;
      }
      pending = pending ? `${pending} ${text}` : text;
      continue;
    }
    // A row's label may itself end in a code ("01 GENERAL GOVERNMENT" does not; "FY23" would):
    // only the last `columns` figures are figures, and there must be no more than that.
    if (n !== spec.columns)
      throw new Error(`line ${i + 1} ("${text}") has ${n} figures, expected ${spec.columns}`);
    const own = words.slice(0, words.length - n).join(" ");
    const label = [pending, own].filter((s) => s !== "").join(" ");
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    rows.push({ label, figures: words.slice(words.length - n), line: i + 1 });
    pending = "";
    if (spec.end.test(label)) return rows;
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** How a reader finds a page: the folio printed at its foot, or else the PDF page. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const tail = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .slice(-4);
  for (const line of tail) {
    const folio =
      /^(\d{1,3})(?:\s+(?:Return to TOC\.?|Go To TOC))?$/.exec(line) ??
      /^(\d{1,3})\s+CIT ?Y OF BRIDGEPORT/.exec(line) ??
      /BRIDGEPORT, CONNECTICUT\b.*?\s(\d{1,3})$/.exec(line);
    if (folio) return `printed page ${folio[1]}`;
  }
  return `PDF page ${page}`;
}

/**
 * Confirm the budget year's column header as printed: the header lines just above the first row
 * (from `from` lines above the start line down to it) hold every word of `columnLabel`. Throws
 * otherwise, so a wrong page, column or edition stops the place.
 */
export function confirmHeader(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
  columnLabel: string,
  from: number,
): void {
  const lines = ctx.pageText(doc, page).split("\n");
  const at = lines.findIndex((l) => start.test(l));
  if (at < 0) throw new Error(`${doc} p${page}: header ${start} not found`);
  const header = lines
    .slice(Math.max(0, at - from), at + 1)
    .join(" ")
    .replace(/[’‘]/g, "'")
    .toLowerCase();
  for (const word of columnLabel.replace(/[’‘]/g, "'").toLowerCase().split(" "))
    if (!header.includes(word))
      throw new Error(`${doc} p${page}: header lacks "${word}" of "${columnLabel}"`);
}

export interface BookTableSpec extends Omit<TableMeta, "aliases"> {
  page: number;
  rows: RowSpec;
  /** 0-based index of the budget year's column among each row's figures. */
  column: number;
  /** The column's header as printed (its words, joined across the header lines). */
  columnLabel: string;
  /** How many lines above the start line the column header begins. */
  headerLines: number;
  /** Labels lead with a two-digit code ("01 GENERAL GOVERNMENT", "19 PROPERTY TAX"); the name drops it. */
  codes?: boolean;
  /** Renames that need judgment, keyed by the tidied name (code removed). */
  names?: Readonly<Record<string, string>>;
  /** The name for the second row printed with the same tidied name, keyed by that name. */
  repeats?: Readonly<Record<string, string>>;
  /** Names by the printed code, where the book prints one (they win over `names`). */
  codeNames?: Readonly<Record<string, string>>;
}

/** A line's normalized name: the code dropped, spelling tidied, the place's renames applied. */
function nameOf(spec: BookTableSpec, label: string, seen: Set<string>): string {
  const code = spec.codes ? /^(\d{2})\s+/.exec(label)?.[1] : undefined;
  const bare = code === undefined ? label : label.slice(code.length).trim();
  const tidy = tidyName(bare);
  const name =
    (code === undefined ? undefined : spec.codeNames?.[code]) ?? spec.names?.[tidy] ?? tidy;
  if (!seen.has(nameKey(name))) return name;
  const repeat = spec.repeats?.[tidy];
  if (repeat === undefined || seen.has(nameKey(repeat)))
    throw new Error(`${spec.id}: two rows are named "${name}"`);
  return repeat;
}

function receipt(spec: BookTableSpec, row: string) {
  return {
    doc: spec.doc,
    page: spec.page,
    pageLabel: spec.pageLabel,
    table: spec.title,
    row,
    column: spec.columnLabel,
  };
}

/** A table from one page: lines from the budget year's column, the total from the end row. */
export function bookTable(ctx: PlaceContext, spec: BookTableSpec): BudgetTable {
  confirmHeader(ctx, spec.doc, spec.page, spec.rows.start, spec.columnLabel, spec.headerLines);
  const rows = readRows(ctx.pageText(spec.doc, spec.page), spec.rows);
  const totalRow = itemAt(rows, -1);
  const seen = new Set<string>();
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    // A dash or zero: no budget in that row this year, and no line (it changes no sum).
    const amount = figureValue(itemAt(r.figures, spec.column));
    if (amount === null || amount === 0) continue;
    const name = nameOf(spec, r.label, seen);
    seen.add(nameKey(name));
    lines.push({
      key: nameKey(name),
      name,
      original: r.label,
      amount,
      receipt: receipt(spec, r.label),
    });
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
    total: { amount: total, receipt: receipt(spec, totalRow.label) },
    lines,
  };
}

/** The total row's figure in the budget year's column (a table whose other rows nest subtotals). */
export function totalFigure(ctx: PlaceContext, spec: BookTableSpec): BudgetValue {
  confirmHeader(ctx, spec.doc, spec.page, spec.rows.start, spec.columnLabel, spec.headerLines);
  const rows = readRows(ctx.pageText(spec.doc, spec.page), spec.rows);
  const totalRow = itemAt(rows, -1);
  const amount = figureValue(itemAt(totalRow.figures, spec.column));
  if (amount === null) throw new Error(`${spec.id}: the total row prints a dash`);
  return { amount, receipt: receipt(spec, totalRow.label) };
}
