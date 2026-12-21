// Readers for the City of San Diego's budget books (the Department of Finance's Draft or Proposed
// Budget and Adopted Budget, each published as one PDF holding Volumes I to III). Volume I prints
// the summary tables this place reads: Table 1 (total City expenditures by fund type and the
// Capital Improvements Program), the General Fund Revenues section's Table 2 (by category, in
// millions) and the Financial Summary and Schedules (Schedules I to IV). They print their tables
// in ways the shared layout reader cannot read as they stand:
//
// - a long label wraps over two or three lines, and pdftotext puts the figures on the first, the
//   middle or the last of them ("Capital Improvements" / figures / "Program");
// - Schedules II and IV group their rows under fund-type headings ("Special Revenue Funds") with a
//   subtotal for each group ("Special Revenue Funds Total", or "Total Special Revenue Funds" in
//   older books), and run over two or three pages, each with its own header;
// - a percent column may print its sign apart from the figure ("38.9 %");
// - each page ends in a folio ("- 120 -") and a footer naming the book's edition ("Fiscal Year
//   2027 Adopted Budget").
//
// So this file reads the page text itself. A line ending in figures is a row; a line with none is
// a group heading when it is one of the table's declared headings, else part of a wrapped label:
// it continues the row above when that row printed no label of its own (the figures sat on the
// middle line), or when the row above had its own label and the next line is a row with its own
// label (the figures sat on the first line); otherwise it begins the label of the row below.
// Reading stops at the folio. Every row keeps its PDF page and line, and a row with the wrong
// number of figures, or a label left over at the end of the page, stops the place.
//
// The stage is read from the book's edition, never from a column heading: the footer of every page
// the place reads must name the edition the place file gives for the book ("Fiscal Year 2027
// Draft Budget"), and `editionStage` maps the edition to a stage.
import type {
  BudgetCite,
  BudgetDimension,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetStage,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { lineOf, toPrecision, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { firstOf, itemAt, matchGroup, must } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "(0.4%)", "4.1%", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)%?\)?%?|[-–—])$/;

/** The folio at the foot of a page: "- 120 -", alone or between "City of San Diego" and its repeat. */
const FOLIO = /(?:^|\s{2,})-\s*(\d{1,4})\s*-(?:\s{2,}|$)/;

/** The edition the footer of every page names: "Fiscal Year 2027 Adopted Budget". */
const FOOTER = /Fiscal Year ((?:19|20)\d{2}) (Adopted|Proposed|Draft) Budget\s*$/;

/**
 * The stage of a book's edition, as the City names it. The Mayor's budget is the "Proposed
 * Budget" (to FY 2026) or the "Draft Budget" (FY 2027): the Charter's proposed budget, released by
 * April 15 (Article VII, Section 69). The "Adopted Budget" is the budget the City Council adopted.
 */
export function editionStage(edition: string): { stage: BudgetStage; fiscalYear: number } {
  const m = /^Fiscal Year ((?:19|20)\d{2}) (Adopted|Proposed|Draft) Budget$/.exec(edition);
  if (!m) throw new Error(`"${edition}" is not an edition of the City of San Diego's budget`);
  return { stage: m[2] === "Adopted" ? "adopted" : "proposed", fiscalYear: Number(m[1]) };
}

interface Word {
  text: string;
  /** The column just after the word's last character in the line. */
  end: number;
}

/** A line's words with where each ends, dropping a lone "$" and joining a "%" printed apart. */
function wordsAt(line: string): Word[] {
  const out: Word[] = [];
  for (const m of line.matchAll(/\S+/g)) {
    const w = m[0];
    const end = m.index + w.length;
    if (w === "$") continue;
    const prev = out.at(-1);
    if (w === "%" && prev && FIGURE.test(`${prev.text}%`)) {
      out[out.length - 1] = { text: `${prev.text}%`, end };
      continue;
    }
    out.push({ text: w.startsWith("$") && w.length > 1 ? w.slice(1) : w, end });
  }
  return out;
}

/** Split a line into words, dropping a lone "$" and joining a "%" printed apart from its figure. */
export function words(text: string): string[] {
  return wordsAt(text).map((w) => w.text);
}

