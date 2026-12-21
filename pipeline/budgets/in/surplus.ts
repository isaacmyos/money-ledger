// Reader for the "Current Year Revenues" block of the Indiana State Budget Agency's General Fund
// Surplus Statement (www.in.gov/sba, Budget Data), which SBA prints in both editions of each
// biennial budget: the Governor's recommended budget (As Submitted) and the list of appropriations
// made by the General Assembly (As Passed). The statement is in millions of dollars, to one
// decimal. Its columns are an actual year or two and the "Estimated" years; its revenue block is
//
//   Current Year Revenues
//         Forecasted Revenue                       21,484.6   22,460.5   23,192.4   23,263.8
//         Hospital Assessment Fees (HAF)              295.2      297.0      301.5      306.0
//         ...
//   Total Current Year Revenues                    21,911.6   22,848.6   23,320.5   23,227.4
//
// Footnote marks are printed after a label ("Miscellaneous Unforecasted Revenue1"), after a space
// ("Recommended Budget 2") or on a line of their own above it. Every line between the block's
// heading and its total must be a row with one figure per column, or a footnote mark.
import { figureValue } from "../lib/layout.ts";
import { plainText } from "./summary.ts";
import { itemAt } from "../../../shared/must.ts";

export interface SurplusRow {
  /** The label as printed, footnote mark included. */
  printed: string;
  /** The label without its footnote mark. */
  label: string;
  figures: string[];
}

export interface SurplusRevenues {
  /** Each column's header as printed, its two lines joined: "Estimated FY 2026". */
  columns: string[];
  rows: SurplusRow[];
  total: SurplusRow;
}

const FIGURE = /^(\(?-?\d[\d,]*(\.\d+)?\)?|-)$/;
const UPPER = /^\s*(Actual|Estimated)(\s+(Actual|Estimated))*\s*$/;
const YEARS = /^\s*FY \d{4}(\s+FY \d{4})*\s*$/;
const HEADING = /^Current Year Revenues$/;
const TOTAL = /^Total Current Year Revenues$/;
const FOOTNOTE_MARK = /^\d$/;

/** The label without a footnote mark: "Revenue1", "Budget 2", "HEA 1001-20252". */
export function withoutFootnote(printed: string): string {
  return printed
    .replace(/\s+\d$/, "")
    .replace(/(HEA \d{4}-\d{4})\d$/, "$1")
    .replace(/([A-Za-z)])\d$/, "$1")
    .trim();
}

function row(line: string, columns: number): SurplusRow {
  const words = line
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$");
  const figures = words.slice(-columns);
  const labelWords = words.slice(0, -columns);
  if (figures.length !== columns || !figures.every((f) => FIGURE.test(f)))
    throw new Error(`"${line.trim()}" does not end in ${columns} figures`);
  if (FIGURE.test(labelWords.at(-1) ?? "") && !FOOTNOTE_MARK.test(labelWords.at(-1) ?? ""))
    throw new Error(`"${line.trim()}" has more than ${columns} figures`);
  const printed = labelWords.join(" ");
  if (printed === "") throw new Error(`"${line.trim()}" has no label`);
  return { printed, label: withoutFootnote(printed), figures };
}

/** The statement's revenue block, read from one page of pdftotext -layout text. */
export function readSurplusRevenues(pageText: string): SurplusRevenues {
  const lines = plainText(pageText).split("\n");
  const upperAt = lines.findIndex((l, i) => UPPER.test(l) && YEARS.test(lines[i + 1] ?? ""));
  if (upperAt < 0) throw new Error("no column headers (Actual/Estimated over FY years)");
  // One word per column above one year per column (the 2025 statement sets some a single space apart).
  const upper = itemAt(lines, upperAt).trim().split(/\s+/);
  const years = itemAt(lines, upperAt + 1).match(/FY \d{4}/g) ?? [];
  if (upper.length !== years.length)
    throw new Error(`${upper.length} header words over ${years.length} years`);
  const columns = upper.map((u, i) => `${u} ${years[i]}`);
  const start = lines.findIndex((l) => HEADING.test(l.trim()));
  if (start < 0) throw new Error('no "Current Year Revenues" heading');
  const rows: SurplusRow[] = [];
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (text === "" || FOOTNOTE_MARK.test(text)) continue;
    const r = row(text, columns.length);
    if (TOTAL.test(r.label)) return { columns, rows, total: r };
    rows.push(r);
  }
  throw new Error('no "Total Current Year Revenues" row');
}

/** A figure in millions as whole dollars; a dash is 0. */
export function millions(figure: string): number {
  const value = figureValue(figure);
  return value === null ? 0 : Math.round(value * 1_000_000);
}
