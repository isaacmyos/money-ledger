import { capture, itemAt, must } from "../../../shared/must.ts";
// Readers for Montana's budget documents, on page text as pdftotext -layout prints it:
// - the Legislative Fiscal Division's (LFD) agency summary tables, "Agency Actuals and Budget
//   Comparison" and "Agency Base Budget Comparison", one per agency, in the Budget Analysis (the
//   Governor's request) and the Fiscal Report (the budget the Legislature adopted);
// - the Fiscal Report's revenue table "HJ 2 Estimate Plus Legislation Impacts", read by column
//   position (some rows print figures in only some columns);
// - the Fiscal Report's "Biennial Comparison" (HB 2 by fund, $ millions, for the biennium);
// - the Governor's "HB2 All Funds Summary" (a pivot table of agencies, programs and funds).
// Each reader returns figures as printed; the place file (30.ts) decides which column it wants and
// checks that the column headers say what it expects.

/**
 * A printed figure: "1,234", "$1,234", "(1,234)", "($1,234)", "12.5%", "(2.1%)", ".30", or a dash.
 * Parentheses must open and close ("2026)" closing a label's parenthesis is not a figure).
 */
const NUMBER = String.raw`(\d[\d,]*(\.\d+)?|\.\d+)`;
const FIGURE = new RegExp(String.raw`^(\(-?${NUMBER}%?\)|-?${NUMBER}%?|[-–—])$`);

const isFigure = (word: string) => FIGURE.test(word.replace(/\$/g, ""));

/** A printed figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function figureAmount(printed: string): number | null {
  const text = printed.replace(/\$/g, "").replace(/%/g, "");
  if (/^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${printed}`);
  return negative ? -Number(digits) : Number(digits);
}

/**
 * A label and the figures printed after it (at most `max`, taken from the right). "$" standing
 * apart is dropped. `max` keeps a label ending in a number ("Subtotal HB 2") whole.
 */
export function splitRow(
  line: string,
  max = Number.POSITIVE_INFINITY,
): { label: string; figures: string[] } {
  const words = line
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$" && w !== "");
  const figures: string[] = [];
  while (figures.length < max && words.length > 0 && isFigure(itemAt(words, words.length - 1)))
    figures.unshift(must(words.pop(), "an item of words").replace(/\$/g, ""));
  return { label: words.join(" "), figures };
}

/** The printed page number in an LFD footer ("LFD Fiscal Report   A-3   2027 Biennium"). */
export function lfdFolio(text: string): string | null {
  const m = /LFD (?:Fiscal Report|Budget Analysis)\s+([A-F]-\d+)\s+20\d\d Biennium/.exec(text);
  return m?.[1] ?? null;
}

export interface AgencyTable {
  /** The agency's five-digit code and name, from the page header ("58010 - Department of Revenue"). */
  code: string;
  agency: string;
  /** Column group words of the upper header line ("Actuals", "Approp.", "Legislative"...). */
  groups: string[];
  /** Column years of the lower header line ("Fiscal 2026", "FY 2026", "Amount", "Percent"). */
  columns: string[];
  /** Each row's figures as printed ($ dropped), by row label. */
  rows: Map<string, string[]>;
  folio: string | null;
}

const GROUP_WORDS =
  /Actuals|Approp\.|Legislative|Request(?:ed Budget)?|Base Budget|Adopted Budget|Biennium Change from Base|Executive/g;
const COLUMN_WORDS = /(?:Fiscal|FY) 20\d\d|Amount|Percent/g;

/**
 * The agency summary table titled `title` on one page: the line printing the title exactly, with
 * the "Budget Item" header line within the next four lines (the same words also head the section
 * above the table, without a header). Rows run to "Total OTO" ("Total One-Time-Only").
 */
