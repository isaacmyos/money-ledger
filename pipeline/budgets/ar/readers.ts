// Readers for Arkansas's budget tables as pdftotext -layout prints them.
//
// The Bureau of Legislative Research's (BLR) session summaries print the Revenue Stabilization Act's
// general revenue allocations, and the Department of Finance and Administration's (DFA) balanced
// budget packets print the Governor's recommendation, as wide tables in which many cells are left
// blank (a fund account with no "B" allocation, a line with no executive recommendation). A row's
// figures cannot be told apart by counting them, so the column is found by position: on each page
// a reference row (a subtotal that prints every column) gives the character position at which the
// wanted column's figures end, and each row's figure is the one that ends there. Rows whose labels
// name a subtotal are not lines; the grand total closes the table. The place file then requires the
// lines to add up to the grand total to the dollar, so a misread row stops the place.

/** A printed figure: "2,443,582,431", "$3,300,000", "(77,189)", "-7.00%", "0", or a dash. */
const FIGURE = /^(\(?\$?-?\d[\d,]*(\.\d+)?\)?%?|\$?[-–])$/;

export interface ColumnRow {
  page: number;
  /** 1-based line within the page text. */
  line: number;
  /** The label as printed (a wrapped label's lines joined with one space). */
  label: string;
  /** The last fund heading printed above the row ("PUBLIC SCHOOL FUND", "Other Funds:"). */
  section: string;
  /** The figure in the wanted column, as printed, or null where the cell is blank. */
  figure: string | null;
}

export interface ColumnTableSpec {
  /** A line matching this (the column header's last line) opens the table on each page. */
  start: RegExp;
  /** Labels of subtotal rows, which print every column; the first on each page sets the position. */
  ref: RegExp;
  /** How many figures the reference row prints. */
  refCount: number;
  /** The wanted column's index among the reference row's figures (0-based). */
  refIndex: number;
  /** The grand total's label; it closes the table. */
  end: RegExp;
  /** Rows that are not lines (subtotals); the grand total is matched first. */
  skip: RegExp;
  /** How far (in characters) a figure's end may sit from the reference position; 3 by default. */
  tolerance?: number;
  /** The fund heading for rows printed before the first heading (the packets start without one). */
  firstSection?: string;
  /** Lines to pass over entirely (page footers, notes). */
  ignore?: RegExp;
}

interface Token {
  text: string;
  end: number;
}

function tokens(line: string): Token[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({ text: m[0], end: (m.index ?? 0) + m[0].length }));
}

/** Split a line into its label and the figures printed after it (with their end positions). */
function splitLine(line: string): { label: string; figures: Token[] } {
  const words = tokens(line);
  let i = words.length;
  while (i > 0) {
    const w = words[i - 1]?.text ?? "";
    if (w === "$" || FIGURE.test(w)) i--;
    else break;
  }
  const figures = words.slice(i).filter((w) => w.text !== "$");
  return {
    label: words
      .slice(0, i)
      .map((w) => w.text)
      .join(" "),
    figures,
  };
}

/** Page footers: "Page 12", "-4-", "7". */
const FOOTER = /^\s*(Page \d+|-\d+-|\d{1,3})\s*$/;

const isSection = (label: string) =>
  (label.endsWith(":") || /fund|institutions/i.test(label)) && !/\d/.test(label);

/**
 * The rows of a table that runs over the given pages, the grand total last. Throws when a page has
 * no header or no reference row, or when the grand total is not found.
 */
