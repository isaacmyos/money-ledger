// Readers for Salt Lake City's budget books (pdftotext -layout text, one page at a time). Three
// tables are read from each book, all printed in whole dollars or FTE:
//
// - "Capital and Operating Budget, Annual Fiscal Period <yyyy-yy>" ("Mayor's Recommended Budget,
//   Annual Fiscal Period ..." in the FY 2022 to 2025 proposals): every fund's revenue and other
//   sources, then every department's expenses and other uses by fund, three columns (actuals, the
//   current year's adopted budget, and the budget year). `readCapitalOperating`.
// - The Budget-in-Brief's "General Fund Expenditures" by department. `readBriefTable`.
// - The Staffing Document Summary, positions (FTE) by department. `readStaffingSummary`.
//
// Each reader returns the figures with the page and the label as printed, and throws when a row
// does not have the figures expected, when a printed subtotal does not equal its rows, or when a
// label does not read as expected: anything unexpected stops the place.
import { figureValue } from "../lib/layout.ts";
import { collapse } from "../lib/normalize.ts";
import { firstOf } from "../../../shared/must.ts";

export interface PageText {
  page: number;
  text: string;
}

/** A printed figure: "1,234", "(1,234)", "1,234.56", "(.30)", "6.00", a dash, or a percentage. */
const NUM = String.raw`(?:\d[\d,]*(?:\.\d+)?|\.\d+)`;
const FIGURE = new RegExp(String.raw`^(?:\(${NUM}\)%?|-?${NUM}%?|[-–—]%?)$`);

export interface Row {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  figures: string[];
  page: number;
}

/** Split a line into its label and the figures printed at its right end. */
function splitLine(text: string): { label: string; figures: string[] } {
  const words = collapse(text.replace(/\s+%/g, "%").replace(/\$\s*/g, "")).split(" ");
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(words.at(-1) as string))
    figures.unshift(words.pop() as string);
  return { label: words.join(" "), figures };
}

/**
 * A line of a table whose columns are right-aligned under headers ending at `edges` (the character
 * column where each header ends): each figure goes to the column whose edge is nearest its last
 * character. A column the line leaves blank is null (the book prints nothing there).
 */
function splitAligned(
  text: string,
  edges: number[],
  where: string,
): { label: string; figures: (string | null)[] } {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ word: m[0], end: m.index + m[0].length }));
  const placed: (string | null)[] = edges.map(() => null);
  let count = 0;
  const trailing: { word: string; end: number }[] = [];
  while (words.length > 0 && FIGURE.test((words.at(-1) as { word: string }).word))
    trailing.unshift(words.pop() as { word: string; end: number });
  // A line that prints every column needs no positions (a few lines are set off their columns).
  if (trailing.length === edges.length)
    return { label: words.map((w) => w.word).join(" "), figures: trailing.map((t) => t.word) };
  while (trailing.length > 0) {
    const { word, end } = trailing.pop() as { word: string; end: number };
    const distances = edges.map((e) => Math.abs(e - end));
    const nearest = distances.indexOf(Math.min(...distances));
    if ((distances[nearest] as number) > 8 || placed[nearest] !== null)
      throw new Error(`${where}: cannot place "${word}" in a column of "${collapse(text)}"`);
    placed[nearest] = word;
    count++;
  }
  return { label: words.map((w) => w.word).join(" "), figures: count === 0 ? [] : placed };
}

/** The value of a figure; null for a dash. Figures with cents are refused: the books print dollars. */
export function dollars(figure: string, where: string): number | null {
  const value = figureValue(figure);
  if (value !== null && !Number.isInteger(value))
    throw new Error(`${where}: "${figure}" is not whole dollars`);
  return value;
}

export function fte(figure: string): number | null {
  return figureValue(figure);
}

// ------------------------------------------------------------------------------------------------
// Capital and Operating Budget
// ------------------------------------------------------------------------------------------------

export interface FundRevenue extends Printed {
  /** The fund, from the total row's label ("AIRPORT FUND" from "TOTAL AIRPORT FUND REVENUES"). */
  fund: string;
}

export interface DepartmentFund {
  /** The department's heading as printed ("DEPARTMENT OF AIRPORTS"). */
  department: string;
  /** The fund row as printed ("Airport Fund"). */
  fund: string;
  amount: number;
  page: number;
}

