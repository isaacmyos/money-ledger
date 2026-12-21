// Readers for the City of Sacramento's budget books (the Department of Finance's Proposed Budget,
// released by the City Manager in late April or May, and the Approved Budget the City Council
// adopts in June). Each book prints the same Budget Schedules section (Section 7):
//
// - Schedule 1A, Current Operations - Appropriations by Fund (two pages);
// - Schedule 1B, Current Operations - Appropriations by Department;
// - Schedule 1C, Staffing by Department (FTE);
// - Schedule 1D, Staffing by Fund (FTE; only its "Subtotal General Fund" row is read);
// - Schedule 2A, Summary of Revenues, Appropriations, & Changes in Fund Balance (by category,
//   with columns by fund group, a Gross Total and a Net Total without internal service funds);
// - Schedule 2B, Detail of Revenues, Appropriations, and Changes in Fund Balance (by fund).
//
// Figures are in thousands. Rows are grouped under headings (Governmental Funds, Enterprise Funds,
// Mayor Offices, Charter Offices...), printed with or without the group's figures, and each group
// ends in a "Subtotal" row; headings and subtotals are not lines of the table, and the declared
// patterns skip them. Each page ends in a folio (the printed page number) and opens with a running
// head naming the book's edition ("FY2026/27 Approved Budget").
//
// The stage is read from the edition, never from a column heading: every page read must carry the
// running head the place file gives for the book, and `editionStage` maps it to a stage. The
// budget year's column is checked against the column header printed on the page.
//
// Two oddities of the PDFs are handled openly:
// - The typeface's "w" and "m" leave a space inside some words in the text layer ("Cityw ide",
//   "Wastew ater", "Governm ental", "Am ended"). The printed label is kept as pdftotext reads it
//   (`original`); the place's alias table maps each split name to the word as printed on the page.
// - A few rows of a page carry stray text fragments overlapping the label in the text layer (the
//   FY 2026/27 Proposed Budget's Schedule 2A prints "Licenses and Permits", which pdftotext -layout
//   reads as "Licenses es, o and e tuPermits es, a d"). A place declares each such row with the
//   label as printed; the reader accepts the repair only when `pdftotext -raw`, which reads the
//   page in content order, prints that label followed by the row's figure (lib/alternate-reading).
import type {
  BudgetCite,
  BudgetDimension,
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetStage,
  BudgetTable,
  BudgetValue,
} from "../../../schema/budgets.ts";
import { rawConfirms } from "../lib/alternate-reading.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt, must } from "../../../shared/must.ts";

/** A printed figure: "1,234", "(1,234)", "$1,234", "4,884.20", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?|[-–—])$/;

/** The running head of every page: "FY2026/27 Approved Budget". */
const RUNNING_HEAD = /^FY(\d{4})\/(\d{2}) (Approved|Proposed) Budget$/;

/**
 * The stage of a book's edition, as the City names it. The "Proposed Budget" is the City
 * Manager's budget, released before the City Council's hearings; the "Approved Budget" is the
 * budget the City Council adopts by resolution in June. The fiscal year is named for the year it
 * ends: "FY2026/27" is the year ending June 30, 2027.
 */
export function editionStage(edition: string): { stage: BudgetStage; fiscalYear: number } {
  const m = RUNNING_HEAD.exec(edition);
  if (!m) throw new Error(`"${edition}" is not an edition of the City of Sacramento's budget`);
  const start = Number(m[1]);
  if ((start + 1) % 100 !== Number(m[2])) throw new Error(`"${edition}": the years do not follow`);
  return { stage: m[3] === "Approved" ? "adopted" : "proposed", fiscalYear: start + 1 };
}

/** A line without control characters (U+0000 to U+001F, tabs included). */
const stripControls = (line: string) =>
  Array.from(line)
    .filter((c) => (c.codePointAt(0) ?? 0) >= 0x20)
    .join("");

/** The page's lines, trimmed, without control characters (a running head may end in U+0003). */
const nonEmpty = (text: string) =>
  text
    .split("\n")
    .map((l) => stripControls(l).trim())
    .filter((l) => l !== "");

