// Readers for Nevada's budget documents. Each reads pdftotext -layout text of a page (or the text
// of a Legislature web page) and returns what it prints, with the line or page each figure is on,
// so the place file (./32.ts) can give every figure a receipt. Nothing here decides which column
// or table a figure comes from: the place file does.
//
// - The Governor's Executive Budget (Governor's Finance Office, Budget Division):
//   - joinWrappedLabels: the "Appropriations and Authorizations by Department" table prints a long
//     department name on two lines, the second below the figures ("STATE DEPARTMENT OF
//     CONSERVATION AND NATURAL" ... "RESOURCES"); the second line is joined to its row so the
//     shared layout parser reads the row whole.
//   - overviewFolio: the "BUDGET OVERVIEW - 17" folio printed at the foot of each summary page.
// - The Legislative Counsel Bureau's Fiscal Analysis Division, Nevada Legislative Appropriations
//   Report:
//   - readSummaryBlocks: the "Summary of Appropriations and Authorizations" (NEBS report BASN510),
//     one block per functional area (its funding sources, TOTAL FOR, Less: INTER-AGENCY TRANSFER
//     and NET rows) and the STATEWIDE block, five figure columns, some left blank.
//   - readPositionRows: the "Legislature(ly) Approved Position Count" table by functional area.
// - Both: statementRow, one row of a Statement of (Projected) Unappropriated General Fund Balance.
// - The Legislature's NELIS pages: readVetoList, the "Bills Vetoed by the Governor" list.
import { figureValue } from "../lib/layout.ts";

type Stage = "proposed" | "adopted";

/**
 * The stage a document's edition names, from the text of its cover or of a page that prints the
 * edition: the Legislative Counsel Bureau's Legislative Appropriations Report is the report on the
 * budget the Legislature approved (adopted); the Executive Budget is the Governor's recommendation
 * (proposed). Anything else is refused.
 */
export function editionStage(text: string): Stage {
  const flat = text.replace(/\s+/g, " ");
  const report = /Legislative Appropriations Report/i.test(flat);
  const executive = /EXECUTIVE BUDGET (19|20)\d{2} ?- ?(19|20)\d{2}/i.test(flat);
  if (report && !executive) return "adopted";
  if (executive && !report) return "proposed";
  throw new Error(
    "the page names neither edition (or both): Executive Budget or Appropriations Report",
  );
}

/** "BUDGET OVERVIEW - 17" or "BUDGET OVERVIEW- 17" at the foot of an Executive Budget page. */
export function overviewFolio(text: string, page: number): string {
  const m = /BUDGET OVERVIEW ?- ?(\d+)/.exec(text);
  return m?.[1] ? `printed page Budget Overview-${m[1]}` : `PDF page ${page}`;
}

/** The last line holding only a page number (the report's folio), or the PDF page. */
export function reportFolio(text: string, page: number): string {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  for (const line of lines.reverse()) {
    const m = /^\s*(\d{1,3})\s*$/.exec(line);
    if (m?.[1]) return `printed page ${m[1]}`;
  }
  return `PDF page ${page}`;
}