export interface Printed {
  label: string;
  /** The budget year's figure as printed. */
  figure: string;
  /** Its value: dollars, or dollars and cents where the book prints cents (refused by the place file). */
  amount: number;
  page: number;
}

export interface CapitalOperating {
  /** The budget year's column header as printed, its lines joined ("ADOPTED BUDGET FY 2026-27"). */
  column: string;
  /** The General Fund's revenue rows (subtotals left out), as printed. */
  generalRevenue: Printed[];
  /** "SUBTOTAL GENERAL FUND REVENUES". */
  generalRevenueTotal: Printed;
  /** Each fund's revenue total, the row before its "Fund Balance/Cash Reserves Used". */
  fundRevenues: FundRevenue[];
  /** "TOTAL REVENUE BUDGET". */
  revenueTotal: Printed;
  /** Each department's spending by fund, increases to fund balance left out. */
  expenses: DepartmentFund[];
  /** "TOTAL EXPENSE BUDGET" (the first one: the table prints it again under the totals by fund type). */
  expenseTotal: Printed;
  /** "TOTAL INC TO FUND BALANCE". */
  increaseTotal: Printed;
  /** The totals by fund type: "TOTAL GENERAL FUND:" and the departments listed under it. */
  generalByFundType: { rows: Printed[]; total: Printed } | null;
}

interface Token {
  kind: "row" | "text";
  label: string;
  /** The three columns' figures; null where the book prints nothing. */
  figures: (string | null)[];
  page: number;
}

/** The budget year's column header: the third column's words on the header lines. */
function headerColumn(lines: string[], at: number): string {
  // The header's last line holds the years ("FY 2024-25   FY 2025-26   FY 2026-27"); the lines
  // above it hold the words over each year. The budget year is the rightmost column.
  const years = lines[at] as string;
  const yearMatches = [...years.matchAll(/FY ?20\d\d-\d\d/g)];
  const last = yearMatches.at(-1);
  if (yearMatches.length !== 3 || last?.index === undefined)
    throw new Error(`the column header "${collapse(years)}" does not print three fiscal years`);
  const left = (yearMatches[1]?.index ?? 0) + (yearMatches[1]?.[0].length ?? 0);
  const words: string[] = [];
  for (let i = at - 1; i >= 0 && at - i <= 3; i--) {
    const line = lines[i] as string;
    if (line.trim() === "" || line.includes("ANNUAL FISCAL PERIOD")) break;
    const part = line.slice(left).trim();
    if (part) words.unshift(part);
  }
  return collapse([...words, last[0]].join(" "));
}

/**
 * The Capital and Operating Budget table, read from `pages` (its first to its last page). Each page
 * repeats the title and column header; rows start below the header line with the three years.
 */