/** The edition the page's running head names; throws when the page has none. */
export function editionOf(ctx: PlaceContext, doc: string, page: number): string {
  const head = nonEmpty(ctx.pageText(doc, page))
    .slice(0, 4)
    .find((l) => RUNNING_HEAD.test(l));
  if (!head) throw new Error(`${doc} p${page}: no running head naming the edition`);
  return head;
}

/** The page's folio ("printed page 154"); throws when the page prints none. */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const folio = nonEmpty(ctx.pageText(doc, page))
    .reverse()
    .find((l) => /^\d{1,4}$/.test(l));
  if (!folio) throw new Error(`${doc} p${page}: no folio`);
  return `printed page ${folio}`;
}

/** A line's label and the figures at its right end; a lone "$" is dropped. */
export function splitLine(text: string): { label: string; figures: string[] } {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "$")
    .map((w) => (w.length > 1 && w.startsWith("$") ? w.slice(1) : w));
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(itemAt(words, -1)))
    figures.unshift(must(words.pop(), "an item of words"));
  return { label: words.join(" "), figures };
}

/** A row's label repaired where stray text overlaps it in the PDF's text layer. */
export interface LabelRepair {
  page: number;
  /** The label as pdftotext -layout reads it, wrapped lines joined with one space. */
  read: string;
  /** The label as printed on the page. */
  printed: string;
}

export interface ScheduleSpec {
  doc: string;
  /** The PDF pages the table is printed on, in order. */
  pages: number[];
  /** The table's title as printed (the line under "Schedule 1A"). */
  title: RegExp;
  /** The line after which rows begin (the last line of the column header, or a heading). */
  start: RegExp;
  /** The total row's label; it ends the table. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** Labels that are not lines of the table: group headings and subtotals. */
  skip: RegExp;
  /**
   * What a line with a label and no figures is: a group heading, dropped ("heading", the default;
   * the schedules print every row's label on one line), or the start of a label the next line
   * ends ("wrap", for a page whose text layer breaks a label over lines).
   */
  labelOnly?: "heading" | "wrap";
  /** Label-only lines that are headings even where labels wrap. */
  headings?: RegExp;
  /**
   * Match `end` against the label with its spaces removed: some books' text layer spaces the
   * letters of a row apart ("S ubt o t a l G e ne ra l F und").
   */
  squash?: boolean;
  repairs?: LabelRepair[];
  /**
   * The label to give the total row where the book prints it without one (the FY2024/25 Approved
   * Budget's Schedule 2B): only a row with no label that the end pattern then matches.
   */
  unlabeledTotal?: string;
}

export interface ScheduleRow {
  label: string;
  figures: string[];
  page: number;
  line: number;
  /** True for a row the reader skips (a heading or subtotal); kept for single-figure lookups. */
  skipped: boolean;
}

/** Every row of a schedule from its header to its total row, which comes last. */
export function readSchedule(ctx: PlaceContext, spec: ScheduleSpec): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  const used = new Set<LabelRepair>();
  for (const page of spec.pages) {
    const where = `${spec.doc} p${page}`;
    const lines = ctx.pageText(spec.doc, page).split("\n");
    const titleAt = lines.findIndex((l) => spec.title.test(l.trim()));
    if (titleAt < 0) throw new Error(`${where}: table title ${spec.title} not found`);
    const startAt = lines.findIndex((l, i) => i > titleAt && spec.start.test(l));
    if (startAt < 0) throw new Error(`${where}: table header ${spec.start} not found`);
    let pending: string[] = [];
    for (let i = startAt + 1; i < lines.length; i++) {
      const text = (lines[i] ?? "").trim();
      if (text === "" || /^\d{1,4}$/.test(text) || text.startsWith("*")) continue;
      const split = splitLine(text);
      // A label may end in a number ("State Route 160"): figures beyond the table's columns,
      // at the left, belong to the label.
      if (split.figures.length > spec.columns) {
        const extra = split.figures.splice(0, split.figures.length - spec.columns);
        split.label = [split.label, ...extra].filter((x) => x !== "").join(" ");
      }
      if (split.figures.length === 0) {
        if (spec.labelOnly === "wrap" && !spec.headings?.test(split.label))
          pending.push(split.label);
        continue;
      }
      let label = [...pending, split.label].filter((s) => s !== "").join(" ");
      pending = [];
      const repair = spec.repairs?.find((r) => r.page === page && r.read === label);
      if (repair) {
        used.add(repair);
        label = repair.printed;
      }
      if (split.figures.length !== spec.columns)
        throw new Error(
          `${where} line ${i + 1} ("${text}") has ${split.figures.length} figures, expected ${spec.columns}`,
        );
      if (label === "" && spec.unlabeledTotal !== undefined && spec.end.test(spec.unlabeledTotal))
        label = spec.unlabeledTotal;
      if (label === "") throw new Error(`${where} line ${i + 1} has figures but no label`);
      const isEnd = spec.end.test(spec.squash ? label.replace(/\s+/g, "") : label);
      rows.push({
        label,
        figures: split.figures,
        page,
        line: i + 1,
        skipped: !isEnd && spec.skip.test(label),
      });
      if (isEnd) {
        for (const r of spec.repairs ?? [])
          if (!used.has(r)) throw new Error(`${spec.doc}: repair "${r.read}" was not used`);
        return rows;
      }
    }
    if (pending.length > 0) throw new Error(`${where}: "${pending.join(" ")}" ends the page`);
  }
  throw new Error(`${spec.doc}: total row ${spec.end} not found`);
}