/** A line's label and the figures at its right end, with the column each figure ends at. */
export function splitLine(text: string): { label: string; figures: string[]; ends: number[] } {
  const w = wordsAt(text);
  const figures: Word[] = [];
  while (w.length > 0 && FIGURE.test(w.at(-1)?.text ?? ""))
    figures.unshift(must(w.pop(), "an item of w"));
  return {
    label: w.map((x) => x.text).join(" "),
    figures: figures.map((f) => f.text),
    ends: figures.map((f) => f.end),
  };
}

const isDash = (figure: string) => /^[-–—]$/.test(figure);

/**
 * Place the figures of a row that prints fewer than the table's columns (the Draft Budget leaves
 * a cell blank, or prints one dash for the blank cells to its right). Each figure goes to the
 * column whose right edge it ends at (within two characters); a dash after the last figure stands
 * for every column to its right; any other column is blank, which counts as a dash. A figure that
 * does not end at a column's edge, or two figures in one column, stop the place.
 */
export function placeFigures(
  figures: string[],
  ends: number[],
  edges: number[],
  where: string,
): string[] {
  const out: (string | null)[] = edges.map(() => null);
  let lastCol = -1;
  for (const [i, figure] of figures.entries()) {
    const end = itemAt(ends, i);
    if (isDash(figure) && i === figures.length - 1) {
      for (let c = lastCol + 1; c < edges.length; c++) out[c] = "-";
      break;
    }
    const col = edges.findIndex((e) => Math.abs(e - end) <= 2);
    if (col < 0) throw new Error(`${where}: "${figure}" does not line up with a column`);
    if (col <= lastCol || out[col] !== null)
      throw new Error(`${where}: "${figure}" falls in a column already read`);
    out[col] = figure;
    lastCol = col;
  }
  return out.map((f) => f ?? "-");
}

/** The right edge of each column: where the figures of the page's complete rows most often end. */
function columnEdges(rows: { ends: number[] }[], columns: number, where: string): number[] {
  const full = rows.filter((r) => r.ends.length === columns);
  if (full.length === 0) throw new Error(`${where}: no row prints every column`);
  return Array.from({ length: columns }, (_, c) => {
    const counts = new Map<number, number>();
    for (const r of full) counts.set(itemAt(r.ends, c), (counts.get(itemAt(r.ends, c)) ?? 0) + 1);
    return firstOf([...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]))[0];
  });
}

export interface ScheduleRow {
  label: string;
  figures: string[];
  page: number;
  line: number;
  /** The group heading the row is printed under, if any. */
  heading: string | null;
}

export interface ScheduleSpec {
  doc: string;
  /** The PDF pages the table is printed on, in order. */
  pages: number[];
  /** The table's title as printed on each page. */
  title: RegExp;
  /** The column header's last line; rows start on the next line. */
  header: RegExp;
  /** The total row's label. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** Label-only lines that are group headings, not parts of a label. */
  headings?: RegExp;
}

interface Pending {
  kind: "row" | "text";
  text: string;
  raw: string;
  line: number;
}

