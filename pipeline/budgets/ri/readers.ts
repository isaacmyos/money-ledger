// Readers for Rhode Island's budget books: the summary tables at the back of the House Fiscal
// Advisory Staff's (HFAS) Budget Analysis and Budget as Enacted, and of the Senate Fiscal Office's
// (SFO) Budget as Enacted. Each table is a list of agencies under function headings ("General
// Government", "Human Services"...), with function subtotals and a grand total; the reader keeps
// the agency rows and the grand total, passes over the headings and subtotals, and confirms which
// column it reads (from the printed header, and for SFO from the printed change column).
import type {
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetStage,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { cellValue, parseLayoutTable, totalRowOf, type LayoutRow } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import {} from "../../../shared/must.ts";
import { errorMessage } from "../../../shared/errors.ts";

/** Hyphen-like dashes some books print for "none" (U+2010 to U+2012), read as a plain dash. */
export function plainDashes(text: string): string {
  return text.replace(/[‐‑‒]/g, "-");
}

/** A page's text as the table reader takes it: plain dashes, and SFO's "TOC" links dropped. */
export function tidyPage(text: string): string {
  return plainDashes(text)
    .split("\n")
    .map((l) => l.replace(/\s+TOC\s*$/, ""))
    .join("\n");
}

/**
 * An agency row printed with no figures at all (SFO's FY 2026 general revenue table prints "Public
 * Utilities Commission" with blank cells) right before a subtotal or heading: the agency has no
 * budget in the table, as a dash would say. The line is dropped so its label does not run into the
 * next row's. A label that wraps is followed by its figures, never by a subtotal, so it is kept.
 */
export function dropBlankRows(text: string, start: RegExp, skips: RegExp[]): string {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => start.test(l));
  const skipped = (l: string) => skips.some((r) => r.test(l));
  return lines
    .filter((l, i) => {
      if (at < 0 || i <= at || l.trim() === "" || /\d/.test(l) || skipped(l)) return true;
      const next = lines.slice(i + 1).find((x) => x.trim() !== "");
      return !(next !== undefined && skipped(next) && /\d/.test(next));
    })
    .join("\n");
}

/** The table's title as printed, from the top of its first page. */
export function printedTitle(pageText: string, title: RegExp): string {
  for (const l of pageText
    .split("\n")
    .filter((x) => x.trim() !== "")
    .slice(0, 4)) {
    const m = title.exec(l.trim());
    if (m) return m[0].trim();
  }
  throw new Error(`no title ${title} at the top of the page`);
}

/**
 * The stage a book's own edition names, from its cover: the staff's analysis of the Governor's
 * budget is the proposal; the Budget as Enacted is the adopted budget. Anything else is refused.
 */
export function editionStage(cover: string): BudgetStage {
  const text = cover.replace(/\s+/g, " ");
  // SFO covers print some titles letter-spaced ("B U D G E T AN AL Y S I S"); squeeze them.
  const squeezed = text.replace(/\s/g, "").toUpperCase();
  const enacted = squeezed.includes("BUDGETASENACTED");
  const analysis = squeezed.includes("BUDGETANALYSIS");
  const governor = /GOVERNOR.SFY\d{4}/.test(squeezed);
  if (enacted && !governor) return "adopted";
  if (analysis && !enacted) return "proposed";
  throw new Error(`cover names no edition this reader knows: "${text.slice(0, 160)}"`);
}

/** The page number the book prints on a page: a folio line ("930") or "APPENDIX | 511". */
export function printedFolio(pageText: string): string {
  const lines = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && l !== "TOC");
  for (const l of [...lines].reverse()) if (/^\d{1,4}$/.test(l)) return `printed page ${l}`;
  for (const l of lines) {
    const m = /^(\d{1,4}) \| /.exec(l) ?? /\| (\d{1,4})$/.exec(l);
    if (m) return `printed page ${m[1]}`;
  }
  throw new Error(`no printed page number on the page: "${lines.slice(0, 2).join(" / ")}"`);
}

/** Function headings that print alone on a line inside the summary tables. */
const HEADINGS =
  /^\s*(General Government|Human Services|Health and Human Services|Education|Public Safety|Natural Resources|Transportation|Higher Education Sponsored Research)\s*$/;
