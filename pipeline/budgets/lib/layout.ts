// Read the rows of a summary table from one page of pdftotext -layout text. A row is a label
// followed by a fixed number of figures; the figures are taken from the right end of the line, so
// a label may hold single spaces and a "$" may stand apart from its number.

/** A printed figure: "$1,234", "(1,234)", "(.30)", "-1%", or a dash for none. */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—])$/;

export interface LayoutRow {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The figures as printed, left to right; "-" means the book prints a dash. */
  figures: string[];
  /** 1-based line number within the page text. */
  line: number;
}

export interface LayoutTableSpec {
  /** A line matching this (the column header) opens the table; rows start on the next line. */
  start: RegExp;
  /** The total row; it closes the table and is returned as the last row. */
  end: RegExp;
  /** How many figures each row has. */
  columns: number;
  /** Rows may end in a footnote marker (a small integer) after the figures. */
  footnotes?: boolean;
  /** Lines to pass over inside the table (repeated headers, notes). */
  skip?: RegExp;
  /** Rows may end in explanatory text after the figures (slide decks); it is dropped. */
  trailingText?: boolean;
  /** The label to give a total row the book prints without one. */
  unlabeledTotal?: string;
  /** The table continues on the next page: read to the end of this page, with no total row. */
  continues?: boolean;
}

const isFigure = (word: string) => FIGURE.test(word.replace(/\$/g, ""));

/** Drop words after the first run of `columns` figures: "1,234 5,678 based on valuation". */
function dropTrailingText(text: string, columns: number): string {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "$");
  for (let i = 0; i + columns <= words.length; i++)
    if (words.slice(i, i + columns).every(isFigure) && (i === 0 || !isFigure(words[i - 1] ?? "")))
      return words.slice(0, i + columns).join(" ");
  return text;
}

/**
 * A printed line split into its label and the figures at its right end: the trailing words that
 * `figure` accepts once any "$" is dropped (a lone "$" is passed over), each written by `as`.
 */
export function splitFigures(
  text: string,
  figure: RegExp = FIGURE,
  as: (word: string) => string = (word) => word,
): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    const word = last.replace(/\$/g, "");
    if (word === "") {
      words.pop();
      continue;
    }
    if (!figure.test(word)) break;
    figures.unshift(as(word));
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** The table's rows, the total row last. Throws when a row has the wrong number of figures. */
export function parseLayoutTable(pageText: string, spec: LayoutTableSpec): LayoutRow[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: LayoutRow[] = [];
  let pending = "";
  for (const [i, text] of lines.entries()) {
    if (i <= startAt || text.trim() === "" || spec.skip?.test(text)) continue;
    const split = splitFigures(spec.trailingText ? dropTrailingText(text, spec.columns) : text);
    if (split.label === "" && split.figures.length > 0 && spec.unlabeledTotal)
      split.label = spec.unlabeledTotal;
    let figures = split.figures;
    if (
      spec.footnotes &&
      figures.length === spec.columns + 1 &&
      /^\d{1,2}$/.test(figures.at(-1) ?? "")
    )
      figures = figures.slice(0, -1);
    if (figures.length === 0) {
      pending = pending ? `${pending} ${split.label}` : split.label;
      continue;
    }
    const label = [pending, split.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${figures.length} figures, expected ${spec.columns}`,
      );
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    rows.push({ label, figures, line: i + 1 });
    if (spec.end.test(label)) return rows;
  }
  if (spec.continues) return rows;
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** A printed figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function figureValue(figure: string): number | null {
  const text = figure.replace(/\$/g, "").replace(/%$/, "");
  if (/^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

/** The figure in column `index` (0-based) of a row; null for a dash. */
export function cellValue(row: LayoutRow, index: number): number | null {
  const figure = row.figures[index];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${index}`);
  return figureValue(figure);
}

/** The total row: the last row parseLayoutTable returns. */
export function totalRowOf(rows: LayoutRow[]): LayoutRow {
  const row = rows.at(-1);
  if (!row) throw new Error("table has no rows");
  return row;
}
