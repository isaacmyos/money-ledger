// Read the summary tables of Fort Worth's budget books from pdftotext -layout text.
//
// The books' summary tables (Expenditures by Fund, Total Revenue by Fund and by Source,
// Expenditures by Type, the General Fund's Revenue and Expenditures, the Personnel Summary) print a
// label and then figures: earlier years, the budget year, and a change in dollars and percent. Some
// cells are blank (no figure printed, not a dash), so a row's figures are counted from the right:
// the budget year's column is always the same distance from the right edge of a table, while blank
// cells sit in the earlier years' columns. Every row must have between `minFigures` and
// `maxFigures` figures; a row outside that range stops the reading.
//
// Labels that wrap: in the money tables a long label prints its first words on a line of their own
// and its figures on the next line ("Special Revenue" / "Projects  4,674,491 ..."), which the
// default reading joins. The Personnel Summary centres its figures on wrapped labels, so a label's
// words may come before or after its figure line ("*City Manager's  56  63 ..." / "Office"); that
// table is read with `known` labels: words are gathered until they spell a known label and its
// figure line has been read, and anything that does not resolve stops the reading.

/** A printed figure: "1,234", "(1,234)", "-40.0%", "(0.4)", ".30", or a dash for none ("—%" in a percent column). */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?%?|[-–—]%?)$/;

export interface Row {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The figures as printed, left to right; a dash means the book prints a dash. */
  figures: string[];
  /** 1-based line number within the page text (the line holding the figures). */
  line: number;
}

export interface ReadSpec {
  /** The table's lowest column-header line; rows start on the next line. */
  start: RegExp;
  /** The total row's label; it closes the table and is the last row returned. */
  end: RegExp;
  minFigures: number;
  maxFigures: number;
  /** Lines inside the table to pass over (section headings such as "Revenues"). */
  skip?: RegExp;
  /** Read wrapped labels against this list (the Personnel Summary). */
  known?: readonly string[];
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** Split a line into its label and trailing figures; "$" and a lone "%" are not figures. */
export function splitLine(text: string): { label: string; figures: string[] } {
  const words = text
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && w !== "$" && w !== "%")
    .map((w) => (w.startsWith("$") ? w.slice(1) : w));
  const figures: string[] = [];
  while (words.length > 0 && FIGURE.test(words.at(-1) ?? "")) figures.unshift(words.pop() ?? "");
  return { label: words.join(" "), figures };
}

/** The table's rows, the total row last. */
export function readTable(pageText: string, spec: ReadSpec): Row[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const known = spec.known ? new Set(spec.known.map(collapse)) : null;
  const rows: Row[] = [];
  let words: string[] = [];
  let figures: string[] | null = null;
  let figureLine = 0;
  const check = (n: number, text: string) => {
    if (n < spec.minFigures || n > spec.maxFigures)
      throw new Error(
        `line ${text} has ${n} figures, expected ${spec.minFigures} to ${spec.maxFigures}`,
      );
  };
  for (const [i, text] of lines.entries()) {
    if (i <= startAt || text.trim() === "" || spec.skip?.test(text)) continue;
    const split = splitLine(text);
    const where = `${i + 1} ("${text.trim()}")`;
    if (split.figures.length > 0) {
      check(split.figures.length, where);
      if (figures !== null)
        throw new Error(`line ${where}: "${words.join(" ")}" already has its figures`);
      figures = split.figures;
      figureLine = i + 1;
    }
    if (split.label !== "") words.push(split.label);
    const label = collapse(words.join(" "));
    if (figures === null) continue;
    const done = spec.end.test(label) || known === null || known.has(label);
    if (!done) continue;
    if (label === "") throw new Error(`line ${where} has figures but no label`);
    rows.push({ label, figures, line: figureLine });
    words = [];
    figures = null;
    if (spec.end.test(label)) return rows;
  }
  if (figures !== null)
    throw new Error(`"${words.join(" ")}" (line ${figureLine}) is not a known label`);
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** A printed figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function figureValue(figure: string): number | null {
  const text = figure.replace(/%$/, "");
  if (/^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

/** The figure `fromRight` places from the right of a row (1 is the last); null for a dash. */
export function fromRight(row: Row, n: number): number | null {
  const figure = row.figures[row.figures.length - n];
  if (figure === undefined) throw new Error(`"${row.label}" has no figure ${n} from the right`);
  return figureValue(figure);
}
