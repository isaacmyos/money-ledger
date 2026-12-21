// Readers for the City of Des Moines's operating budget books (pdftotext -layout text, one page at
// a time). Two tables are read, both printed in whole dollars:
//
// - The Budget Summary: blocks headed "ALL OPERATING FUNDS - EXPENDITURE BUDGET" ("ALL CITY FUNDS
//   - EXPENDITURE BUDGET" in the FY 2020-21 and 2021-22 books) and "GENERAL FUND", each a list of
//   rows and an unlabeled total row. `readSummaryBlock`.
// - Expenditures by Department and Activity: every department's activities and a "Subtotal
//   <department>" row, over several pages, to "Total Departmental Expenditures".
//   `readDepartmentSubtotals` (each subtotal is checked against its activity rows).
//
// Both print a two-line column header: the fiscal years ("2024-25  2025-26  2026-27") over the
// columns' names ("ACTUAL  ADOPTED  AMENDED  RECOMM."), the middle year spanning ADOPTED and
// AMENDED. `columnLabels` joins them ("2025-26 ADOPTED"). Anything unexpected throws.
import { figureValue } from "../lib/layout.ts";
import { collapse } from "../lib/normalize.ts";
import { itemAt, must } from "../../../shared/must.ts";

export interface PageText {
  page: number;
  text: string;
}

export interface Printed {
  /** The row's label as printed. */
  label: string;
  /** The figure as printed. */
  figure: string;
  /** Its value in dollars; null where the book prints a dash ("---"). */
  amount: number | null;
  page: number;
}

/** A printed figure: "1,234", "(1,234)", a dash ("---"), or a share ("26%", "<1%"). */
const FIGURE = /^(\(?\d[\d,]*\)?|-+|<?\d+%)$/;
/** A share ends in a percent sign. */
const SHARE = "%";

/** A page number printed alone in the footer: "4", "-4-", "- 10 -". */
const FOLIO = /^-?\s*(\d{1,3})\s*-?$/;

/** The printed page number, from the page's last line; the PDF index where none is printed. */
export function folio(text: string, page: number): string {
  const last = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  const m = last === undefined ? null : FOLIO.exec(last);
  return m ? `printed page ${m[1]}` : `PDF page ${page}`;
}

/** The label and up to `columns` figures at the right end of a line. */
export function splitRow(text: string, columns: number): { label: string; figures: string[] } {
  const words = collapse(text.replace(/\$/g, " ").replace(/% TOTAL/g, "%TOTAL")).split(" ");
  const figures: string[] = [];
  while (words.length > 0 && figures.length < columns && FIGURE.test(itemAt(words, -1)))
    figures.unshift(must(words.pop(), "an item of words"));
  return { label: words.join(" ").trim(), figures };
}

/** The value of a figure: dollars, or null for a dash. Shares and cents are refused. */
export function dollars(figure: string, where: string): number | null {
  if (/^-+$/.test(figure)) return null;
  if (figure.endsWith(SHARE)) throw new Error(`${where}: "${figure}" is a share, not dollars`);
  const value = figureValue(figure);
  if (value === null || !Number.isInteger(value))
    throw new Error(`${where}: "${figure}" is not whole dollars`);
  return value;
}

const NAMES = /ACTUAL|ADOPTED|AMENDED|RECOMM\.|% TOTAL|PROJECTED/g;

/**
 * The columns' labels: each column's name with its fiscal year. The years line prints one year
 * fewer than there are columns, because the current year spans its ADOPTED and AMENDED columns.
 */
export function columnLabels(yearsLine: string, namesLine: string): string[] {
  const years = [...yearsLine.matchAll(/20\d\d-\d\d/g)].map((m) => m[0]);
  const names = [...namesLine.matchAll(NAMES)].map((m) => m[0]);
  if (names[0] !== "ACTUAL" || names[1] !== "ADOPTED" || names[2] !== "AMENDED")
    throw new Error(`column names "${collapse(namesLine)}" do not start ACTUAL ADOPTED AMENDED`);
  if (years.length !== names.length - 1)
    throw new Error(
      `the years "${collapse(yearsLine)}" do not fit the columns "${collapse(namesLine)}"`,
    );
  return names.map((name, i) => `${years[i === 0 ? 0 : i <= 2 ? 1 : i - 1]} ${name}`);
}

/** The column header above line `at`: the nearest names line and the years line above it. */
function headerAbove(lines: string[], at: number, where: string): string[] {
  for (let i = at; i >= 1; i--) {
    if (!/ACTUAL\s+ADOPTED\s+AMENDED/.test(itemAt(lines, i))) continue;
    for (let j = i - 1; j >= 0 && i - j <= 3; j--)
      if (/20\d\d-\d\d/.test(itemAt(lines, j)))
        return columnLabels(itemAt(lines, j), itemAt(lines, i));
    throw new Error(`${where}: no years above the column names`);
  }
  throw new Error(`${where}: no column header`);
}

