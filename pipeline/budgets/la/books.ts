// Readers for Louisiana's budget documents (place file: ./22.ts). Each reader takes the text of one
// page (pdftotext -layout) or of one HTML page, finds what the place file asks for, and refuses
// anything it does not recognise, so a changed layout stops the place instead of misreading it.
//
// - The Office of Planning and Budget (OPB) prints the same statewide tables in the Governor's
//   Executive Budget and in the State Budget (the budget as enacted): "State General Fund -
//   Appropriations and Requirements" and "Total Means of Financing - Appropriations and
//   Requirements" (one page; FY 2022 and 2023 split each over two pages, "General Operating
//   Appropriations" and "Other Appropriations"), the "Comparative Statement" (means of financing,
//   in millions) and "Statewide State General Fund Revenues and Expenditures" (the Revenue
//   Estimating Conference's forecast).
// - The House Fiscal Division's Statewide Budget Tracker prints the budget at each step of HB 1,
//   including the Governor's line-item vetoes and the enacted result.
// - The Legislature's bill page for HB 1 lists the bill's history (prefiling, committee reports,
//   votes, the Governor's signature, the effective date).
import type { BudgetLine, BudgetTable, BudgetValue } from "../../../schema/budgets.ts";
import { lineOf, type TableMeta } from "../lib/build.ts";

/** pdftotext prints some books' spaces as control characters and their hyphens as "Ǧ" or "‐". */
export function clean(text: string): string {
  // eslint-disable-next-line no-control-regex -- the books print spaces as control characters
  return text.replace(/[\x00-\x08\x0b\x0e-\x1f]/g, " ").replace(/[Ǧ‐]/g, "-");
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** A printed dollar figure: "$1,234", "1,234", "(1,234)", "($1,234)". */
export function dollars(figure: string): number {
  const negative = figure.includes("(");
  const digits = figure.replace(/[$,()]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a dollar figure: ${figure}`);
  return negative ? -Number(digits) : Number(digits);
}

/** A figure printed in millions to one decimal ("$12,512.6"), in whole dollars. */
export function millions(figure: string): number {
  const negative = figure.includes("(");
  const m = /^\(?\$?([\d,]+)\.(\d)\)?$/.exec(figure);
  if (!m) throw new Error(`not a figure in millions: ${figure}`);
  const tenths = Number(`${(m[1] as string).replace(/,/g, "")}${m[2] as string}`);
  return (negative ? -tenths : tenths) * 100_000;
}

// ---- OPB: Appropriations and Requirements ----

const MONEY = String.raw`\(?\$?[\d,]+\)?`;
const PERCENT = String.raw`\(?-?[\d.]+\)?%?\)?|[-–—]`;
const APPROPRIATION_ROW = new RegExp(
  String.raw`^(\S.*?)\s+(${MONEY})\s+(${MONEY})\s+(${MONEY})(?:\s+(${PERCENT}))?$`,
);
/** The column header's last line: "as of 12/01/25   FY 2026-2027   EOB   Change". */
const APPROPRIATION_HEADER = /as of\s+12\/0?1\/\d{2}\b/;
const APPROPRIATION_TOTAL = /^(Grand Total|Total State Appropriation)$/;
/** The subtotal of the General Appropriation Act's schedules, printed inside the table. */
const APPROPRIATION_SUBTOTAL = /^Total General Operating Appropriations?$/;
/** Folios and running footers: "31", "State Budget [FY 2026-2027]   31", "32   STATE BUDGET FY2021 - 2022". */
const FOOTER =
  /^(\d{1,3}|\d{1,3}\s+(State|Executive|STATE|EXECUTIVE) (Budget|BUDGET).*|(State|Executive) Budget \[FY [\d-]+\]\s+\d{1,3})$/;

export interface AppropriationRow {
  label: string;
  /** Existing operating budget, budget year, change, as printed. */
  eob: number;
  year: number;
  change: number;
  percent: string;
  line: number;
}

/**
 * The rows of one page of an Appropriations and Requirements table, after its column header: each
 * department or other appropriation, then the table's total (last), unless `continues` (the table
 * goes on to the next page). The subtotal of the General Appropriation Act is passed over. Any other
 * line is refused.
 */
export function appropriationRows(
  pageText: string,
  continues: boolean,
): { rows: AppropriationRow[]; total: AppropriationRow | null } {
  const lines = clean(pageText).split("\n");
  const start = lines.findIndex((l) => APPROPRIATION_HEADER.test(l));
  if (start < 0) throw new Error("the table's column header (as of 12/01/..) is not on the page");
  const rows: AppropriationRow[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const text = (lines[i] as string).trim();
    if (text === "" || FOOTER.test(text)) continue;
    const m = APPROPRIATION_ROW.exec(text);
    if (!m) throw new Error(`line ${i + 1} ("${text}") is not a row of the table`);
    const row: AppropriationRow = {
      label: collapse(m[1] as string),
      eob: dollars(m[2] as string),
      year: dollars(m[3] as string),
      change: dollars(m[4] as string),
      percent: m[5] ?? "",
      line: i + 1,
    };
    if (APPROPRIATION_SUBTOTAL.test(row.label)) continue;
    if (APPROPRIATION_TOTAL.test(row.label)) {
      if (continues) throw new Error(`the table's total is on a page it should continue from`);
      return { rows, total: row };
    }
    rows.push(row);
  }
  if (!continues) throw new Error("the table's total row (Grand Total) is not on the page");
  return { rows, total: null };
}

