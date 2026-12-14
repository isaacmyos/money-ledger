// Readers for Alaska's budget documents (pipeline/budgets/ak/02.ts): the Legislative Finance
// Division's Fiscal Summary, on pdftotext -layout text of one page.
//
// The Detailed Fiscal Summary ("State of Alaska Detailed Fiscal Summary - FY26 and FY27 (Part 1)")
// prints two years side by side, each split into fund groups (unrestricted general funds,
// designated general funds, other state funds, federal receipts and all funds; fiscal 2020 and
// earlier also print "Total General Funds"), then the change in UGF in dollars and percent. Figures
// are in millions with one decimal; a dash means none. Each row starts with a row number (except in
// fiscal 2018's FISCAL YEAR SUMMARY block) and labels may end in a footnote marker such as "(1)".
//
// A block is read from its opening row (REVENUE, FISCAL YEAR SUMMARY) to its last row. The opening
// row prints every column, so its figures fix where each column ends on the page; every other row's
// figures are checked against those positions (a row that prints every cell is read in order and
// each figure must sit nearest its own column; a row that leaves cells blank is placed by position,
// and its figures must fall in distinct columns, left to right). Each reader stops on anything it
// does not expect.
import { figureValue } from "../lib/layout.ts";

/** A figure as the Fiscal Summary prints it: "1,234.5", "(12.3)", "-0.4" or a dash. */
const FIGURE = /(?<=^|\s)(\(?-?\d{1,3}(?:,\d{3})*\.\d\)?|-{1,2})(?=\s|$)/g;

interface Token {
  text: string;
  value: number | null;
  start: number;
  end: number;
}

function tokensOf(line: string): Token[] {
  return [...line.matchAll(FIGURE)].map((m) => {
    const text = m[0];
    const start = m.index ?? 0;
    return {
      text,
      value: /^-+$/.test(text) ? null : figureValue(text),
      start,
      end: start + text.length,
    };
  });
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** A row's label as printed, without its row number, and the row number if it prints one. */
function labelOf(line: string, firstFigure: number): { label: string; number: string | null } {
  const text = collapse(line.slice(0, firstFigure));
  const m = /^(\d{1,3})\s+(.*)$/.exec(text);
  return m ? { label: m[2] ?? "", number: m[1] ?? null } : { label: text, number: null };
}

export interface SummaryRow {
  /** The label as printed (row number dropped, footnote marker kept). */
  label: string;
  /** The row number printed before the label ("74"), if any. */
  number: string | null;
  /** The row as a reader finds it on the page: the row number and the label ("74 FISCAL YEAR SUMMARY"). */
  printedLabel: string;
  /** 1-based line number on the page. */
  line: number;
  /** Each column's figure as printed ("-" or null when the cell is a dash or blank). */
  printed: (string | null)[];
  /** Each column's value, in millions; null for a dash or a blank cell. */
  values: (number | null)[];
}

export interface BlockSpec {
  /** The opening row's label (after the row number). */
  first: RegExp;
  /** The last row's label; the block ends with it. */
  last?: RegExp;
  /** A line that closes the block before it (not part of it). */
  stop?: RegExp;
  /** Figures every column group prints: 2 × the fund columns of one year. */
  columns: number;
}

function nearest(anchors: number[], end: number): number {
  let best = 0;
  for (let i = 1; i < anchors.length; i++)
    if (Math.abs((anchors[i] ?? 0) - end) < Math.abs((anchors[best] ?? 0) - end)) best = i;
  return best;
}

/**
 * The rows of one block, the opening row first. Each row holds `columns` cells: the prior year's
 * fund columns, then the budget year's. The change columns after them are not read.
 */
export function readBlock(text: string, spec: BlockSpec): SummaryRow[] {
  const lines = text.split("\n");
  const rows: SummaryRow[] = [];
  let anchors: number[] | null = null;
  for (const [i, line] of lines.entries()) {
    if (anchors && spec.stop?.test(line)) break;
    if (line.trim() === "") continue;
    const tokens = tokensOf(line);
    const first = tokens[0];
    if (!anchors) {
      if (!first || !spec.first.test(labelOf(line, first.start).label)) continue;
      if (tokens.length < spec.columns)
        throw new Error(
          `line ${i + 1}: the opening row prints ${tokens.length} figures, expected at least ${spec.columns}`,
        );
      anchors = tokens.map((t) => t.end);
    }
    if (!first)
      throw new Error(`line ${i + 1} ("${collapse(line)}") inside the block has no figures`);
    const { label, number } = labelOf(line, first.start);
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    const cells: (Token | null)[] = Array.from({ length: spec.columns }, () => null);
    if (tokens.length >= spec.columns) {
      tokens.slice(0, spec.columns).forEach((t, k) => {
        const at = nearest(anchors as number[], t.end);
        if (at !== k)
          throw new Error(
            `line ${i + 1} ("${label}"): figure ${t.text} is printed under column ${at + 1}, read as column ${k + 1}`,
          );
        cells[k] = t;
      });
    } else {
      let previous = -1;
      for (const t of tokens) {
        const at = nearest(anchors, t.end);
        if (at <= previous || at >= spec.columns)
          throw new Error(
            `line ${i + 1} ("${label}"): figure ${t.text} cannot be placed in a column`,
          );
        cells[at] = t;
        previous = at;
      }
    }
    rows.push({
      label,
      number,
      printedLabel: number ? `${number} ${label}` : label,
      line: i + 1,
      printed: cells.map((c) => c?.text ?? null),
      values: cells.map((c) => c?.value ?? null),
    });
    if (spec.last?.test(label)) return rows;
  }
  if (!anchors) throw new Error(`no row ${spec.first} on the page`);
  if (spec.last) throw new Error(`no row ${spec.last} after ${spec.first}`);
  return rows;
}

/** The page's heading: its first non-empty line. */
export function pageTitle(text: string): string {
  const line = text.split("\n").find((l) => l.trim() !== "");
  if (!line) throw new Error("empty page");
  return collapse(line);
}

/**
 * Confirm the page heads the budget year's column group `header` ("FY27 Enacted", "FY27 Governor")
 * as the second of the two years on its header line, after the prior year's ("FY26 Final").
 */
export function assertYearHeader(text: string, header: string): void {
  const line = text.split("\n").find((l) => l.includes(header));
  if (!line) throw new Error(`no column heading "${header}" on the page`);
  const before = line.slice(0, line.indexOf(header));
  if (!/\bFY\d{2}\b/.test(before))
    throw new Error(`"${header}" is not the second year's heading: "${collapse(line)}"`);
  if (/\bFY\d{2}\b/.test(line.slice(line.indexOf(header) + header.length)))
    throw new Error(`"${header}" is followed by another year's heading: "${collapse(line)}"`);
}

/** Every one of `words` printed on the page (the fund-group column headings). */
export function assertHeadings(text: string, words: readonly string[]): void {
  const flat = collapse(text);
  for (const w of words) if (!flat.includes(w)) throw new Error(`no heading "${w}" on the page`);
}
