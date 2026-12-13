// Readers for South Dakota's budget documents, on pdftotext -layout page text:
//
// - readGeneralBill: the general bill (the Governor's bill as introduced, or the General
//   Appropriations Act as enrolled). Every department's totals block and the statewide "STATE"
//   block, in both layouts the Legislative Research Council has used: through the 2025 session,
//   "(13) DEPARTMENT TOTAL, OFFICE OF THE GOVERNOR" with Personal Services, Operating Expenses,
//   Single Line Item Appropriation, Total and FTE rows under GENERAL / FEDERAL / OTHER / TOTAL FUNDS
//   columns; from the 2026 session, "(010) OFFICE OF THE GOVERNOR TOTALS" with Base, Adjustments
//   and Appropriation rows (General, Federal, Other, Total, FTE) and the same object rows. The
//   reader requires every block's funds to add to its total, its object rows to add to its total,
//   and the departments to add exactly to the STATE block, or it throws.
// - readRecommendedTotals: the Governor's Budget Summary Book's "TOTAL STATE GOVERNMENT BUDGET
//   (Including Informational Budgets)" table, column "RECOMMENDED FY 2027".
// - readGeneralFundBase: the Summary Book's "GENERAL FUND BASE BUDGET" table (general funds
//   recommended by department).
// - readReceiptsHeader: the column header of a "GENERAL FUND RECEIPTS" table's budget year.
// - readApproval, readVote, readIntroducedBy: dates and votes from the House and Senate Journals
//   and the bill.
import { figureValue } from "../lib/layout.ts";

export interface Figure {
  value: number;
  /** As printed: "$2,543,617,040", "-", "14,121.3". */
  printed: string;
  /** 1-based PDF page. */
  page: number;
  /** The row label as printed ("Appropriation", "Total", "FTE"). */
  row: string;
  /** The column header as printed. */
  column: string;
}

export interface BillBlock {
  /** The block's heading as printed: "DEPARTMENT TOTAL, OFFICE OF THE GOVERNOR", "(010) OFFICE OF THE GOVERNOR TOTALS", "STATE". */
  label: string;
  /** The department's name as printed, without its number, "DEPARTMENT TOTAL," or "TOTALS". */
  department: string;
  general: Figure;
  federal: Figure;
  other: Figure;
  total: Figure;
  fte: Figure;
  /** The object rows (Personal Services, Operating Expenses, Single Line Item Appropriation): Total column. */
  objects: Figure[];
}

export interface GeneralBill {
  /** "2025" for the layout used through the 2025 session, "2026" for the later one. */
  layout: "2025" | "2026";
  departments: BillBlock[];
  state: BillBlock;
}

const ROW =
  /^(Personal Services|Operating Expenses|Single\s+Line\s+Item(?:\s+Appropriation)?|Total|FTE|F\.T\.E|Base|Adjustments|Appropriation)\b\s*(.*)$/;
const FIGURE = /\(\$?[\d,]+(?:\.\d+)?\)|\$?\d[\d,]*(?:\.\d+)?|(?<=^|\s)[-–—](?=\s|$)/g;

/** Strip the line numbers an introduced bill prints in its left margin. */
export function stripLineNumber(line: string): string {
  return line.replace(/^\s{0,6}\d{1,2}(?=\s{2,}\S|\s*$)/, "");
}

const money = (printed: string): number => figureValue(printed.replace(/\$/g, "")) ?? 0;

interface RawBlock {
  label: string;
  department: string;
  page: number;
  rows: Map<string, { figures: string[]; page: number; printed: string }>;
}

