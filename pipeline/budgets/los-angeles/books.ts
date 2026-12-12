// Readers for the City of Los Angeles budget books (the Mayor's Proposed Budget, published by the
// City Administrative Officer, and the Adopted Budget, published by the City Controller). Both books
// print the same exhibits, which the shared layout reader cannot read as they stand:
//
// - rows end in dot leaders ("Property Tax ........ $ 2,954,152,000 19.9%");
// - a missing figure is printed "--" as well as "-";
// - "Expenditures and Appropriations by Funding Source" prints three earlier-year columns to the
//   left of the label and the budget year's column to the right of it;
// - Exhibit C marks one figure with a footnote star ("2,042 *");
// - Exhibit A wraps a long label around its figures ("Capital and Technology Improvement" above
//   the figures, "Expenditure Program" below them).
//
// So this file reads the page text itself: each line is split into the figures on its left (`lead`),
// its label and the figures on its right (`trail`); a line with no figures on the right is text (a
// section heading or the first part of a wrapped label). Every row keeps its PDF page and line, and
// a row with the wrong number of figures stops the place.
import type {
  BudgetCite,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetDimension,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|-{1,2}|[–—])$/;

const isFigure = (word: string) => FIGURE.test(word.replace(/^\$/, ""));

export interface BookRow {
  /** The label as printed, dot leaders removed, wrapped lines joined with one space. */
  label: string;
  /** Figures left of the label, left to right. */
  lead: string[];
  /** Figures right of the label, left to right; "-" or "--" is a dash. */
  trail: string[];
  /** The section heading the row is printed under, if the reader was given section patterns. */
  section: string | null;
  page: number;
  line: number;
}

export interface PageSpec {
  page: number;
  /** A line matching this opens the table on the page; rows start on the next line. */
  start: RegExp;
  /** The last row on this page (matched against the label); omit to read to the end of the page. */
  end?: RegExp;
}

export interface ReadSpec {
  pages: PageSpec[];
  /** How many figures each row prints right of its label. */
  trail: number;
  /** How many figures each row prints left of its label (0 for most exhibits). */
  lead?: number;
  /** Text lines that are section headings (kept as the rows' section, never joined to a label). */
  section?: RegExp;
  /** Lines to pass over. */
  skip?: RegExp;
}

function words(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "");
}