/** The table's title as printed above it ("Total Means of Finance - Appropriations and Requirements"). */
export function appropriationTitle(pageText: string): string {
  const titles = clean(pageText)
    .split("\n")
    .map(collapse)
    .filter((l) =>
      /^(State General Fund|Total Means of Financ(e|ing)) - (Appropriations and Requirements|General Operating Appropriations|Other Appropriations)$/.test(
        l,
      ),
    );
  const title = titles[0];
  if (title === undefined) throw new Error("the table's title is not on the page");
  return title;
}

export interface Page {
  page: number;
  pageLabel: string;
}

/**
 * An Appropriations and Requirements table, budget-year column only, over one or two pages. A row
 * printing zero is left out (no appropriation that year).
 */
export function appropriationTable(
  pageText: (page: number) => string,
  meta: Omit<TableMeta, "page" | "pageLabel" | "title"> & { pages: Page[]; columnLabel: string },
): BudgetTable {
  const lines: BudgetLine[] = [];
  let total: BudgetValue | null = null;
  const titles: string[] = [];
  for (const [i, p] of meta.pages.entries()) {
    const text = pageText(p.page);
    const last = i === meta.pages.length - 1;
    const read = appropriationRows(text, !last);
    const pageTitle = appropriationTitle(text);
    titles.push(pageTitle);
    const pageMeta: TableMeta = { ...meta, page: p.page, pageLabel: p.pageLabel, title: pageTitle };
    for (const row of read.rows)
      if (row.year !== 0) lines.push(lineOf(pageMeta, row.label, row.year, meta.columnLabel));
    if (read.total) {
      const t = lineOf(pageMeta, read.total.label, read.total.year, meta.columnLabel);
      total = { amount: t.amount, receipt: t.receipt };
    }
  }
  if (!total) throw new Error(`${meta.id}: no total row`);
  return {
    id: meta.id,
    measure: meta.measure,
    scope: meta.scope,
    dimension: meta.dimension,
    basisKey: meta.basisKey,
    precision: meta.precision,
    title: titles.join("; "),
    total,
    lines,
  };
}

// ---- OPB: Comparative Statement (means of financing, in millions) ----

const MILLIONS = String.raw`\(?\$[\d,]+\.\d\)?`;
const COMPARATIVE_ROW = new RegExp(
  String.raw`^(\S.*?)\s+(${MILLIONS})\s+(${MILLIONS})\s+(${MILLIONS})$`,
);

export interface ComparativeRow {
  /** The label as printed, without its footnote marker. */
  label: string;
  /** The budget year's figure (the third column), in whole dollars. */
  amount: number;
}

/**
 * The REVENUE block of the Comparative Statement: each means of financing and TOTAL FUNDS
 * AVAILABLE, budget-year column (the third). `column` is the budget-year header's first line as the
 * place file expects it ("APPROPRIATED" or "EXECUTIVE BUDGET"); `year` is "2026-2027".
 */