/** The figures of every department's totals block and of the STATE block. */
export function readGeneralBill(pages: string[], numbered: boolean, label: string): GeneralBill {
  const blocks: RawBlock[] = [];
  let current: RawBlock | null = null;
  let layout: GeneralBill["layout"] | null = null;
  for (const [i, text] of pages.entries()) {
    const page = i + 1;
    for (const raw of text.split("\n")) {
      const line = (numbered ? stripLineNumber(raw) : raw).trim();
      if (line === "") continue;
      const oldDept = /^\(\d+\) (DEPARTMENT TOTAL, (.+))$/.exec(line);
      const newDept = /^(\(\d+\) (.+) TOTALS)$/.exec(line);
      const state = /^(SECTION \d+\. STATE|STATE)$/.exec(line);
      if (oldDept || newDept || state) {
        const kind = state ? (line === "STATE" ? "2026" : "2025") : oldDept ? "2025" : "2026";
        if (layout && layout !== kind) throw new Error(`${label}: mixes the two bill layouts`);
        layout = kind;
        const heading = (oldDept?.[1] ?? newDept?.[1] ?? "STATE").trim();
        const department = (oldDept?.[2] ?? newDept?.[2] ?? "STATE").trim();
        current = { label: heading, department, page, rows: new Map() };
        blocks.push(current);
        continue;
      }
      if (!current) continue;
      const m = ROW.exec(line);
      if (!m) continue;
      const figures = (m[2] ?? "").match(FIGURE) ?? [];
      if (figures.length === 0) continue; // "Appropriation" closing a wrapped "Single Line Item"
      const key = /^Single/.test(m[1] ?? "") ? "Single Line Item Appropriation" : (m[1] ?? "");
      const name = key === "F.T.E" ? "FTE" : key;
      if (!current.rows.has(name))
        current.rows.set(name, { figures, page, printed: (m[1] ?? "").replace(/\s+/g, " ") });
      const closes = layout === "2025" ? name === "FTE" : name === "Total" && figures.length === 5;
      if (closes) current = null;
    }
  }
  if (!layout) throw new Error(`${label}: no department totals found`);
  const columns =
    layout === "2025"
      ? ["GENERAL FUNDS", "FEDERAL FUNDS", "OTHER FUNDS", "TOTAL FUNDS"]
      : ["General", "Federal", "Other", "Total", "FTE"];
  const built = blocks.map((b) => buildBlock(b, layout as GeneralBill["layout"], columns, label));
  const states = built.filter((b) => b.department === "STATE");
  const departments = built.filter((b) => b.department !== "STATE");
  const state = states[0];
  if (states.length !== 1 || !state) throw new Error(`${label}: ${states.length} STATE blocks`);
  checkBill(departments, state, label);
  return { layout, departments, state };
}

function buildBlock(
  b: RawBlock,
  layout: GeneralBill["layout"],
  columns: string[],
  label: string,
): BillBlock {
  const where = `${label}: ${b.label}`;
  const row = (name: string) => {
    const r = b.rows.get(name);
    if (!r) throw new Error(`${where}: no ${name} row`);
    return r;
  };
  const fig = (name: string, index: number, count: number): Figure => {
    const r = row(name);
    if (r.figures.length !== count)
      throw new Error(`${where}: ${name} row has ${r.figures.length} figures, expected ${count}`);
    const printed = r.figures[index] ?? "";
    return {
      value: money(printed),
      printed,
      page: r.page,
      row: `${b.label}: ${r.printed}`,
      column: columns[index] ?? "",
    };
  };
  const amountRow = layout === "2025" ? "Total" : "Appropriation";
  const n = layout === "2025" ? 4 : 5;
  const fte =
    layout === "2025"
      ? (() => {
          const f = fig("FTE", 0, 1);
          return { ...f, column: "TOTAL FUNDS" };
        })()
      : fig("Appropriation", 4, 5);
  const objects = ["Personal Services", "Operating Expenses", "Single Line Item Appropriation"]
    .filter((name) => b.rows.has(name))
    .map((name) => fig(name, 3, 4));
  return {
    label: b.label,
    department: b.department,
    general: fig(amountRow, 0, n),
    federal: fig(amountRow, 1, n),
    other: fig(amountRow, 2, n),
    total: fig(amountRow, 3, n),
    fte,
    objects,
  };
}

const tenths = (v: number) => Math.round(v * 10);

function checkBill(departments: BillBlock[], state: BillBlock, label: string): void {
  for (const b of [...departments, state]) {
    const funds = b.general.value + b.federal.value + b.other.value;
    if (funds !== b.total.value)
      throw new Error(`${label}: ${b.label}: funds add to ${funds}, total is ${b.total.value}`);
    const objects = b.objects.reduce((acc, f) => acc + f.value, 0);
    if (objects !== b.total.value)
      throw new Error(
        `${label}: ${b.label}: object rows add to ${objects}, total is ${b.total.value}`,
      );
  }
  const sum = (pick: (b: BillBlock) => Figure) =>
    departments.reduce((acc, b) => acc + pick(b).value, 0);
  for (const [name, pick] of [
    ["general", (b: BillBlock) => b.general],
    ["federal", (b: BillBlock) => b.federal],
    ["other", (b: BillBlock) => b.other],
    ["total", (b: BillBlock) => b.total],
  ] as const) {
    if (sum(pick) !== pick(state).value)
      throw new Error(
        `${label}: departments' ${name} add to ${sum(pick)}, STATE is ${pick(state).value}`,
      );
  }
  const fte = departments.reduce((acc, b) => acc + tenths(b.fte.value), 0);
  if (fte !== tenths(state.fte.value))
    throw new Error(`${label}: departments' FTE add to ${fte / 10}, STATE is ${state.fte.value}`);
}

