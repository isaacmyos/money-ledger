// Readers for the Iowa Legislative Services Agency's (LSA) appropriations tracking, as it prints it
// in two editions: Appendix B of the "Analysis of the Governor's Budget and Recommendations"
// (the Governor's recommendation, proposed) and the "Appropriations Tracking" volume of the
// end-of-session Fiscal Report (the enacted budget, adopted). Both are Excel sheets printed to
// PDF in the same layout:
//
// - a "Summary Data" page per fund type (General Fund, Other Funds, FTE Positions): one row per
//   appropriations subcommittee and a Grand Total, under a two-line column header (the column's
//   name over its fiscal year) and a row of column numbers "(1) (2) ...";
// - detail pages, headed by the subcommittee and the fund type, listing every appropriation by
//   department, with a "Total <department>" row closing each department's block and a
//   "Total <subcommittee>" row closing the subcommittee.
//
// Nothing here decides which column or which pages a figure comes from: the place file (./19.ts)
// does, and the readers check what they read against the page (the column's header, the
// headings, the totals).
import { figureValue } from "../lib/layout.ts";
import { itemAt } from "../../../shared/must.ts";

/** A printed figure: "72,915,646", "-1,126,000", "2,240.00", "0.95%", or a dash. */
const FIGURE = /^(-?\(?\d[\d,]*(\.\d+)?\)?%?|[-–—])$/;

const isFigure = (word: string) => FIGURE.test(word.replace(/\$/g, ""));

/** The label and the figures at the right end of a line ("$" signs standing apart are dropped). */
export function splitRow(line: string): { label: string; figures: string[] } {
  const words = line.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0) {
    const last = words.at(-1) ?? "";
    const bare = last.replace(/\$/g, "");
    if (bare === "") {
      words.pop();
      continue;
    }
    if (!isFigure(last)) break;
    figures.unshift(bare);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** A figure as a number; a dash is none (null). */
export function amountOf(figure: string): number | null {
  return figureValue(figure.replace(/\$/g, ""));
}

const nonEmpty = (text: string) => text.split("\n").filter((l) => l.trim() !== "");

/** The first two printed lines of a page: the table's heading and its fund type. */
export function headings(text: string): [string, string] {
  const [a, b] = nonEmpty(text).map((l) => l.trim());
  return [a ?? "", b ?? ""];
}

/** The page's printed folio: "LSA: Fiscal Analysis 48 November 2026", or a bare number. */
export function folio(text: string, page: number): string {
  const lines = nonEmpty(text).map((l) => l.trim());
  for (const line of [...lines].reverse().slice(0, 3)) {
    const m = /Fiscal Analysis\s+(\d+)\s/.exec(line) ?? /^(\d{1,3})$/.exec(line);
    if (m?.[1]) return `printed page ${m[1]}`;
  }
  return `PDF page ${page}`;
}

/**
 * The column headers of a tracking table: the two lines above the column numbers "(1) (2) ...",
 * the names over their fiscal years, joined ("Net Final Action" over "FY 2027" is
 * "Net Final Action FY 2027"). Throws unless both lines split into `columns` headers.
 */
export function columnHeaders(text: string, columns: number): string[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*\(1\)\s+\(2\)/.test(l));
  if (at < 0) throw new Error("no column numbers (1) (2) ... on the page");
  const above = lines.slice(0, at).filter((l) => l.trim() !== "");
  const names = (above.at(-2) ?? "").trim().split(/\s{2,}/);
  const years = (above.at(-1) ?? "").trim().split(/\s{2,}/);
  if (names.length !== columns || years.length !== columns)
    throw new Error(
      `column header splits into ${names.length} names and ${years.length} years, expected ${columns}`,
    );
  return names.map((n, i) => `${n} ${years[i] ?? ""}`.replace(/\s+/g, " ").trim());
}

/** The index of the column whose header is `wanted`; throws unless exactly one matches. */
export function columnIndex(text: string, columns: number, wanted: string): number {
  const headers = columnHeaders(text, columns);
  const found = headers.flatMap((h, i) => (h === wanted ? [i] : []));
  if (found.length !== 1)
    throw new Error(`column "${wanted}" found ${found.length} times in ${headers.join(" | ")}`);
  return itemAt(found, 0);
}

export interface SummaryRow {
  label: string;
  figures: string[];
}

/**
 * The rows of a Summary Data page: one per subcommittee, then the Grand Total (last). Checks the
 * page's headings ("Summary Data" over the fund type).
 */
export function readSummary(text: string, fund: string, columns: number): SummaryRow[] {
  const [a, b] = headings(text);
  if (a !== "Summary Data" || b !== fund)
    throw new Error(`not a "Summary Data / ${fund}" page: "${a} / ${b}"`);
  const lines = text.split("\n");
  const at = lines.findIndex((l) => /^\s*\(1\)\s+\(2\)/.test(l));
  const rows: SummaryRow[] = [];
  for (const line of lines.slice(at + 1)) {
    if (line.trim() === "") continue;
    const { label, figures } = splitRow(line);
    if (figures.length === 0) continue;
    if (figures.length !== columns)
      throw new Error(`summary row "${line.trim()}" has ${figures.length} figures, not ${columns}`);
    rows.push({ label, figures });
    if (label === "Grand Total") return rows;
  }
  throw new Error(`no Grand Total row on the "Summary Data / ${fund}" page`);
}