const cleanLabel = (parts: string[]) =>
  parts
    .join(" ")
    .replace(/\.{2,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Split one line into lead figures, label and trail figures. */
function splitLine(
  text: string,
  spec: ReadSpec,
): { lead: string[]; label: string; trail: string[] } | null {
  const w = words(text);
  while (w.at(-1) === "*") w.pop(); // a footnote star after the figures
  const trail: string[] = [];
  while (trail.length < spec.trail && w.length > 0) {
    const last = w.at(-1) ?? "";
    if (last === "$") {
      w.pop();
      continue;
    }
    if (!isFigure(last)) break;
    trail.unshift(last.replace(/^\$/, ""));
    w.pop();
  }
  if (w.at(-1) === "$") w.pop();
  if (trail.length === 0) return null; // a text line
  if (w.length > 0 && isFigure(w.at(-1) ?? ""))
    throw new Error(`"${text.trim()}" prints more than ${spec.trail} figures right of its label`);
  const lead: string[] = [];
  const wantLead = spec.lead ?? 0;
  while (lead.length < wantLead && w.length > 0) {
    const first = w[0] ?? "";
    if (first === "$") {
      w.shift();
      continue;
    }
    if (!isFigure(first)) break;
    lead.push(first.replace(/^\$/, ""));
    w.shift();
  }
  return { lead, label: cleanLabel(w), trail };
}

/** The rows of a table printed over one or more pages of a book. */
export function readRows(ctx: PlaceContext, doc: string, spec: ReadSpec): BookRow[] {
  const rows: BookRow[] = [];
  let section: string | null = null;
  for (const [pi, p] of spec.pages.entries()) {
    const lines = ctx.pageText(doc, p.page).split("\n");
    const startAt = lines.findIndex((l) => p.start.test(l));
    if (startAt < 0) throw new Error(`${doc} p${p.page}: table header ${p.start} not found`);
    let pending = "";
    let wrapped: BookRow | null = null;
    let ended = false;
    for (let i = startAt + 1; i < lines.length && !ended; i++) {
      const text = lines[i] ?? "";
      if (text.trim() === "" || spec.skip?.test(text)) continue;
      const split = splitLine(text, spec);
      if (split === null) {
        const label = cleanLabel(words(text));
        if (spec.section?.test(label)) {
          section = label;
          pending = "";
        } else if (wrapped) {
          wrapped.label = `${wrapped.label} ${label}`;
          if (p.end?.test(wrapped.label)) ended = true;
          wrapped = null;
        } else pending = pending ? `${pending} ${label}` : label;
        continue;
      }
      wrapped = null;
      const own = split.label;
      // A page number printed alone at the foot of the page.
      if (own === "" && pending === "" && split.lead.length === 0 && split.trail.length === 1)
        continue;
      if (split.trail.length !== spec.trail)
        throw new Error(
          `${doc} p${p.page} line ${i + 1} ("${text.trim()}") has ${split.trail.length} figures, expected ${spec.trail}`,
        );
      if (split.lead.length !== 0 && split.lead.length !== (spec.lead ?? 0))
        throw new Error(
          `${doc} p${p.page} line ${i + 1} ("${text.trim()}") has ${split.lead.length} figures left of its label, expected ${spec.lead ?? 0}`,
        );
      const label = [pending, own].filter((s) => s !== "").join(" ");
      pending = "";
      if (label === "") throw new Error(`${doc} p${p.page} line ${i + 1} has figures but no label`);
      const row: BookRow = {
        label,
        lead: split.lead,
        trail: split.trail,
        section,
        page: p.page,
        line: i + 1,
      };
      rows.push(row);
      // A label wrapped around its figures continues on the next text line.
      if (own === "") wrapped = row;
      if (p.end?.test(label)) ended = true;
    }
    const last = pi === spec.pages.length - 1;
    if (p.end && !ended) throw new Error(`${doc} p${p.page}: row ${p.end} not found`);
    if (last && !p.end) throw new Error(`${doc}: the last page of a table needs an end row`);
  }
  return rows;
}

/** The printed folio at the foot of a page ("27", "R-121"), for the receipt's page label. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const folio = [...lines].reverse().find((l) => /^(R-)?\d{1,4}$/.test(l));
  return folio ? `printed page ${folio}` : `PDF page ${page}`;
}

/** A row's figure in the given column, as a number (null for a dash). */
export function rowFigure(row: BookRow, side: "lead" | "trail", index: number): number | null {
  const figure = row[side][index];
  if (figure === undefined) throw new Error(`"${row.label}" has no ${side} column ${index}`);
  if (/^-{1,2}$|^[–—]$/.test(figure)) return null;
  return figureValue(figure);
}

export interface BookTableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  precision: number;
  doc: string;
  title: string;
  column: string;
  aliases?: Readonly<Record<string, string>>;
}

function meta(ctx: PlaceContext, m: BookTableMeta, page: number): TableMeta {
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    doc: m.doc,
    page,
    pageLabel: pageLabelOf(ctx, m.doc, page),
    title: m.title,
    aliases: m.aliases ?? {},
  };
}

/** The receipt of one row's figure. */
export function rowValue(
  ctx: PlaceContext,
  m: Pick<BookTableMeta, "doc" | "title" | "column">,
  row: BookRow,
  side: "lead" | "trail",
  index: number,
  scale = 1,
): BudgetValue {
  const value = rowFigure(row, side, index);
  if (value === null) throw new Error(`${m.doc} p${row.page}: "${row.label}" prints a dash`);
  const receipt: BudgetCite = {
    doc: m.doc,
    page: row.page,
    pageLabel: pageLabelOf(ctx, m.doc, row.page),
    table: m.title,
    row: row.label,
    column: m.column,
  };
  return { amount: scale === 1 ? value : Math.round(value * scale), receipt };
}

/**
 * A table from rows: `lines` become its lines (a dash or zero is left out: no budget that year),
 * `total` is its printed total. `rename` gives a row's line a name of its own where the book prints
 * the same label in two sections of one table (it is applied as an alias of that row only).
 */
export function bookTable(
  ctx: PlaceContext,
  m: BookTableMeta,
  lines: BookRow[],
  total: BookRow,
  side: "lead" | "trail",
  index: number,
  rename?: (row: BookRow) => string | null,
): BudgetTable {
  const out: BudgetLine[] = [];
  for (const row of lines) {
    const value = rowFigure(row, side, index);
    if (value === null || value === 0) continue;
    const name = rename?.(row) ?? null;
    const base = meta(ctx, m, row.page);
    const aliases = name ? { ...base.aliases, [tidyName(row.label)]: name } : base.aliases;
    out.push(lineOf({ ...base, aliases: aliases ?? {} }, row.label, value, m.column));
  }
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total: rowValue(ctx, m, total, side, index),
    lines: out,
  };
}

/** The one row whose label matches; anything else stops the place. */
export function onlyRow(rows: BookRow[], label: RegExp, where: string): BookRow {
  const found = rows.filter((r) => label.test(r.label));
  const row = found[0];
  if (found.length !== 1 || !row)
    throw new Error(`${where}: ${found.length} rows match ${label}, expected 1`);
  return row;
}