/** The "Introduced by:" line of an introduced bill. */
export function readIntroducedBy(firstPage: string): string {
  const m = /Introduced by:\s*(.+)/.exec(firstPage);
  if (!m?.[1]) throw new Error("no Introduced by: line");
  return m[1].replace(/\s+/g, " ").trim();
}

export interface SummaryFigure {
  value: number;
  printed: string;
  /** Row label as printed. */
  row: string;
}

export interface RecommendedTotals {
  /** "RECOMMENDED FY 2027". */
  column: string;
  general: SummaryFigure;
  federal: SummaryFigure;
  other: SummaryFigure;
  total: SummaryFigure;
  personalServices: SummaryFigure;
  operatingExpenses: SummaryFigure;
  fte: SummaryFigure;
}

const NUMBERS = /\d[\d,]*(?:\.\d+)?/g;

/**
 * The Governor's recommended column of the first table on the page ("GENERAL APPROPRIATIONS
 * BILL"): six columns, ACTUAL, ACTUAL, BUDGETED, REQUESTED, RECOMMENDED and INC/(DEC); the fifth
 * is read. The header must name RECOMMENDED and the fiscal year in that position.
 */
export function readRecommendedTotals(page: string, fy: number): RecommendedTotals {
  const lines = page.split("\n");
  // The table runs from its column header to its "Staffing Level FTE:" row; the tables below it
  // (special appropriations, the total with them) are not read.
  const fteRow = lines.findIndex((l) => /^\s*Staffing Level FTE:/.test(l));
  const table = fteRow < 0 ? lines : lines.slice(0, fteRow + 1);
  const head = table.findIndex((l) =>
    /ACTUAL\s+ACTUAL\s+BUDGETED\s+REQUESTED\s+RECOMMENDED/.test(l),
  );
  const years = table[head + 1]?.match(/FY \d{4}/g) ?? [];
  if (head < 0 || years.length !== 6 || years[4] !== `FY ${fy}`)
    throw new Error(`Summary Book: the fifth column is not RECOMMENDED FY ${fy}`);
  const found = new Map<string, SummaryFigure>();
  for (const l of table) {
    const m =
      /^\s*(General Funds|Federal Funds|Other Funds|Total|Personal Services|Operating Expenses|Staffing Level FTE:)\s+(.*)$/.exec(
        l,
      );
    if (!m?.[1]) continue;
    const key = m[1] === "Total" && found.has("Total") ? "Total (expenditure detail)" : m[1];
    const figures = (m[2] ?? "").match(NUMBERS) ?? [];
    if (figures.length !== 6)
      throw new Error(`Summary Book: "${m[1]}" has ${figures.length} figures`);
    const printed = figures[4] ?? "";
    found.set(key, { value: money(printed), printed, row: m[1] });
  }
  const get = (k: string) => {
    const f = found.get(k);
    if (!f) throw new Error(`Summary Book: no ${k} row`);
    return f;
  };
  const out: RecommendedTotals = {
    column: `RECOMMENDED FY ${fy}`,
    general: get("General Funds"),
    federal: get("Federal Funds"),
    other: get("Other Funds"),
    total: get("Total"),
    personalServices: get("Personal Services"),
    operatingExpenses: get("Operating Expenses"),
    fte: get("Staffing Level FTE:"),
  };
  if (out.general.value + out.federal.value + out.other.value !== out.total.value)
    throw new Error("Summary Book: the funding sources do not add to the total");
  if (
    out.personalServices.value + out.operatingExpenses.value !== out.total.value ||
    get("Total (expenditure detail)").value !== out.total.value
  )
    throw new Error("Summary Book: the expenditure detail does not add to the total");
  return out;
}

export interface BaseBudget {
  /** The total row's label as printed: "TOTAL FY2027 GENERAL BILL RECOMMENDED". */
  totalLabel: string;
  /** "TOTAL GENERAL FUND RECOMMENDED" (or RECOMMENDATION), the last column's header. */
  column: string;
  lines: SummaryFigure[];
  total: SummaryFigure;
}