/** Function subtotals: HFAS "Subtotal - Education" (its grand total is "Total"). */
export const HFAS_SUBTOTALS = /^\s*Subtotal\s*-/;
/** Function subtotals: SFO "Total" (its grand total is "Grand Total"). */
export const SFO_SUBTOTALS = /^\s*Total\s+[$\d(-]/;
/**
 * A row printing only zeros or dashes, with or without a label of its own (SFO's FY 2023 Governor's
 * personnel table prints "State Council on Developmental Disabilities 0 0 0", three cells of six):
 * no budget in any column, so leaving it out changes no sum.
 */
const EMPTY_ROWS = /^\s*([A-Za-z][^\d$]*?)?(\s+(\$?0(\.0+)?|-))+\s*$/;
/** A printed page number standing alone, and SFO's running heads. */
const FOLIOS = /^\s*(\d{1,4}|TOC|.*\| \d{1,4}|\d{1,4} \| .*)\s*$/;

export interface SummaryTableSpec {
  id: string;
  doc: string;
  /** PDF pages, first to last; the grand total is on the last. */
  pages: number[];
  /** The table's title as printed at the top of each page ("ALL FUNDS EXPENDITURES"). */
  title: RegExp;
  /** The column-header line just above the first row (the lower line of a two-line header). */
  start: RegExp;
  /** The grand total's label. */
  end: RegExp;
  columns: number;
  /** 0-based index of the budget year's column. */
  column: number;
  /** The column header as recorded on every figure. */
  columnLabel: string;
  /**
   * SFO tables print "Change from Enacted" next to the budget year: the budget year less the prior
   * enacted column must equal it on every row, which confirms the column read.
   */
  changeCheck?: { priorEnacted: number; change: number };
  measure: BudgetMeasure;
  scope: BudgetScope;
  basisKey: string;
  /** 1 for whole dollars, 0.01 for positions to the tenth or hundredth. */
  precision: number;
  aliases?: Readonly<Record<string, string>>;
  /** The publisher's function subtotal rows, passed over. */
  subtotals: RegExp;
  /** Extra lines to pass over (group headings of a revenue table). */
  skip?: RegExp;
}

export interface PrintedRow {
  row: LayoutRow;
  page: number;
  pageLabel: string;
}

/** The rows of a summary table across its pages, the grand total last. */
export function readSummaryRows(ctx: PlaceContext, spec: SummaryTableSpec): PrintedRow[] {
  const out: PrintedRow[] = [];
  for (const [i, page] of spec.pages.entries()) {
    const raw = ctx.pageText(spec.doc, page);
    const head = raw
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l !== "")
      .slice(0, 4);
    if (!head.some((l) => spec.title.test(l)))
      throw new Error(`${spec.doc} p${page}: ${spec.title} is not at the top of the page`);
    const last = i === spec.pages.length - 1;
    const skips = [HEADINGS, EMPTY_ROWS, spec.subtotals, FOLIOS, ...(spec.skip ? [spec.skip] : [])];
    let rows: LayoutRow[];
    try {
      rows = parseLayoutTable(dropBlankRows(tidyPage(raw), spec.start, skips), {
        start: spec.start,
        end: spec.end,
        columns: spec.columns,
        skip: { test: (line: string) => skips.some((r) => r.test(line)) } as RegExp,
        continues: !last,
      });
    } catch (error) {
      throw new Error(`${spec.doc} p${page} (${spec.id}): ${errorMessage(error)}`, {
        cause: error,
      });
    }
    const pageLabel = printedFolio(raw);
    for (const row of rows) out.push({ row, page, pageLabel });
  }
  if (!spec.end.test(out.at(-1)?.row.label ?? ""))
    throw new Error(`${spec.id}: the table does not end in its total row`);
  if (spec.changeCheck) {
    const { priorEnacted, change } = spec.changeCheck;
    for (const { row } of out) {
      const v = (k: number) => cellValue(row, k) ?? 0;
      const off = v(spec.column) - v(priorEnacted) - v(change);
      if (Math.abs(off) > spec.precision * 1.5)
        throw new Error(
          `${spec.id}: "${row.label}" budget year less prior enacted is not the printed change (off by ${off})`,
        );
    }
  }
  return out;
}

/** A summary table as a BudgetTable: agency lines (dashes and zeros left out) and the grand total. */
export function summaryTable(ctx: PlaceContext, spec: SummaryTableSpec): BudgetTable {
  const rows = readSummaryRows(ctx, spec);
  const title = printedTitle(ctx.pageText(spec.doc, spec.pages[0] ?? 0), spec.title);
  const meta = (r: PrintedRow): TableMeta => ({
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.measure === "revenue" ? "source" : "department",
    basisKey: spec.basisKey,
    precision: spec.precision,
    doc: spec.doc,
    page: r.page,
    pageLabel: r.pageLabel,
    title,
    ...(spec.aliases ? { aliases: spec.aliases } : {}),
  });
  const lines: BudgetLine[] = [];
  for (const r of rows.slice(0, -1)) {
    const value = cellValue(r.row, spec.column);
    if (value === null || value === 0) continue;
    lines.push(lineOf(meta(r), r.row.label, value, spec.columnLabel));
  }
  const totalRow = rows.at(-1);
  if (!totalRow) throw new Error(`${spec.id}: no rows`);
  const total = cellValue(totalRowOf(rows.map((r) => r.row)), spec.column);
  if (total === null) throw new Error(`${spec.id}: the total row prints a dash`);
  const totalLine = lineOf(meta(totalRow), totalRow.row.label, total, spec.columnLabel);
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.measure === "revenue" ? "source" : "department",
    basisKey: spec.basisKey,
    precision: spec.precision,
    title,
    total: { amount: total, receipt: totalLine.receipt },
    lines,
  };
}

/**
 * The two header lines of an HFAS summary table, which name each column's year over its version
 * ("FY 2026 FY 2026 FY 2027 FY 2027" over "Enacted Final Recommended Enacted"): the reader requires
 * the column read to be headed with the budget year and the expected word.
 */
export function hfasHeader(pageText: string, start: RegExp): { years: string[]; words: string[] } {
  const lines = pageText.split("\n");
  const at = lines.findIndex((l) => start.test(l));
  if (at < 1) throw new Error(`header ${start} not found`);
  const years = [...(lines[at - 1] ?? "").matchAll(/FY \d{4}\*?/g)].map((m) => m[0]);
  const words = (lines[at] ?? "").trim().split(/\s{2,}/);
  return { years, words };
}

export function requireHfasColumn(
  ctx: PlaceContext,
  doc: string,
  page: number,
  start: RegExp,
  column: number,
  year: number,
  word: string,
): void {
  const { years, words } = hfasHeader(ctx.pageText(doc, page), start);
  if (years[column] !== `FY ${year}` || words[column] !== word)
    throw new Error(
      `${doc} p${page}: column ${column} is headed "${years[column]} ${words[column]}", expected "FY ${year} ${word}"`,
    );
}
