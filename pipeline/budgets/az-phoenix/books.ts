// Readers for the City of Phoenix budget documents (Budget and Research Department): the Summary
// Budget book (the adopted budget), the City Manager's Proposed Budget report and the City Manager's
// Trial Budget report. The shared layout reader (lib/layout.ts) reads the numbered schedules as
// they stand, with three things this file adds:
//
// - Percent columns print "+100.0%" (or "+100%") for growth of 100 percent or more and "NA" where
//   there is nothing to compare. Neither is a figure the shared reader knows, so the page text is
//   handed to it with the "+" dropped and "NA" read as a dash. Only those percent tokens change;
//   no percent column is ever recorded, and every recorded figure is still checked against
//   pdfplumber's reading of the page as printed (the second reading).
// - A label that ends in a number ("Transportation 2050", "Transit 2000") would lose the number to
//   the figures, which the shared reader takes from the right of the line. Every figure of 1,000 or
//   more in these schedules prints a comma, so a bare four-digit word after a word of letters is
//   part of the label: it is joined to the word before it while the row is read, and the label is
//   restored as printed afterwards.
// - A footnote marker printed after a row's last figure ("Regional Transit ... (521) 2/") is not a
//   figure either; it is dropped from the line so the figures are counted from the right as usual.
// - Footnote markers printed after a label ("Local Sales Tax 1/", "Other Non-Departmental2/") stay
//   in the label as printed (`original`) and are dropped from the normalized name.
// - The Trial Budget's "GF Revenue Category" table (millions, one decimal) sets long labels on two
//   lines around their figures and prints a reason after them; it is read by column position.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { layoutTable, type TableMeta } from "../lib/build.ts";
import { figureValue, parseLayoutTable, type LayoutTableSpec } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt } from "../../../shared/must.ts";

/** Joins a label's trailing number to it while a row is read (see the header). */
const JOIN = "\u2060";

/**
 * "+100.0%" -> "100.0%", a percent column's "NA" -> "-", "Transit 2000" kept whole, and a footnote
 * marker printed after a row's last figure ("(521) 2/") dropped (see the header).
 */
export function tidyPercents(text: string): string {
  return text
    .replace(/([A-Za-z]) (\d{4})(?=\s)/g, `$1${JOIN}$2`)
    .replace(/([\d)\-%])\s+\d\/\s*$/gm, "$1")
    .replace(/(^|\s)\+(\d[\d,]*(\.\d+)?%)(?=\s|$)/gm, "$1$2")
    .replace(/(\s)NA(?=\s*$)/gm, "$1-")
    .replace(/(\s)NA(?=\s)/g, "$1-");
}

/** A context whose page text has its percent tokens tidied; everything else is the runner's. */
export function percentTidyContext(ctx: PlaceContext): PlaceContext {
  return { ...ctx, pageText: (doc, page) => tidyPercents(ctx.pageText(doc, page)) };
}

const FOOTNOTE = /\s*\d\/$/;

const restore = (s: string) => s.replaceAll(JOIN, " ");

/**
 * The table with each label restored as printed and footnote markers dropped from each line's
 * normalized name.
 */
export function restoredLabels(
  table: BudgetTable,
  aliases: Readonly<Record<string, string>> = {},
): BudgetTable {
  const lines = table.lines.map((l): BudgetLine => {
    const original = restore(l.original);
    const { name, key } = normalizeLabel(original.replace(FOOTNOTE, ""), aliases);
    const row = l.receipt.row === null ? null : restore(l.receipt.row);
    return { ...l, original, name, key, receipt: { ...l.receipt, row } };
  });
  const row = table.total.receipt.row === null ? null : restore(table.total.receipt.row);
  return { ...table, total: { ...table.total, receipt: { ...table.total.receipt, row } }, lines };
}

/**
 * "printed page N", when the page's folio is its last line: the number N
 * or "Page N" (the Summary Budget book's page number, or the City Council report packet's).
 */
export function folioLabel(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  const folio = /^(Page )?(\d{1,3})$/.exec(last)?.[2];
  // A few report pages print no page number at their foot; they are named by their PDF page.
  if (!folio) return `PDF page ${page} (no printed page number)`;
  return `printed page ${folio}`;
}

/** A schedule read with the shared layout reader, over one page or two. */
export function scheduleTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    layout: LayoutTableSpec;
    column: number;
    columnLabel: string;
    continuedOn?: { page: number; pageLabel: string }[];
    scale?: number;
  },
): BudgetTable {
  return restoredLabels(layoutTable(percentTidyContext(ctx), meta), meta.aliases);
}

// ---- the Trial Budget's GF revenue table ----