/** The "GENERAL FUND BASE BUDGET" table: each row's last figure, the general funds recommended. */
export function readGeneralFundBase(page: string, fy: number): BaseBudget {
  const lines = page.split("\n");
  const start = lines.findIndex((l) => /^GENERAL BILL\s+\(REDUCTION\)/.test(l.trim()));
  if (start < 0) throw new Error("GENERAL FUND BASE BUDGET: no GENERAL BILL header");
  const lastWord = (i: number) =>
    (lines[i] ?? "")
      .trim()
      .split(/\s{2,}/)
      .at(-1) ?? "";
  const column = [lastWord(start - 2), lastWord(start - 1), lastWord(start)].join(" ").trim();
  if (!/^TOTAL GENERAL FUND RECOMMEND/.test(column))
    throw new Error(`GENERAL FUND BASE BUDGET: last column is "${column}"`);
  const out: SummaryFigure[] = [];
  for (const l of lines.slice(start + 1)) {
    const t = l.trim();
    if (t === "") continue;
    const m = /^(.*?[A-Za-z)])\s{2,}(.*)$/.exec(t);
    if (!m?.[1]) throw new Error(`GENERAL FUND BASE BUDGET: cannot read "${t}"`);
    const figures = (m[2] ?? "").trim().split(/\s+/);
    const printed = figures.at(-1) ?? "";
    const value = figureValue(printed);
    if (value === null) throw new Error(`GENERAL FUND BASE BUDGET: "${t}" prints a dash`);
    const f = { value, printed, row: m[1] };
    if (new RegExp(`^TOTAL FY${fy} GENERAL BILL RECOMMEND`).test(m[1]))
      return { totalLabel: m[1], column, lines: out, total: f };
    out.push(f);
  }
  throw new Error(`GENERAL FUND BASE BUDGET: no TOTAL FY${fy} row`);
}

/** The budget year's column header of a GENERAL FUND RECEIPTS table ("PROJECTED FY2027"). */
export function readReceiptsHeader(page: string, fy: number): string {
  const lines = page.split("\n");
  const at = lines.findIndex((l) => /^\s*FY\d{4}\s+FY\d{4}\s+FY\d{4}\s+FY\d{4}\s*$/.test(l));
  const words = lines[at - 1]?.trim().split(/\s{2,}/) ?? [];
  const years = lines[at]?.trim().split(/\s+/) ?? [];
  if (at < 0 || words.length !== 4 || years[3] !== `FY${fy}`)
    throw new Error(`GENERAL FUND RECEIPTS: no FY${fy} column`);
  return `${words[3]} ${years[3]}`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function isoDate(text: string): string {
  const m = /^([A-Z][a-z]+) (\d{1,2}), (\d{4})$/.exec(text);
  const month = MONTHS.indexOf(m?.[1] ?? "");
  if (!m || month < 0) throw new Error(`not a date: ${text}`);
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${String(Number(m[2])).padStart(2, "0")}`;
}

export interface Approval {
  /** ISO date the Governor approved the bill. */
  date: string;
  /** "on March 19, 2026, I approved House Bills", as printed (one line). */
  quote: string;
}

/**
 * The Governor's message, printed in a journal, that he approved the bill: "I have the honor to
 * inform you that on March 19, 2026, I approved House Bills 1051 and 1326, and the same have been
 * deposited ...". The list may run over several lines (each with its line number).
 */
export function readApproval(
  page: string,
  chamber: "House" | "Senate",
  bill: number,
): Approval | null {
  // The journals number their lines in the margin; drop the numbers so none is read as a bill.
  const text = page.split("\n").map(stripLineNumber).join(" ").replace(/\s+/g, " ");
  const re = new RegExp(
    `on ([A-Z][a-z]+ \\d{1,2}, \\d{4}), I approved ${chamber} Bills? ([^.]*?),? and the same\\b`,
    "g",
  );
  for (const m of text.matchAll(re)) {
    // Bill numbers are the numbers followed by "," or " and" (or ending the list).
    const list = `${m[2] ?? ""},`;
    const numbers = [...list.matchAll(/(\d+)(?=,| and )/g)].map((x) => Number(x[1]));
    if (numbers.includes(bill)) {
      const quote = `on ${m[1]}, I approved ${chamber} Bill`;
      return { date: isoDate(m[1] ?? ""), quote };
    }
  }
  return null;
}

export interface Vote {
  quote: string;
  yeas: number;
  nays: number;
}

/** The roll call on 'The question being "Shall HB 1326 pass?"' and its "Yeas 50, Nays 17". */
export function readVote(page: string, bill: string): Vote | null {
  const quote = `The question being "Shall ${bill} pass?"`;
  const text = page.replace(/\s+/g, " ");
  const at = text.indexOf(quote);
  if (at < 0) return null;
  const m = /Yeas (\d+), Nays (\d+)/.exec(text.slice(at, at + 400));
  if (!m) return null;
  return { quote, yeas: Number(m[1]), nays: Number(m[2]) };
}