export interface SummaryBlock {
  /** The block's heading as printed ("ALL OPERATING FUNDS - EXPENDITURE BUDGET"). */
  heading: string;
  /** Every column's label ("2025-26 ADOPTED"). */
  columns: string[];
  rows: Printed[];
  /** The unlabeled total row's figure in the column read. */
  total: Printed;
}

/**
 * One block of the Budget Summary: the first line matching `heading` (trimmed), its rows to the
 * unlabeled total row, figures from column `column` (0-based). Lines without figures (the block's
 * description) are passed over; a row that leaves a column blank is refused.
 */
export function readSummaryBlock(p: PageText, heading: RegExp, column: number): SummaryBlock {
  const where = `p${p.page}`;
  const lines = p.text.split("\n");
  const at = lines.findIndex((l) => heading.test(l.trim()));
  if (at < 0) throw new Error(`${where}: no Budget Summary block ${heading}`);
  const columns = headerAbove(lines, at, where);
  if (column < 0 || column >= columns.length) throw new Error(`${where}: no column ${column}`);
  const rows: Printed[] = [];
  for (const text of lines.slice(at + 1)) {
    if (text.trim() === "") continue;
    const { label, figures } = splitRow(text, columns.length);
    if (figures.length === 0) continue;
    if (figures.length !== columns.length) {
      if (figures.some((f) => f.endsWith(SHARE)))
        throw new Error(`${where}: the row "${collapse(text)}" leaves a column blank`);
      continue; // a line of the description ending in a number
    }
    const figure = itemAt(figures, column);
    const amount = dollars(figure, `${where} "${label}"`);
    if (label === "") {
      if (amount === null) throw new Error(`${where}: the total prints a dash`);
      return {
        heading: lines[at]?.trim() ?? "",
        columns,
        rows,
        total: { label, figure, amount, page: p.page },
      };
    }
    rows.push({ label, figure, amount, page: p.page });
  }
  throw new Error(`${where}: no total row after ${heading}`);
}

export interface DepartmentTable {
  /** Every column's label, from the first page (each page's header must agree). */
  columns: string[];
  /** The "Subtotal <department>" rows. */
  departments: Printed[];
  /** "Total Departmental Expenditures". */
  total: Printed;
}

const DEPARTMENT_HEADER = /DEPARTMENT AND ACTIVITY\s+ACTUAL\s+ADOPTED\s+AMENDED/;

/**
 * Expenditures by Department and Activity, read from its pages: each department's activity rows
 * add up to its "Subtotal" row within the book's rounding (half a dollar a figure), and the table
 * ends at "Total Departmental Expenditures".
 */
export function readDepartmentSubtotals(pages: PageText[], column: number): DepartmentTable {
  let columns: string[] | null = null;
  const departments: Printed[] = [];
  let activities: number[] = [];
  for (const p of pages) {
    const where = `p${p.page}`;
    const lines = p.text.split("\n");
    const at = lines.findIndex((l) => DEPARTMENT_HEADER.test(l));
    if (at < 0) throw new Error(`${where}: not a page of Expenditures by Department and Activity`);
    const here = headerAbove(lines, at, where);
    if (columns !== null && here.join("|") !== columns.join("|"))
      throw new Error(`${where}: column header "${here.join(", ")}" differs from the first page's`);
    columns = here;
    if (column < 0 || column >= columns.length) throw new Error(`${where}: no column ${column}`);
    for (const text of lines.slice(at + 1)) {
      if (text.trim() === "" || FOLIO.test(text.trim())) continue;
      const { label, figures } = splitRow(text, columns.length);
      if (figures.length === 0) continue; // a department's heading, or a wrapped label
      if (figures.length !== columns.length || label === "")
        throw new Error(`${where}: cannot read the row "${collapse(text)}"`);
      const figure = itemAt(figures, column);
      const amount = dollars(figure, `${where} "${label}"`);
      if (/^Total Departmental Expenditures$/.test(label)) {
        if (activities.length > 0) throw new Error(`${where}: activities after the last subtotal`);
        if (amount === null) throw new Error(`${where}: the total prints a dash`);
        return { columns, departments, total: { label, figure, amount, page: p.page } };
      }
      if (label.startsWith("Subtotal ")) {
        const sum = activities.reduce((a, b) => a + b, 0);
        const slack = (activities.length + 1) / 2;
        if (Math.abs(sum - (amount ?? 0)) > slack)
          throw new Error(`${where}: "${label}" prints ${figure}, its activities add up to ${sum}`);
        departments.push({ label, figure, amount, page: p.page });
        activities = [];
        continue;
      }
      activities.push(amount ?? 0);
    }
  }
  throw new Error("Total Departmental Expenditures not found");
}
