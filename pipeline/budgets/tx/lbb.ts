// Readers for the Legislative Budget Board's budget tables that the shared layout parser cannot
// read whole: the Fiscal Size-up's Appendix B ("Summary of State Budget by Fiscal Year"), which
// prints every agency's appropriation for each year on one page per article, and single printed
// figures that sit in a row of several columns (the FTE caps).
//
// Appendix B prints, for each article, the agencies, then employee benefits and debt service, then
// "Less Interagency Contracts", which the article total subtracts. The statewide table by agency is
// read from those pages: every agency and benefit line, and each article's interagency contracts as
// a negative line, so the lines add to the statewide total the book prints on the summary page.
// Nested subtotals are not lines. Each article's lines are checked against the article's own total
// row before the table is returned, and each article total against the summary page.
import type { BudgetCite, BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { figureValue } from "../lib/layout.ts";
import { normalizeLabel } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { itemAt, must } from "../../../shared/must.ts";

const FIGURE = /^\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?$/;
const isFigure = (word: string) => FIGURE.test(word.replace(/\$/g, ""));

/**
 * Rejoin figures that pdftotext split inside a digit group: "$5,37 6,191" is "$5,376,191". A word
 * ending in a comma group of fewer than three digits joins the next word when the two make one
 * well-formed figure.
 */
export function joinSplitFigures(words: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const word = itemAt(words, i);
    const next = words[i + 1];
    if (
      next !== undefined &&
      /,\d{0,2}$/.test(word) &&
      /^\$?\d{1,3}(,\d{3})*,\d{0,2}$/.test(word) &&
      /^\d[\d,]*$/.test(next) &&
      /^\$?\d{1,3}(,\d{3})+$/.test(word + next)
    ) {
      out.push(word + next);
      i++;
      continue;
    }
    out.push(word);
  }
  return out;
}

/**
 * A line's label and its trailing figures, "$" signs standing alone dropped. With `max`, at most
 * that many figures are taken, so a label ending in a year ("Act of 2021") keeps it.
 */
export function splitLine(text: string, max = Infinity): { label: string; figures: string[] } {
  const words = joinSplitFigures(
    text
      .trim()
      .split(/\s+/)
      .filter((w) => w !== "" && w !== "$"),
  );
  const figures: string[] = [];
  while (figures.length < max && words.length > 0 && isFigure(itemAt(words, -1)))
    figures.unshift(must(words.pop(), "an item of words"));
  return { label: words.join(" "), figures };
}

/**
 * A one-page summary table whose rows print exactly `columns` figures (the last `columns` words
 * of the line), so a label that ends in a number keeps it. Like the shared layout parser, a
 * figure-less line is the start of the next row's label; the row matching `end` closes the table
 * and is its total. Rows printing a dash or zero in the column are left out.
 */
export function summaryTable(
  ctx: PlaceContext,
  meta: TableMeta & {
    start: RegExp;
    end: RegExp;
    skip?: RegExp;
    columns: number;
    column: number;
    columnLabel: string;
  },
): BudgetTable {
  if (meta.page === null) throw new Error(`${meta.id}: a PDF table needs a page`);
  const lines = ctx.pageText(meta.doc, meta.page).split("\n");
  const startAt = lines.findIndex((l) => meta.start.test(l));
  if (startAt < 0) throw new Error(`${meta.id}: table header ${meta.start} not found`);
  const out: BudgetLine[] = [];
  let pending = "";
  for (const text of lines.slice(startAt + 1)) {
    if (text.trim() === "" || meta.skip?.test(text)) continue;
    const split = splitLine(text, meta.columns);
    if (split.figures.length === 0) {
      pending = pending ? `${pending} ${split.label}` : split.label;
      continue;
    }
    const label = [pending, split.label].filter((x) => x !== "").join(" ");
    pending = "";
    if (split.figures.length !== meta.columns || label === "")
      throw new Error(`${meta.id}: "${text.trim()}" has ${split.figures.length} figures`);
    const amount = figureValue(itemAt(split.figures, meta.column));
    if (meta.end.test(label)) {
      if (amount === null) throw new Error(`${meta.id}: the total row prints a dash`);
      return {
        id: meta.id,
        measure: meta.measure,
        scope: meta.scope,
        dimension: meta.dimension,
        basisKey: meta.basisKey,
        precision: meta.precision,
        title: meta.title,
        total: {
          amount,
          receipt: {
            doc: meta.doc,
            page: meta.page,
            pageLabel: meta.pageLabel,
            table: meta.title,
            row: label,
            column: meta.columnLabel,
          },
        },
        lines: out,
      };
    }
    if (amount === null || amount === 0) continue;
    out.push(lineOf(meta, label, amount, meta.columnLabel));
  }
  throw new Error(`${meta.id}: total row ${meta.end} not found`);
}

