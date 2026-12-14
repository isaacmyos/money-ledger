// Readers for the City of Mesa's budget schedules, as pdftotext -layout prints them. Mesa prints
// the same schedules twice a year: in the Arizona Auditor General's budget forms (Schedules A to
// G, filed with the tentative budget and again with the final budget) and, for the adopted budget,
// in the Executive Budget Plan's financial schedules, which add an "Actual" column. Every schedule
// heads its pages "City of Mesa, Arizona / <title> / Fiscal Year <yyyy/yy> - <edition>" and its
// columns in three header lines ("FY 2026/27" / "Proposed" / "Budget").
//
// The readers check what they read: the page's edition, the column header (read from the page,
// never assumed), the number of figures in every row, and they throw on anything unexpected.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import type { TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

/** A printed figure: "$1,234", "($1,234)", "2,898.0", or a dash. Same rule as lib/layout.ts. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** A line split into its label and the figures at its right end. */
export function splitRow(line: string): { label: string; figures: string[] } {
  const words = line.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/**
 * The page's edition line, "Fiscal Year 2026/27 - Tentative", must be printed; returns it. The
 * edition (Tentative, Final, Adopted) is what decides a snapshot's stage, never a column header.
 */
export function requireEdition(text: string, fiscalYear: number, edition: string): string {
  const line = `Fiscal Year ${fiscalYear - 1}/${String(fiscalYear).slice(2)} - ${edition}`;
  if (!collapse(text).includes(line)) throw new Error(`page does not print "${line}"`);
  return line;
}

/**
 * The column headers of a schedule page, read from its three header lines: a line of "FY yyyy/yy"
 * tokens, a line of one word per column ("Adopted Projected Proposed") and a line of one word per
 * column after the row-label heading ("Source Budget Revenues Budget"). Returns one header per
 * column: "FY 2026/27 Proposed Budget".
 */
export function columnHeaders(text: string): string[] {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const at = lines.findIndex((l) => /^\s*(FY \d{4}\/\d{2,4}\s*)+$/.test(l));
  if (at < 0) throw new Error("no column header line of fiscal years");
  const years = [...(lines[at] ?? "").matchAll(/FY \d{4}\/\d{2,4}/g)].map((m) => m[0]);
  const second = (lines[at + 1] ?? "").trim().split(/\s+/);
  const third = (lines[at + 2] ?? "").trim().split(/\s+/);
  if (second.length !== years.length || third.length !== years.length + 1)
    throw new Error(
      `column headers do not line up: "${lines[at]?.trim()}" / "${lines[at + 1]?.trim()}" / "${lines[at + 2]?.trim()}"`,
    );
  return years.map((y, i) => `${y} ${second[i]} ${third[i + 1]}`);
}

/** The header of column `index`, which must be `expected` (as read from the page). */
export function requireColumn(text: string, index: number, expected: string): void {
  const headers = columnHeaders(text);
  if (headers[index] !== expected)
    throw new Error(
      `column ${index} is "${headers[index] ?? "(none)"}", expected "${expected}" (headers: ${headers.join(" | ")})`,
    );
}

export interface ColZeroRow {
  label: string;
  figures: string[];
  page: number;
  pageLabel: string;
}

/**
 * The rows printed flush left on the given pages (at the smallest indent of any labeled row with
 * figures, over all the pages): in Schedule F and the Executive Budget Plan's "by Department and
 * Fund" pages these are the department totals, in Schedule C and the "by Fund and Source" pages
 * the fund-type totals ("Total General Fund"), in Schedule G the fund-type FTE totals. Every
 * flush-left line that prints a figure must print `columns` of them. A line that is only a number
 * (a page folio) is passed over. A row whose label matches `also` is kept at any indent (the FY
 * 2022 Schedule G indents its "Total All Funds").
 */
export function colZeroRows(
  ctx: PlaceContext,
  doc: string,
  pages: { page: number; pageLabel: string }[],
  columns: number,
  also?: RegExp,
): ColZeroRow[] {
  const found: (ColZeroRow & { indent: number; text: string })[] = [];
  for (const p of pages) {
    for (const line of ctx.pageText(doc, p.page).split("\n")) {
      if (line.trim() === "") continue;
      const { label, figures } = splitRow(line);
      if (figures.length === 0 || label === "") continue;
      const indent = line.length - line.trimStart().length;
      found.push({ label, figures, ...p, indent, text: line.trim() });
    }
  }
  const flush = Math.min(...found.map((r) => r.indent));
  const rows: ColZeroRow[] = [];
  for (const r of found) {
    if (r.indent !== flush && !also?.test(r.label)) continue;
    if (r.figures.length !== columns)
      throw new Error(
        `${doc} p${r.page}: "${r.text}" has ${r.figures.length} figures, expected ${columns}`,
      );
    rows.push({ label: r.label, figures: r.figures, page: r.page, pageLabel: r.pageLabel });
  }
  return rows;
}

/**
 * A table of flush-left rows: lines are the rows `include` accepts, the total is the one row
 * matching `end`, which must come last. A line's name drops a leading "Total " (the FY 2022
 * schedules print "Total Arts and Culture" where later ones print "Arts and Culture"); its
 * `original` keeps the label as printed.
 */
export function colZeroTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    pages: { page: number; pageLabel: string }[];
    columns: number;
    column: number;
    columnLabel: string;
    include: (label: string) => boolean;
    end: RegExp;
  },
): BudgetTable {
  const rows = colZeroRows(ctx, meta.doc, meta.pages, meta.columns, meta.end);
  const ends = rows.filter((r) => meta.end.test(r.label));
  const total = ends[0];
  if (ends.length !== 1 || total === undefined)
    throw new Error(`${meta.id}: ${ends.length} rows match ${meta.end}, expected 1`);
  if (rows.indexOf(total) !== rows.length - 1)
    throw new Error(`${meta.id}: rows are printed after the total row`);
  const amount = (r: ColZeroRow): number | null => {
    const figure = r.figures[meta.column];
    if (figure === undefined)
      throw new Error(`${meta.id}: "${r.label}" has no column ${meta.column}`);
    return figureValue(figure);
  };
  const cite = (r: ColZeroRow) => ({
    doc: meta.doc,
    page: r.page,
    pageLabel: r.pageLabel,
    table: meta.title,
    row: r.label,
    column: meta.columnLabel,
  });
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    if (!meta.include(r.label)) continue;
    const value = amount(r);
    if (value === null || value === 0) continue;
    const { name, key } = normalizeLabel(r.label.replace(/^Total /, ""), meta.aliases);
    lines.push({ key, name, original: r.label, amount: value, receipt: cite(r) });
  }
  const totalValue = amount(total);
  if (totalValue === null) throw new Error(`${meta.id}: the total row prints a dash`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: { amount: totalValue, receipt: cite(total) },
    lines,
  };
}

/** Pages first..last, each labeled with its printed page ("Schedule F, page 32 of 44"). */
export function pageRange(
  first: number,
  last: number,
  label: (page: number) => string,
): { page: number; pageLabel: string }[] {
  const out: { page: number; pageLabel: string }[] = [];
  for (let p = first; p <= last; p++) out.push({ page: p, pageLabel: label(p) });
  return out;
}