/** The rows of a table, the total row last. */
export function readSchedule(ctx: PlaceContext, spec: ScheduleSpec): ScheduleRow[] {
  const rows: (ScheduleRow & { own: boolean })[] = [];
  let heading: string | null = null;
  for (const [n, page] of spec.pages.entries()) {
    const where = `${spec.doc} p${page}`;
    const lines = ctx.pageText(spec.doc, page).split("\n");
    // The first page prints the title and the column header; a later page may repeat both, the
    // header alone, or neither (rows then start below the running head, the page's first line).
    const titleAt = lines.findIndex((l) => spec.title.test(l));
    if (titleAt < 0 && n === 0) throw new Error(`${where}: table title ${spec.title} not found`);
    let headerAt = lines.findIndex((l, i) => i > titleAt && spec.header.test(l));
    if (headerAt < 0 && n === 0) throw new Error(`${where}: table header ${spec.header} not found`);
    if (headerAt < 0) headerAt = lines.findIndex((l) => l.trim() !== "");
    // Each line after the header, up to the folio: a row, or text with no figures.
    const items: Pending[] = [];
    let folio = false;
    for (let i = headerAt + 1; i < lines.length; i++) {
      const raw = lines[i] ?? "";
      const text = raw.trim();
      if (text === "") continue;
      if (FOLIO.test(text)) {
        folio = true;
        break;
      }
      items.push({
        kind: splitLine(raw).figures.length > 0 ? "row" : "text",
        text,
        raw,
        line: i + 1,
      });
    }
    if (!folio) throw new Error(`${where}: no folio after the table`);
    const edges = columnEdges(
      items.filter((x) => x.kind === "row").map((x) => splitLine(x.raw)),
      spec.columns,
      where,
    );
    let prefix: string[] = [];
    let last: (ScheduleRow & { own: boolean }) | null = null;
    let ended = false;
    for (const [k, item] of items.entries()) {
      if (ended) break;
      if (item.kind === "text") {
        if (spec.headings?.test(item.text)) {
          if (prefix.length > 0)
            throw new Error(`${where} line ${item.line}: a label runs into a heading`);
          heading = item.text;
          last = null;
          continue;
        }
        const next = items[k + 1];
        const nextOwn = next?.kind === "row" && splitLine(next.text).label !== "";
        if (last && (!last.own || nextOwn || next === undefined)) {
          last.label = `${last.label} ${words(item.text).join(" ")}`;
          if (!last.own) last.own = true; // a label printed below the figures ends there
          continue;
        }
        prefix.push(words(item.text).join(" "));
        continue;
      }
      const split = splitLine(item.raw);
      if (split.figures.length > spec.columns)
        throw new Error(
          `${where} line ${item.line} ("${item.text}") has ${split.figures.length} figures, expected ${spec.columns}`,
        );
      const figures =
        split.figures.length === spec.columns
          ? split.figures
          : placeFigures(split.figures, split.ends, edges, `${where} line ${item.line}`);
      const label = [...prefix, split.label].filter((s) => s !== "").join(" ");
      if (label === "") throw new Error(`${where} line ${item.line} has figures but no label`);
      const row = {
        label,
        figures,
        page,
        line: item.line,
        heading,
        own: split.label !== "",
      };
      prefix = [];
      rows.push(row);
      last = row;
      if (spec.end.test(label)) ended = true;
    }
    if (prefix.length > 0) throw new Error(`${where}: "${prefix.join(" ")}" is not part of a row`);
    const isLast = n === spec.pages.length - 1;
    if (isLast && !ended) throw new Error(`${where}: total row ${spec.end} not found`);
    if (!isLast && ended) throw new Error(`${where}: total row found before the table's last page`);
  }
  // The total row closes the table.
  const total = rows.at(-1);
  if (!total || !spec.end.test(total.label))
    throw new Error(`${spec.doc}: total row ${spec.end} not found`);
  return rows.map(({ own: _own, ...r }) => r);
}

/** The printed folio of a page ("- 120 -" is "printed page 120"). */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const folio = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => FOLIO.exec(l.trim()))
    .find((m) => m !== null);
  return folio ? `printed page ${folio[1]}` : `PDF page ${page}`;
}

/** The edition the page's footer names ("Fiscal Year 2027 Adopted Budget"). */
export function footerOf(ctx: PlaceContext, doc: string, page: number): string {
  const lines = ctx
    .pageText(doc, page)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const found = [...lines].reverse().find((l) => FOOTER.test(l));
  const m = found ? FOOTER.exec(found) : null;
  if (!m) throw new Error(`${doc} p${page}: no edition in the page footer`);
  return `Fiscal Year ${m[1]} ${m[2]} Budget`;
}

/** Pages of a book whose footer names another edition, declared by the place file with a reason. */
export interface FooterMisprint {
  pages: number[];
  /** The footer as misprinted: "Fiscal Year 2022 Proposed Budget". */
  footer: string;
  reason: string;
}

export interface BookTableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  /** The printed unit: 1 for whole dollars, 1000000 for millions, 0.01 for FTE. */
  precision: number;
  title: string;
  /** The column's header as recorded: "Fiscal Year 2027 Adopted Budget: FY 2027 Adopted Budget". */
  column: string;
  /** The column's index among the row's figures (0-based). */
  index: number;
  /** 1000000 for a table printed in millions. */
  scale?: number;
  /** Rows that are group subtotals, not lines. */
  subtotal?: RegExp;
  aliases?: Readonly<Record<string, string>>;
}