export interface AppendixRow {
  /** The label as printed, a wrapped second line joined with one space. */
  label: string;
  figures: string[];
  page: number;
  pageLabel: string;
  /** The article as its header prints it: "ARTICLE III – AGENCIES OF EDUCATION". */
  article: string;
  /** The page's figure number and heading as printed: "FIGURE B1 (CONTINUED), ALL FUNDS – JUDICIARY". */
  table: string;
}

/** Lines after the table: notes ("N :", or "NOTES:" with its letters lost), sources, the footer. */
const AFTER_TABLE =
  /^\s*(N\s*O?T?E?S?\s*:|S\s*O?U?R?C?E?S?\s*:|\(\d+\)\s|LEGISLATIVE BUDGET BOARD|\d+\s+FISCAL SIZE)/;
const ARTICLE_HEADER = /^\s*(ARTICLE [IVX]+ – .*?)\s{2,}.*\b(19|20)\d\d\s*$/;

/**
 * The rows of one Appendix B article page. A figure-less line indented deeper than the row above
 * it continues that row's label; other figure-less lines are group headings and are passed over.
 */
export function readAppendixPage(
  text: string,
  at: { page: number; pageLabel: string; columns: number },
): AppendixRow[] {
  const lines = text.split("\n");
  const headerAt = lines.findIndex((l) => ARTICLE_HEADER.test(l));
  if (headerAt < 0) throw new Error(`p${at.page}: no article header line`);
  const article = (ARTICLE_HEADER.exec(itemAt(lines, headerAt))?.[1] ?? "").trim();
  const figureAt = lines.findIndex((l) => /^\s*FIGURE B\d+\b/.test(l));
  const heading = lines.slice(figureAt + 1).find((l) => l.trim() !== "");
  if (figureAt < 0 || figureAt > headerAt || heading === undefined)
    throw new Error(`p${at.page}: no figure title above the table`);
  const table = `${itemAt(lines, figureAt).trim()}, ${heading.trim()}`;
  const rows: AppendixRow[] = [];
  let last: { row: AppendixRow; indent: number } | null = null;
  for (const text of lines.slice(headerAt + 1)) {
    if (text.trim() === "") continue;
    if (AFTER_TABLE.test(text)) break;
    const indent = text.length - text.trimStart().length;
    const { label, figures } = splitLine(text);
    if (figures.length === 0) {
      if (last && indent > last.indent) last.row.label = `${last.row.label} ${label}`;
      else last = null;
      continue;
    }
    if (figures.length !== at.columns)
      throw new Error(
        `p${at.page}: "${text.trim()}" has ${figures.length} figures, expected ${at.columns}`,
      );
    if (label === "") throw new Error(`p${at.page}: figures with no label: "${text.trim()}"`);
    const row: AppendixRow = {
      label,
      figures,
      page: at.page,
      pageLabel: at.pageLabel,
      article,
      table,
    };
    rows.push(row);
    last = { row, indent };
  }
  return rows;
}

const value = (row: AppendixRow, column: number): number => {
  const figure = row.figures[column];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  return figureValue(figure) ?? 0;
};

/** Lines Appendix B prints in every article; their names carry the article so keys stay unique. */
const IN_EVERY_ARTICLE =
  /^(Retirement and Group Insurance|Social Security and Benefit Replacement Pay|Bond Debt Service Payments|Lease Payments|Less Interagency Contracts|Article [IVX]+, Special Provisions)$/;
const SUBTOTAL = /^Subtotal\b/;
const ARTICLE_TOTAL = /^Total, Article [IVX]+\b/;
const LESS_IAC = /^Less Interagency Contracts$/;

/** pdftotext gives the "ffi"/"fi"/"fl" ligatures of the LBB's typeface as single characters. */
export function expandLigatures(text: string): string {
  return text
    .replace(/ﬃ/g, "ffi")
    .replace(/ﬄ/g, "ffl")
    .replace(/ﬀ/g, "ff")
    .replace(/ﬁ/g, "fi")
    .replace(/ﬂ/g, "fl");
}

/** "ARTICLE III – AGENCIES OF EDUCATION" -> "III". */
const numeral = (article: string) => /^ARTICLE ([IVX]+)\b/.exec(article)?.[1] ?? "";

export interface AppendixFigure {
  doc: string;
  /** Article pages in order, each with its printed folio. */
  pages: { page: number; pageLabel: string }[];
  columns: number;
}

/**
 * Every row of an Appendix B figure's article pages, grouped by article and checked: in each
 * article, the lines (every row but subtotals and the total) less interagency contracts equal the
 * article's total row, in every column.
 */
