// Readers for Utah's budget books: the Legislative Fiscal Analyst's "Budget of the State of Utah"
// (LFA) and the Governor's budget recommendations (GOPB). Both print tables whose cells may be
// blank (an agency with no supplemental, a fund with no change), so a row does not always print
// the same number of figures and the shared layout reader (lib/layout.ts) cannot place them.
// Here each figure is placed in the column whose header ends nearest to where the figure ends on
// the pdftotext -layout line (figures and headers are right-aligned); the chosen column is read
// only from a figure ending within a few characters of its header, two such figures are refused,
// and every table read is then checked against its printed total.

/** A word of a line and where it ends (exclusive, in characters). */
interface Word {
  text: string;
  start: number;
  end: number;
}

/** A printed figure: "1,234", "(1,234)", "$1,234", "-1,234", "12.3%", or a dash for none. */
const FIGURE = /^(\(?-?((\d{1,3}(,\d{3})+|\d+)(\.\d+)?|\.\d+)%?\)?%?|[-–—])$/;

/** pdftotext prints U+2010 (hyphen) and U+2212 (minus) in some books' negative figures. */
export function plainFigure(text: string): string {
  return text.replace(/[‐‑−]/g, "-").replace(/\$/g, "");
}

const isFigure = (text: string) => {
  const t = plainFigure(text);
  // Parentheses come in pairs: "7)" is the end of a label such as "(from Table 7)".
  return t !== "" && FIGURE.test(t) && t.startsWith("(") === t.endsWith(")");
};
const isPercent = (text: string) => /%\)?$/.test(text);

function words(line: string): Word[] {
  return [...line.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length,
  }));
}

/** A figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function amountOf(figure: string): number | null {
  const text = plainFigure(figure).replace(/%$/, "");
  if (/^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),%-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

export interface ReadRow {
  /** The row label as printed (wrapped label lines joined with a space). */
  label: string;
  /** The figure printed in the column read, or null where the cell is blank or a dash. */
  figure: string | null;
  value: number | null;
  /** 1-based line within the page text. */
  line: number;
  /** The last line above the row that printed a label and no figures (a section heading). */
  section: string | null;
}

export interface ColumnTableSpec {
  /** The header line naming the columns (its lowest line, where the column words end). */
  header: RegExp;
  /** The words on the header line that head columns, left to right. */
  columnWord: RegExp;
  /** Which column to read (0-based, among the words matching columnWord). */
  column: number;
  /** Rows start after the first line matching this, below the header (default: the header). */
  rowsAfter?: RegExp;
  /** The total row's label; it closes the table and is returned as the last row. */
  end: RegExp;
  /** Lines to pass over (section headings, subtotals, footnotes). */
  skip?: RegExp;
  /** How far (characters) a figure may end from its column's header. Default 4. */
  tolerance?: number;
  /** Search for the header only after the first line matching this (the table's title). */
  after?: RegExp;
  /**
   * A line with a label and no figures continues onto the next row's label (a wrapped label).
   * Without this, such a line is a row whose cells are all blank.
   */
  wrapLabels?: boolean;
  /** The table continues on the next page: read to the end of this page, with no total row. */
  continues?: boolean;
  /**
   * A word printed on the line above the header, over the column read ("2027" of "FY 2027"):
   * the reader refuses the table unless that word stands nearer the column read than any other.
   */
  above?: string;
}

/**
 * The rows of one table on one page of pdftotext -layout text, with the figure each prints in
 * the chosen column, the total row last.
 */
