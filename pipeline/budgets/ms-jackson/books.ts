// Readers for the City of Jackson, Mississippi's budget books (see ./documents.ts).
//
// Each book has two kinds of page:
// - The Budget Overview (one page near the front): the budget by fund for two years side by side
//   (the prior year's adopted budget and the book's own year), with printed subtotals (Total
//   General Fund, Total Proprietary Funds, Total Operating Budget, Total Capital Budget) and the
//   TOTAL FINANCIAL BUDGET. `overviewTables` reads it by column position, because a fund with no
//   budget in one year leaves that column blank, and checks every printed subtotal.
// - Line-item reports from the City's financial system (Tyler Munis), revenue by fund and
//   expenditure by department, with TOTAL rows for each category, fund and department and a GRAND
//   TOTAL. From FY 2021-22 on they are the "NEXT YEAR / CURRENT YEAR BUDGET ANALYSIS" report: the
//   label and six figures (with cents) on one line, then a comment or percent column ("nycy"). The
//   FY 2020-21 book prints the "BUDGET BOOK" report templates: each label on its own line and its
//   whole-dollar figures on the next ("bb"). The revenue report prints revenue as negative numbers
//   (credits) in the "nycy" format and as positive numbers in the "bb" format.
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { figureValue } from "../lib/layout.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";
import { itemAt, must } from "../../../shared/must.ts";

// ---------------------------------------------------------------------------------------------
// Page labels

/**
 * "printed page 235 (report page 191)": the book's own page number (a line holding only a number,
 * or "Page 4") and, on a financial-system report page, the report's page number.
 */
export function pageLabelOf(ctx: PlaceContext, doc: string, page: number): string {
  const text = ctx.pageText(doc, page);
  const report = /Report generated:.*?Page\s+(\d+)\s*$/m.exec(text)?.[1];
  const lines = text.split("\n").map((l) => l.trim());
  // The book's page number: a line holding only "Page N" or "N", the last such line before the
  // report's footer (or on the page, where there is no footer).
  const footer = lines.findIndex((l) => l.startsWith("Report generated:"));
  const body = footer >= 0 ? lines.slice(0, footer) : lines;
  let printed: string | undefined;
  for (const l of body) {
    const m = /^(?:Page\s+)?(\d{1,3})$/.exec(l);
    if (m) printed = m[1];
  }
  if (printed && report) return `printed page ${printed} (report page ${report})`;
  if (printed) return `printed page ${printed}`;
  if (report) return `report page ${report}`;
  return `PDF page ${page}`;
}

// ---------------------------------------------------------------------------------------------
// The Budget Overview

/** A figure on an overview line, with the character position where it ends. */
interface Positioned {
  text: string;
  start: number;
  end: number;
}

/** An overview figure: whole dollars, or a dash for none; a "$" may stand before it or apart. */
const OVERVIEW_FIGURE = /^\$?(\d{1,3}(?:,\d{3})*|-)$/;