export function readAppendixFigure(
  ctx: PlaceContext,
  fig: AppendixFigure,
): { article: string; rows: AppendixRow[]; total: AppendixRow }[] {
  const byArticle = new Map<string, AppendixRow[]>();
  for (const p of fig.pages)
    for (const row of readAppendixPage(ctx.pageText(fig.doc, p.page), {
      ...p,
      columns: fig.columns,
    })) {
      const list = byArticle.get(row.article) ?? [];
      list.push(row);
      byArticle.set(row.article, list);
    }
  const out: { article: string; rows: AppendixRow[]; total: AppendixRow }[] = [];
  for (const [article, rows] of byArticle) {
    const totals = rows.filter((r) => ARTICLE_TOTAL.test(r.label));
    const total = totals[0];
    if (totals.length !== 1 || total === undefined || rows.at(-1) !== total)
      throw new Error(`${fig.doc} ${article}: expected one total row, last`);
    const lines = rows.filter((r) => !SUBTOTAL.test(r.label) && r !== total);
    const problems: string[] = [];
    for (let c = 0; c < fig.columns; c++) {
      const sum = lines.reduce(
        (acc, r) => acc + (LESS_IAC.test(r.label) ? -1 : 1) * value(r, c),
        0,
      );
      if (Math.abs(sum - value(total, c)) > 0.5 * (lines.length + 1))
        problems.push(`column ${c}: lines add to ${sum}, the article total is ${value(total, c)}`);
    }
    if (problems.length > 0) throw new Error(`${fig.doc} ${article}: ${problems.join("; ")}`);
    out.push({ article, rows: lines, total });
  }
  return out;
}

/**
 * A statewide table by agency from an Appendix B figure: every line of every article in column
 * `column`, interagency contracts negative, with the summary page's statewide total. Each article
 * total must equal the summary table's line for that article.
 */
export function appendixAgencyTable(
  ctx: PlaceContext,
  meta: Omit<TableMeta, "doc" | "page" | "pageLabel"> & {
    figure: AppendixFigure;
    column: number;
    columnLabel: string;
    /** The summary table (by article) read from the figure's first page. */
    summary: BudgetTable;
  },
): BudgetTable {
  const fig = meta.figure;
  const lines: BudgetLine[] = [];
  for (const { article, rows, total } of readAppendixFigure(ctx, fig)) {
    const n = numeral(article);
    const summaryLine = meta.summary.lines.find((l) =>
      new RegExp(`^Article ${n} –`, "i").test(l.original),
    );
    const articleTotal = value(total, meta.column);
    if ((summaryLine?.amount ?? 0) !== articleTotal)
      throw new Error(
        `${meta.id}: ${article} totals ${articleTotal}, the summary prints ${summaryLine?.amount ?? "nothing"}`,
      );
    const arpa = n === "XII";
    for (const row of rows) {
      const amount = value(row, meta.column) * (LESS_IAC.test(row.label) ? -1 : 1);
      if (amount === 0) continue;
      const tidy = normalizeLabel(expandLigatures(row.label), meta.aliases);
      const qualified =
        arpa || IN_EVERY_ARTICLE.test(tidy.name)
          ? normalizeLabel(`${tidy.name} (Article ${n})`)
          : tidy;
      const cite: BudgetCite = {
        doc: fig.doc,
        page: row.page,
        pageLabel: row.pageLabel,
        table: row.table,
        row: row.label,
        column: meta.columnLabel,
      };
      lines.push({ ...qualified, original: row.label, amount, receipt: cite });
    }
  }
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total: meta.summary.total,
    lines,
  };
}

/** One figure from a row that prints `columns` figures: the one at `columnIndex` (0-based). */
export function rowFigure(
  ctx: PlaceContext,
  at: BudgetCite & { page: number; match: RegExp; columns: number; columnIndex: number },
): BudgetValue {
  const found = ctx
    .pageText(at.doc, at.page)
    .split("\n")
    .filter((l) => at.match.test(l));
  const line = found[0];
  if (found.length !== 1 || line === undefined)
    throw new Error(`${at.doc} p${at.page}: ${found.length} lines match ${at.match}, expected 1`);
  const { figures } = splitLine(line);
  if (figures.length !== at.columns)
    throw new Error(`${at.doc} p${at.page}: ${figures.length} figures, expected ${at.columns}`);
  const amount = figureValue(itemAt(figures, at.columnIndex));
  if (amount === null) throw new Error(`${at.doc} p${at.page}: ${at.match} prints a dash`);
  const cite: BudgetCite = {
    doc: at.doc,
    page: at.page,
    pageLabel: at.pageLabel,
    table: at.table,
    row: at.row,
    column: at.column,
  };
  return { amount, receipt: cite };
}

/** A table whose lines are single printed figures from other tables (each fund's own total). */
export function tableOfFigures(
  meta: Omit<TableMeta, "doc" | "page" | "pageLabel">,
  parts: { label: string; value: BudgetValue }[],
  total: BudgetValue,
): BudgetTable {
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: meta.title,
    total,
    lines: parts.map((p) => ({
      ...normalizeLabel(p.label, meta.aliases),
      original: p.label,
      amount: p.value.amount,
      receipt: p.value.receipt,
    })),
  };
}
