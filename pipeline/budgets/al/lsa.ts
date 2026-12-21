// The Legislative Services Agency (LSA) Fiscal Division's comparison sheets of the enacted State
// General Fund and Education Trust Fund appropriation acts (alaleg.gov/lsa/fiscal-division). Each
// sheet is a spreadsheet printed to PDF: numbered rows, the agency or item in column B, then one
// column per version of the bill (prior year, Governor's recommendation, each chamber, enacted)
// and difference columns. Agencies print in capitals; the earmarkings and programs inside an
// agency's appropriation follow it in mixed case or indented, and are part of its figure; section
// totals ("TOTAL EXECUTIVE", "SUBTOTAL - ...") and a grand total close the sheet.
//
// A blank cell prints nothing, so a figure's column is read from its position (words from
// pdftotext -tsv): figures are right-aligned, and every figure of a column ends at the same x on
// every page. The enacted column is the one whose printed header (the words above the first row,
// between the column to its left and its own right edge) equals the place file's header exactly.
import type { Word, WordLine } from "./words.ts";
import { wordLines } from "./words.ts";
import { entryOf, itemAt } from "../../../shared/must.ts";

/** A figure as the sheets print it: "1,234", "-1,234", "(1,234)". */
const FIGURE = /^\(?-?\d{1,3}(,\d{3})*\)?$/;
const ROW_NUMBER = /^\d{1,3}$/;
/** Column letters printed above the headers ("B", "J", "AH"). */
const COLUMN_LETTERS = /^[A-Z]{1,2}$/;

export interface LsaSheetSpec {
  /** The enacted column's header, words as printed, joined with single spaces. */
  columnHeader: string;
  /** The grand total row's label; it closes the table. */
  end: RegExp;
  /**
   * Rows after the row whose label matches this are lines at any case (the transfers, departmental
   * receipts and separate bills that follow the agencies), so long as they are not indented.
   */
  anyCaseAfter?: RegExp;
}

export interface LsaRow {
  label: string;
  /** The figure in the enacted column; null where the cell is blank. */
  amount: number | null;
  page: number;
  /** x of the label's first word, for indentation. */
  x: number;
  kind: "line" | "item" | "total";
}

export interface LsaSheet {
  columnLabel: string;
  /** Agency-level rows (and, after `anyCaseAfter`, the transfer and separate-bill rows). */
  lines: LsaRow[];
  /** The grand total row. */
  total: LsaRow & { amount: number };
  /** Every row read, for tests and the notes. */
  rows: LsaRow[];
}