/** The column a table's figures come from, checked against the header printed above the rows. */
export interface ColumnSpec {
  /** 0-based index among the row's figures. */
  index: number;
  /** The column header as the receipt records it: "FY2026/27 Approved", "Gross Total". */
  label: string;
  /** A pattern the header text (the lines between title and rows, joined) must match. */
  header: RegExp;
}

/** The header text between a table's title and its first row, lines joined with one space. */
function headerText(ctx: PlaceContext, spec: ScheduleSpec, page: number): string {
  return headerLines(ctx, spec, page).join(" ").replace(/\s+/g, " ").trim();
}

/** The lines of a table's column header: from the title to the line rows start after. */
function headerLines(ctx: PlaceContext, spec: ScheduleSpec, page: number): string[] {
  const lines = ctx.pageText(spec.doc, page).split("\n");
  const titleAt = lines.findIndex((l) => spec.title.test(l.trim()));
  const startAt = lines.findIndex((l, i) => i > titleAt && spec.start.test(l));
  if (titleAt < 0 || startAt < 0) throw new Error(`${spec.doc} p${page}: no table header`);
  return lines.slice(titleAt + 1, startAt + 1).filter((l) => l.trim() !== "");
}

/**
 * The budget year's column of a schedule whose header names a fiscal year over each column's
 * version ("FY2026/27" over "Approved"), followed by one change column. The columns before it
 * differ from book to book (two or three earlier years, actuals or amended budgets), so the column
 * is found on the page: the one column whose year is `fy` and whose version is `version`. Every
 * page of the table must print the same header. Returns the column and how many figures a row
 * prints (the years plus the change column).
 */
export function yearColumn(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  fy: string,
  version: string,
): { column: ColumnSpec; columns: number } {
  let found: { index: number; columns: number; header: string } | null = null;
  for (const page of spec.pages) {
    const lines = headerLines(ctx, spec, page);
    const yearLine = lines.find((l) => /FY\d{4}\/\d{2}/.test(l)) ?? "";
    const years = yearLine.match(/FY\d{4}\/\d{2}/g) ?? [];
    const versions = (lines.at(-1) ?? "")
      .replace(/Am ended/g, "Amended")
      .trim()
      .split(/\s+/)
      .slice(0, years.length);
    const hits = years.flatMap((y, i) => (y === fy && versions[i] === version ? [i] : []));
    if (years.length < 2 || hits.length !== 1)
      throw new Error(`${spec.doc} p${page}: no single "${fy} ${version}" column in the header`);
    const header = `${years.join(" ")} | ${versions.join(" ")}`;
    if (found && found.header !== header)
      throw new Error(`${spec.doc} p${page}: the header differs from the table's first page`);
    found = { index: itemAt(hits, 0), columns: years.length + 1, header };
  }
  if (!found) throw new Error(`${spec.doc}: no pages`);
  const escaped = fy.replace(/[/]/g, "\\/");
  return {
    column: {
      index: found.index,
      label: `${fy} ${version}`,
      header: new RegExp(`${escaped} .*${version}`),
    },
    columns: found.columns,
  };
}

