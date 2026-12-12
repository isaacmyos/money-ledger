// Readers for Maryland's budget books, as pdftotext -layout prints them.
//
// The Department of Budget and Management's books leave cells blank where a fund or a year has no
// money (the FY 2023 Fiscal Digest prints no dash at all; the Budget Highlights leave a year blank
// for an agency that did not exist), so a row's figures cannot be counted from the right as
// lib/layout.ts does. These readers place each figure by where it ends on the line: the figures of
// a page fall into right-aligned columns, whose edges are taken from the rows that print every
// column (or, on a page with no such row, from the column headings), and each figure goes to the
// column whose edge is nearest. A figure in no column, or two figures in one, stops the place.
//
// Two tables are read:
// - columnTable: a summary by agency (Budget Highlights Appendix I "All Budgeted Funds as Proposed"
//   and "General Funds as Proposed", Appendix II "Position Summary"), one row per agency, closed by
//   a "Total" row, over one or more pages.
// - readDigestSummary: the Fiscal Digest's "Summary of Operating Budget Appropriations" (the
//   enacted budget by program, with general, special, federal, total and reimbursable funds). Each
//   agency opens with a heading row (its three-character code, such as "W00", and its name) and
//   closes with its "Total ..." row; an agency with a single program prints no total row, and its
//   program row is its total. Every row must print general + special + federal = total funds, and
//   the agencies must add to the grand total in each of those columns, or the place stops.

/** A printed figure: "1,234", "(1,234)", "14.50", "(3.00)", or a dash for none. */
const NUMBER = String.raw`(\d{1,3}(,\d{3})+|\d+)(\.\d+)?`;
const FIGURE = new RegExp(String.raw`^(\(${NUMBER}\)|-?${NUMBER})$|^[-–—]$`);

export interface Cell {
  /** The figure as printed. */
  text: string;
  /** Character position just past the figure's last character on the line. */
  end: number;
}

export interface SplitLine {
  /** The words before the figures, single-spaced. */
  label: string;
  cells: Cell[];
}

/**
 * A line's label and its figures (taken from the right), each with where it ends. A number set one
 * space after a word belongs to the label ("Maryland 529", "Grants -"): the books set figures
 * apart from their labels by two or more spaces.
 */
export function splitLine(text: string): SplitLine {
  const words = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const cells: Cell[] = [];
  while (words.length > 0) {
    const last = words.at(-1) as { text: string; start: number; end: number };
    if (!FIGURE.test(last.text)) break;
    const before = words.at(-2);
    if (before && !FIGURE.test(before.text) && last.start - before.end < 2) break;
    cells.unshift({ text: last.text, end: last.end });
    words.pop();
  }
  return { label: words.map((w) => w.text).join(" "), cells };
}

/** A printed figure as a number; null for a dash or a blank cell. Parentheses are negative. */
export function figure(text: string | null): number | null {
  if (text === null || /^[-–—]$/.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) throw new Error(`not a figure: ${text}`);
  return negative ? -Number(digits) : Number(digits);
}

/** Most characters a figure may end away from its column's edge (pdftotext places proportional type). */
const DRIFT = 7;

/**
 * The right edges of a page's `columns` columns: the middle of where the figures of the rows that
 * print every column end, or else the ends of the header line's last `columns` headings (words set
 * apart by two or more spaces). Throws when neither gives the edges.
 */
export function columnEdges(rows: Cell[][], columns: number, header: string): number[] {
  const full = rows.filter((r) => r.length === columns);
  if (full.length > 0)
    return Array.from({ length: columns }, (_, i) => {
      const ends = full.map((r) => (r[i] as Cell).end).sort((a, b) => a - b);
      return ends[Math.floor(ends.length / 2)] as number;
    });
  const headings = [...header.matchAll(/\S+(?: \S+)*/g)].map((m) => m.index + m[0].length);
  if (headings.length < columns)
    throw new Error(`no row prints all ${columns} figures and the header has too few headings`);
  return headings.slice(-columns);
}

/**
 * Which column each figure of a row belongs to: a row printing every column takes them in order;
 * otherwise figures keep their order and each goes to the
 * column whose edge is nearest, within DRIFT characters. Throws when a figure lies in no column or
 * two figures would share one.
 */