export interface DepartmentRow {
  /** The row's label as printed: "Total Regents, Board of". */
  label: string;
  /** The department, without "Total ". */
  department: string;
  /** The subcommittee whose pages print the row. */
  subcommittee: string;
  figures: string[];
  page: number;
}

/**
 * The department totals of a fund type's detail pages: every "Total <department>" row, with the
 * subcommittee heading its page. Each subcommittee's own "Total <subcommittee>" row is returned
 * apart, and the departments of each subcommittee must add up to it in every column (else this
 * throws), so no department is missed or read twice.
 */
export function readDepartments(
  pages: { page: number; text: string }[],
  fund: string,
  columns: number,
  precision: number,
): { departments: DepartmentRow[]; subcommittees: Map<string, string[]> } {
  const departments: DepartmentRow[] = [];
  const subcommittees = new Map<string, string[]>();
  for (const { page, text } of pages) {
    const [subcommittee, fundType] = headings(text);
    if (fundType !== fund)
      throw new Error(`page ${page} is headed "${subcommittee} / ${fundType}", not ${fund}`);
    for (const line of text.split("\n")) {
      if (!/^\s{0,12}Total\s+\S/.test(line)) continue;
      const { label, figures } = splitRow(line);
      if (figures.length !== columns)
        throw new Error(
          `page ${page}: "${line.trim()}" has ${figures.length} figures, expected ${columns}`,
        );
      const department = label.replace(/^Total\s+/, "");
      if (department === subcommittee) {
        if (subcommittees.has(subcommittee))
          throw new Error(`page ${page}: a second total for ${subcommittee}`);
        subcommittees.set(subcommittee, figures);
      } else departments.push({ label, department, subcommittee, figures, page });
    }
  }
  const slack = (n: number) => (precision * (n + 1)) / 2 + 1e-9;
  for (const [subcommittee, totals] of subcommittees) {
    const rows = departments.filter((d) => d.subcommittee === subcommittee);
    for (let i = 0; i < columns; i++) {
      // Percent-change columns do not add up.
      if ((totals[i] ?? "").endsWith("%")) continue;
      const sum = rows.reduce((acc, r) => acc + (amountOf(r.figures[i] ?? "-") ?? 0), 0);
      const total = amountOf(totals[i] ?? "-") ?? 0;
      if (Math.abs(sum - total) > slack(rows.length))
        throw new Error(
          `${fund}, ${subcommittee}, column ${i + 1}: departments add up to ${sum}, the subcommittee total is ${total}`,
        );
    }
  }
  const orphans = departments.filter((d) => !subcommittees.has(d.subcommittee));
  if (orphans.length > 0)
    throw new Error(
      `no subcommittee total for ${orphans[0]?.subcommittee} (page ${orphans[0]?.page})`,
    );
  return { departments, subcommittees };
}

/**
 * One row of a "Projected Condition of the General Fund" figure: the figure in column `index`
 * (0-based) of the line whose label matches `row`, which must print `count` figures. Amounts are
 * in millions with one decimal; the result is whole dollars.
 */
export function conditionFigure(
  text: string,
  row: RegExp,
  count: number,
  index: number,
): { label: string; amount: number } {
  const lines = text.split("\n").filter((l) => row.test(l.trim()));
  if (lines.length !== 1) throw new Error(`${lines.length} lines match ${row}, expected 1`);
  // "- 46.4" prints a negative figure with a space after the sign.
  const { label, figures } = splitRow((lines[0] ?? "").replace(/-\s+(?=\d)/g, "-"));
  if (figures.length !== count)
    throw new Error(`"${label}" prints ${figures.length} figures, expected ${count}`);
  const value = amountOf(figures[index] ?? "-");
  if (value === null) throw new Error(`"${label}" prints a dash in column ${index + 1}`);
  return { label, amount: Math.round(value * 1_000_000) };
}

/** The headers of a condition figure's columns: the names line over the fiscal years line. */
export function conditionHeaders(text: string, yearsLine: RegExp, columns: number): string[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => yearsLine.test(l));
  if (at < 1) throw new Error(`no fiscal-year header line ${yearsLine}`);
  const above = lines.slice(0, at).filter((l) => l.trim() !== "");
  const names = (above.at(-1) ?? "").trim().split(/\s{2,}/);
  const years = (lines[at] ?? "").trim().split(/\s{2,}/);
  if (names.length !== columns || years.length !== columns)
    throw new Error(
      `condition header splits into ${names.length} names and ${years.length} years, expected ${columns}`,
    );
  // The layout prints some words letter-spaced ("Estim ated"); headers are compared as printed.
  return names.map((n, i) => `${n} ${years[i] ?? ""}`.replace(/\s+/g, " ").trim());
}

