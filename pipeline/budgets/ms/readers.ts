import { capture, firstItems, itemAt, oneOf } from "../../../shared/must.ts";
// Readers for Mississippi's budget documents, as pdftotext -layout prints them:
// - the Legislative Budget Office's Budget Bulletin, Schedule IV "Fiscal Year <yyyy> Total State
//   Appropriations" (every appropriation of the session by bill and agency, in five columns);
// - the Joint Legislative Budget Committee's Budget Recommendation (the December "Memorandum"),
//   its LBOIS report of every agency by fund (GF, SSSF, State Support, OSF, TOT);
// - the Governor's Executive Budget Recommendation, "State Support Funds Only" by agency;
// - the bulletins' and memoranda's one-column statements (revenue, subtotals).
// Each reader refuses a page it does not understand, and requires its rows to add up to the
// printed totals to the dollar, so a misread row stops the place.

/** pdftotext prints some minus signs as U+2010 (FY 2026 bulletin); treat them as hyphens. */
export function clean(text: string): string {
  return text.replace(/‐/g, "-");
}

/** A printed whole-dollar figure as a number: "1,234", "(1,234)", "-1,234", "$ 1,234". */
export function amountOf(figure: string): number {
  const t = clean(figure).replace(/\$/g, "").trim();
  const negative = t.startsWith("(") || t.startsWith("-");
  const digits = t.replace(/[(),-]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const n = Number(digits);
  return negative ? -n : n;
}

const FIG = String.raw`\(?-?[\d,]+\)?`;

/** The printed page number at the foot of a bulletin page ("26"), if any. */
export function folioOf(text: string): string | null {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const last = lines.at(-1)?.trim() ?? "";
  return /^\d{1,3}$/.test(last) ? last : null;
}

// ---- Budget Bulletin, Schedule IV ----

export interface ScheduleRow {
  page: number;
  /** The bill that makes the appropriation ("H1924", "S3071"). */
  bill: string;
  /** The agency or line as printed. */
  label: string;
  /** The heading printed above it with no figures ("Supreme Court"), when the line is indented under one. */
  parent: string | null;
  /** The section heading in capitals it falls under ("JUDICIARY AND JUSTICE", "REAPPROPRIATIONS FROM FY 2026"). */
  section: string;
  /** General Funds, State Support Special Funds, Federal Funds, Other Funds, Total Appropriations. */
  figures: [string, string, string, string, string];
}

export interface ScheduleIV {
  rows: ScheduleRow[];
  total: { page: number; label: string; figures: [string, string, string, string, string] };
}

export const SCHEDULE_IV_COLUMNS = [
  "General Funds",
  "State Support Special Funds",
  "Special Funds: Federal Funds",
  "Special Funds: Other Funds",
  "Total Appropriations",
] as const;

const SCHEDULE_ROW = new RegExp(
  String.raw`^(\S{4,6})?(\s+)(.*?)\s+(${FIG})\s+(${FIG})\s+(${FIG})\s+(${FIG})\s+(${FIG})\s*$`,
);

/**
 * Schedule IV's rows, from the pages that print it. Rows with a bill number are appropriations;
 * rows headed TOTAL are the schedule's own subtotals and are not returned; the last of them,
 * TOTAL STATE APPROPRIATIONS, is the schedule's total. The appropriation rows must add up to it
 * in every column.
 */
export function readScheduleIV(fy: number, pages: { page: number; text: string }[]): ScheduleIV {
  const rows: ScheduleRow[] = [];
  let total: ScheduleIV["total"] | null = null;
  let section = "";
  let parent: { label: string; indent: number } | null = null;
  for (const { page, text } of pages) {
    const lines = clean(text).split("\n");
    const title = new RegExp(String.raw`Fiscal Year ${fy} Total State Appropriations`);
    if (!lines.some((l) => /^\s*Schedule IV\s*$/.test(l)) || !lines.some((l) => title.test(l)))
      throw new Error(`page ${page} is not Schedule IV for fiscal year ${fy}`);
    const header = lines.findIndex((l) => /^Bill No\.\s+Agency Name\s+General Funds/.test(l));
    if (header < 0) throw new Error(`page ${page}: no Schedule IV column header`);
    for (const line of lines.slice(header + 1)) {
      if (line.trim() === "" || /^\s*\d{1,3}\s*$/.test(line)) continue;
      const m = SCHEDULE_ROW.exec(line);
      if (!m) {
        const t = line.trim();
        const indent = line.length - line.trimStart().length;
        if (/^[A-Z0-9 ,&'()./-]+$/.test(t) && /[A-Z]{3}/.test(t)) {
          section = t;
          parent = null;
        } else parent = { label: t, indent };
        continue;
      }
      const label = capture(m, 3).trim();
      const figures = firstItems(m.slice(4, 9), 5);
      if (/^TOTAL\b/.test(label)) {
        if (m[1]) throw new Error(`page ${page}: a total row with a bill number: ${line}`);
        if (label === "TOTAL STATE APPROPRIATIONS") total = { page, label, figures };
        parent = null;
        continue;
      }
      if (!m[1]) throw new Error(`page ${page}: a row with no bill number: ${line}`);
      const indent = capture(m, 2).length;
      // An indented row sits under the heading printed above it (pdftotext keeps the indent).
      const under = parent !== null && indent > 1 ? parent.label : null;
      rows.push({ page, bill: m[1], label, parent: under, section, figures });
    }
  }
  if (!total) throw new Error(`Schedule IV for ${fy}: no TOTAL STATE APPROPRIATIONS row`);
  for (let c = 0; c < 5; c++) {
    const sum = rows.reduce((acc, r) => acc + amountOf(itemAt(r.figures, c)), 0);
    const printed = amountOf(itemAt(total.figures, c));
    if (sum !== printed)
      throw new Error(
        `Schedule IV for ${fy}: ${SCHEDULE_IV_COLUMNS[c]} rows add up to ${sum}, the total is ${printed}`,
      );
  }
  for (const r of rows) {
    const [g, s, f, o, t] = firstItems(r.figures.map(amountOf), 5);
    if (g + s + f + o !== t) throw new Error(`Schedule IV ${fy}: ${r.label} does not add across`);
  }
  return { rows, total };
}

// ---- Joint Legislative Budget Committee, Budget Recommendation (LBOIS report) ----

export const LBR_FUNDS = ["GF", "SSSF", "State Support", "OSF", "TOT"] as const;
export type LbrFund = (typeof LBR_FUNDS)[number];

export interface LbrEntry {
  page: number;
  name: string;
  /** The heading in capitals the agency is listed under ("JUDICIARY AND JUSTICE"). */
  section: string;
  /** Each fund row's figure in the budget year's LBR column, as printed, and the label printed for SSSF ("SSS" in older reports). */
  /** A fund's figure as printed; a fund the agency doesn't print is missing. */
  figures: Partial<Record<LbrFund, string>>;
  sssLabel: string;
}

export interface LbrReport {
  agencies: LbrEntry[];
  grand: LbrEntry;
  /** The column header as printed ("2027 LBR"). */
  column: string;
}

const LBR_ROW = new RegExp(
  String.raw`^(.*?)\s+(GF|SSSF|SSS|State Support|OSF|TOT)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d,]+)\s+(-?[\d.]+)\s*$`,
);

/**
 * The report's agencies, each with its five fund rows in the "<yyyy> LBR" column (the fourth
 * figure: actual, estimated, requested, LBR, change, percent). "Total ..." groups are the report's
 * own subtotals and are skipped; "Grand Totals" closes it. Every agency's GF, SSSF and OSF add to
 * its TOT and GF plus SSSF to its State Support; the agencies add up to the Grand Totals in every
 * row.
 */
export function readLbr(fy: number, pages: { page: number; text: string }[]): LbrReport {
  const column = `${fy} LBR`;
  const agencies: LbrEntry[] = [];
  let grand: LbrEntry | null = null;
  let current: LbrEntry | null = null;
  let section = "";
  let inGrand = false;
  for (const { page, text } of pages) {
    const lines = clean(text).split("\n");
    const header = lines.findIndex((l) =>
      new RegExp(
        String.raw`${fy - 2} Actual\s+${fy - 1} Estimated\s+${fy} Requested\s+${fy} LBR\s+Amount`,
      ).test(l),
    );
    if (header < 0) throw new Error(`page ${page}: no "${column}" column header`);
    if (!lines.some((l) => l.includes("Legislative Budget Committee Recommendations")))
      throw new Error(
        `page ${page} is not the Legislative Budget Committee Recommendations report`,
      );
    for (const line of lines.slice(header + 1)) {
      const t = line.trim();
      if (t === "") continue;
      if (t === "Grand Totals") {
        inGrand = true;
        current = null;
        continue;
      }
      const m = LBR_ROW.exec(line);
      if (!m) {
        if (/LBOIS_|^\d{1,2}\/\d{1,2}\/\d{4}\s+Page \d+/.test(t)) continue;
        if (/^[A-Z0-9 ,&'()./-]+$/.test(t)) section = t;
        else if (
          /^(Part I+|PART I+)\b|^Agriculture and Economic Dev$|^Special Fund Appropriation/.test(t)
        )
          section = t;
        else throw new Error(`page ${page}: unread line "${t}"`);
        continue;
      }
      const label = capture(m, 1).trim();
      const printed = capture(m, 2);
      const fund = printed === "SSS" ? "SSSF" : oneOf(printed, LBR_FUNDS, "a fund");
      const lbr = capture(m, 6);
      if (fund === "GF") {
        const entry: LbrEntry = {
          page,
          name: label,
          section,
          figures: {},
          sssLabel: "SSSF",
        };
        entry.figures.GF = lbr;
        if (inGrand) {
          if (label !== "") throw new Error(`page ${page}: unexpected row after Grand Totals`);
          grand = entry;
          current = entry;
        } else if (/^Total\b/.test(label)) current = null;
        else {
          if (label === "") throw new Error(`page ${page}: an agency with no name`);
          agencies.push(entry);
          current = entry;
        }
        continue;
      }
      if (current) {
        if (current.figures[fund] !== undefined)
          throw new Error(`page ${page}: ${current.name} prints ${fund} twice`);
        current.figures[fund] = lbr;
        if (printed === "SSS") current.sssLabel = "SSS";
      }
    }
  }
  if (!grand) throw new Error(`fiscal year ${fy} LBR: no Grand Totals`);
  const v = (e: LbrEntry, f: LbrFund) => {
    const s = e.figures[f];
    if (s === undefined) throw new Error(`${e.name || "Grand Totals"}: no ${f} row`);
    return amountOf(s);
  };
  for (const e of [...agencies, grand]) {
    if (v(e, "GF") + v(e, "SSSF") !== v(e, "State Support"))
      throw new Error(`${e.name || "Grand Totals"}: GF and SSSF do not add to State Support`);
    if (v(e, "State Support") + v(e, "OSF") !== v(e, "TOT"))
      throw new Error(`${e.name || "Grand Totals"}: State Support and OSF do not add to TOT`);
  }
  for (const f of LBR_FUNDS) {
    const sum = agencies.reduce((acc, e) => acc + v(e, f), 0);
    if (sum !== v(grand, f))
      throw new Error(
        `fiscal year ${fy} LBR: agencies' ${f} add up to ${sum}, Grand Totals print ${v(grand, f)}`,
      );
  }
  return { agencies, grand, column };
}

// ---- Governor's Executive Budget Recommendation ----

export interface EbrRow {
  page: number;
  name: string;
  /** Prior year appropriated, budget year EBR, change (as printed). */
  figures: [string, string, string];
}

const EBR_ROW = new RegExp(
  String.raw`^\s*(.*?)\s+(${FIG})\s+(${FIG})\s+(${FIG})\s+(-?[\d.]+%|n/a)\s*$`,
);

/**
 * The EBR's agency rows ("State Support Funds Only") down to "Total State Support Agencies".
 * Subtotals ("Subtotal Legislative", "Total Legislative", "IHL - Subtotal") are skipped; the
 * agencies must add up to the printed total in the EBR column.
 */
export function readEbr(pages: { page: number; text: string }[]): {
  rows: EbrRow[];
  total: EbrRow;
} {
  const rows: EbrRow[] = [];
  let total: EbrRow | null = null;
  for (const { page, text } of pages) {
    const lines = clean(text).split("\n");
    if (!lines.some((l) => l.includes("State Support Funds Only")))
      throw new Error(`page ${page} is not the EBR's State Support table`);
    const header = lines.findIndex((l) => /^Agencies \/ Budgets\b/.test(l));
    if (header < 0) throw new Error(`page ${page}: no "Agencies / Budgets" header`);
    for (const line of lines.slice(header + 1)) {
      const m = EBR_ROW.exec(line);
      if (!m) continue;
      const name = capture(m, 1).trim();
      const figures: [string, string, string] = [capture(m, 2), capture(m, 3), capture(m, 4)];
      if (name === "Total State Support Agencies") {
        total = { page, name, figures };
        break;
      }
      if (/^(Sub)?[Tt]otal\b/.test(name) || name.endsWith("Subtotal")) continue;
      rows.push({ page, name, figures });
    }
    if (total) break;
  }
  if (!total) throw new Error("EBR: no Total State Support Agencies row");
  const sum = rows.reduce((acc, r) => acc + amountOf(r.figures[1]), 0);
  if (sum !== amountOf(total.figures[1]))
    throw new Error(`EBR: agencies add up to ${sum}, the total is ${amountOf(total.figures[1])}`);
  return { rows, total };
}

// ---- JLBC's State General Fund Revenue Estimate (millions, FY 2022 to 2024 memoranda) ----

export interface RevenueEstimate {
  /** The budget year's column header as printed over two lines ("FY24 Nov. Estimate"). */
  header: string;
  /** Sources in the budget year's column, as printed (millions to one decimal); a dash is "-". */
  rows: { label: string; figure: string }[];
  total: { label: string; figure: string };
}

const MILLIONS = String.raw`(?:\$\s*)?([\d,]+\.\d|-)`;
const REVENUE_ROW = new RegExp(
  String.raw`^(.*?)\s+${MILLIONS}\s+(-?[\d.]+%)\s+${MILLIONS}\s+(-?[\d.]+%)\s+${MILLIONS}\s+(-?[\d.]+%)\s*$`,
);

/** A figure in millions to one decimal, as whole dollars (a dash is 0). */
export function millionsOf(figure: string): number {
  if (figure === "-") return 0;
  if (!/^[\d,]+\.\d$/.test(figure)) throw new Error(`not a figure in millions: ${figure}`);
  return Math.round(Number(figure.replace(/,/g, "")) * 10) * 100_000;
}

/**
 * The Committee's table of the General Fund revenue estimate by source: the sources' budget-year
 * figures (the third of three columns), without the two subtotals, down to "Total General Fund".
 * A label printed over two lines is joined. The sources must add up to each subtotal and the two
 * subtotals to the total, within the table's rounding (0.05 million a figure).
 */
export function readRevenueEstimate(fy: number, text: string): RevenueEstimate {
  const lines = clean(text).split("\n");
  const start = lines.findIndex((l) => /^\s*State General Fund Revenue Estimate\s*$/.test(l));
  if (start < 0) throw new Error("no State General Fund Revenue Estimate table");
  const yy = String(fy).slice(2);
  const headerLine = lines.findIndex(
    (l, i) => i > start && new RegExp(`\\bFY${yy}\\s+(/\\s+)?% over/under\\s*$`).test(l),
  );
  const est = lines[headerLine + 1]?.match(/Nov\. Est(?:imate|\.)/)?.[0];
  if (headerLine < 0 || !est) throw new Error(`no "FY${yy} ... Nov. Est" column header`);
  const rows: RevenueEstimate["rows"] = [];
  const subtotals: number[] = [];
  let group: number[] = [];
  let total: RevenueEstimate["total"] | null = null;
  let pending = "";
  for (const line of lines.slice(headerLine + 2)) {
    const t = line.trim();
    if (t === "") continue;
    const m = REVENUE_ROW.exec(line);
    if (!m) {
      if (t === "Other Than Department of Revenue") continue;
      pending = pending ? `${pending} ${t}` : t;
      continue;
    }
    const label = `${pending} ${capture(m, 1).trim()}`.trim();
    pending = "";
    const figure = capture(m, 6);
    if (label === "Total General Fund") {
      total = { label, figure };
      break;
    }
    if (/^Total (Dept\. of Revenue|Other Than DOR)$/.test(label)) {
      const printed = millionsOf(figure);
      const sum = group.reduce((a, b) => a + b, 0);
      if (Math.abs(sum - printed) > 50_000 * (group.length + 1))
        throw new Error(`${label}: sources add up to ${sum}, the subtotal is ${printed}`);
      subtotals.push(printed);
      group = [];
      continue;
    }
    rows.push({ label, figure });
    group.push(millionsOf(figure));
  }
  if (!total || subtotals.length !== 2) throw new Error("revenue estimate: no subtotals or total");
  if (Math.abs(itemAt(subtotals, 0) + itemAt(subtotals, 1) - millionsOf(total.figure)) > 150_000)
    throw new Error("revenue estimate: the subtotals do not add to Total General Fund");
  return { header: `FY${yy} ${est}`, rows, total };
}

// ---- one-column statements ----

/** The one line of a page matching `row`, and its last figure. */
export function statementFigure(text: string, row: RegExp): { label: string; figure: string } {
  const lines = clean(text)
    .split("\n")
    .filter((l) => row.test(l));
  if (lines.length !== 1) throw new Error(`${lines.length} lines match ${row}, expected 1`);
  const line = itemAt(lines, 0).trim();
  const m = new RegExp(String.raw`^(.*?)\s+\$?\s*(${FIG})\s*$`).exec(line);
  if (!m) throw new Error(`no figure on "${line}"`);
  return {
    label: capture(m, 1)
      .replace(/\s+\$$/, "")
      .trim(),
    figure: capture(m, 2),
  };
}