export function placeCells(cells: Cell[], edges: number[]): (string | null)[] {
  // A row printing every column needs no placing (wide figures can run past their column's edge).
  if (cells.length === edges.length) return cells.map((c) => c.text);
  const out: (string | null)[] = edges.map(() => null);
  let from = 0;
  for (const c of cells) {
    let best = -1;
    for (let i = from; i < edges.length; i++)
      if (
        best < 0 ||
        Math.abs((edges[i] as number) - c.end) < Math.abs((edges[best] as number) - c.end)
      )
        best = i;
    if (best < 0 || Math.abs((edges[best] as number) - c.end) > DRIFT)
      throw new Error(
        `figure ${c.text} ends at ${c.end}, in no column (edges ${edges.join(", ")})`,
      );
    out[best] = c.text;
    from = best + 1;
  }
  return out;
}

export interface PageText {
  page: number;
  text: string;
}

export interface ColumnRow {
  /** The label as printed. */
  label: string;
  /** One entry per column: the figure as printed, or null for a blank cell. */
  cells: (string | null)[];
  page: number;
}

export interface ColumnTableSpec {
  /** The column header line (the last line of the header); rows start on the next line. */
  header: RegExp;
  /** How many figure columns the table has. */
  columns: number;
  /** The total row's label; it closes the table on the last page. */
  end: RegExp;
}

/**
 * A summary by agency over one or more pages: every row with figures until the total row, which
 * is returned last. Lines without figures (headings, notes) are passed over; a row with figures and
 * no label stops the place.
 */
export function columnTable(pages: PageText[], spec: ColumnTableSpec): ColumnRow[] {
  const rows: ColumnRow[] = [];
  for (const [n, p] of pages.entries()) {
    const lines = p.text.split("\n");
    // A continued page may print its rows without repeating the header.
    const at = lines.findIndex((l) => spec.header.test(l));
    if (at < 0 && n === 0) throw new Error(`p${p.page}: column header ${spec.header} not found`);
    const split = lines.slice(at + 1).map(splitLine);
    const withFigures = split.filter((s) => s.cells.length > 0);
    const edges = columnEdges(
      withFigures.map((s) => s.cells),
      spec.columns,
      at < 0 ? "" : (lines[at] as string),
    );
    for (const s of withFigures) {
      if (s.label === "") throw new Error(`p${p.page}: a row has figures but no label`);
      rows.push({ label: s.label, cells: placeCells(s.cells, edges), page: p.page });
      if (spec.end.test(s.label)) {
        if (n !== pages.length - 1)
          throw new Error(`p${p.page}: the total row comes before the table's last page`);
        return rows;
      }
    }
  }
  throw new Error(`total row ${spec.end} not found`);
}

/**
 * How a reader finds a page: its printed folio when the page ends with one ("C.30", "I1.2",
 * "App. II pg.1"), otherwise its index in the PDF.
 */
export function pageLabel(text: string, page: number): string {
  const last = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "")
    .at(-1);
  if (last && /^(App\. [A-Z0-9]+ pg\. ?\d+|[A-Z][A-Z0-9]{0,2}\. ?\d+)$/.test(last))
    return `printed page ${last}`;
  return `PDF page ${page}`;
}

/** The Fiscal Digest's columns, left to right. */
export const DIGEST_COLUMNS = [
  "General Funds",
  "Special Funds",
  "Federal Funds",
  "Total Funds",
  "Reimbursable Funds",
] as const;

export interface DigestRow {
  /** The row's label as printed, code included: "W00 Total Department of State Police". */
  printed: string;
  /** General, special, federal, total and reimbursable funds (a blank or a dash is 0). */
  amounts: number[];
  page: number;
}

export interface DigestAgency {
  /** The agency's three-character code: "W00". */
  code: string;
  /** The agency's name as its heading row prints it: "Department of State Police". */
  name: string;
  /** Its total row, or its one program row when it prints no total. */
  row: DigestRow;
}

export interface DigestSummary {
  agencies: DigestAgency[];
  /** The grand total row (labeled "Total Grand Total", or printed with no label). */
  total: DigestRow;
}