/** A money or percent cell of the trial table: "$834.4", "(20.9)", "$(59.7)", "-3.1%". */
const CELL = /^\$?\(?\$?-?\d[\d,]*\.\d+\)?%?$/;

interface TrialRow {
  label: string;
  figures: string[];
}

/**
 * The rows of the Trial Budget's "GF Revenue Category (millions)" table. Each row prints four
 * cells (the current year's estimate, the budget year's estimate, the change and the percent
 * change) and a reason in words. A label too long for its cell is set on the line above the
 * figures and continued on the line below; such a row prints no label on its figure line.
 */
export function trialRevenueRows(
  pageText: string,
  years: { prior: string; budget: string },
): TrialRow[] {
  const lines = pageText.split("\n");
  const head = lines.findIndex((l) => l.includes("GF Revenue") && l.includes(years.budget));
  if (head < 0)
    throw new Error(`trial revenue table: no "GF Revenue" header naming ${years.budget}`);
  const header = itemAt(lines, head);
  if (!header.includes(years.prior) || header.indexOf(years.prior) > header.indexOf(years.budget))
    throw new Error(
      `trial revenue table: the header does not print ${years.prior} before ${years.budget}`,
    );
  const unit = lines.findIndex((l, i) => i > head && i <= head + 1 && l.includes("(millions)"));
  if (unit < 0) throw new Error("trial revenue table: no (millions) line under the header");
  // The figures start where the first of the year columns starts.
  const figureStart = header.indexOf(years.prior) - 2;
  interface Parsed {
    label: string;
    figures: string[] | null;
  }
  const parsed: Parsed[] = [];
  for (const text of lines.slice(unit + 1)) {
    if (text.trim() === "") continue;
    const label = text.slice(0, figureStart).trim();
    const words = text.slice(figureStart).trim().split(/\s+/);
    const run = words.slice(0, 4);
    const figures = run.length === 4 && run.every((w) => CELL.test(w)) ? run : null;
    parsed.push({ label, figures });
    if (figures && /^Total$/.test(label)) break;
  }
  const rows: TrialRow[] = [];
  for (const [i, p] of parsed.entries()) {
    if (!p.figures) continue;
    let label = p.label;
    if (label === "") {
      const above = parsed[i - 1];
      const below = parsed[i + 1];
      if (
        !above ||
        above.figures ||
        above.label === "" ||
        !below ||
        below.figures ||
        below.label === ""
      )
        throw new Error(`trial revenue table: a row without a label at line ${i}`);
      label = above.label.endsWith("-")
        ? `${above.label}${below.label}`
        : `${above.label} ${below.label}`;
    }
    rows.push({ label, figures: p.figures });
  }
  const total = rows.at(-1);
  if (!total || total.label !== "Total") throw new Error("trial revenue table: no Total row");
  return rows;
}

/** "$834.4" in millions -> 834400000 dollars. */
export function millions(cell: string): number {
  const value = figureValue(cell.replace(/\$/g, ""));
  if (value === null) throw new Error(`not a figure: ${cell}`);
  return Math.round(value * 1_000_000);
}

/** The Trial Budget's GF revenue estimate by category: the budget year's column. */
export function trialRevenueTable(
  ctx: PlaceContext,
  meta: TableMeta & { years: { prior: string; budget: string }; columnLabel: string },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const rows = trialRevenueRows(ctx.pageText(meta.doc, meta.page), meta.years);
  const cite = (row: string) => ({
    doc: meta.doc,
    page: meta.page,
    pageLabel: meta.pageLabel,
    table: meta.title,
    row,
    column: meta.columnLabel,
  });
  const body = rows.slice(0, -1);
  const total = itemAt(rows, -1);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: millions(itemAt(total.figures, 1)), receipt: cite(total.label) },
    lines: body.map((r) => {
      const { name, key } = normalizeLabel(r.label, meta.aliases);
      return {
        key,
        name,
        original: r.label,
        amount: millions(itemAt(r.figures, 1)),
        receipt: cite(r.label),
      };
    }),
  };
}

/**
 * The figures of one row of a schedule (null for a dash), read the same way as the tables, for the
 * place file's agreement checks between schedules.
 */
export function rowFigures(
  ctx: PlaceContext,
  doc: string,
  page: number,
  layout: LayoutTableSpec,
  label: RegExp,
): (number | null)[] {
  const rows = parseLayoutTable(tidyPercents(ctx.pageText(doc, page)), layout);
  const found = rows.filter((r) => label.test(restore(r.label)));
  if (found.length !== 1)
    throw new Error(`${doc} p${page}: ${found.length} rows match ${label}, expected 1`);
  return itemAt(found, 0).figures.map((f) => figureValue(f));
}