export interface RecTable {
  /** The table's title as printed. */
  title: string;
  /** The budget year's column header, as the place file records it (without the document). */
  header: string;
  /** Each source of receipts (subtotal rows left out), in whole dollars. */
  rows: { label: string; amount: number }[];
  /** "Net Receipts Plus Transfers", in whole dollars. */
  total: { label: string; amount: number };
}

const DATE = /^\d{1,2}-[A-Z][a-z]{2}-\d{2}$/;

/**
 * The rows of a Revenue Estimating Conference table from the line after `startAt` down to "Net
 * Receipts Plus Transfers". Subtotals ("Total ...", "Gross ...") are left out, so the rows add up
 * to the total. A row prints `full` figures, or `short` ones where it leaves out the percent
 * columns; `pick` maps a row's figure count to the index read. Amounts are millions with one
 * decimal.
 */
function recRows(
  lines: string[],
  startAt: number,
  pick: Record<number, number>,
): Pick<RecTable, "rows" | "total"> {
  const rows: RecTable["rows"] = [];
  for (const line of lines.slice(startAt + 1)) {
    if (line.trim() === "") continue;
    const { label, figures } = splitRow(line.replace(/-\$/g, "$-"));
    if (figures.length === 0) continue;
    const index = pick[figures.length];
    if (index === undefined)
      throw new Error(`REC row "${line.trim()}" prints ${figures.length} figures`);
    const value = amountOf(figures[index] ?? "-");
    if (value === null) throw new Error(`REC row "${label}" prints a dash`);
    const amount = Math.round(value * 1_000_000);
    if (label === "Net Receipts Plus Transfers") return { rows, total: { label, amount } };
    if (/^(Total|Gross)\b/.test(label)) continue;
    rows.push({ label, amount });
  }
  throw new Error("no Net Receipts Plus Transfers row in the REC table");
}

/**
 * The Revenue Estimating Conference projection in LSA's analysis of the Governor's budget: five
 * columns (three actual years, then the current and the budget year "Estimated"), read in the
 * budget year's column, which must be headed "Estimated FY <year>".
 */
export function readRecProjection(text: string, year: number): RecTable {
  const lines = text.split("\n");
  const title = lines
    .map((l) => l.trim())
    .find((l) => /Revenue Estimating Conference Projections?$/.test(l));
  if (!title) throw new Error("no Revenue Estimating Conference Projection title on the page");
  const at = lines.findIndex((l) => /^\s*FY 20\d\d\s+FY 20\d\d/.test(l));
  const headers = conditionHeaders(text, /^\s*FY 20\d\d\s+FY 20\d\d/, 5);
  const header = `Estimated FY ${year}`;
  const index = headers.indexOf(header);
  if (index !== 4)
    throw new Error(`REC projection: "${header}" is not the last column (${headers.join(" | ")})`);
  return { title, header, ...recRows(lines, at, { 5: index }) };
}

/**
 * The Revenue Estimating Conference table in the end-of-session Fiscal Report: two actual years,
 * the December estimates and the March estimates of the current and the budget year, each with a
 * percent change (eleven figures; rows without percents print six). Reads the budget year's March
 * estimate, the last column, whose header the page prints as "REC" / "FY <yy>" / "Estimate" /
 * "<date>"; the date must be the March meeting's.
 */
export function readRecConference(text: string, year: number): RecTable {
  const lines = text.split("\n");
  const title = lines.map((l) => l.trim()).find((l) => l === "REVENUE ESTIMATING CONFERENCE");
  if (!title) throw new Error("no REVENUE ESTIMATING CONFERENCE title on the page");
  const at = lines.findIndex((l) => /^\s*Tax Receipts\s+Actual\b/.test(l));
  if (at < 0) throw new Error("no Tax Receipts header line");
  const words = (lines[at] ?? "").trim().split(/\s+/);
  const dates = words.filter((w) => DATE.test(w));
  const march = dates.at(-1) ?? "";
  if (
    dates.length !== 4 ||
    !march.includes("-Mar-") ||
    words.at(-1) !== "Estimate" ||
    words.at(-3) !== "Actual"
  )
    throw new Error(`REC header line "${lines[at]?.trim()}" is not the expected layout`);
  const yy = String(year % 100).padStart(2, "0");
  // The line naming the estimates' years ends with the budget year's March column:
  // "... FY 26 FY 26 Est. FY 27 FY 27 Est.", the budget year printed twice (December, March).
  const yearsLine = lines
    .slice(Math.max(0, at - 4), at)
    .map((l) => l.trim().replace(/\s+/g, " "))
    .find((l) => l.endsWith("Est."));
  const budgetYear = `FY ${yy} FY ${yy} Est.`;
  if (!yearsLine?.endsWith(budgetYear) || yearsLine.split(budgetYear).length !== 3)
    throw new Error(`REC header does not end with the FY ${yy} estimate columns`);
  return {
    title,
    header: `REC FY ${yy} Estimate ${march}`,
    ...recRows(lines, at, { 11: 9, 6: 5 }),
  };
}