export function readCapitalOperating(
  pages: PageText[],
  /**
   * Department totals the book misprints: the printed total less the sum of its rows (funds, with
   * or without the increases to fund balance), each checked exactly.
   */
  totalErrata: readonly { department: string; difference: number }[] = [],
): CapitalOperating {
  const tokens: Token[] = [];
  let column: string | null = null;
  for (const { page, text } of pages) {
    const lines = text.split("\n");
    const header = lines.findIndex((l) =>
      /FY ?20\d\d-\d\d.*FY ?20\d\d-\d\d.*FY ?20\d\d-\d\d/.test(l),
    );
    if (header < 0) throw new Error(`p${page}: no column header with three fiscal years`);
    if (!lines.slice(0, header).some((l) => l.includes("ANNUAL FISCAL PERIOD")))
      throw new Error(`p${page}: not a page of the Capital and Operating Budget table`);
    const here = headerColumn(lines, header);
    if (column !== null && here !== column)
      throw new Error(`p${page}: column header "${here}", the first page's is "${column}"`);
    column = here;
    const edges = [...(lines[header] as string).matchAll(/FY ?20\d\d-\d\d/g)].map(
      (m) => m.index + m[0].length,
    );
    for (const line of lines.slice(header + 1)) {
      if (line.trim() === "" || /^\s*\.\s*$/.test(line)) continue;
      // Page footers: "48   Capital and Operating Budget   FISCAL YEAR 2026-27", "B-12".
      if (/FISCAL YEAR 20\d\d/.test(line) || /^\s*[A-Z]-\d+\s*$/.test(line)) continue;
      const { label, figures } = splitAligned(line, edges, `p${page}`);
      tokens.push({ kind: figures.length === 0 ? "text" : "row", label, figures, page });
    }
  }
  if (column === null) throw new Error("no pages");

  // Wrapped labels: "TOTAL STORM WATER UTILITY FUND <figures>" + "REVENUES"; "DEPT OF COMMUNITY AND
  // <figures>" + "NEIGHBORHOODS TOTAL EXPENDITURES"; "TOTAL GOVERNMENTAL IMMUNITY FUND" + "SOURCES
  // <figures>".
  const joined: Token[] = [];
  for (const t of tokens) {
    const prev = joined.at(-1);
    if (
      t.kind === "text" &&
      prev?.kind === "row" &&
      (/^(REVENUES|SOURCES|.*\bEXPENDITURES)$/.test(t.label) ||
        // "CRA Related Property Tax (See Pass-Through fund <figures>" + "below)"
        (/^[a-z]/.test(t.label) && /\([^)]*$/.test(prev.label)))
    ) {
      prev.label = `${prev.label} ${t.label}`;
      continue;
    }
    if (t.kind === "row" && /^(REVENUES|SOURCES)$/.test(t.label) && prev?.kind === "text") {
      joined.pop();
      joined.push({ ...t, label: `${prev.label} ${t.label}` });
      continue;
    }
    joined.push({ ...t });
  }

  const value = (t: Token) => {
    const figure = t.figures[2];
    return figure === null || figure === undefined ? 0 : (figureValue(figure) ?? 0);
  };
  const printed = (t: Token): Printed => ({
    label: t.label,
    figure: t.figures[2] ?? "",
    amount: value(t),
    page: t.page,
  });
  const split = joined.findIndex(
    (t) => t.kind === "text" && /^Expenses and Other Uses$/.test(t.label),
  );
  if (split < 0) throw new Error("no Expenses and Other Uses section");
  // Each page repeats its section's heading below the column header.
  const heading = (t: Token) =>
    t.kind === "text" &&
    /^(Revenue and Other Sources|Expenses and Other Uses)( \(Continued\))?$/.test(t.label);
  const sources = joined.slice(0, split).filter((t) => !heading(t));
  const uses = joined.slice(split + 1).filter((t) => !heading(t));

  // Revenue and other sources.
  const gfEnd = sources.findIndex(
    (t) => t.kind === "row" && t.label === "SUBTOTAL GENERAL FUND REVENUES",
  );
  if (gfEnd < 0) throw new Error("no SUBTOTAL GENERAL FUND REVENUES row");
  const gfStart = sources.findIndex((t) => t.kind === "row");
  const generalRevenue: Printed[] = [];
  let subtotalsOk = true;
  let running = 0;
  for (const t of sources.slice(gfStart, gfEnd)) {
    if (t.kind !== "row")
      throw new Error(`text "${t.label}" inside the General Fund's revenue rows`);
    if (t.label.startsWith("TOTAL ")) {
      // TOTAL TAXES, TOTAL OTHER REVENUES: subtotals of the rows above them.
      if (value(t) !== running) subtotalsOk = false;
      running = 0;
      continue;
    }
    running += value(t);
    generalRevenue.push(printed(t));
  }
  if (!subtotalsOk) throw new Error("a General Fund revenue subtotal does not equal its rows");
  const generalRevenueTotal = printed(sources[gfEnd] as Token);

  const fundRevenues: FundRevenue[] = [];
  let revenueTotal: Printed | null = null;
  for (const [i, t] of sources.entries()) {
    if (t.kind === "row" && t.label === "TOTAL REVENUE BUDGET") revenueTotal = printed(t);
    if (t.kind !== "row" || !/^Fund Balance\/Cash Reserves Used$/.test(t.label)) continue;
    const before = sources[i - 1];
    if (before?.kind !== "row")
      throw new Error(`p${t.page}: a fund balance row follows no revenue total`);
    const m = /^(?:SUB)?TOTAL (.+?) REVENUES$/.exec(before.label);
    if (!m) throw new Error(`p${before.page}: "${before.label}" is not a fund's revenue total`);
    fundRevenues.push({ ...printed(before), fund: m[1] as string });
  }
  if (!revenueTotal) throw new Error("no TOTAL REVENUE BUDGET row");

  // Expenses and other uses, to the first TOTAL EXPENSE BUDGET.
  const expenses: DepartmentFund[] = [];
  let department: string | null = null;
  let block: number[] = [];
  let increases: number[] = [];
  const errataSeen: string[] = [];
  let expenseTotal: Printed | null = null;
  let increaseTotal: Printed | null = null;
  for (const t of uses) {
    if (t.kind === "text") {
      if (block.length + increases.length > 0)
        throw new Error(`p${t.page}: "${department}" has no total row`);
      department = t.label;
      continue;
    }
    if (t.label === "TOTAL EXPENSE BUDGET") {
      if (block.length > 0) throw new Error(`p${t.page}: "${department}" has no total row`);
      expenseTotal = printed(t);
      continue;
    }
    if (expenseTotal) {
      if (t.label === "TOTAL INC TO FUND BALANCE") increaseTotal = printed(t);
      if (increaseTotal) break;
      continue;
    }
    if (department === null) throw new Error(`p${t.page}: "${t.label}" under no department`);
    if (/\bTOTAL\b/.test(t.label)) {
      // The department total adds its funds, in most books with the increases to their fund
      // balances (some departments' totals leave the increases out); the books print each figure
      // rounded, so a total may differ from its rows by a dollar a row.
      const funds = block.reduce((a, b) => a + b, 0);
      const withIncreases = funds + increases.reduce((a, b) => a + b, 0);
      const total = value(t);
      const slack = block.length + increases.length;
      const erratum = totalErrata.find((e) => e.department === department);
      if (erratum) {
        if (total - withIncreases !== erratum.difference && total - funds !== erratum.difference)
          throw new Error(`p${t.page}: "${t.label}" is not misprinted by ${erratum.difference}`);
        errataSeen.push(erratum.department);
      } else if (Math.abs(funds - total) > slack && Math.abs(withIncreases - total) > slack)
        throw new Error(
          `p${t.page}: "${t.label}" is ${total}; its funds add up to ${funds}, with the increases to fund balance ${withIncreases}`,
        );
      block = [];
      increases = [];
      continue;
    }
    const amount = value(t);
    if (/^Increase Fund Balance/i.test(t.label)) {
      increases.push(amount);
      continue;
    }
    block.push(amount);
    expenses.push({ department, fund: t.label, amount, page: t.page });
  }
  for (const e of totalErrata)
    if (!errataSeen.includes(e.department)) throw new Error(`no department "${e.department}"`);
  if (!expenseTotal) throw new Error("no TOTAL EXPENSE BUDGET row");
  if (!increaseTotal) throw new Error("no TOTAL INC TO FUND BALANCE row");
  // Totals by fund type (after the first TOTAL EXPENSE BUDGET): "TOTAL GENERAL FUND:" and the
  // General Fund's departments under it, to the next total.
  let generalByFundType: CapitalOperating["generalByFundType"] = null;
  const gfType = uses.findIndex((t) => t.kind === "row" && t.label === "TOTAL GENERAL FUND:");
  if (gfType >= 0) {
    const rows: Printed[] = [];
    for (const t of uses.slice(gfType + 1)) {
      if (t.kind !== "row" || t.label.startsWith("TOTAL ")) break;
      rows.push(printed(t));
    }
    generalByFundType = { rows, total: printed(uses[gfType] as Token) };
  }
  return {
    generalByFundType,
    column,
    generalRevenue,
    generalRevenueTotal,
    fundRevenues,
    revenueTotal,
    expenses,
    expenseTotal,
    increaseTotal,
  };
}