export interface BookTableMeta {
  id: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetDimension;
  basisKey: string;
  precision: number;
  /** 1000 for a table printed in thousands; 1 for FTE. */
  scale: number;
  title: string;
  column: ColumnSpec;
  aliases: Readonly<Record<string, string>>;
}

/** The repaired rows' labels are confirmed in the pdftotext -raw reading of their page. */
function confirmRepairs(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  rows: ScheduleRow[],
  m: BookTableMeta,
): void {
  for (const r of spec.repairs ?? []) {
    const row = rows.find((x) => x.page === r.page && x.label === r.printed);
    if (!row) throw new Error(`${spec.doc}: repaired row "${r.printed}" not read`);
    const value = figureValue(row.figures[m.column.index] ?? "");
    if (value === null || !rawConfirms(ctx.doc(spec.doc).absPath, r.page, r.printed, value))
      throw new Error(
        `${spec.doc} p${r.page}: pdftotext -raw does not print "${r.printed}" with ${value}`,
      );
  }
}

function amountOf(m: BookTableMeta, row: ScheduleRow): number | null {
  const value = figureValue(row.figures[m.column.index] ?? "");
  if (value === null) return null;
  return m.scale === 1 ? value : Math.round(value * m.scale);
}

/** One table: every row that is not skipped, from the chosen column, and its printed total. */
export function scheduleTable(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  m: BookTableMeta,
): BudgetTable {
  for (const page of spec.pages) {
    const header = headerText(ctx, spec, page);
    if (!m.column.header.test(header))
      throw new Error(`${m.id} ${spec.doc} p${page}: header "${header}" is not ${m.column.header}`);
  }
  const rows = readSchedule(ctx, spec);
  confirmRepairs(ctx, spec, rows, m);
  const totalRow = itemAt(rows, -1);
  const lines: BudgetLine[] = [];
  for (const row of rows.slice(0, -1)) {
    if (row.skipped) continue;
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
      aliases: m.aliases,
    };
    lines.push(lineOf(meta, row.label, amount, m.column.label));
  }
  const total = amountOf(m, totalRow);
  if (total === null) throw new Error(`${m.id}: the total row prints a dash`);
  const receipt: BudgetCite = {
    doc: spec.doc,
    page: totalRow.page,
    pageLabel: pageLabelOf(ctx, spec.doc, totalRow.page),
    table: m.title,
    row: totalRow.label,
    column: m.column.label,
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

/** One printed figure: the single row of a schedule whose label matches `row`. */
export function scheduleFigure(
  ctx: PlaceContext,
  spec: ScheduleSpec,
  m: Pick<BookTableMeta, "title" | "column" | "scale">,
  row: RegExp,
  /** The label as printed, where the text layer spaces its letters apart (`squash`). */
  printed?: string,
): BudgetValue {
  for (const page of spec.pages) {
    const header = headerText(ctx, spec, page);
    if (!m.column.header.test(header))
      throw new Error(`${spec.doc} p${page}: header "${header}" is not ${m.column.header}`);
  }
  const found = readSchedule(ctx, spec).filter((r) =>
    row.test(spec.squash ? r.label.replace(/\s+/g, "") : r.label),
  );
  const hit = found[0];
  if (found.length !== 1 || !hit)
    throw new Error(`${spec.doc}: ${found.length} rows match ${row}, expected 1`);
  const value = figureValue(hit.figures[m.column.index] ?? "");
  if (value === null) throw new Error(`${spec.doc}: ${row} prints a dash`);
  return {
    amount: m.scale === 1 ? value : Math.round(value * m.scale),
    receipt: {
      doc: spec.doc,
      page: hit.page,
      pageLabel: pageLabelOf(ctx, spec.doc, hit.page),
      table: m.title,
      row: printed ?? hit.label,
      column: m.column.label,
    },
  };
}