export function readColumnTable(
  pages: { page: number; text: string }[],
  spec: ColumnTableSpec,
): { rows: ColumnRow[]; total: ColumnRow } {
  const rows: ColumnRow[] = [];
  let section = spec.firstSection ?? "";
  for (const { page, text } of pages) {
    const lines = text.split("\n");
    const startAt = lines.findIndex((l) => spec.start.test(l));
    if (startAt < 0) throw new Error(`page ${page}: table header ${spec.start} not found`);
    const body = lines.slice(startAt + 1);
    const ref = body
      .map((l) => splitLine(l))
      .find((s) => spec.ref.test(s.label) && s.figures.length === spec.refCount);
    const at = ref?.figures[spec.refIndex]?.end;
    if (at === undefined) throw new Error(`page ${page}: no reference row ${spec.ref}`);
    let pending: string[] = [];
    for (let i = 0; i < body.length; i++) {
      const raw = body[i] ?? "";
      if (raw.trim() === "" || FOOTER.test(raw) || spec.ignore?.test(raw)) continue;
      const { label, figures } = splitLine(raw);
      if (figures.length === 0) {
        if (isSection(label) && !/[a-z]-$/i.test(label)) section = label;
        pending.push(label);
        continue;
      }
      let full = label;
      if (full === "") {
        // A wrapped label: the line before the figures and, if it carries on, the line after.
        full = pending.at(-1) ?? "";
        const next = (body[i + 1] ?? "").trim();
        if (next !== "" && splitLine(next).figures.length === 0 && !next.endsWith(":")) {
          full = `${full} ${next}`;
          i++;
        }
      }
      pending = [];
      const hit = figures.filter((f) => Math.abs(f.end - at) <= (spec.tolerance ?? 3));
      if (hit.length > 1)
        throw new Error(`page ${page} line ${startAt + 2 + i}: two figures at ${at}`);
      const row: ColumnRow = {
        page,
        line: startAt + 2 + i,
        label: full,
        section,
        figure: hit[0]?.text.replace(/\$/g, "") ?? null,
      };
      if (spec.end.test(full)) {
        // The grand total prints every column; take the wanted one by its place among them.
        if (figures.length !== spec.refCount)
          throw new Error(`page ${page}: grand total has ${figures.length} figures`);
        row.figure = figures[spec.refIndex]?.text.replace(/\$/g, "") ?? null;
        return { rows, total: row };
      }
      if (spec.skip.test(full)) continue;
      rows.push(row);
    }
  }
  throw new Error(`grand total ${spec.end} not found`);
}

/** A printed whole-dollar figure as a number; null for a dash. */
export function dollars(figure: string): number | null {
  const t = figure.replace(/\$/g, "");
  if (/^[-–]$/.test(t)) return null;
  const negative = t.startsWith("(") || t.startsWith("-");
  const digits = t.replace(/[(),-]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a whole-dollar figure: ${figure}`);
  return negative ? -Number(digits) : Number(digits);
}

/** A figure printed in millions with one decimal ("3,936.4") as whole dollars. */
export function millions(figure: string): number {
  const t = figure.replace(/,/g, "");
  if (!/^-?\d+(\.\d)?$/.test(t)) throw new Error(`not a figure in millions: ${figure}`);
  return Math.round(Number(t) * 10) * 100_000;
}

export interface ForecastRow {
  label: string;
  figure: string;
  line: number;
}

/**
 * DFA's general revenue forecast table: the rows from the first source to "Gross General
 * Revenues" (or "Total Gross"), each with `columns` figures; the figure in column `index`.
 */
export function readForecast(
  text: string,
  opts: { first: RegExp; total: RegExp; columns: number; index: number },
): { rows: ForecastRow[]; total: ForecastRow } {
  const lines = text.split("\n");
  const from = lines.findIndex((l) => opts.first.test(l.trim()));
  if (from < 0) throw new Error(`forecast row ${opts.first} not found`);
  const rows: ForecastRow[] = [];
  for (let i = from; i < lines.length; i++) {
    const { label, figures } = splitLine(lines[i] ?? "");
    if (label === "" && figures.length === 0) continue;
    if (figures.length !== opts.columns)
      throw new Error(`forecast line ${i + 1} ("${label}") has ${figures.length} figures`);
    const row = { label, figure: figures[opts.index]?.text ?? "", line: i + 1 };
    if (opts.total.test(label)) return { rows, total: row };
    rows.push(row);
  }
  throw new Error(`forecast total ${opts.total} not found`);
}