// ------------------------------------------------------------------------------------------------
// Budget-in-Brief: General Fund Expenditures
// ------------------------------------------------------------------------------------------------

export interface BriefTable {
  rows: Row[];
  total: Row;
  /** The header's lines over the chosen column, joined. */
  column: string;
}

/**
 * A Budget-in-Brief table on one page: rows below the header line that matches `start`, to the row
 * whose label matches `end`. Rows are separated by blank lines where labels wrap (each group of
 * lines holds one line of figures and the label's other lines above or below it); where rows do
 * not wrap, each line of figures is a row. Every row has `columns` figures.
 */
export function readBriefTable(
  page: PageText,
  spec: { title: RegExp; start: RegExp; end: RegExp; columns: number },
): Omit<BriefTable, "column"> {
  const lines = page.text.split("\n");
  const title = lines.findIndex((l) => spec.title.test(l));
  if (title < 0) throw new Error(`p${page.page}: no title ${spec.title}`);
  const start = lines.findIndex((l, i) => i > title && spec.start.test(l));
  if (start < 0) throw new Error(`p${page.page}: no header ${spec.start}`);
  const groups: string[][] = [];
  let group: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() === "") {
      if (group.length) groups.push(group);
      group = [];
      continue;
    }
    group.push(line);
  }
  if (group.length) groups.push(group);
  const rows: Row[] = [];
  for (const g of groups) {
    // A line of figures prints at least two; a lone number is part of a label ("911").
    const parts = g
      .map(splitLine)
      .map((p) =>
        p.figures.length >= 2
          ? p
          : { label: [p.label, ...p.figures].filter(Boolean).join(" "), figures: [] },
      );
    const withFigures = parts.filter((p) => p.figures.length > 0);
    if (withFigures.length === 0) {
      if (rows.length === 0) continue; // header lines below the matched one
      throw new Error(`p${page.page}: "${collapse(g.join(" "))}" has no figures`);
    }
    const each =
      withFigures.length === 1
        ? [
            {
              label: parts
                .map((p) => p.label)
                .filter(Boolean)
                .join(" "),
              figures: firstOf(withFigures).figures,
            },
          ]
        : parts.every((p) => p.figures.length > 0)
          ? parts
          : null;
    if (!each)
      throw new Error(`p${page.page}: cannot tell the rows of "${collapse(g.join(" | "))}"`);
    for (const r of each) {
      if (r.figures.length !== spec.columns)
        throw new Error(
          `p${page.page}: "${r.label}" has ${r.figures.length} figures, expected ${spec.columns}`,
        );
      rows.push({ label: r.label, figures: r.figures, page: page.page });
      if (spec.end.test(r.label)) return { rows: rows.slice(0, -1), total: rows.at(-1) as Row };
    }
  }
  throw new Error(`p${page.page}: no total row ${spec.end}`);
}

