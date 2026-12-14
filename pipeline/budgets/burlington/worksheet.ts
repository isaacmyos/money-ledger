// Reader for the City of Burlington's General Fund "Budget Worksheet Report": the Munis report
// the Clerk/Treasurer's Office posts as "Total General Fund Budget" with each year's budget. It
// lists every General Fund account by department, revenue first, then expense, and prints a total
// row for each department and for each section. No summary table is printed, so the department
// tables are the department total rows, each cited on the page it is printed on, and the table's
// total is the section's printed total (the sum check confirms that every department was read).
//
// Two layouts:
// - "munis" (fiscal years 2024 to 2027): sections headed "REVENUE" and "EXPENSE"; rows
//   "Department 15 - Fire Totals"; section totals "REVENUE TOTALS" and "EXPENSE TOTALS"; the budget
//   year is the first figure on a row.
// - "excel" (fiscal years 2021 to 2023, the report exported to a spreadsheet and printed with its
//   row numbers): sections "REVENUES" and "EXPENSES"; rows "Department Total: 15 - Fire"; section
//   totals "REVENUES Total" and "EXPENSES Total"; the budget year is the `column`-th figure.
//
// Every figure must be whole dollars as printed (".00" or ".0000"); a figure with cents stops the
// reader, because the shared checks take whole dollars only.
import type { BudgetLine, BudgetTable } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";
import { tidyName } from "../lib/normalize.ts";
import type { PlaceContext } from "../lib/place.ts";

export type WorksheetLayout = "munis" | "excel";

export interface WorksheetSpec {
  doc: string;
  layout: WorksheetLayout;
  /** 0-based index of the budget-year column among the figures a total row prints. */
  column: number;
  /** The column header as printed (two header lines joined). */
  columnLabel: string;
  /** The budget-year column's header, which must be on page 1 (lines joined by "\n"). */
  header: RegExp;
  /** A mark of the edition that every page read must carry (the footer), where the report prints one. */
  editionMark?: RegExp;
  /** A basis key shared by the spending and revenue tables' snapshot totals. */
  basisKey: string;
  /** Title prefix for the tables ("<report title>: ..."). */
  report: string;
}

/**
 * Department names that need judgment (abbreviations and the report's misspellings), keyed by the
 * department as printed after its number.
 */
export const DEPARTMENT_NAMES: Readonly<Record<string, string>> = {
  "Dept of Finance & Adminstration": "Department of Finance and Administration",
  "Dpt. of Business & Workforce Dev": "Department of Business and Workforce Development",
  REIB: "Racial Equity, Inclusion and Belonging",
  "CEDO General Fund": "Community and Economic Development Office (General Fund)",
};

const FIGURE = /\(?-?\$[\d,]+\.\d{2,4}\)?/g;

