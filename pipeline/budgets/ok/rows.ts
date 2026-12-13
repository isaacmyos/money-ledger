// Read the rows of a table from pdftotext -layout text of the State of Oklahoma's budget documents
// (the Governor's Executive Budget and the Board of Equalization packets of the Office of
// Management and Enterprise Services). These tables print every figure with a "$" and leave a cell
// blank where there is nothing (a row may print two figures of three), so a row's figures are
// placed in columns by where they end on the line: each page's columns are taken from a row that
// fills every column (the table's total row, or the first full row on a continued page), and every
// other figure goes to the column whose right edge it is nearest. A figure that is not near any
// column, or two figures in one column, stop the reader.

/** A printed figure, or a printed dash or "N/A" (amount null), and where it ends on its line. */
export interface Token {
  text: string;
  amount: number | null;
  /** Character offset just past the figure's last character. */
  end: number;
}

export interface RawRow {
  /** The label as printed (wrapped lines joined with one space). */
  label: string;
  page: number;
  /** 1-based line number on the page. */
  line: number;
  tokens: Token[];
}

export interface Row extends RawRow {
  /** One entry per column: a figure, null for a dash or N/A, undefined for a blank cell. */
  cells: (number | null | undefined)[];
}

/** "$46,073,033", "($70,000,000)", "$ (110,319,070)", "-$475,000", "$0"; a dash after "$". */
const MONEY = /\(\s*\$\s*[\d,]*\d\s*\)|-?\$\s*\(?\s*[\d,]*\d\s*\)?|\$\s*-(?=\s|$)/g;
/** A dash or "N/A" standing alone in a column (two or more spaces before it). */
const BLANK = /(?<=\s\s)(?:-|N\/A)(?=\s|$)/g;

/** The value of a printed money figure; null for a dash. Parentheses or a minus are negative. */
export function moneyValue(text: string): number | null {
  const t = text.replace(/\s+/g, "");
  if (/^\$-$/.test(t) || t === "-" || t === "N/A") return null;
  const negative = t.startsWith("(") || t.startsWith("-") || t.includes("$(");
  const digits = t.replace(/[$(),-]/g, "");
  if (!/^\d+$/.test(digits)) throw new Error(`not a money figure: ${text}`);
  const value = Number(digits);
  return negative ? -value : value;
}

/** The label and the figures of one line. The label is the text before the first figure. */
export function splitLine(text: string): { label: string; tokens: Token[] } {
  const found: { index: number; text: string }[] = [];
  for (const m of text.matchAll(MONEY)) found.push({ index: m.index ?? 0, text: m[0] });
  for (const m of text.matchAll(BLANK)) {
    const at = m.index ?? 0;
    if (!found.some((f) => at >= f.index && at < f.index + f.text.length))
      found.push({ index: at, text: m[0] });
  }
  found.sort((a, b) => a.index - b.index);
  const first = found[0];
  const label = (first ? text.slice(0, first.index) : text).trim().replace(/\s+/g, " ");
  const tokens = found.map((f) => ({
    text: f.text,
    amount: moneyValue(f.text),
    end: f.index + f.text.trimEnd().length,
  }));
  return { label, tokens };
}

export interface PageText {
  page: number;
  text: string;
}

export interface ReadSpec {
  /** The line that opens the table; rows begin on the next line. The first match is used. */
  start: RegExp;
  /** The label of the row that closes the table (included, last). */
  end: RegExp;
  /** Trimmed lines to pass over (repeated headers, footers, section headings, notes). */
  skip?: RegExp;
}

const FOOTNOTE_ONLY = /^[\d¹²³*\s]+$/;

/**
 * The rows from the line after `start` to the row labeled `end`, across the pages given (a table
 * may run onto the next page). A line of figures with no label (a figure pushed down by a footnote
 * marker) joins the row above it; a line of text with no figures is the start of a wrapped label.
 */
export function readRows(pages: PageText[], spec: ReadSpec): RawRow[] {
  const rows: RawRow[] = [];
  let started = false;
  let pending = "";
  for (const { page, text } of pages) {
    const lines = text.split("\n");
    for (const [i, line] of lines.entries()) {
      if (!started) {
        if (spec.start.test(line)) started = true;
        continue;
      }
      const trimmed = line.trim();
      if (trimmed === "" || FOOTNOTE_ONLY.test(trimmed) || spec.skip?.test(trimmed)) continue;
      const { label, tokens } = splitLine(line);
      if (tokens.length === 0) {
        pending = pending ? `${pending} ${label}` : label;
        continue;
      }
      if (label === "" || FOOTNOTE_ONLY.test(label)) {
        const above = rows.at(-1);
        if (!above || pending)
          throw new Error(`p${page} line ${i + 1}: figures with no label ("${trimmed}")`);
        above.tokens.push(...tokens);
        continue;
      }
      const full = pending ? `${pending} ${label}` : label;
      pending = "";
      rows.push({ label: full, page, line: i + 1, tokens });
      if (spec.end.test(full)) return rows;
    }
  }
  if (!started) throw new Error(`table header ${spec.start} not found`);
  throw new Error(`total row ${spec.end} not found after ${spec.start}`);
}

const TOLERANCE = 6;
const BLANK_TOLERANCE = 14;

/**
 * Place every row's figures in `columns` columns. Each page's column edges come from the first row
 * on that page (or `anchor`, where it is on the page) that prints a figure in every column.
 */
export function placeColumns(rows: RawRow[], columns: number, anchor?: RegExp): Row[] {
  const edges = new Map<number, number[]>();
  for (const page of new Set(rows.map((r) => r.page))) {
    const onPage = rows.filter((r) => r.page === page && r.tokens.length === columns);
    const chosen = (anchor && onPage.find((r) => anchor.test(r.label))) ?? onPage[0];
    if (!chosen) throw new Error(`p${page}: no row fills all ${columns} columns`);
    edges.set(
      page,
      chosen.tokens.map((t) => t.end),
    );
  }
  return rows.map((r) => {
    const at = edges.get(r.page) ?? [];
    const cells: (number | null | undefined)[] = Array.from({ length: columns }, () => undefined);
    const last = Math.max(...at);
    for (const t of r.tokens) {
      const blank = t.amount === null;
      // A dash or "N/A" is often centered in its column, and one past the last money column is in
      // a column this reader does not place (a percent change).
      if (blank && t.end > last + TOLERANCE) continue;
      let best = -1;
      let distance = Infinity;
      for (const [c, edge] of at.entries()) {
        const d = Math.abs(edge - t.end);
        if (d < distance) {
          distance = d;
          best = c;
        }
      }
      if (best < 0 || distance > (blank ? BLANK_TOLERANCE : TOLERANCE))
        throw new Error(`p${r.page} line ${r.line}: "${t.text}" is in no column ("${r.label}")`);
      if (cells[best] !== undefined)
        throw new Error(`p${r.page} line ${r.line}: two figures in column ${best} ("${r.label}")`);
      cells[best] = t.amount;
    }
    return { ...r, cells };
  });
}