export function readAgencyTable(text: string, title: string): AgencyTable {
  const lines = text.split("\n");
  const header = lines.find((l) => l.trim() !== "" && l.trim() !== "&nbsp;") ?? "";
  const who = /^\s*(\d{5}) - (.+?)(?:\s{2,}\S.*)?$/.exec(header);
  if (!who) throw new Error(`no agency header ("12345 - Name") on the page: "${header.trim()}"`);
  const starts = lines
    .map((l, i) => ({ l, i }))
    .filter(
      ({ l, i }) =>
        l.trim() === title && lines.slice(i + 1, i + 5).some((x) => /^\s*Budget Item\b/.test(x)),
    );
  if (starts.length !== 1)
    throw new Error(`${who[1]}: ${starts.length} tables titled "${title}" on the page, expected 1`);
  const at = itemAt(starts, 0).i;
  const itemLine = lines.findIndex((l, i) => i > at && /^\s*Budget Item\b/.test(l));
  const groupLine = lines
    .slice(at + 1, itemLine)
    .filter((l) => l.trim() !== "")
    .join(" ");
  const groups = [...groupLine.matchAll(GROUP_WORDS)].map((m) => m[0]);
  const columns = [...itemAt(lines, itemLine).matchAll(COLUMN_WORDS)].map((m) => m[0]);
  const rows = new Map<string, string[]>();
  let closed = false;
  for (const line of lines.slice(itemLine + 1, itemLine + 45)) {
    if (line.trim() === "") continue;
    const { label, figures } = splitRow(line);
    if (figures.length > 0 && label !== "" && !rows.has(label)) rows.set(label, figures);
    if (/^Total (OTO|One-Time-Only)$/.test(label)) {
      closed = true;
      break;
    }
  }
  if (!closed) throw new Error(`${who[1]}: "${title}" does not close with a Total OTO row`);
  return {
    code: capture(who, 1),
    agency: capture(who, 2).trim(),
    groups,
    columns,
    rows,
    folio: lfdFolio(text),
  };
}

/** Figure `index` (0-based) of row `label`, which must print exactly `count` figures. */
export function agencyFigure(
  table: AgencyTable,
  label: string,
  index: number,
  count: number,
): string | null {
  const figures = table.rows.get(label);
  if (!figures) return null;
  if (figures.length !== count)
    throw new Error(
      `${table.code} ${table.agency}: row "${label}" prints ${figures.length} figures, expected ${count}`,
    );
  return itemAt(figures, index);
}

export interface ColumnRow {
  label: string;
  /** The figure printed under the column, or null where the row prints none there. */
  figure: string | null;
  /** 1-based line within the page. */
  line: number;
}

/**
 * One column of a table whose rows may leave cells empty (the Fiscal Report's revenue tables): the
 * table opens at the line printing `title`, its header is the next line starting with `headerStart`,
 * and a figure belongs to the column when its last character is within four characters of the
 * column heading's last character (headings are about thirteen characters apart). Rows run to the
 * row whose label matches `end`.
 */