/** A printed figure in whole dollars; cents stop the reader. */
export function wholeDollars(token: string, where: string): number {
  const negative = token.startsWith("(") || token.includes("-");
  const m = /\$([\d,]+)\.(\d{2,4})/.exec(token);
  if (!m) throw new Error(`${where}: "${token}" is not a figure`);
  const [, whole, fraction] = m;
  if (!/^0+$/.test(fraction ?? ""))
    throw new Error(`${where}: "${token}" prints cents; the checks take whole dollars only`);
  const value = Number((whole ?? "").replace(/,/g, ""));
  return negative ? -value : value;
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

interface Row {
  page: number;
  /** The row label as printed, spacing collapsed. */
  label: string;
  /** The department as printed ("15 - Fire"), for its name. */
  department: string | null;
  figures: string[];
}

interface Section {
  departments: Row[];
  total: Row;
}

const PATTERNS = {
  munis: {
    revenue: /^\s*REVENUE\s*$/,
    expense: /^\s*EXPENSE\s*$/,
    department: /^\s*(Department\s+(\d+ - .+?)\s+Totals)\s+\(?-?\$/,
    departmentWord: /^\s*Department\s+\d+ - .*Totals/,
    revenueTotal: /^\s*(REVENUE TOTALS)\s+\(?-?\$/,
    expenseTotal: /^\s*(EXPENSE TOTALS)\s+\(?-?\$/,
  },
  excel: {
    revenue: /^\s*\d+\s+REVENUES\s*$/,
    expense: /^\s*\d+\s+EXPENSES\s*$/,
    department: /^\s*\d+\s+(Department Total:\s+(\d+ - .+?))\s+\(?-?\$/,
    departmentWord: /Department Total:/,
    revenueTotal: /^\s*\d+\s+(REVENUES Total)\s+\(?-?\$/,
    expenseTotal: /^\s*\d+\s+(EXPENSES Total)\s+\(?-?\$/,
  },
} as const;

/** Read the revenue and expense sections' department totals and section totals. */
export function readWorksheet(
  pageCount: number,
  pageText: (page: number) => string,
  spec: Pick<WorksheetSpec, "layout" | "header" | "editionMark" | "doc">,
): { revenue: Section; expense: Section } {
  const p = PATTERNS[spec.layout];
  if (!spec.header.test(pageText(1)))
    throw new Error(`${spec.doc}: the budget-year column header ${spec.header} is not on page 1`);
  let section: "revenue" | "expense" | null = null;
  const found: Partial<Record<"revenue" | "expense", Section>> = {};
  let departments: Row[] = [];
  for (let page = 1; page <= pageCount && !found.expense; page++) {
    const text = pageText(page);
    if (spec.editionMark && !spec.editionMark.test(text))
      throw new Error(`${spec.doc} p${page}: the edition mark ${spec.editionMark} is missing`);
    for (const line of text.split("\n")) {
      if (p.revenue.test(line)) {
        if (section !== null) throw new Error(`${spec.doc} p${page}: a second REVENUE heading`);
        section = "revenue";
        continue;
      }
      if (p.expense.test(line)) {
        if (section !== "revenue" || !found.revenue)
          throw new Error(`${spec.doc} p${page}: EXPENSE heading before the revenue total`);
        section = "expense";
        departments = [];
        continue;
      }
      if (section === null) continue;
      const figures = line.match(FIGURE) ?? [];
      const dept = p.department.exec(line);
      if (dept) {
        departments.push({
          page,
          label: collapse(dept[1] ?? ""),
          department: collapse(dept[2] ?? ""),
          figures,
        });
        continue;
      }
      if (p.departmentWord.test(line))
        throw new Error(`${spec.doc} p${page}: a department total row without figures: ${line}`);
      const totalPattern = section === "revenue" ? p.revenueTotal : p.expenseTotal;
      const total = totalPattern.exec(line);
      if (total && !found[section]) {
        found[section] = {
          departments,
          total: { page, label: collapse(total[1] ?? ""), department: null, figures },
        };
        if (section === "revenue") departments = [];
      }
    }
  }
  if (!found.revenue || !found.expense)
    throw new Error(`${spec.doc}: the revenue or expense total row was not found`);
  return { revenue: found.revenue, expense: found.expense };
}

function departmentName(printed: string): string {
  const printedName = printed.replace(/^\d+ - /, "");
  return DEPARTMENT_NAMES[printedName] ?? tidyName(printedName);
}

function figureAt(row: Row, column: number, where: string): number {
  const token = row.figures[column];
  if (token === undefined)
    throw new Error(
      `${where}: row "${row.label}" has ${row.figures.length} figures, no column ${column}`,
    );
  return wholeDollars(token, `${where} "${row.label}"`);
}

function sectionTable(
  ctx: PlaceContext,
  spec: WorksheetSpec,
  section: Section,
  meta: Pick<TableMeta, "id" | "measure" | "title">,
): BudgetTable {
  const aliases: Record<string, string> = {};
  for (const row of section.departments)
    aliases[tidyName(row.label)] = departmentName(row.department ?? row.label);
  const base: TableMeta = {
    ...meta,
    scope: "general_fund",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    doc: spec.doc,
    page: null,
    pageLabel: "",
    aliases,
  };
  const at = (page: number) => ({ ...base, page, pageLabel: `PDF page ${page}` });
  const lines: BudgetLine[] = [];
  for (const row of section.departments) {
    const amount = figureAt(row, spec.column, `${spec.doc} p${row.page}`);
    if (amount === 0) continue;
    lines.push(lineOf(at(row.page), row.label, amount, spec.columnLabel));
  }
  const totalRow = section.total;
  const total = figureAt(totalRow, spec.column, `${spec.doc} p${totalRow.page}`);
  const totalMeta = at(totalRow.page);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: "general_fund",
    dimension: "department",
    basisKey: spec.basisKey,
    precision: 1,
    title: meta.title,
    total: {
      amount: total,
      receipt: {
        doc: spec.doc,
        page: totalMeta.page,
        pageLabel: totalMeta.pageLabel,
        table: meta.title,
        row: totalRow.label,
        column: spec.columnLabel,
      },
    },
    lines,
  };
}

/** The General Fund's spending and budgeted revenue by department, from one worksheet. */
export function worksheetTables(
  ctx: PlaceContext,
  spec: WorksheetSpec,
): { spending: BudgetTable; revenue: BudgetTable } {
  const pages = ctx.doc(spec.doc).document.pages ?? 0;
  const read = readWorksheet(pages, (page) => ctx.pageText(spec.doc, page), spec);
  return {
    spending: sectionTable(ctx, spec, read.expense, {
      id: "spending-general-fund-by-department",
      measure: "spending",
      title: `${spec.report}: General Fund expense, department totals`,
    }),
    revenue: sectionTable(ctx, spec, read.revenue, {
      id: "revenue-general-fund-by-department",
      measure: "revenue",
      title: `Budgeted revenue estimate (${spec.report}: General Fund revenue, department totals)`,
    }),
  };
}
