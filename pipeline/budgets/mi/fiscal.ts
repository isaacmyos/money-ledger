// Michigan's reader for the Legislature's fiscal agencies' summary tables (pipeline/budgets/mi/26.ts):
// the House Fiscal Agency's "Review and Analysis of the Executive Budget Recommendation" and
// "Appropriations Summary and Analysis", and the Senate Fiscal Agency's "Appropriations Report,
// Part II - Initial Appropriations". Each prints its summary tables by department as a label and a
// fixed number of figures. pdftotext sometimes sets a row's figures on one line and its label on a
// later one (with the page folio between them), pads labels with dot leaders, prints a percent as
// "(0.0%)" and an undefined percent as "--"; this reader handles those and nothing else, and throws
// on any row it cannot place.
import type { BudgetStage } from "../../../schema/budgets.ts";

/** A printed figure: "$1,234", "(1,234)", "(0.0%)", "1.1%", "$9,209.2", or a dash ("-", "--"). */
const FIGURE = /^\(?-?(\d[\d,]*(\.\d+)?|\.\d+)%?\)?%?$|^[-–—]{1,2}$/;

export interface SheetRow {
  /** The label as printed (dot leaders dropped, wrapped lines joined with one space). */
  label: string;
  /** The figures as printed, left to right, "$" dropped. */
  figures: string[];
  /** 1-based line of the figures within the page text. */
  line: number;
}

export interface RowSpec {
  /** The line just above the first row (the column header). */
  start: RegExp;
  /** The total row's label; it closes the table and is returned last. */
  end: RegExp;
  /** Figures per row. */
  columns: number;
  /** Lines inside the table to pass over: folios, section footers, subtotal rows. */
  skip?: RegExp;
}

/** Lines that are never rows: a page folio alone, or a fiscal agency's page footer. */
const FOOTER =
  /^(\d{1,3}\s*)?(OVERVIEW|[A-Z ]+: (PAGE \d+)|PAGE \d+: [A-Z ]+|HOUSE FISCAL AGENCY: .*)?(\s*\d{1,3})?$/;

export function figureValue(figure: string): number | null {
  const text = figure.replace(/\$/g, "");
  if (/^[-–—]{1,2}$/.test(text)) return null;
  if (!FIGURE.test(text)) throw new Error(`not a figure: ${figure}`);
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),%-]/g, "");
  const value = Number(digits);
  return negative ? -value : value;
}

function splitFigures(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop(); // a "$" printed apart from its number
      continue;
    }
    if (!FIGURE.test(word)) break;
    figures.unshift(word);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/**
 * The rows of a table on one page, the total row last. A line of figures without a label takes
 * the next label-only line as its label (pdftotext sets some labels below their figures); any
 * other label-only line is the first part of a wrapped label.
 */
export function readRows(pageText: string, spec: RowSpec): SheetRow[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: SheetRow[] = [];
  let pending = "";
  let orphan: { figures: string[]; line: number } | null = null;
  for (const [i, raw] of lines.entries()) {
    if (i <= startAt) continue;
    const text = raw.replace(/\s*\.{3,}\s*/g, "  ").trim();
    if (text === "" || spec.skip?.test(text) || FOOTER.test(text)) continue;
    const { label, figures } = splitFigures(text);
    if (figures.length === 0) {
      if (orphan) {
        rows.push({ label, figures: orphan.figures, line: orphan.line });
        orphan = null;
        if (spec.end.test(label)) return rows;
      } else pending = pending ? `${pending} ${label}` : label;
      continue;
    }
    if (figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text}") has ${figures.length} figures, expected ${spec.columns}`,
      );
    if (orphan) throw new Error(`line ${orphan.line} has figures but no label`);
    const full = [pending, label].filter((s) => s !== "").join(" ");
    pending = "";
    if (full === "") {
      orphan = { figures, line: i + 1 };
      continue;
    }
    rows.push({ label: full, figures, line: i + 1 });
    if (spec.end.test(full)) return rows;
  }
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** The figure in column `index` (0-based) of a row; null for a dash. */
export function cell(row: SheetRow, index: number): number | null {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(figure);
}

/**
 * How a reader finds a page: the fiscal agency's own folio. HFA books print "OVERVIEW: PAGE 15" or
 * "PAGE 16: OVERVIEW" in the footer; SFA reports print "OVERVIEW" and the folio on one line, and
 * SFA's newer Part I reports print "PAGE 5".
 */
export function folio(pageText: string): string {
  const hfa = /(?:OVERVIEW: PAGE (\d+)|PAGE (\d+): OVERVIEW)/.exec(pageText);
  if (hfa) return `Overview, printed page ${hfa[1] ?? hfa[2]}`;
  const lines = pageText.split("\n").filter((l) => l.trim() !== "");
  const last = lines.at(-1)?.trim() ?? "";
  const sfa = /^(?:(\d{1,3})\s+OVERVIEW|OVERVIEW\s+(\d{1,3}))$/.exec(last);
  if (sfa) return `Overview, printed page ${sfa[1] ?? sfa[2]}`;
  const plain = /^PAGE (\d{1,3})$/.exec(last);
  if (plain) return `printed page ${plain[1]}`;
  throw new Error(`no folio in the page footer ("${last}")`);
}

/**
 * The stage a fiscal agency's report is about, from its edition (title): the review of the
 * Governor's executive budget recommendation is the proposal; the summary of the enacted
 * appropriations and SFA's initial appropriations report are the adopted budget.
 */
export function editionStage(title: string): BudgetStage {
  if (/^Review and Analysis of the FY \d{4}-\d{2} Executive Budget Recommendation$/.test(title))
    return "proposed";
  if (
    /^State of Michigan Fiscal Year \d{4}-\d{2} Appropriations Summary and Analysis$/.test(title) ||
    /^FY \d{4}-\d{2} Appropriations Report, Part II - Initial Appropriations$/.test(title)
  )
    return "adopted";
  throw new Error(`no stage for the edition "${title}"`);
}