export function lsaFigure(text: string): number {
  const negative = text.startsWith("(") || text.startsWith("-");
  const value = Number(text.replace(/[(),-]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`not a figure: ${text}`);
  return negative ? -value : value;
}

const inRowNumberColumn = (w: Word | undefined): w is Word =>
  !!w && ROW_NUMBER.test(w.text) && w.x0 < 75;

/** A row number: an integer at the left edge, set apart from the label (or above another). */
const isRowNumber = (w: Word | undefined, next: Word | undefined) =>
  inRowNumberColumn(w) && (!next || next.x0 - w.x1 > 1.5 || inRowNumberColumn(next));

/** Whether a printed line begins with its row number. */
const numberedLine = (l: WordLine) => isRowNumber(l.words[0], l.words[1]);

/**
 * Right edges of the sheet's figure columns: where at least `min` figures on numbered rows end
 * within 3 points. (Page numbers and header years are not on numbered rows.)
 */
export function columnEdges(pages: Word[][], min = 5): number[] {
  const xs = pages
    .flatMap((ws) => wordLines(ws, 5).filter(numberedLine))
    .flatMap((l) => l.words.slice(1))
    .filter((w) => FIGURE.test(w.text) && w.x0 > 150)
    .map((w) => w.x1)
    .sort((a, b) => a - b);
  const clusters: number[][] = [];
  for (const x of xs) {
    const last = clusters.at(-1);
    if (last && x - itemAt(last, -1) <= 3) last.push(x);
    else clusters.push([x]);
  }
  return clusters.filter((c) => c.length >= min).map((c) => Math.max(...c));
}

/** The header row: the line whose row number is 1. Everything below it is data. */
function headerIndex(lines: WordLine[]): number {
  const i = lines.findIndex((l) => numberedLine(l) && l.words[0]?.text === "1");
  if (i < 0) throw new Error("no header row (row number 1) on the page");
  return i;
}

/** The words printed above the first data row in the column ending at `edges[k]`, joined. */
export function columnHeaderText(words: Word[], edges: number[], k: number): string {
  const lines = wordLines(words, 5);
  const header = headerIndex(lines);
  const right = itemAt(edges, k) + 3;
  const left = k > 0 ? itemAt(edges, k - 1) + 3 : right - 110;
  return lines
    .slice(1, header + 1)
    .filter((l) => !l.words.every((w) => COLUMN_LETTERS.test(w.text)))
    .flatMap((l) =>
      l.words.filter((w) => {
        const mid = (w.x0 + w.x1) / 2;
        return mid > left && mid <= right;
      }),
    )
    .map((w) => w.text)
    .join(" ");
}

/**
 * Whether a label is printed as an agency's: wholly in capitals, or opening with at least two words
 * in capitals ("REGISTRATION OF VOTERS - Photo Voter Identification", "CRIME VICTIMS COMPENSATION
 * COMMISSION, ALABAMA for VOCAL"). Items open in mixed case ("Drug Court Program") or with one
 * word in capitals ("O&M (includes earmarking below)").
 */
export function isCapitals(label: string): boolean {
  const words = label.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const lead = words.findIndex((w) => /\p{Ll}/u.test(w));
  // One short word in capitals ("O&M") is a program inside an agency.
  if (lead < 0) return words.length > 1 || (words[0]?.replace(/\P{L}/gu, "").length ?? 0) > 3;
  return lead >= 2;
}

/** A university's own budget unit inside its system: "UNA - O&M", "UA - Tuscaloosa O&M". */
const UNIT_PREFIX = /^[A-Z&]{2,4} - /;

const isTotalLabel = (label: string) => /\bTOTAL\b|^SUB-?TOTAL/i.test(label);

/** Read one comparison sheet over its pages. */
export function readLsaSheet(
  pageWords: (page: number) => Word[],
  pages: number[],
  spec: LsaSheetSpec,
): LsaSheet {
  const all = pages.map((p) => pageWords(p));
  const edges = columnEdges(all);
  const matches = edges
    .map((_, k) => k)
    .filter((k) => all.every((ws) => columnHeaderText(ws, edges, k) === spec.columnHeader));
  if (matches.length !== 1) {
    const seen = edges.map((_, k) => columnHeaderText(itemAt(all, 0), edges, k));
    throw new Error(
      `${matches.length} columns are headed "${spec.columnHeader}" on every page; page ${pages[0]} has: ${seen.map((s) => `"${s}"`).join(", ")}`,
    );
  }
  const k = itemAt(matches, 0);
  const edge = itemAt(edges, k);
  const nearEdge = (w: Word) => FIGURE.test(w.text) && edges.some((e) => Math.abs(w.x1 - e) <= 3);

  const rows: LsaRow[] = [];
  for (const [i, words] of all.entries()) {
    const page = itemAt(pages, i);
    const lines = wordLines(words, 5);
    let pending: { text: string; x: number }[] = [];
    let numberedNoFigures: { text: string; x: number } | null = null;
    // Data rows run from below the header row to the last numbered row; the footer is below.
    let lastNumbered = lines.length - 1;
    while (lastNumbered >= 0 && !numberedLine(itemAt(lines, lastNumbered))) lastNumbered--;
    for (const line of lines.slice(headerIndex(lines) + 1, lastNumbered + 1)) {
      const numbered = numberedLine(line);
      // A merged cell can carry two row numbers on one printed line.
      let lead = 0;
      while (isRowNumber(line.words[lead], line.words[lead + 1])) lead++;
      const ws = line.words.slice(lead);
      const figures = ws.filter(nearEdge);
      const labelWords = ws.filter((w) => !nearEdge(w) && w.x1 < itemAt(edges, 0) - 20);
      // Note marks in the margin column ("#", "(1", "0)") are not part of the label.
      while (labelWords[0] && !/\p{L}/u.test(labelWords[0].text)) labelWords.shift();
      const label = labelWords.map((w) => w.text).join(" ");
      const x = labelWords[0]?.x0 ?? Number.POSITIVE_INFINITY;
      if (figures.length === 0) {
        if (label === "") continue;
        if (numbered) {
          // A numbered row with no figures is a section heading, or, where the sheet prints a
          // label and its figures on two rows (the separate bills), the label of the next row.
          numberedNoFigures = { text: label, x };
          pending = [];
        } else pending.push({ text: label, x });
        continue;
      }
      const target = figures.filter((w) => Math.abs(w.x1 - edge) <= 3);
      if (target.length > 1) throw new Error(`page ${page}: two figures in the enacted column`);
      let parts = [...pending, ...(label ? [{ text: label, x }] : [])];
      if (label === "" && pending.length === 0 && numberedNoFigures) parts = [numberedNoFigures];
      pending = [];
      numberedNoFigures = null;
      const full = parts.map((p) => p.text).join(" ");
      if (full === "") throw new Error(`page ${page}: figures with no label`);
      rows.push({
        label: full,
        amount: target[0] ? lsaFigure(target[0].text) : null,
        page,
        x: parts[0]?.x ?? x,
        kind: "item",
      });
    }
  }

  // Classify: totals; agency lines (capitals, not indented); items inside an agency.
  const endAt = rows.findIndex((r) => spec.end.test(r.label));
  if (endAt < 0)
    throw new Error(
      `total row ${spec.end} not found; last rows: ${rows
        .slice(-4)
        .map((r) => r.label)
        .join(" / ")}`,
    );
  const body = rows.slice(0, endAt + 1);
  // The agencies' indent on each page: the most common x among labels printed in capitals.
  const base = new Map<number, number>();
  for (const page of new Set(body.map((r) => r.page))) {
    const counts = new Map<number, number>();
    for (const r of body)
      if (r.page === page && isCapitals(r.label)) {
        const x = Math.round(r.x * 2) / 2;
        counts.set(x, (counts.get(x) ?? 0) + 1);
      }
    const mode = [...counts].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    base.set(
      page,
      mode ? mode[0] : Math.min(...body.filter((r) => r.page === page).map((r) => r.x)),
    );
  }
  let anyCase = false;
  for (const r of body) {
    const indented = r.x > entryOf(base, r.page) + 0.6;
    if (isTotalLabel(r.label)) r.kind = "total";
    else if (!indented && (anyCase || (isCapitals(r.label) && !UNIT_PREFIX.test(r.label))))
      r.kind = "line";
    else r.kind = "item";
    if (spec.anyCaseAfter?.test(r.label)) anyCase = true;
  }
  const total = itemAt(body, endAt);
  if (total.amount === null) throw new Error(`the total row ${spec.end} is blank`);
  return {
    columnLabel: spec.columnHeader,
    lines: body.filter((r) => r.kind === "line"),
    total: total as LsaRow & { amount: number },
    rows: body,
  };
}