const AGENCY_CODE = /^[A-Z]\d{2}$/;
const ROW_CODE = /^[A-Z]\d{2}[A-Z0-9.]*$/;
const STARS_CODE = /^\d{2,8}$/;
const DIGEST_HEADER = /General Funds\s+Special Funds\s+Federal Funds\s+Total Funds/;

const sameName = (a: string, b: string) =>
  a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase();

/** The code, STARS number and name of a row label: "W00A0102 41010102 Field Operations Bureau". */
function labelParts(label: string): { code: string | null; name: string } {
  const words = label.split(" ");
  let code: string | null = null;
  if (words.length > 0 && ROW_CODE.test(words[0] as string)) code = words.shift() as string;
  if (code !== null && words.length > 1 && STARS_CODE.test(words[0] as string)) words.shift();
  return { code, name: words.join(" ") };
}

/**
 * The agencies of the Fiscal Digest's Summary of Operating Budget Appropriations and its grand
 * total. `pages` are the summary's pages for the general, special and federal funds, in order (not
 * the higher education institutions' page that follows them).
 */
export function readDigestSummary(pages: PageText[]): DigestSummary {
  const agencies: DigestAgency[] = [];
  let current: { code: string; name: string; rows: DigestRow[]; total: DigestRow | null } | null =
    null;
  let grand: DigestRow | null = null;
  const close = () => {
    if (!current) return;
    const { code, name, rows, total } = current;
    if (total) agencies.push({ code, name, row: total });
    else if (rows.length === 1) agencies.push({ code, name, row: rows[0] as DigestRow });
    else
      throw new Error(
        `agency ${code} ${name}: no total row and ${rows.length} program rows (expected one)`,
      );
    current = null;
  };
  for (const p of pages) {
    if (grand) throw new Error(`p${p.page}: a page after the grand total`);
    const lines = p.text.split("\n");
    const at = lines.findIndex((l) => DIGEST_HEADER.test(l));
    if (at < 0) throw new Error(`p${p.page}: the Fiscal Digest column header is not on the page`);
    const split = lines.slice(at + 1).map(splitLine);
    const edges = columnEdges(
      split.filter((s) => s.cells.length > 0).map((s) => s.cells),
      DIGEST_COLUMNS.length,
      lines[at] as string,
    );
    for (const s of split) {
      if (s.cells.length === 0) {
        const words = s.label.split(" ");
        if (words.length > 1 && AGENCY_CODE.test(words[0] as string)) {
          close();
          current = {
            code: words[0] as string,
            name: words.slice(1).join(" "),
            rows: [],
            total: null,
          };
        }
        continue;
      }
      if (grand) throw new Error(`p${p.page}: a row after the grand total: ${s.label}`);
      const amounts = placeCells(s.cells, edges).map((c) => figure(c) ?? 0);
      const [gf, sf, ff, tf] = amounts as [number, number, number, number];
      if (gf + sf + ff !== tf)
        throw new Error(
          `p${p.page} "${s.label}": general ${gf} + special ${sf} + federal ${ff} is not the total ${tf}`,
        );
      const row: DigestRow = { printed: s.label, amounts, page: p.page };
      if (s.label === "" || /^Total\s+Grand Total$/.test(s.label)) {
        close();
        grand = row;
        continue;
      }
      if (!current) throw new Error(`p${p.page}: "${s.label}" comes before any agency heading`);
      const { code, name } = labelParts(s.label);
      const ownCode = code === null || code === current.code;
      if (ownCode && name.startsWith("Total ")) {
        if (!sameName(name, `Total ${current.name}`))
          throw new Error(
            `p${p.page}: "${s.label}" does not close agency ${current.code} ${current.name}`,
          );
        if (current.total) throw new Error(`agency ${current.code}: two total rows`);
        current.total = row;
      } else current.rows.push(row);
    }
  }
  close();
  if (!grand) throw new Error("the grand total row was not found");
  const total: DigestRow = grand;
  for (const [i, column] of DIGEST_COLUMNS.slice(0, 4).entries()) {
    const sum = agencies.reduce((acc, a) => acc + (a.row.amounts[i] as number), 0);
    if (sum !== total.amounts[i])
      throw new Error(
        `${column}: the agencies add up to ${sum}, the grand total is ${total.amounts[i]}`,
      );
  }
  return { agencies, total };
}