export function comparativeRevenue(
  pageText: string,
  column: "APPROPRIATED" | "EXECUTIVE BUDGET",
  year: string,
): { rows: ComparativeRow[]; total: ComparativeRow } {
  const text = clean(pageText);
  const flat = text.replace(/\s+/g, "");
  if (!flat.includes(`FY${year}(3)`))
    throw new Error(`the Comparative Statement is not for FY ${year}`);
  const header = text.split("\n").find((l) => /\bEXISTING\b/.test(l) || /\bACTUAL\b/.test(l));
  const headerBlock = text.slice(0, text.search(/^\s*REVENUE\s*$/m));
  const words = column.split(" ");
  if (!header || !words.every((w) => new RegExp(`\\b${w}\\b`).test(headerBlock)))
    throw new Error(`the Comparative Statement's budget-year column is not headed ${column}`);
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^\s*REVENUE\s*$/.test(l));
  if (start < 0) throw new Error("the Comparative Statement has no REVENUE block");
  const rows: ComparativeRow[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const t = (lines[i] as string).trim();
    if (t === "") continue;
    const m = COMPARATIVE_ROW.exec(t);
    if (!m) throw new Error(`line ${i + 1} ("${t}") is not a row of the REVENUE block`);
    const label = collapse((m[1] as string).replace(/(\s*\(\d{1,2}\))+$/, ""));
    const row = { label, amount: millions(m[4] as string) };
    if (/^TOTAL ?FUNDS ?AVAILABLE$/.test(label)) return { rows, total: row };
    rows.push(row);
  }
  throw new Error("the REVENUE block has no TOTAL FUNDS AVAILABLE row");
}

// ---- OPB: Statewide State General Fund Revenues and Expenditures ----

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

export interface GeneralFundRevenue {
  /** The total row's label as printed, spaces restored. */
  label: string;
  amount: number;
  /** The Revenue Estimating Conference meeting whose forecast it is (ISO date). */
  conference: string;
  /** "Transfer of vetoed items to the Overcollections Fund - Act 636 of 2026", where printed. */
  vetoedTransfer: { label: string; amount: number } | null;
}

/**
 * The page's TOTAL STATE GENERAL FUND REVENUES (or ... REVENUES ESTIMATED), the date of the Revenue
 * Estimating Conference forecast it states, and any transfer of vetoed items listed under the
 * page's other requirements.
 */