export function readColumnTable(pageText: string, spec: ColumnTableSpec): ReadRow[] {
  const lines = pageText.split("\n");
  const from = spec.after ? lines.findIndex((l) => spec.after?.test(l)) : 0;
  if (from < 0) throw new Error(`table title ${spec.after} not found on the page`);
  const headerAt = lines.findIndex((l, i) => i >= from && spec.header.test(l));
  if (headerAt < 0) throw new Error(`table header ${spec.header} not found on the page`);
  const edges = words(lines[headerAt] ?? "")
    .filter((w) => spec.columnWord.test(w.text))
    .map((w) => w.end);
  if (spec.column >= edges.length)
    throw new Error(`header ${spec.header} has ${edges.length} columns, not ${spec.column + 1}`);
  if (spec.above !== undefined) {
    const nearest = (end: number) =>
      edges.reduce(
        (best, e, k) => (Math.abs(end - e) < Math.abs(end - (edges[best] ?? 0)) ? k : best),
        0,
      );
    const over = words(lines[headerAt - 1] ?? "").some(
      (w) => w.text === spec.above && nearest(w.end) === spec.column,
    );
    if (!over) throw new Error(`"${spec.above}" is not printed over column ${spec.column}`);
  }
  const rowsAt = spec.rowsAfter
    ? lines.findIndex((l, i) => i > headerAt && spec.rowsAfter?.test(l))
    : headerAt;
  if (rowsAt < 0) throw new Error(`rows marker ${spec.rowsAfter} not found below the header`);
  const tolerance = spec.tolerance ?? 4;
  const rows: ReadRow[] = [];
  let pending = "";
  let section: string | null = null;
  for (let i = rowsAt + 1; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (text.trim() === "" || spec.skip?.test(text)) continue;
    const ws = words(text);
    let first = ws.length;
    while (first > 0 && isFigure(ws[first - 1]?.text ?? "")) first--;
    let figures = ws.slice(first);
    // A figure split in two by the PDF ("-559, 171") ends the label where it starts, and its
    // second half is no figure of its own.
    let labelWords = ws.slice(0, first);
    const broken = labelWords.findIndex((w) =>
      /^[-(]?\$?\d{1,3},(\d{3})?/.test(plainFigure(w.text)),
    );
    if (broken >= 0) {
      const halfEnd = labelWords.at(-1)?.end ?? 0;
      if ((labelWords.at(-1)?.text ?? "").endsWith(",")) {
        const half = figures.find((f) => f.start - halfEnd <= 2 && /^\d{3}$/.test(f.text));
        const edge = edges[spec.column] ?? -Infinity;
        if (half && Math.abs(half.end - edge) <= (spec.tolerance ?? 4))
          throw new Error(`line ${i + 1} ("${text.trim()}") splits the figure in the column read`);
        figures = figures.filter((f) => f !== half);
      }
      labelWords = labelWords.slice(0, broken);
    }
    // Each figure (other than percentages) goes to the column whose header ends nearest to it.
    const placed = new Map<number, Word>();
    for (const f of figures) {
      if (isPercent(f.text)) continue;
      let best = -1;
      let distance = Infinity;
      edges.forEach((e, k) => {
        if (Math.abs(f.end - e) < distance) {
          distance = Math.abs(f.end - e);
          best = k;
        }
      });
      // A figure far from every column header (a footnote marker after the label, or a cell of
      // another column printed out of line) is not read.
      if (distance > tolerance) continue;
      if (placed.has(best))
        throw new Error(`line ${i + 1} ("${text.trim()}") prints two figures in column ${best}`);
      placed.set(best, f);
    }
    if (labelWords.length === 0) {
      // A line of percentages or a lone footnote marker belongs to no row.
      if (placed.size === 0) continue;
      throw new Error(`line ${i + 1} ("${text.trim()}") has figures but no label`);
    }
    if (figures.length === 0) {
      // A label line must not hide figures the reader failed to recognise.
      if (ws.some((w) => /^\(?-?\d{1,3}(,\d{3})+/.test(plainFigure(w.text))))
        throw new Error(`line ${i + 1} ("${text.trim()}") holds figures the reader cannot place`);
      if (spec.wrapLabels) {
        pending = pending ? `${pending} ${text.trim()}` : text.trim();
        continue;
      }
      section = text.trim();
    }
    labelWords = labelWords.filter((w) => w.text !== "$");
    const label = [pending, labelWords.map((w) => w.text).join(" ")]
      .filter((s) => s !== "")
      .join(" ");
    pending = "";
    const cell = placed.get(spec.column);
    const figure = cell ? plainFigure(cell.text) : null;
    rows.push({
      label,
      figure,
      value: figure === null ? null : amountOf(figure),
      line: i + 1,
      section,
    });
    if (spec.end.test(label)) return rows;
  }
  if (spec.continues) return rows;
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** The printed page number in a page's running footer ("1-11", "2-9", "53"), or the PDF page. */
export function folio(pageText: string, page: number): string {
  const lines = pageText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");
  const last = lines.at(-1) ?? "";
  const lfa = /(?:^|\s)(\d{1,2}[-‐]\d{1,3})$|^(\d{1,2}[-‐]\d{1,3})\s/.exec(last);
  if (lfa) return `printed page ${(lfa[1] ?? lfa[2] ?? "").replace("‐", "-")}`;
  const gopb = /(?:^|\s)(\d{1,3})\s*\.?$|^(\d{1,3})\s/.exec(last);
  if (gopb) return `printed page ${gopb[1] ?? gopb[2]}`;
  return `PDF page ${page}`;
}

export interface AgencyBlock {
  /** The appropriations subcommittee (or committee) as printed in the table's title. */
  subcommittee: string;
  /** The table's title as printed: "<subcommittee> Appropriations Subcommittee: Operating and ...". */
  title: string;
  /** The column read, as printed over it: "2027 Appropriated". */
  columnLabel: string;
  /** The agencies, as printed, with the budget year's appropriation (null where blank). */
  rows: ReadRow[];
  /** The block's printed Total in the column read. */
  total: ReadRow;
}

/**
 * The "Agencies" (or "Line Items") block of a subcommittee's "Operating and Capital Budget
 * including Expendable Funds and Accounts" table in LFA's Budget of the State of Utah: each
 * agency's appropriation for the budget year, in whole dollars, and the block's total. The block
 * repeats the table's column headers, or sits below the Sources of Finance rows that print them.
 */
export function readAgencyBlock(pageText: string, fiscalYear: number): AgencyBlock {
  const lines = pageText.split("\n");
  const titleAt = lines.findIndex((l) =>
    /^\s*(.+?) Appropriations (Subcommittee|Committee)\s*$/.test(l),
  );
  const kind = lines[titleAt + 1]?.trim() ?? "";
  if (
    titleAt < 0 ||
    kind !== "Operating and Capital Budget including Expendable Funds and Accounts"
  )
    throw new Error("not a subcommittee's Operating and Capital Budget table");
  const subcommittee = (lines[titleAt] ?? "")
    .trim()
    .replace(/ Appropriations (Subcommittee|Committee)$/, "");
  const blockAt = lines.findIndex((l, i) => i > titleAt && /^\s*(Agencies|Line Items)\b/.test(l));
  if (blockAt < 0) throw new Error(`${subcommittee}: no Agencies block on the page`);
  const columns = /\bAppropriated\s+(Supplemental|Supp'l)\b/;
  let headerAt = blockAt;
  if (!columns.test(lines[blockAt] ?? ""))
    for (
      headerAt = blockAt - 1;
      headerAt > titleAt && !columns.test(lines[headerAt] ?? "");
      headerAt--
    );
  if (headerAt <= titleAt)
    throw new Error(`${subcommittee}: no column header above the Agencies block`);
  const header = lines[headerAt] ?? "";
  const columnWord = /^(Appropriated|Supplemental|Supp'l|Revised)$/;
  const edges = words(header)
    .filter((w) => columnWord.test(w.text))
    .map((w) => w.end);
  // The budget year's column: the fourth header word, with the year printed above it.
  const edge = edges[3];
  const nearest = (end: number) =>
    edges.reduce(
      (best, e, k) => (Math.abs(end - e) < Math.abs(end - (edges[best] ?? 0)) ? k : best),
      0,
    );
  const year = words(lines[headerAt - 1] ?? "").find(
    (w) => w.text === String(fiscalYear) && nearest(w.end) === 3,
  );
  if (edge === undefined || !year)
    throw new Error(`${subcommittee}: no "${fiscalYear} Appropriated" column`);
  const text = [header, ...lines.slice(blockAt + 1)].join("\n");
  const rows = readColumnTable(text, {
    header: columns,
    columnWord,
    column: 3,
    end: /^Total$/,
  });
  const total = rows.at(-1);
  if (!total || total.value === null) throw new Error(`${subcommittee}: no total`);
  const body = rows.slice(0, -1).map((r) => ({ ...r, line: r.line - 1 + blockAt + 1 }));
  const sum = body.reduce((acc, r) => acc + (r.value ?? 0), 0);
  if (Math.abs(sum - total.value) > 0.5)
    throw new Error(
      `${subcommittee}: agencies add up to ${sum}, the block's total is ${total.value}`,
    );
  return {
    subcommittee,
    title: `${(lines[titleAt] ?? "").trim()}: ${kind}`,
    columnLabel: `${fiscalYear} Appropriated`,
    rows: body,
    total: { ...total, line: total.line - 1 + blockAt + 1 },
  };
}