export function readColumnByPosition(
  text: string,
  opts: { title: string; headerStart: string; column: string; end: RegExp },
): { group: string; groupLine: string; rows: ColumnRow[] } {
  const lines = text.split("\n");
  const titleAt = lines.findIndex((l) => l.trim() === opts.title);
  if (titleAt < 0) throw new Error(`table "${opts.title}" not found on the page`);
  const headerAt = lines.findIndex(
    (l, i) => i > titleAt && l.trimStart().startsWith(opts.headerStart),
  );
  if (headerAt < 0) throw new Error(`"${opts.title}": no "${opts.headerStart}" header line`);
  const header = itemAt(lines, headerAt);
  const hits = [
    ...header.matchAll(new RegExp(opts.column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")),
  ];
  if (hits.length !== 1)
    throw new Error(`"${opts.title}": ${hits.length} headings "${opts.column}", expected 1`);
  const end = (hits[0]?.index as number) + opts.column.length;
  const near = (line: string) =>
    [...line.matchAll(/\S+/g)].filter((m) => Math.abs(m.index + m[0].length - end) <= 4);
  // The group word over the column ("Estimated", "Actual") on the line above the header.
  const groupWords = near(lines[headerAt - 1] ?? "");
  const group = groupWords.length === 1 ? itemAt(groupWords, 0)[0] : "";
  const rows: ColumnRow[] = [];
  for (let i = headerAt + 1; i < lines.length; i++) {
    const line = itemAt(lines, i);
    if (line.trim() === "") continue;
    const { label } = splitRow(line);
    const words = near(line).filter((m) => isFigure(m[0]));
    if (words.length > 1)
      throw new Error(`"${opts.title}" line ${i + 1}: two figures under ${opts.column}`);
    const figure = words.length === 1 ? itemAt(words, 0)[0].replace(/\$/g, "") : null;
    rows.push({ label, figure, line: i + 1 });
    if (opts.end.test(label)) return { group, groupLine: lines[headerAt - 1] ?? "", rows };
  }
  throw new Error(`"${opts.title}": no row matching ${opts.end}`);
}

/**
 * The Fiscal Report's "Biennial Comparison" ($ millions): the HB 2 rows by fund under the "HB 2"
 * heading, to "Subtotal HB 2", and the figure in the column headed `biennium`
 * ("2027 Biennium"); the appropriation columns come first, followed by two percent changes.
 */
export function readBiennialComparison(
  text: string,
  biennium: string,
): { header: string; rows: { label: string; figure: string; line: number }[] } {
  const lines = text.split("\n");
  const headAt = lines.findIndex((l) =>
    /(20\d\d Biennium\s*){2,}/.test(l.replace(/Biennium(?=20)/g, "Biennium ")),
  );
  if (headAt < 0) throw new Error("Biennial Comparison: no header line naming the biennia");
  const bienniums = [
    ...itemAt(lines, headAt)
      .replace(/Biennium(?=20)/g, "Biennium ")
      .matchAll(/20\d\d Biennium/g),
  ].map((m) => m[0]);
  const index = bienniums.indexOf(biennium);
  if (index < 0) throw new Error(`Biennial Comparison: no column "${biennium}"`);
  const groupLine = lines[headAt - 1] ?? "";
  const appropriated = [...groupLine.matchAll(/Appropriated/g)].length;
  if (appropriated !== bienniums.length)
    throw new Error(
      `Biennial Comparison: ${appropriated} "Appropriated" headings for ${bienniums.length} biennia`,
    );
  const hb2At = lines.findIndex((l, i) => i > headAt && l.trim() === "HB 2");
  if (hb2At < 0) throw new Error('Biennial Comparison: no "HB 2" heading');
  const rows: { label: string; figure: string; line: number }[] = [];
  for (let i = hb2At + 1; i < lines.length; i++) {
    const line = itemAt(lines, i);
    if (line.trim() === "") continue;
    const { label, figures } = splitRow(line, bienniums.length + 2);
    if (figures.length !== bienniums.length + 2)
      throw new Error(
        `Biennial Comparison line ${i + 1}: ${figures.length} figures, expected ${bienniums.length + 2}`,
      );
    rows.push({ label, figure: itemAt(figures, index), line: i + 1 });
    if (label === "Subtotal HB 2") return { header: `Appropriated ${biennium}`, rows };
  }
  throw new Error('Biennial Comparison: no "Subtotal HB 2" row');
}

/** The fund lines of the Governor's HB2 All Funds Summary (its pivot table's innermost rows). */
export const HB2_SUMMARY_FUNDS = new Set([
  "GENERAL FUND",
  "STATE/OTHER SPECIAL REV. FUNDS",
  "FEDERAL SPEC. REV. FUNDS",
  "PROPRIETARY FUNDS",
]);

export interface Hb2SummaryAgency {
  label: string;
  page: number;
  /** The agency row's four figures, as printed. */
  figures: string[];
  /** The fund rows of its programs, for the check that they add up to the agency row. */
  funds: { label: string; figures: string[] }[];
}

/**
 * The Governor's "HB2 All Funds Summary" (pages of pdftotext -layout text, in order): each agency
 * row with its program and fund rows, and the Grand Total. Every row prints four figures (FY 2026
 * actuals, FY 2027 base, FY 2028 and FY 2029 proposed). A row is a program ("PROGRAM 01"), a fund
 * (HB2_SUMMARY_FUNDS) or else an agency.
 */
export function readHb2Summary(pages: string[]): {
  header: string[];
  agencies: Hb2SummaryAgency[];
  grandTotal: { figures: string[]; page: number };
} {
  const first = (pages[0] ?? "").split("\n");
  const headerLine = first.find((l) => l.trimStart().startsWith("Row Labels")) ?? "";
  const header = [...headerLine.matchAll(/\d\d (?:Actuals|Std_Bud_BC|Total Proposed)/g)].map(
    (m) => m[0],
  );
  if (header.length !== 4) throw new Error(`HB2 All Funds Summary: header "${headerLine.trim()}"`);
  const agencies: Hb2SummaryAgency[] = [];
  for (const [p, text] of pages.entries()) {
    for (const line of text.split("\n")) {
      if (line.trim() === "" || line.trimStart().startsWith("Row Labels")) continue;
      if (line.trim() === "HB2 All Funds Summary" || /^PROGRAM \d+$/.test(line.trim())) continue;
      const { label, figures } = splitRow(line, 4);
      if (figures.length !== 4)
        throw new Error(`HB2 All Funds Summary p${p + 1}: "${line.trim()}"`);
      if (label === "Grand Total")
        return { header, agencies, grandTotal: { figures, page: p + 1 } };
      if (HB2_SUMMARY_FUNDS.has(label)) {
        const agency = agencies.at(-1);
        if (!agency) throw new Error(`HB2 All Funds Summary: a fund row before any agency`);
        agency.funds.push({ label, figures });
      } else agencies.push({ label, page: p + 1, figures, funds: [] });
    }
  }
  throw new Error("HB2 All Funds Summary: no Grand Total row");
}

/** The figures of the first line starting with `label` (a total row), right to left. */
export function rowFigures(text: string, label: string): string[] {
  const line = text.split("\n").find((l) => splitRow(l).label === label);
  if (!line) throw new Error(`no row "${label}" on the page`);
  return splitRow(line).figures;
}
