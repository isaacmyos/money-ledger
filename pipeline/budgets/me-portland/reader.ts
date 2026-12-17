// A reader for the City of Portland, Maine's comparative budget summary: the "Comparative Budget
// Plan" (FY 2022 to 2026) or "Budget Appropriations & Comparative Summary" (FY 2027), which the
// Appropriation Resolve and the City Manager's Recommended Budget both print. It runs over several
// pages, each repeating the page header, in this order:
//
//   City General Fund Revenues        (by source, to "Total General Fund Revenues")
//   City General Fund Expenditures    (by department and division, to "Total General Fund
//                                      Expenditures", then County Tax and Metro Assessment, to
//                                      "Total General Fund and Assessments")
//   Enterprise Fund Revenues          (to "Total Enterprise Fund Revenues")
//   Enterprise Fund Expenditures      (by fund and division, to "Total Enterprise Fund Expenditures")
//   Total City Expenditures
//   School Department Revenues and Expenditures (not in every edition)
//   Total City and Schools Expenditures
//
// A department (an account such as "100-21") prints either one row, or its divisions followed by
// the department's own row ("Total Police" or, in FY 2027, "Police"); the reader requires the
// divisions to add up exactly to that row in the budget column, and records the department's row.
// Every row has the same number of figures; a row printing only dashes (no budget) is passed over,
// and any other row with the wrong number of figures stops the place.
//
// The staffing page ("FTE Reconciliation", "Staffing FTE Change" or "Authorized Employees") lists
// FTE by department for several years, with subtotals for Health & Human Services, the General Fund
// and the Enterprise Funds, and "Total City Employees".
import type {
  BudgetLine,
  BudgetMeasure,
  BudgetScope,
  BudgetTable,
} from "../../../schema/budgets.ts";
import { lineOf, toPrecision, type TableMeta } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

/**
 * A printed figure: "$1,234", "(1,234)", "4.8%", "1,486.20", or a dash. The FY 2023 resolve prints
 * a spreadsheet error, "#DIV/0!", in one percent-change cell; it is read as a blank.
 */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—‐]|#DIV\/0!)$/;