/** The figures at the end of a line (right to left until a word that is not a figure). */
function trailingFigures(raw: string): Positioned[] {
  const words = [...raw.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const out: Positioned[] = [];
  for (let i = words.length - 1; i >= 0; i--) {
    const w = itemAt(words, i);
    if (w.text === "$") continue;
    if (!OVERVIEW_FIGURE.test(w.text)) break;
    const text = w.text.replace(/^\$/, "");
    out.unshift({ text, end: w.end, start: w.end - text.length });
  }
  return out;
}

const OVERVIEW_HEADINGS =
  /^(OPERATING BUDGET:|CAPITAL BUDGET:|Special Revenue Funds:|Proprietary Funds:|Enterprise Funds|Internal Service Funds?|Trust Funds|Governmental Funds)$/;

export interface OverviewRow {
  label: string;
  /** One figure per column; null where the column is blank or prints a dash. */
  values: (number | null)[];
  /** The figure as printed in each column (null where blank). */
  printed: (string | null)[];
  line: number;
  kind: "heading" | "leaf" | "subtotal" | "total";
  /** The part of the budget the row is in. */
  section: "operating" | "capital";
}

export interface OverviewRead {
  /** The two year headers, as printed ("2022-23", "2023-24"). */
  years: string[];
  /** The words printed above each year header ("Adopted Budget"). */
  headings: string[];
  rows: OverviewRow[];
}

/** Read a Budget Overview page: rows from OPERATING BUDGET: to TOTAL FINANCIAL BUDGET. */
export function readOverview(pageText: string): OverviewRead {
  const lines = pageText.split("\n");
  const yearAt = lines.findIndex((l) => /^\s*FUND\s+\d{4}-\d{2}\s+\d{4}-\d{2}\s*$/.test(l));
  if (yearAt < 0) throw new Error("Budget Overview: the FUND / year header line was not found");
  const yearLine = lines[yearAt] ?? "";
  const yearTokens = [...yearLine.matchAll(/\d{4}-\d{2}/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  if (yearTokens.length !== 2) throw new Error("Budget Overview: expected two year columns");
  // The words printed above each year ("Adopted" / "Budget"), from the lines between the title and
  // the year line, matched to the nearer year column by position.
  const headings = yearTokens.map(() => new Array<string>());
  for (let i = 0; i < yearAt; i++) {
    const l = lines[i] ?? "";
    if (l.includes("BUDGET OVERVIEW")) continue;
    for (const m of l.matchAll(/\S+/g)) {
      const start = m.index;
      const mid = start + m[0].length / 2;
      const col = nearest(
        yearTokens.map((y) => (y.start + y.end) / 2),
        mid,
      );
      headings[col]?.push(m[0]);
    }
  }
  const rows: OverviewRow[] = [];
  let section: OverviewRow["section"] = "operating";
  let started = false;
  for (let i = yearAt + 1; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const text = raw.trim();
    if (text === "") continue;
    if (/^OPERATING BUDGET:$/.test(text)) started = true;
    if (!started) continue;
    if (/^CAPITAL BUDGET:$/.test(text)) section = "capital";
    if (/^Percent Change\b/.test(text)) continue;
    const figures = trailingFigures(raw);
    const labelPart = figures.length > 0 ? raw.slice(0, figures[0]?.start) : raw;
    const label = labelPart.replace(/\$/g, " ").replace(/\s+/g, " ").trim();
    const values: (number | null)[] = yearTokens.map(() => null);
    const printed: (string | null)[] = yearTokens.map(() => null);
    for (const f of figures) {
      const col = nearest(
        yearTokens.map((y) => y.end),
        f.end,
      );
      if (printed[col] !== null)
        throw new Error(`Budget Overview line ${i + 1} ("${text}"): two figures in one column`);
      printed[col] = f.text;
      values[col] = figureValue(f.text);
    }
    let kind: OverviewRow["kind"];
    if (/^TOTAL FINANCIAL BUDGET$/.test(label)) kind = "total";
    else if (figures.length === 0 && OVERVIEW_HEADINGS.test(label)) kind = "heading";
    else if (label === "" || /^Total /i.test(label)) kind = "subtotal";
    else kind = "leaf";
    rows.push({ label, values, printed, line: i + 1, kind, section });
    if (kind === "total") break;
  }
  if (rows.at(-1)?.kind !== "total")
    throw new Error("Budget Overview: TOTAL FINANCIAL BUDGET row not found");
  return { years: yearTokens.map((y) => y.text), headings: headings.map((h) => h.join(" ")), rows };
}

function nearest(points: number[], x: number): number {
  let best = 0;
  for (const [i, p] of points.entries())
    if (Math.abs(p - x) < Math.abs((points[best] ?? 0) - x)) best = i;
  return best;
}

const sumOf = (xs: (number | null)[]) => xs.reduce<number>((s, x) => s + (x ?? 0), 0);

/** Every printed subtotal of the overview, checked in one column; throws on any mismatch. */
export function checkOverview(read: OverviewRead, col: number): void {
  const v = (r: OverviewRow) => r.values[col] ?? 0;
  const find = (re: RegExp) => {
    const hits = read.rows.filter((r) => re.test(r.label));
    if (hits.length !== 1) throw new Error(`Budget Overview: ${hits.length} rows match ${re}`);
    return itemAt(hits, 0);
  };
  const problems: string[] = [];
  const expect = (what: string, printed: number, sum: number) => {
    if (printed !== sum) problems.push(`${what}: printed ${printed}, rows add up to ${sum}`);
  };
  const leaves = read.rows.filter((r) => r.kind === "leaf");
  const gf = find(/^General Fund$/);
  const tort = find(/^G\/F - State Tort Fund$/);
  expect("Total General Fund", v(find(/^Total General Fund$/)), v(gf) + v(tort));
  expect(
    "Total Operating Budget",
    v(find(/^Total Operating Budget$/)),
    sumOf(leaves.filter((r) => r.section === "operating").map(v)),
  );
  expect(
    "Total Capital Budget",
    v(find(/^Total Capital Budget$/)),
    sumOf(leaves.filter((r) => r.section === "capital").map(v)),
  );
  expect("TOTAL FINANCIAL BUDGET", v(find(/^TOTAL FINANCIAL BUDGET$/)), sumOf(leaves.map(v)));
  // Special revenue funds: the unlabeled subtotal after them.
  const rows = read.rows;
  const srAt = rows.findIndex((r) => r.label === "Special Revenue Funds:");
  const srEnd = rows.findIndex((r, i) => i > srAt && r.kind === "subtotal" && r.label === "");
  if (srAt >= 0 && srEnd > srAt)
    expect(
      "special revenue funds subtotal",
      v(itemAt(rows, srEnd)),
      sumOf(
        rows
          .slice(srAt + 1, srEnd)
          .filter((r) => r.kind === "leaf")
          .map(v),
      ),
    );
  const prAt = rows.findIndex((r) => r.label === "Proprietary Funds:");
  const prEnd = rows.findIndex((r) => r.label === "Total Proprietary Funds");
  if (prAt >= 0 && prEnd > prAt)
    expect(
      "Total Proprietary Funds",
      v(itemAt(rows, prEnd)),
      sumOf(
        rows
          .slice(prAt + 1, prEnd)
          .filter((r) => r.kind === "leaf")
          .map(v),
      ),
    );
  if (problems.length) throw new Error(`Budget Overview does not add up: ${problems.join("; ")}`);
}

export interface OverviewSpec {
  doc: string;
  page: number;
  /** The year header of the column to read ("2023-24"). */
  year: string;
  /** The column's header as printed, the words above the year and the year ("Adopted Budget 2023-24"). */
  columnLabel: string;
  aliases?: Readonly<Record<string, string>>;
}

export interface OverviewTables {
  /** Every fund's budget, all funds, with TOTAL FINANCIAL BUDGET as its total. */
  byFund: BudgetTable;
  /** The General Fund and the G/F - State Tort Fund, with Total General Fund as its total. */
  generalFund: BudgetTable;
}

export const OVERVIEW_TITLE = "Budget Overview";
export const ALL_FUNDS_BASIS_KEY = "jackson-overview-total-financial-budget";
export const GENERAL_FUND_BASIS_KEY = "jackson-overview-total-general-fund";

/** The Budget Overview's fund table and General Fund table, in one column, every subtotal checked. */
export function overviewTables(ctx: PlaceContext, spec: OverviewSpec): OverviewTables {
  const read = readOverview(ctx.pageText(spec.doc, spec.page));
  const col = read.years.indexOf(spec.year);
  if (col < 0) throw new Error(`${spec.doc} p${spec.page}: no ${spec.year} column`);
  const printedHeader = `${read.headings[col]} ${spec.year}`;
  if (printedHeader !== spec.columnLabel)
    throw new Error(
      `${spec.doc} p${spec.page}: the column is headed "${printedHeader}", not "${spec.columnLabel}"`,
    );
  checkOverview(read, col);
  const pageLabel = pageLabelOf(ctx, spec.doc, spec.page);
  const meta = (id: string, scope: TableMeta["scope"], basisKey: string): TableMeta => ({
    id,
    measure: "spending",
    scope,
    dimension: "fund",
    basisKey,
    precision: 1,
    doc: spec.doc,
    page: spec.page,
    pageLabel,
    title: OVERVIEW_TITLE,
    aliases: spec.aliases ?? {},
  });
  const table = (m: TableMeta, rows: OverviewRow[], totalRow: OverviewRow): BudgetTable => {
    const lines: BudgetLine[] = [];
    for (const r of rows) {
      const value = r.values[col];
      if (value === null || value === undefined || value === 0) continue;
      lines.push(lineOf(m, r.label, value, spec.columnLabel));
    }
    const total = totalRow.values[col];
    if (total === null || total === undefined)
      throw new Error(`${spec.doc} p${spec.page}: "${totalRow.label}" prints no figure`);
    return {
      id: m.id,
      measure: m.measure,
      scope: m.scope,
      dimension: m.dimension,
      basisKey: m.basisKey,
      precision: 1,
      title: m.title,
      total: { amount: total, receipt: lineOf(m, totalRow.label, total, spec.columnLabel).receipt },
      lines,
    };
  };
  const leaves = read.rows.filter((r) => r.kind === "leaf");
  const total = must(
    read.rows.find((r) => r.kind === "total"),
    "a match in read.rows",
  );
  const gfRows = read.rows.filter((r) => /^(General Fund|G\/F - State Tort Fund)$/.test(r.label));
  const gfTotal = must(
    read.rows.find((r) => r.label === "Total General Fund"),
    "a match in read.rows",
  );
  return {
    byFund: table(meta("spending-by-fund", "all_funds", ALL_FUNDS_BASIS_KEY), leaves, total),
    generalFund: table(
      meta("general-fund-by-fund", "general_fund", GENERAL_FUND_BASIS_KEY),
      gfRows,
      gfTotal,
    ),
  };
}

// ---------------------------------------------------------------------------------------------
// The financial system's line-item reports

export type ReportFormat = "nycy" | "bb";

export interface ReportRow {
  /** The TOTAL row's label as printed ("TOTAL GENERAL PROPERTY TAX", "GRAND TOTAL"). */
  label: string;
  figures: string[];
  page: number;
  line: number;
}

/** A figure of the "nycy" report: always two decimals, a leading minus for credits. */
const NYCY_FIGURE = /-?(?:\d{1,3}(?:,\d{3})*)?\.\d\d(?![\d%])/g;
/** A figure of the "bb" report: whole dollars. */
const BB_FIGURE = /^-?\(?\d{1,3}(?:,\d{3})*\)?$/;

/**
 * The TOTAL and GRAND TOTAL rows of a report page, each with its figures. Every such row must hold
 * exactly `columns` figures, or the reader stops.
 */
export function reportTotals(
  pageText: string,
  page: number,
  format: ReportFormat,
  columns: number,
): ReportRow[] {
  const lines = pageText.split("\n");
  const rows: ReportRow[] = [];
  for (const [i, raw] of lines.entries()) {
    const text = raw.trim();
    if (!/^(TOTAL |GRAND TOTAL\b)/.test(text)) continue;
    if (format === "nycy") {
      // The comment column ("________") or the percent-change column ("-19.5%") follows the figures.
      const body = text.replace(/\s*_+\s*$/, "").replace(/\s+-?[\d,]*\.?\d*%\s*$/, "");
      const figures = body.match(NYCY_FIGURE) ?? [];
      const first = body.search(NYCY_FIGURE);
      const label = (first >= 0 ? body.slice(0, first) : body).trim();
      if (figures.length !== columns)
        throw new Error(
          `p${page} line ${i + 1} ("${text}") has ${figures.length} figures, expected ${columns}`,
        );
      rows.push({ label, figures, page, line: i + 1 });
    } else {
      // A label may hold digits ("TOTAL OTHER REVENUES(5400-"), never a run of figures.
      if (text.split(/\s+/).filter((w) => BB_FIGURE.test(w) && w.includes(",")).length > 1)
        throw new Error(`p${page} line ${i + 1} ("${text}"): figures on the label's line`);
      let j = i + 1;
      while (j < lines.length && (lines[j] ?? "").trim() === "") j++;
      const figures = (lines[j] ?? "").trim().split(/\s+/);
      if (!figures.every((f) => BB_FIGURE.test(f)) || figures.length !== columns)
        throw new Error(
          `p${page} line ${j + 1} ("${(lines[j] ?? "").trim()}") under "${text}" is not a row of ${columns} figures`,
        );
      rows.push({ label: text, figures, page, line: j + 1 });
    }
  }
  return rows;
}

/** A report figure in whole dollars; throws on a figure with cents. */
export function reportValue(row: ReportRow, column: number): number {
  const f = row.figures[column];
  if (f === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  const value = figureValue(f);
  if (value === null) throw new Error(`"${row.label}" prints a dash in column ${column}`);
  if (!Number.isInteger(value)) throw new Error(`"${row.label}" prints cents (${f})`);
  return value;
}

export interface ReportSpec {
  doc: string;
  format: ReportFormat;
  /** Figures per TOTAL row (6 in "nycy", 5 for revenue and 7 for expenditure in "bb"). */
  columns: number;
  /** The budget year's column (0-based), and its header as recorded. */
  column: number;
  columnLabel: string;
  /** A pattern each cited page's text must match: the budget year's column header. */
  header: RegExp;
  /** -1 where the report prints revenue as credits (negative numbers). */
  sign: 1 | -1;
}

function requireHeader(ctx: PlaceContext, spec: ReportSpec, page: number): void {
  if (!spec.header.test(ctx.pageText(spec.doc, page)))
    throw new Error(`${spec.doc} p${page}: column header ${spec.header} not found`);
}

/**
 * The General Fund's revenue by category: the category TOTAL rows of the revenue report's General
 * Fund section, which starts on the first of `pages`, and its "TOTAL GENERAL FUND" row as the
 * total. Rows matching `skip` (the report's empty department levels) are passed over. The lines
 * must add up to the total exactly (to the cent), or the reader stops.
 */
export function generalFundRevenue(
  ctx: PlaceContext,
  spec: ReportSpec & {
    pages: number[];
    id: string;
    title: string;
    basisKey: string;
    skip?: RegExp;
    aliases?: Readonly<Record<string, string>>;
  },
): BudgetTable {
  const lines: BudgetLine[] = [];
  let sum = 0;
  for (const page of spec.pages) {
    requireHeader(ctx, spec, page);
    const meta = metaFor(ctx, spec, page, "revenue", "general_fund", "source");
    for (const row of reportTotals(ctx.pageText(spec.doc, page), page, spec.format, spec.columns)) {
      if (spec.skip?.test(row.label)) continue;
      const value = spec.sign * reportValue(row, spec.column);
      if (row.label === "TOTAL GENERAL FUND") {
        if (sum !== value)
          throw new Error(
            `${spec.doc} ${spec.id}: the categories add up to ${sum}, TOTAL GENERAL FUND is ${value}`,
          );
        return {
          id: spec.id,
          measure: "revenue",
          scope: "general_fund",
          dimension: "source",
          basisKey: spec.basisKey,
          precision: 1,
          title: spec.title,
          total: {
            amount: value,
            receipt: lineOf(meta, row.label, value, spec.columnLabel).receipt,
          },
          lines,
        };
      }
      sum += value;
      const named = { ...meta, aliases: rowAliases(row.label, spec.aliases) };
      if (value !== 0) lines.push(lineOf(named, row.label, value, spec.columnLabel));
    }
  }
  throw new Error(
    `${spec.doc} ${spec.id}: TOTAL GENERAL FUND not found on p${spec.pages.join(", p")}`,
  );

  function metaFor(
    c: PlaceContext,
    s: typeof spec,
    page: number,
    measure: TableMeta["measure"],
    scope: TableMeta["scope"],
    dimension: TableMeta["dimension"],
  ): TableMeta {
    return {
      id: s.id,
      measure,
      scope,
      dimension,
      basisKey: s.basisKey,
      precision: 1,
      doc: s.doc,
      page,
      pageLabel: pageLabelOf(c, s.doc, page),
      title: s.title,
      aliases: {},
    };
  }
}

/** The report's GRAND TOTAL on `page`, in the budget year's column. */
export function grandTotal(
  ctx: PlaceContext,
  spec: ReportSpec & { page: number; table: string },
): BudgetValue {
  requireHeader(ctx, spec, spec.page);
  const rows = reportTotals(
    ctx.pageText(spec.doc, spec.page),
    spec.page,
    spec.format,
    spec.columns,
  ).filter((r) => r.label === "GRAND TOTAL");
  const row = rows[0];
  if (rows.length !== 1 || !row)
    throw new Error(`${spec.doc} p${spec.page}: ${rows.length} GRAND TOTAL rows, expected 1`);
  return {
    amount: spec.sign * reportValue(row, spec.column),
    receipt: {
      doc: spec.doc,
      page: spec.page,
      pageLabel: pageLabelOf(ctx, spec.doc, spec.page),
      table: spec.table,
      row: row.label,
      column: spec.columnLabel,
    },
  };
}

export interface DepartmentTotal {
  /** The department as the report's page header names it ("PUBLIC WORKS"). */
  header: string;
  /** The department's TOTAL row label as printed ("TOTAL PUBLIC WORKS"). */
  label: string;
  page: number;
  /**
   * "last" where rows above the department's total on its page carry the same label (the Debt
   * Service department's object totals are also "TOTAL DEBT SERVICE"); otherwise the row must be
   * the only one on the page.
   */
  which?: "only" | "last";
}

/**
 * Spending by department from the expenditure report: each department's TOTAL row (on the page the
 * place file names, whose header must name the department) and the report's GRAND TOTAL. The
 * departments must add up to the GRAND TOTAL exactly, or the reader stops.
 */
export function departmentTable(
  ctx: PlaceContext,
  spec: ReportSpec & {
    departments: DepartmentTotal[];
    grandTotalPage: number;
    id: string;
    title: string;
    basisKey: string;
    aliases?: Readonly<Record<string, string>>;
  },
): BudgetTable {
  const lines: BudgetLine[] = [];
  let sum = 0;
  const metaAt = (page: number): TableMeta => ({
    id: spec.id,
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    doc: spec.doc,
    page,
    pageLabel: pageLabelOf(ctx, spec.doc, page),
    title: spec.title,
    aliases: {},
  });
  for (const d of spec.departments) {
    requireHeader(ctx, spec, d.page);
    const text = ctx.pageText(spec.doc, d.page);
    const headerLine = text.split("\n").find((l) => /\bACTUAL\b.*\bORIG BUD\b/.test(l)) ?? "";
    if (!headerLine.trim().startsWith(`${d.header} `))
      throw new Error(`${spec.doc} p${d.page}: the page header does not name ${d.header}`);
    const rows = reportTotals(text, d.page, spec.format, spec.columns).filter(
      (r) => r.label === d.label,
    );
    const row = d.which === "last" ? rows.at(-1) : rows[0];
    if ((d.which !== "last" && rows.length !== 1) || !row)
      throw new Error(`${spec.doc} p${d.page}: ${rows.length} rows "${d.label}", expected 1`);
    const value = reportValue(row, spec.column);
    sum += value;
    const named = { ...metaAt(d.page), aliases: rowAliases(row.label, spec.aliases) };
    if (value !== 0) lines.push(lineOf(named, row.label, value, spec.columnLabel));
  }
  const total = grandTotal(ctx, {
    ...spec,
    page: spec.grandTotalPage,
    table: spec.title,
    sign: 1,
  });
  if (sum !== total.amount)
    throw new Error(
      `${spec.doc} ${spec.id}: the departments add up to ${sum}, the GRAND TOTAL is ${total.amount}`,
    );
  return {
    id: spec.id,
    measure: "spending",
    scope: "all_funds",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    title: spec.title,
    total,
    lines,
  };
}

/**
 * The alias table for one report row: its name drops the report's "TOTAL " prefix ("TOTAL FIRE
 * DEPARTMENT" is "Fire Department"), unless the place renames it (a name the report cuts short).
 */
export function rowAliases(
  label: string,
  renames: Readonly<Record<string, string>> = {},
): Record<string, string> {
  const tidy = tidyName(label);
  return { [tidy]: renames[tidy] ?? tidy.replace(/^Total /, "") };
}
