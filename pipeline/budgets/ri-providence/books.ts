// Readers for the City of Providence's ordinance books (./4459000.ts). Each book prints the
// Municipal Appropriation Ordinance for one fiscal year, in the Mayor's proposed edition (April) or
// the edition the City Council adopted (June or July). The ordinance prints:
//
// - the receipts the budget estimates ("WHEREAS, The receipts for the fiscal year ending June 30,
//   <year>, have been estimated to amount to ... ($X), made up as follows:"), a table by revenue
//   account (FY 2021 to 2024: "SUMMARY REVENUE ACCOUNTS ... REVENUES", each figure printed in
//   parentheses as an accounting credit; FY 2025 on: "FY<year> <Proposed|Adopted> Revenues", plain
//   figures, an unlabeled total);
// - the summary of the budgeted expenditures, department by department with each department's
//   objects (salaries, benefits, services, supplies, capital) under it. FY 2021 to 2024 print each
//   account unit's total ("Acct-Unit 101-101 (Mayor's Office) TOTAL:"), group totals ("MAYORAL
//   OFFICES TOTAL:") and the budget total ("FISCAL YEAR 2024 BUDGET TOTAL:"); FY 2025 on print
//   each department's figure on its heading line ("101 - Mayor's Office 4,601,665") and no total.
//
// These readers only read and check what the pages print: every department's objects must add up to
// the department's figure, every group to its units, and the units to the printed budget total. The
// place file decides which book, which pages and which stage.
import { collapse } from "../lib/normalize.ts";
import { capture } from "../../../shared/must.ts";

/**
 * A printed amount: "1,234", "(1,234)", "-1,234", "1,234.00", "(1,234.00)" or a dash; cents must be
 * zero. One book prints a figure with dots for commas ("6.344.750"); such a figure is read only
 * where the place file declares it (`dotted`).
 */
const AMOUNT = /^\(?-?\$?\d{1,3}(,\d{3})*(\.00)?\)?$|^[-–—]$/;
const DOTTED = /^\d{1,3}(\.\d{3}){2,}$/;

export interface Printed {
  /** The figure as printed. */
  text: string;
  /** Whole dollars; a dash is 0. Parentheses make the figure negative (callers decide what they mean). */
  value: number;
  parenthesized: boolean;
}