function amountOf(m: BookTableMeta, row: ScheduleRow): number | null {
  const figure = row.figures[m.index];
  if (figure === undefined) throw new Error(`${m.id}: "${row.label}" has no column ${m.index}`);
  const value = figureValue(figure);
  if (value === null) return null;
  const scale = m.scale ?? 1;
  if (scale > 1 && m.precision !== scale)
    throw new Error(`${m.id}: a table printed in units of ${scale} has precision ${scale}`);
  return scale > 1 ? Math.round(value * scale) : toPrecision(value, m.precision);
}

/**
 * A table from a schedule's rows: every row but the subtotals and the total is a line (a dash or
 * zero is left out: no budget that year), the last row is the total.
 */
export function scheduleTable(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  m: BookTableMeta,
): BudgetTable {
  const rows = readSchedule(ctx, spec);
  const totalRow = itemAt(rows, -1);
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    if (m.subtotal?.test(row.label)) continue;
    const amount = amountOf(m, row);
    if (amount === null || amount === 0) continue;
    const meta: TableMeta = {
      id: m.id,
      measure: m.measure,
      scope: m.scope,
      dimension: m.dimension,
      basisKey: m.basisKey,
      precision: m.precision,
      doc: spec.doc,
      page: row.page,
      pageLabel: pageLabelOf(ctx, spec.doc, row.page),
      title: m.title,
      aliases: m.aliases ?? {},
    };
    lines.push(lineOf(meta, row.label, amount, m.column));
  }
  const total = amountOf(m, totalRow);
  if (total === null) throw new Error(`${m.id}: the total row prints a dash`);
  const receipt: BudgetCite = {
    doc: spec.doc,
    page: totalRow.page,
    pageLabel: pageLabelOf(ctx, spec.doc, totalRow.page),
    table: m.title,
    row: totalRow.label,
    column: m.column,
  };
  return {
    id: m.id,
    measure: m.measure,
    scope: m.scope,
    dimension: m.dimension,
    basisKey: m.basisKey,
    precision: m.precision,
    title: m.title,
    total: { amount: total, receipt },
    lines,
  };
}

/**
 * The column header of the budget year, checked on every page of the table that prints its title:
 * the lines from the title to the column header must print the budget year ("FY 2027") as their
 * latest year and the edition's word ("Adopted", "Draft"). The footer of every page of the table
 * must name the book's edition.
 * Recorded with the edition, both printed on the page: "Fiscal Year 2027 Draft Budget: FY 2027
 * Draft Budget".
 */
export function budgetColumn(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  edition: string,
  misprints: FooterMisprint[] = [],
): string {
  const { fiscalYear } = editionStage(edition);
  const word = matchGroup(/ (Adopted|Proposed|Draft) Budget$/, edition, 1);
  for (const [n, page] of spec.pages.entries()) {
    const where = `${spec.doc} p${page}`;
    const footer = footerOf(ctx, spec.doc, page);
    const lines = ctx.pageText(spec.doc, page).split("\n");
    const titleAt = lines.findIndex((l) => spec.title.test(l));
    const headerAt = lines.findIndex((l, i) => i > titleAt && spec.header.test(l));
    if (footer !== edition) {
      // A page the place file declares misprinted must print the edition in the budget year's
      // column header, as the header's last words ("... Adopted Budget"); a continuation page
      // that prints no header continues the table whose first page did.
      const declared = misprints.some((m) => m.pages.includes(page) && m.footer === footer);
      if (!declared) throw new Error(`${where}: the footer names ${footer}, not ${edition}`);
      const header = headerAt < 0 ? null : (lines[headerAt] ?? "");
      if (
        (header === null && n === 0) ||
        (header !== null && !new RegExp(`${word} Budget\\s*$`).test(header))
      )
        throw new Error(
          `${where}: the footer is misprinted and the header does not end "${word} Budget"`,
        );
    }
    if (titleAt < 0 && n > 0) continue; // a continuation page without the title: footer only
    if (titleAt < 0 || headerAt < 0) throw new Error(`${where}: table title or header not found`);
    const block = lines.slice(titleAt + 1, headerAt + 1).join(" ");
    const years = [...block.matchAll(/FY ?((?:19|20)\d{2})/g)].map((x) => Number(x[1]));
    if (Math.max(...years) !== fiscalYear || !new RegExp(`\\b${word}\\b`).test(block))
      throw new Error(`${where}: the header does not print FY ${fiscalYear} ${word}`);
  }
  return `${edition}: FY ${fiscalYear} ${word} Budget`;
}