/** A figure token: "1,234", "$1,234", "(1,234)", "-2,702,047", "12.5%", or a dash. */
const FIGURE = /^\$?(\(?-?\$?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;
const isFigure = (word: string) => word !== "$" && FIGURE.test(word);

/**
 * Join a label-only line that follows a row of figures onto that row's label, between the start
 * and end of the table (lines matching `start` and `end`). Used where a book wraps a long label
 * below its figures. Only label words in capitals are joined; anything else is left alone.
 */
export function joinWrappedLabels(text: string, start: RegExp, end: RegExp): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let inside = false;
  let lastRow = -1;
  for (const line of lines) {
    if (!inside) {
      out.push(line);
      if (start.test(line)) inside = true;
      continue;
    }
    const words = line
      .trim()
      .split(/\s+/)
      .filter((w) => w !== "");
    const figures = words.filter(isFigure);
    if (
      words.length > 0 &&
      figures.length === 0 &&
      lastRow >= 0 &&
      /^[A-Z&'.,\- ]+$/.test(line.trim())
    ) {
      const row = out[lastRow] ?? "";
      const at = row.search(/\s\$?\(?-?\$?\d/);
      if (at < 0) throw new Error(`cannot place the wrapped label "${line.trim()}"`);
      out[lastRow] = `${row.slice(0, at)} ${line.trim()}${row.slice(at)}`;
      out.push("");
      continue;
    }
    out.push(line);
    if (figures.length > 0) {
      lastRow = out.length - 1;
      const label = words.filter((w) => !isFigure(w) && w !== "$").join(" ");
      if (end.test(label)) inside = false;
    } else if (words.length > 0) lastRow = -1;
  }
  return out.join("\n");
}

/** A figure as a number; a dash is null. */
export function amountOf(figure: string): number | null {
  return figureValue(figure.replace(/\$/g, ""));
}

/** The words of a line, with the offset where each ends. */
function words(line: string): { text: string; end: number }[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({ text: m[0], end: m.index + m[0].length }));
}

/**
 * The figures of the one line of a page whose label matches `row` (a "$" printed apart from its
 * number is dropped). Throws unless exactly one line matches.
 */
export function statementRow(text: string, row: RegExp): { label: string; figures: string[] } {
  const hits = text.split("\n").filter((l) => row.test(l.trim()));
  const line = hits[0];
  if (hits.length !== 1 || line === undefined)
    throw new Error(`${hits.length} lines match ${row}, expected 1`);
  const ws = line
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$");
  const firstFigure = ws.findIndex(isFigure);
  if (firstFigure < 0) throw new Error(`the row ${row} prints no figure`);
  return { label: ws.slice(0, firstFigure).join(" "), figures: ws.slice(firstFigure) };
}

// ---- Summary of Appropriations and Authorizations (BASN510) ----

export interface SummaryRow {
  /** The row label as printed: "GENERAL FUND", "TOTAL FOR ELECTED OFFICIALS", "NET STATEWIDE". */
  label: string;
  /** The five columns' figures as printed; null where the row leaves the column blank. */
  cells: (string | null)[];
  page: number;
}

export interface SummaryBlock {
  /** The block's name as printed above it: "ELECTED OFFICIALS", "STATEWIDE". */
  name: string;
  page: number;
  /** The funding-source rows, in order. */
  sources: SummaryRow[];
  total: SummaryRow;
  lessTransfers: SummaryRow;
  net: SummaryRow;
}

const COLUMNS = 5;
/** The first header line of a Summary page: five fiscal years, "2024-2025 2025-2026 ...". */
const FIVE_YEARS = /^\s*(19|20)\d{2}-(19|20)\d{2}(\s+(19|20)\d{2}-(19|20)\d{2}){4}\s*$/;

/**
 * The column headers of a Summary page, checked against the words the place file expects. The
 * header is three lines above the first block: the fiscal years ("2025-2026"), then "Work Program",
 * "LEGISLATIVELY" or "GOVERNOR", then "APPROVED" or "RECOMMENDS". `expected` lists each column's
 * header as "<year> <words>"; the header's words must be exactly those, line by line, in order.
 */
export function checkSummaryHeader(text: string, expected: string[]): void {
  if (expected.length !== COLUMNS) throw new Error(`expected ${COLUMNS} column headers`);
  const lines = text.split("\n");
  const first = lines.findIndex((l) => FIVE_YEARS.test(l));
  if (first < 0) throw new Error("no Summary column header (five fiscal years) on the page");
  const got = lines.slice(first, first + 4).map((l) =>
    l
      .trim()
      .split(/\s+/)
      .filter((w) => w !== ""),
  );
  const parts = expected.map((h) => {
    const m =
      /^((?:19|20)\d{2}-(?:19|20)\d{2}) (Work Program|LEGISLATIVELY APPROVED|GOVERNOR RECOMMENDS)$/.exec(
        h,
      );
    if (!m?.[1] || !m[2]) throw new Error(`not a Summary column header: "${h}"`);
    const [second, third] = m[2] === "Work Program" ? ["Work Program", ""] : m[2].split(" ");
    return { year: m[1], second: second ?? "", third: third ?? "" };
  });
  const want = [
    parts.map((p) => p.year),
    parts.flatMap((p) => p.second.split(" ")),
    parts.map((p) => p.third).filter((w) => w !== ""),
  ];
  for (const [i, w] of want.entries())
    if ((got[i] ?? []).join(" ") !== w.join(" "))
      throw new Error(
        `Summary header line ${i + 1} reads "${(got[i] ?? []).join(" ")}", expected "${w.join(" ")}"`,
      );
}

/**
 * The blocks of the Summary of Appropriations and Authorizations on the given pages. A row may
 * leave columns blank, so each figure is placed by where it ends: the TOTAL FOR rows print all five
 * columns and give each column's right edge on the page; every other figure must end within two
 * characters of one of them.
 */
export function readSummaryBlocks(pages: { page: number; text: string }[]): SummaryBlock[] {
  const blocks: SummaryBlock[] = [];
  for (const { page, text } of pages) {
    const all = text.split("\n");
    // The rows start below the three header lines (fiscal years; Work Program, LEGISLATIVELY or
    // GOVERNOR; APPROVED or RECOMMENDS).
    const header = all.findIndex((l) => FIVE_YEARS.test(l));
    if (header < 0) throw new Error(`p${page}: no Summary column header`);
    const lines = all.slice(header + 3);
    const edges = columnEdges(lines, page);
    let current: (Partial<SummaryBlock> & { sources: SummaryRow[] }) | null = null;
    for (const line of lines) {
      const ws = words(line);
      if (ws.length === 0) continue;
      const figs = ws.filter((w) => /^-?\d[\d,]*$/.test(w.text));
      const label = ws
        .filter((w) => !figs.includes(w))
        .map((w) => w.text)
        .join(" ");
      if (figs.length === 0) {
        if (
          /^[A-Z][A-Z &,]+$/.test(label) &&
          !/^(BASN510|STATE)$/.test(label) &&
          current === null
        ) {
          current = { name: label, page, sources: [] };
        } else if (current && /^[A-Z][A-Z ]+$/.test(label)) {
          current.sources.push({ label, cells: Array<string | null>(COLUMNS).fill(null), page });
        }
        continue;
      }
      if (!current) continue;
      const cells = Array<string | null>(COLUMNS).fill(null);
      for (const f of figs) {
        const i = edges.findIndex((e) => Math.abs(e - f.end) <= 2);
        if (i < 0) throw new Error(`p${page}: "${f.text}" in "${label}" is under no column`);
        if (cells[i] !== null)
          throw new Error(`p${page}: two figures under one column in "${label}"`);
        cells[i] = f.text;
      }
      const row: SummaryRow = { label, cells, page };
      if (label.startsWith("TOTAL FOR ")) current.total = row;
      else if (/^Less: INTER-AGENCY TRANSFER$/.test(label)) current.lessTransfers = row;
      else if (label.startsWith("NET ")) {
        current.net = row;
        const { name, sources, total, lessTransfers } = current;
        if (!name || !total || !lessTransfers)
          throw new Error(
            `p${page}: block "${name ?? "?"}" ends without its TOTAL FOR and transfer rows`,
          );
        if (total.label !== `TOTAL FOR ${name}` || row.label !== `NET ${name}`)
          throw new Error(
            `p${page}: block "${name}" totals as "${total.label}" and "${row.label}"`,
          );
        blocks.push({ name, page, sources, total, lessTransfers, net: row });
        current = null;
      } else current.sources.push(row);
    }
    if (current) throw new Error(`p${page}: block "${current.name}" does not end on its page`);
  }
  return blocks;
}

/** Each column's right edge on a Summary page, from its rows that print all five figures. */
function columnEdges(lines: string[], page: number): number[] {
  const full = lines
    .map((l) => words(l).filter((w) => /^-?\d[\d,]*$/.test(w.text)))
    .filter((f) => f.length === COLUMNS);
  if (full.length === 0) throw new Error(`p${page}: no row prints all five columns`);
  return Array.from({ length: COLUMNS }, (_, i) => {
    const ends = full.map((f) => f[i]?.end ?? 0).sort((a, b) => a - b);
    return ends[Math.floor(ends.length / 2)] ?? 0;
  });
}

// ---- Legislature(ly) Approved Position Count ----

export interface PositionRow {
  label: string;
  /** Every figure the row prints, left to right ("N/A" and footnote letters dropped). */
  figures: string[];
}

/**
 * The rows of the position count table from `start` (the line after it) through the row matching
 * `end`: label and figures. Lines with no label (a rotated page number, a footnote letter) are
 * skipped; a label-only line is a heading and is skipped too.
 */
export function readPositionRows(text: string, start: RegExp, end: RegExp): PositionRow[] {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => start.test(l));
  if (at < 0) throw new Error(`position table header ${start} not found`);
  const rows: PositionRow[] = [];
  for (const line of lines.slice(at + 1)) {
    const ws = line
      .trim()
      .split(/\s+/)
      .filter((w) => w !== "" && w !== "N/A");
    const figures = ws.filter((w) => /^(\(?\d[\d,]*\.\d{1,2}\)?|-)$/.test(w));
    const label = ws
      .filter((w) => !figures.includes(w) && !/^([a-z]\.)+(,|&)?$|^&$|^\d$/.test(w))
      .join(" ");
    if (figures.length === 0 || label === "") continue;
    rows.push({ label, figures });
    if (end.test(label)) return rows;
  }
  throw new Error(`position table total ${end} not found`);
}

// ---- NELIS lists ----

export interface VetoedBill {
  /** "AB520". */
  bill: string;
  summary: string;
  /** "6/1/2023". */
  vetoed: string;
}

/** The bills on a NELIS "Bills Vetoed by the Governor" page, checked against its result count. */
export function readVetoList(text: string): { count: number; bills: VetoedBill[] } {
  const count = /(\d+) Results?/.exec(text);
  if (!count?.[1]) throw new Error("the list prints no result count");
  const bills: VetoedBill[] = [];
  for (const m of text.matchAll(
    /(?<!for )\b((?:AB|SB|AJR|SJR|ACR|SCR|IP)\d+) (.+?) Vetoed (\d{1,2}\/\d{1,2}\/\d{4})/g,
  ))
    bills.push({ bill: m[1] ?? "", summary: m[2] ?? "", vetoed: m[3] ?? "" });
  return { count: Number(count[1]), bills };
}

/** "AB520" -> "A.B. 520", as the Fiscal Analysis Division prints a bill. */
export function lcbBill(bill: string): string {
  const m = /^(A|S)(B)(\d+)$/.exec(bill);
  if (!m) return bill;
  return `${m[1]}.${m[2]}. ${m[3]}`;
}

/** Whether a vetoed bill's summary says it makes an appropriation. */
export const makesAppropriation = (b: VetoedBill) => /\bappropriations?\b/i.test(b.summary);