export function printedAmount(text: string, dotted: readonly string[] = []): Printed {
  const t = text.trim();
  if (DOTTED.test(t) && dotted.includes(t))
    return { text: t, value: Number(t.replace(/\./g, "")), parenthesized: false };
  if (!AMOUNT.test(t)) throw new Error(`not a whole-dollar figure: "${text}"`);
  if (/^[-–—]$/.test(t)) return { text: t, value: 0, parenthesized: false };
  const parenthesized = t.startsWith("(") && t.endsWith(")");
  if (t.startsWith("(") !== t.endsWith(")")) throw new Error(`unbalanced parentheses: "${text}"`);
  const minus = t.replace(/^\(/, "").startsWith("-");
  const digits = t.replace(/[()$,-]/g, "").replace(/\.00$/, "");
  const value = Number(digits);
  return { text: t, value: parenthesized || minus ? -value : value, parenthesized };
}

/** The last whitespace-separated word of a line, when it is a printed amount. */
function trailingAmount(
  line: string,
  dotted: readonly string[] = [],
): { label: string; amount: Printed } | null {
  // The figure stands apart from the label by at least one space.
  const m =
    /^\s*(?:(.*\S)\s+)?(\(?-?\$?\d{1,3}(?:,\d{3})*(?:\.00)?\)?|\d{1,3}(?:\.\d{3}){2,}|[-–—])\s*$/.exec(
      line,
    );
  if (!m) return null;
  const word = capture(m, 2);
  if (DOTTED.test(word) && !dotted.includes(word)) throw new Error(`a figure printed "${word}"`);
  return { label: (m[1] ?? "").trim(), amount: printedAmount(word, dotted) };
}

// ---------------------------------------------------------------- receipts (budgeted revenue)

export interface ReceiptRow {
  /** The row label as printed ("41000: TAX REVENUES", "Tax Revenues"). */
  label: string;
  /** The name without the account code ("TAX REVENUES"). */
  name: string;
  /** Whole dollars, positive (the FY 2021 to 2024 books print credits in parentheses). */
  amount: number;
}

export interface ReceiptsTable {
  /** The fiscal year the WHEREAS clause names. */
  fiscalYear: number;
  /** The amount the WHEREAS clause states, in figures. */
  stated: number;
  /** The column header as printed ("REVENUES", "FY2025 Adopted Revenues"). */
  column: string;
  rows: ReceiptRow[];
  /** The total row: its label as printed ("Total"), or null where the book prints it unlabeled. */
  total: { label: string | null; amount: number };
  /** What the rows add up to; the place file requires it to equal the total. */
  linesSum: number;
}

/**
 * The receipts table of the appropriation ordinance's first page. Throws unless the total equals the
 * amount the WHEREAS clause states; whether the rows add up to it is the place file's to check (one
 * adopted book misprints a row).
 */
export function readReceipts(pageText: string): ReceiptsTable {
  const flat = collapse(pageText);
  const whereas =
    /The receipts for the fiscal year ending June 30, (\d{4}), have been estimated to amount[^$]*?\(\$([\d,]+)(?:\.00)?\)/.exec(
      flat,
    );
  if (!whereas) throw new Error("the WHEREAS clause estimating the receipts is not on the page");
  const fiscalYear = Number(whereas[1]);
  const stated = Number(capture(whereas, 2).replace(/,/g, ""));

  const lines = pageText.split("\n");
  // "made up as follows:" may wrap ("made up as" / "follows:"); the table runs to "NOW, THEREFORE"
  // or, where that clause is on the next page, to the end of the page.
  const from = lines.findIndex((l) => /made up as(\s+follows:)?\s*$/.test(l));
  if (from < 0) throw new Error('no "made up as follows:" on the page');
  const after = lines.findIndex((l, i) => i > from && /^\s*NOW, THEREFORE/.test(l));
  const body = lines
    .slice(from + 1, after < 0 ? lines.length : after)
    .filter((l) => l.trim() !== "" && !/^\s*follows:\s*$/.test(l) && !/^\s*\d{1,3}\s*$/.test(l));

  // The header runs to the first line ending in "Revenues" ("SUMMARY REVENUE ACCOUNTS  REVENUES",
  // "FY2025 Adopted" over "Revenues", "Summary Revenue Accounts  FY2025 Proposed Revenues").
  const headerEnd = body.findIndex((l) => /revenues\s*$/i.test(l));
  if (headerEnd < 0) throw new Error("the receipts table has no Revenues header");
  const column = collapse(body.slice(0, headerEnd + 1).join(" ")).replace(
    /^summary revenue accounts\s*/i,
    "",
  );

  const rows: ReceiptRow[] = [];
  let pending = "";
  let total: ReceiptsTable["total"] | null = null;
  let credits: boolean | null = null;
  for (const line of body.slice(headerEnd + 1)) {
    if (total) break;
    const found = trailingAmount(line);
    if (!found) {
      pending = pending ? `${pending} ${line.trim()}` : line.trim();
      continue;
    }
    const label = collapse([pending, found.label].filter((s) => s !== "").join(" "));
    pending = "";
    const { amount } = found;
    if (amount.value !== 0) {
      if (credits === null) credits = amount.parenthesized;
      else if (credits !== amount.parenthesized)
        throw new Error(`the receipts mix credits and plain figures at "${label}"`);
    }
    const value = Math.abs(amount.value);
    if (label === "" || /^total$/i.test(label)) {
      total = { label: label === "" ? null : label, amount: value };
      continue;
    }
    rows.push({ label, name: label.replace(/^\d{5}:\s*/, ""), amount: value });
  }
  if (!total) throw new Error("the receipts table has no total row");
  if (total.amount !== stated)
    throw new Error(`the receipts total ${total.amount} is not the stated ${stated}`);
  const linesSum = rows.reduce((acc, r) => acc + r.amount, 0);
  return { fiscalYear, stated, column, rows, total, linesSum };
}

// ---------------------------------------------------------------- expenditures

export interface PageText {
  page: number;
  text: string;
}

export interface DepartmentLine {
  /** The row label as printed ("Acct-Unit 101-101 (Mayor's Office) TOTAL:", "101 - Mayor's Office"). */
  label: string;
  /** The department's name as printed, without its code ("Mayor's Office"). */
  name: string;
  /** The account unit or department code ("101", "1801"). */
  code: string;
  amount: number;
  page: number;
}

export interface ObjectMismatch {
  /** The department's code. */
  code: string;
  /** Its printed figure less what its printed objects add up to. */
  difference: number;
}

export interface ExpenditureSummary {
  lines: DepartmentLine[];
  /** The printed budget total (FY 2021 to 2024), or null where the summary prints none. */
  total: { label: string; amount: number; page: number } | null;
  /** The sum of every object line under the departments (salaries, benefits ...). */
  objectSum: number;
  /** Departments whose printed objects do not add up to their printed figure. */
  objectMismatches: ObjectMismatch[];
  /** Figures printed on a line of their own, with no label, outside any department's objects. */
  unlabeled: string[];
}

const OBJECT = /^(Salaries|Employee Benefits|Services|Supplies|Capital)$/;

/** Lines of the given pages with their page numbers, page folios (a bare number) dropped. */
function pageLines(pages: PageText[]): { text: string; page: number }[] {
  return pages.flatMap((p) =>
    p.text
      .split("\n")
      .filter((l) => l.trim() !== "" && !/^\s*\d{1,3}\s*$/.test(l))
      .map((text) => ({ text, page: p.page })),
  );
}

/**
 * FY 2021 to 2024: "SUMMARY OF CITY BUDGET EXPENSES for FISCAL YEAR <year>", account units with
 * their objects and "TOTAL:" rows (one book prints "TOTA"), group totals, and "FISCAL YEAR <year>
 * BUDGET TOTAL:". Reading starts at the heading and stops at the budget total. Throws unless each
 * group's units add up to the group's total and the units to the budget total; units whose objects
 * do not add up to the unit's total are reported.
 */
export function readAcctUnitSummary(
  pages: PageText[],
  fiscalYear: number,
  dotted: readonly string[] = [],
): ExpenditureSummary {
  const all = pageLines(pages);
  const start = all.findIndex((l) =>
    collapse(l.text).startsWith(`SUMMARY OF CITY BUDGET EXPENSES for FISCAL YEAR ${fiscalYear}`),
  );
  if (start < 0)
    throw new Error(`no SUMMARY OF CITY BUDGET EXPENSES for FISCAL YEAR ${fiscalYear}`);
  const lines: DepartmentLine[] = [];
  const objectMismatches: ObjectMismatch[] = [];
  let unit: { code: string; name: string; objects: number } | null = null;
  let group: number[] = [];
  let objectSum = 0;
  for (const { text, page } of all.slice(start + 1)) {
    const t = collapse(text);
    const grand = /^FISCAL YEAR (\d{4}) BUDGET TOTAL:? (\S+)$/.exec(t);
    if (grand) {
      if (Number(grand[1]) !== fiscalYear) throw new Error(`budget total of FY ${grand[1]}`);
      if (unit) throw new Error(`account unit ${unit.code} has no TOTAL row`);
      if (group.length > 0) throw new Error("the last group has no TOTAL row");
      const amount = printedAmount(capture(grand, 2)).value;
      const sum = lines.reduce((acc, l) => acc + l.amount, 0);
      if (sum !== amount)
        throw new Error(`the account units add up to ${sum}, the budget total is ${amount}`);
      return {
        lines,
        total: { label: `FISCAL YEAR ${fiscalYear} BUDGET TOTAL:`, amount, page },
        objectSum,
        objectMismatches,
        unlabeled: [],
      };
    }
    // "TOTAL:", "TOTA" (FY 2023 and 2024 proposed) or no word at all (FY 2024 adopted).
    const unitTotal = /^(Acct-Unit (\d{3})-(\d{3,5}) \((.+)\)(?: TOTA(?:L:)?)?) (\S+)$/.exec(t);
    if (unitTotal) {
      const [, label, fund, code, name, figure] = unitTotal as unknown as string[];
      if (fund !== "101")
        throw new Error(`account unit ${fund}-${code} is not in the General Fund`);
      if (!unit || unit.code !== code)
        throw new Error(`TOTAL row of account unit ${code} without its heading`);
      const amount = printedAmount(figure as string, dotted).value;
      if (unit.objects !== amount)
        objectMismatches.push({ code: code, difference: amount - unit.objects });
      lines.push({
        label: label as string,
        name: name as string,
        code: code,
        amount,
        page,
      });
      group.push(amount);
      unit = null;
      continue;
    }
    const heading = /^Acct-Unit (\d{3})-(\d{3,5}): (.+)$/.exec(t);
    if (heading) {
      if (unit) throw new Error(`account unit ${unit.code} has no TOTAL row`);
      unit = { code: capture(heading, 2), name: capture(heading, 3), objects: 0 };
      continue;
    }
    const groupTotal = /^(.+) TOTAL: (\S+)$/.exec(t);
    if (groupTotal) {
      if (unit) throw new Error(`account unit ${unit.code} has no TOTAL row`);
      const amount = printedAmount(capture(groupTotal, 2)).value;
      const sum = group.reduce((acc, x) => acc + x, 0);
      if (sum !== amount)
        throw new Error(`${groupTotal[1]}: its units add up to ${sum}, its total is ${amount}`);
      group = [];
      continue;
    }
    const object = trailingAmount(t, dotted);
    if (object && OBJECT.test(object.label)) {
      if (!unit) throw new Error(`object "${t}" outside an account unit`);
      unit.objects += object.amount.value;
      objectSum += object.amount.value;
      continue;
    }
    // Group headings ("MAYORAL OFFICES (FY-2023 Budget)", "MAYORAL OFFICES") and the edition word
    // under the title.
    if (/\(FY-\d{4} Budget\)$/.test(t) || /^[A-Z][A-Z &/,.()-]+$/.test(t)) continue;
    if (/^(Proposed|Approved|Adopted)$/.test(t)) continue;
    throw new Error(`unexpected line in the expense summary: "${t}"`);
  }
  throw new Error(`no FISCAL YEAR ${fiscalYear} BUDGET TOTAL row`);
}

/**
 * FY 2025 on: "Summary of (City) Budgeted Expenditures for Fiscal Year <year>", each department's
 * figure on its heading line ("101 - Mayor's Office 4,601,665"; a long name may wrap, its figure on
 * the second line) and its objects under it, and no total. Reading starts at the heading and runs to
 * the end of the given pages. Departments whose objects do not add up to their figure, and figures
 * printed alone on a line with no label, are reported for the place file to judge.
 */
export function readDepartmentSummary(pages: PageText[], fiscalYear: number): ExpenditureSummary {
  const all = pageLines(pages);
  const start = all.findIndex((l) => /Summary of (City )?Budgeted Expenditures for/.test(l.text));
  if (start < 0) throw new Error("no Summary of Budgeted Expenditures heading");
  const heading = collapse(
    all
      .slice(start, start + 2)
      .map((l) => l.text)
      .join(" "),
  );
  if (!heading.includes(`Fiscal Year ${fiscalYear}`))
    throw new Error(`the summary's heading does not name Fiscal Year ${fiscalYear}: "${heading}"`);
  const lines: DepartmentLine[] = [];
  const objectMismatches: ObjectMismatch[] = [];
  const unlabeled: string[] = [];
  let current: { line: DepartmentLine; objects: number } | null = null;
  let pendingName = "";
  let objectSum = 0;
  const close = () => {
    if (current && current.objects !== current.line.amount)
      objectMismatches.push({
        code: current.line.code,
        difference: current.line.amount - current.objects,
      });
  };
  for (const { text, page } of all.slice(start + 1)) {
    let t = collapse(text);
    if (pendingName) {
      t = `${pendingName} ${t}`;
      pendingName = "";
    }
    const found = trailingAmount(t);
    const dept = /^(\d{1,5}) - (.+)$/.exec(found ? found.label : t);
    // A label that runs on to the next line, which prints the figure ("919 - Diversity, Equity,
    // Inclusion, &" over "Belonging 185,329"; "Employee" over "Benefits 1,224").
    if (!found && (dept || /^[A-Z][a-z]+$/.test(t)) && lines.length > 0) {
      pendingName = t;
      continue;
    }
    if (dept && !found) {
      pendingName = t;
      continue;
    }
    if (dept && found) {
      close();
      const line: DepartmentLine = {
        label: found.label,
        name: capture(dept, 2),
        code: capture(dept, 1),
        amount: found.amount.value,
        page,
      };
      lines.push(line);
      current = { line, objects: 0 };
      continue;
    }
    if (found && OBJECT.test(found.label)) {
      if (!current) throw new Error(`object "${t}" outside a department`);
      current.objects += found.amount.value;
      objectSum += found.amount.value;
      continue;
    }
    if (found && found.label === "") {
      unlabeled.push(found.amount.text);
      continue;
    }
    // The title's second line and the column header ("FY2026" / "Adopted" / "Expenditures").
    if (
      lines.length === 0 &&
      /^(Fiscal Year \d{4}|FY\d{4}|Proposed|Adopted|Approved|Expenditures)$/.test(t)
    )
      continue;
    throw new Error(`unexpected line in the expenditure summary: "${t}"`);
  }
  if (pendingName) throw new Error(`department "${pendingName}" prints no figure`);
  close();
  return { lines, total: null, objectSum, objectMismatches, unlabeled };
}