// ------------------------------------------------------------------------------------------------
// Staffing Document Summary
// ------------------------------------------------------------------------------------------------

export interface StaffingSummary {
  /** General Fund departments, as printed. */
  general: Row[];
  generalTotal: Row;
  total: Row;
}

/** The Staffing Document Summary: GENERAL FUND rows to GENERAL FUND TOTAL, and TOTAL POSITIONS. */
export function readStaffingSummary(page: PageText): StaffingSummary {
  const lines = page.text.split("\n").filter((l) => l.trim() !== "");
  const at = lines.findIndex((l) => /^\s*GENERAL FUND\s*$/.test(l));
  if (at < 0) throw new Error(`p${page.page}: no GENERAL FUND heading`);
  const general: Row[] = [];
  let generalTotal: Row | null = null;
  let total: Row | null = null;
  for (const line of lines.slice(at + 1)) {
    const { label, figures } = splitLine(line);
    // A footnote marker on a line of its own (FY 2025 adopted prints a "1" under Police).
    if (label === "" && figures.length === 1 && /^\d$/.test(figures[0] as string)) continue;
    // Below the General Fund only TOTAL POSITIONS is read (other lines may print fewer columns).
    if (generalTotal && label !== "TOTAL POSITIONS") continue;
    if (figures.length === 0)
      throw new Error(`p${page.page}: "${label}" among the General Fund rows`);
    if (figures.length !== 4)
      throw new Error(
        `p${page.page}: "${collapse(line)}" has ${figures.length} figures, expected 4`,
      );
    const row = { label, figures, page: page.page };
    if (!generalTotal) {
      if (label === "GENERAL FUND TOTAL") generalTotal = row;
      else general.push(row);
      continue;
    }
    if (label === "TOTAL POSITIONS") {
      total = row;
      break;
    }
  }
  if (!generalTotal) throw new Error(`p${page.page}: no GENERAL FUND TOTAL row`);
  if (!total) throw new Error(`p${page.page}: no TOTAL POSITIONS row`);
  return { general, generalTotal, total };
}