export function generalFundRevenue(pageText: string): GeneralFundRevenue {
  const text = clean(pageText);
  const totals = text
    .split("\n")
    .map((l) =>
      /^\s*(TOTAL\s*STATE\s*GENERAL\s*FUND\s*REVENUES(\s*ESTIMATED)?)\s+\$([\d,]+)\s*$/.exec(l),
    )
    .filter((m): m is RegExpExecArray => m !== null);
  const total = totals[0];
  if (totals.length !== 1 || !total)
    throw new Error(`${totals.length} TOTAL STATE GENERAL FUND REVENUES rows, expected 1`);
  const flat = text.replace(/\s+/g, "");
  let conference: string | null = null;
  // The figure may be printed between "REC as of" and the date's line ("REC as of $12,079,900,000 5/9/2024").
  const numeric = /RECasof(?:\$[\d,]+?(?=\d{1,2}\/))?(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(flat);
  const named = /(?:REC|RevenueEstimatingConference)asof([A-Z][a-z]+)(\d{1,2}),(\d{4})/.exec(flat);
  if (numeric)
    conference = `${numeric[3]}-${(numeric[1] as string).padStart(2, "0")}-${(numeric[2] as string).padStart(2, "0")}`;
  else if (named) {
    const month = MONTHS.indexOf(named[1] as string) + 1;
    if (month === 0) throw new Error(`unknown month ${named[1]}`);
    conference = `${named[3]}-${String(month).padStart(2, "0")}-${(named[2] as string).padStart(2, "0")}`;
  }
  if (!conference)
    throw new Error("the page does not date its Revenue Estimating Conference forecast");
  const label = (total[1] as string)
    .replace(/\s+/g, "")
    .replace(/^TOTALSTATEGENERALFUNDREVENUES/, "TOTAL STATE GENERAL FUND REVENUES")
    .replace(/ESTIMATED$/, " ESTIMATED");
  const vetoLines = text
    .split("\n")
    .map((l) => /^\s*(Transfer\s*of\s*vetoed\s*items.*?)\s+\$([\d,]+)\s*$/i.exec(l))
    .filter((m): m is RegExpExecArray => m !== null);
  const veto = vetoLines[0];
  return {
    label,
    amount: dollars(total[3] as string),
    conference,
    vetoedTransfer: veto
      ? { label: (veto[1] as string).trim(), amount: dollars(veto[2] as string) }
      : null,
  };
}

// ---- House Fiscal Division: Statewide Budget Tracker ----

export interface TrackerRow {
  label: string;
  /** The State General Fund column (the first figure). */
  generalFund: number;
}

/** The first non-empty lines of a tracker page, which name the step ("Line Item Veto", "Enacted"). */
export function trackerHeading(pageText: string): string {
  return collapse(
    clean(pageText)
      .split("\n")
      .filter((l) => l.trim() !== "")
      .slice(0, 2)
      .join(" "),
  );
}

/** Every row of a tracker page that prints figures ("$ 12,067,768,287" or "$ -"), State General Fund column. */
export function trackerRows(pageText: string): { rows: TrackerRow[]; grandTotal: number } {
  const rows: TrackerRow[] = [];
  let grandTotal: number | null = null;
  for (const l of clean(pageText).split("\n")) {
    const m = /^\s*(\S.*?)\s+\$\s*(\(?[\d,]+\)?|-)\s/.exec(l);
    if (!m) continue;
    const label = collapse(m[1] as string);
    const generalFund = m[2] === "-" ? 0 : dollars(m[2] as string);
    if (/^STATE BUDGET GRAND TOTAL$/.test(label)) grandTotal = generalFund;
    else rows.push({ label, generalFund });
  }
  if (grandTotal === null) throw new Error("the tracker page has no STATE BUDGET GRAND TOTAL");
  return { rows, grandTotal };
}

/**
 * A department's schedule, so the tracker's short names ("Health", "Dept. of Education") meet OPB's
 * ("Louisiana Department of Health", "Department of Education"). Order matters: the more specific
 * words come first. Subtotals have no key.
 */
const SCHEDULES: [RegExp, string][] = [
  [/total|grand/i, ""],
  [/non-appropriated/i, "non-appropriated"],
  [/ancillary/i, "ancillary"],
  [/judicial/i, "judicial"],
  [/legislative/i, "legislative"],
  [/special acts/i, "special-acts"],
  [/capital outlay/i, "capital-outlay"],
  [/other requirements/i, "other-requirements"],
  [/health care services|lsu/i, "lsu-health-care-services"],
  [/higher education/i, "higher-education"],
  [/special schools/i, "special-schools"],
  [/education/i, "education"],
  [/executive/i, "executive"],
  [/veterans/i, "veterans-affairs"],
  [/secretary of state/i, "state"],
  [/attorney general|justice/i, "justice"],
  [/lieutenant/i, "lieutenant-governor"],
  [/treasur/i, "treasury"],
  [/public service/i, "public-service"],
  [/agriculture/i, "agriculture"],
  [/insurance/i, "insurance"],
  [/economic development/i, "economic-development"],
  [/culture/i, "culture-recreation-tourism"],
  [/transportation/i, "transportation"],
  [/corrections/i, "corrections"],
  [/public safety/i, "public-safety"],
  [/youth/i, "youth-services"],
  [/children/i, "children-family-services"],
  [/health/i, "health"],
  [/natural resources|conservation/i, "natural-resources"],
  [/revenue/i, "revenue"],
  [/environmental/i, "environmental-quality"],
  [/workforce|louisiana works/i, "workforce"],
  [/wildlife/i, "wildlife-fisheries"],
  [/civil service/i, "civil-service"],
  [/retirement/i, "retirement"],
  [/preamble/i, "preamble"],
];

/** The schedule a row belongs to, or null for a subtotal; throws for a name it does not know. */
export function scheduleKey(label: string): string | null {
  for (const [pattern, key] of SCHEDULES) if (pattern.test(label)) return key === "" ? null : key;
  throw new Error(`no schedule for "${label}"`);
}

// ---- The Legislature's bill page: HB 1's history ----

export interface HistoryEntry {
  /** "06/18" as printed. */
  mmdd: string;
  chamber: "H" | "S";
  /** The entry as printed, from its date to the end of the matched action. */
  quote: string;
  action: string;
}

/** The entries of the bill page's history (newest first on the page), as printed. */
export function billHistory(htmlText: string): HistoryEntry[] {
  const start = htmlText.indexOf("Action sort history by ascending dates");
  const end = htmlText.indexOf("If you experience any technical difficulties");
  if (start < 0 || end < start) throw new Error("the bill page has no history");
  const body = htmlText.slice(start, end);
  const entry = /(\d\d\/\d\d) ([HS]) (?:\d+ )?/g;
  const found: { at: number; head: RegExpExecArray }[] = [];
  for (let m = entry.exec(body); m; m = entry.exec(body)) found.push({ at: m.index, head: m });
  return found.map(({ at, head }, i) => {
    const raw = body.slice(at, found[i + 1]?.at ?? body.length).trim();
    return {
      mmdd: head[1] as string,
      chamber: head[2] as "H" | "S",
      quote: raw,
      action: raw.slice(head[0].length),
    };
  });
}

export type StepKind =
  | "prefiled"
  | "house-committee"
  | "house-passage"
  | "senate-committee"
  | "senate-passage"
  | "house-final"
  | "senate-conference"
  | "signed"
  | "effective";

const STEPS: { kind: StepKind; chamber: "H" | "S"; action: RegExp }[] = [
  { kind: "prefiled", chamber: "H", action: /^Prefiled\./ },
  {
    kind: "house-committee",
    chamber: "H",
    action: /^Reported (with|without) amendments \(\d+-\d+\)\./,
  },
  {
    kind: "house-passage",
    chamber: "H",
    action:
      /^Read third time by title, (amended, )?roll called on final passage, yeas \d+, nays \d+\./,
  },
  {
    kind: "senate-committee",
    chamber: "S",
    action: /^(Rules suspended\. )?Reported with amendments\./,
  },
  {
    kind: "senate-passage",
    chamber: "S",
    action:
      /^(Rules suspended\. )?(Senate floor amendments read and adopted\. )?Read by title, passed by a vote of \d+ yeas and \d+ nays/,
  },
  {
    kind: "house-final",
    chamber: "H",
    action:
      /^(Read by title, roll called, yeas \d+, nays \d+, Senate amendments concurred in\.|Conference Committee Report read, roll called, yeas \d+, nays \d+\. The Conference Committee Report was adopted\.)/,
  },
  {
    kind: "senate-conference",
    chamber: "S",
    action: /^Conference Committee Report read; adopted by a vote of \d+ yeas and \d+ nays\./,
  },
  {
    kind: "signed",
    chamber: "H",
    action: /^Signed by the Governor( with one or more line-item vetoes)?\. Becomes Act No\. \d+\./,
  },
  { kind: "effective", chamber: "H", action: /^Effective date: \d\d\/\d\d\/\d{4}\./ },
];

export interface Step {
  kind: StepKind;
  /** ISO date: the session's year with the entry's month and day. */
  date: string;
  /** The entry's date, chamber, journal page and the matched action, as printed. */
  quote: string;
  action: string;
}

/**
 * The steps of HB 1 found in the history, each the earliest entry of its kind. A session's entries
 * all fall in its calendar year.
 */
export function billSteps(htmlText: string, year: number): Map<StepKind, Step> {
  const steps = new Map<StepKind, Step>();
  const entries = billHistory(htmlText).reverse();
  for (const e of entries)
    for (const s of STEPS) {
      if (s.chamber !== e.chamber || steps.has(s.kind)) continue;
      const m = s.action.exec(e.action);
      if (!m) continue;
      const head = e.quote.slice(0, e.quote.length - e.action.length);
      const [mm, dd] = e.mmdd.split("/");
      steps.set(s.kind, {
        kind: s.kind,
        date: `${year}-${mm}-${dd}`,
        quote: `${head}${m[0]}`.trim(),
        action: m[0],
      });
    }
  return steps;
}

/** The highest veto number in a veto message ("Veto No. 31: Delete Lines ..."). */
export function vetoCount(text: string): number {
  const numbers = [...clean(text).matchAll(/Veto No\.?\s*(\d+)\s*:?/g)].map((m) => Number(m[1]));
  if (numbers.length === 0) throw new Error("the veto message numbers no vetoes");
  return Math.max(...numbers);
}

/** The act a House Fiscal Division supplemental summary covers ("Act 170", "HB 782"). */
export function supplementalAct(pageText: string): string {
  const m = /^\s*((Act|HB) \d+)\s*:/m.exec(clean(pageText));
  if (!m) throw new Error("the supplemental summary names no act or bill");
  return m[1] as string;
}