const DASH = /^([-–—‐]|#DIV\/0!)$/;
/** An account code at the start of a row: "100-21", "530", "31". */
const CODE = /^(\d{3}-\d{2}|\d{2,3})\s+(.*)$/;
/** Page headers repeated on every page, and other lines that are not rows. */
const PAGE_HEADER =
  /Tax Rate|Valuation|Tax Information|July 1, \d{4}|Budget Appropriations|Comparative Summary|COMPARATIVE BUDGET PLAN|CITY OF PORTLAND|Final Allowance/i;

export interface Row {
  code: string | null;
  label: string;
  /** Figures as printed, left to right; a dash is "-". */
  figures: string[];
  page: number;
  line: number;
}

export function splitRow(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(DASH.test(word) ? "-" : word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

export function figureValue(figure: string): number | null {
  if (DASH.test(figure)) return null;
  const text = figure.replace(/%$/, "");
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

export function cell(row: Row, index: number): number {
  const f = row.figures[index];
  if (f === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(f) ?? 0;
}

export interface PlanSpec {
  doc: string;
  /** The pages the summary is printed on, in order. */
  pages: number[];
  /** Figures per row. */
  columns: number;
  /** Rows the edition prints without the last (percent change) column. */
  shortRows?: RegExp | undefined;
  /** Rows the edition prints with the first (oldest year's) column left blank. */
  blankFirst?: RegExp | undefined;
}

const TITLE_ROW = /^City General Fund Revenues$/i;
const LAST_ROW = /^(Total City (and|&) Schools? Expenditures|Total City Expenditures)$/i;

/**
 * Every row of the summary, from the "City General Fund Revenues" heading to the last total
 * ("Total City and Schools Expenditures", or "Total City Expenditures" where no school section is
 * printed). Headings are rows with no figures.
 */
export function planRows(ctx: PlaceContext, spec: PlanSpec, hasSchools: boolean): Row[] {
  const rows: Row[] = [];
  let started = false;
  const last = hasSchools ? /^Total City (and|&) Schools? Expenditures$/i : LAST_ROW;
  for (const page of spec.pages) {
    const lines = ctx.pageText(spec.doc, page).split("\n");
    for (const [i, text] of lines.entries()) {
      if (text.trim() === "" || PAGE_HEADER.test(text)) continue;
      const split = splitRow(text);
      const m = CODE.exec(split.label);
      const code = m?.[1] ?? null;
      const label = (m?.[2] ?? split.label).trim();
      if (!started) {
        if (split.figures.length === 0 && TITLE_ROW.test(label)) started = true;
        else continue;
      }
      const row: Row = { code, label, figures: split.figures, page, line: i + 1 };
      if (split.figures.length === 0) {
        if (label !== "") rows.push(row);
        continue;
      }
      if (label === "") continue; // a lone dash or a line of percentages under a total
      if (spec.blankFirst?.test(label) && split.figures.length === spec.columns - 1)
        split.figures.unshift("-");
      const short = spec.shortRows?.test(label) && split.figures.length === spec.columns - 1;
      if (split.figures.length !== spec.columns && !short) {
        if (split.figures.every((f) => (figureValue(f) ?? 0) === 0)) continue; // no budget in any column
        throw new Error(
          `${spec.doc} p${page} line ${i + 1} ("${text.trim()}") has ${split.figures.length} figures, expected ${spec.columns}`,
        );
      }
      rows.push(row);
      if (last.test(label)) return rows;
    }
  }
  throw new Error(`${spec.doc}: the summary's last total row was not found`);
}

/** The rows after the heading matching `start`, to the row matching `end` (returned last). */
export function section(rows: Row[], start: RegExp, end: RegExp): Row[] {
  const from = rows.findIndex((r) => r.figures.length === 0 && start.test(r.label));
  if (from < 0) throw new Error(`heading ${start} not found`);
  const out: Row[] = [];
  for (const r of rows.slice(from + 1)) {
    if (r.figures.length === 0) continue;
    out.push(r);
    if (end.test(r.label)) return out;
  }
  throw new Error(`total row ${end} not found after ${start}`);
}

export function findRow(rows: Row[], label: RegExp): Row {
  const found = rows.filter((r) => r.figures.length > 0 && label.test(r.label));
  if (found.length !== 1) throw new Error(`${found.length} rows match ${label}, expected 1`);
  return found[0] as Row;
}

/** Group rows into accounts: a coded row opens a group; the group's last row is the account's own. */
export function accountRows(rows: Row[], column: number, closers: RegExp): Row[] {
  const out: Row[] = [];
  let group: Row[] = [];
  const close = () => {
    if (group.length === 0) return;
    const own = group.at(-1) as Row;
    if (group.length > 1) {
      const parts = group.slice(0, -1).reduce((acc, r) => acc + cell(r, column), 0);
      if (Math.abs(parts - cell(own, column)) > 0.5)
        throw new Error(
          `the divisions above "${own.label}" (p${own.page} line ${own.line}) add up to ${parts}, the row prints ${cell(own, column)}`,
        );
    }
    out.push(own);
    group = [];
  };
  for (const r of rows) {
    if (closers.test(r.label)) {
      close();
      continue;
    }
    if (r.code !== null) close();
    else if (group.length === 0)
      throw new Error(`"${r.label}" (p${r.page} line ${r.line}) follows no account`);
    group.push(r);
  }
  close();
  return out;
}

/** Display names that need judgment: an account printed two ways in different years. */
export const NAME_ALIASES: Readonly<Record<string, string>> = {
  "Parking/Garages": "Parking",
  "Housing and Econ. Development": "Housing and Economic Development",
  "Parks Rec and Facilities": "Parks, Recreation and Facilities",
  "Permitting and Licensing": "Permitting and Inspections",
  Hhs: "Health and Human Services",
  "School Expenses": "School Department",
  "Public Schools": "School Department",
  Contingent: "Contingency",
};

/** A department row's name: "Total Police" is the Police department. */
function aliasesFor(rows: Row[]): Record<string, string> {
  const aliases: Record<string, string> = {};
  for (const r of rows) {
    const tidy = tidyName(r.label);
    const bare = tidyName(r.label.replace(/^Total\s+/i, "").replace(/:$/, ""));
    aliases[tidy] = NAME_ALIASES[bare] ?? bare;
  }
  return aliases;
}

export interface TableSpec {
  id: string;
  title: string;
  measure: BudgetMeasure;
  scope: BudgetScope;
  dimension: BudgetTable["dimension"];
  basisKey: string;
  precision: number;
  doc: string;
  pageLabel: (page: number) => string;
  column: number;
  columnLabel: string;
}

/** A table from rows that each cite their own page; zero and dash rows are left out. */
export function rowsTable(spec: TableSpec, lines: Row[], total: Row): BudgetTable {
  const meta = (page: number, aliases: Record<string, string>): TableMeta => ({
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    doc: spec.doc,
    page,
    pageLabel: spec.pageLabel(page),
    title: spec.title,
    aliases,
  });
  const aliases = aliasesFor([...lines, total]);
  const out: BudgetLine[] = [];
  for (const r of lines) {
    const amount = toPrecision(cell(r, spec.column), spec.precision);
    if (amount === 0) continue;
    out.push(lineOf(meta(r.page, aliases), r.label, amount, spec.columnLabel));
  }
  const totalLine = lineOf(
    meta(total.page, aliases),
    total.label,
    toPrecision(cell(total, spec.column), spec.precision),
    spec.columnLabel,
  );
  return {
    id: spec.id,
    measure: spec.measure,
    scope: spec.scope,
    dimension: spec.dimension,
    basisKey: spec.basisKey,
    precision: spec.precision,
    title: spec.title,
    total: { amount: totalLine.amount, receipt: totalLine.receipt },
    lines: out,
  };
}

/** The staffing page's rows, from its first department to "Total City Employees". */
export function staffingRows(ctx: PlaceContext, doc: string, page: number, columns: number): Row[] {
  const rows: Row[] = [];
  let started = false;
  const lines = ctx.pageText(doc, page).split("\n");
  for (const [i, text] of lines.entries()) {
    if (text.trim() === "") continue;
    const split = splitRow(text);
    const label = split.label.trim();
    if (!started) {
      if (/^(Department:?|General Fund:)(\s|$)/.test(label)) started = true;
      continue;
    }
    if (split.figures.length === 0 || label === "") continue;
    if (split.figures.length !== columns)
      throw new Error(
        `${doc} p${page} line ${i + 1} ("${text.trim()}") has ${split.figures.length} figures, expected ${columns}`,
      );
    rows.push({ code: null, label, figures: split.figures, page, line: i + 1 });
    if (/^Total City Employees:$/.test(label)) return rows;
  }
  throw new Error(`${doc} p${page}: "Total City Employees:" not found`);
}
