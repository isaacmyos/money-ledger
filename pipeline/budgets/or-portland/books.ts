// Readers for the City of Portland's budget books (pdftotext -layout text of one page at a time).
//
// Two layouts are read:
// - The FrameMaker books (FY 2021-22 to FY 2025-26): one label per row on one line, plain figures
//   ("1,234,567", "(943,638,430)"), a fixed number of figures per row. `flatRows` reads them; a
//   label printed alone on a line (a bureau's name above its funds, or the first half of a wrapped
//   "... Subtotal" label) is joined to the next row's label.
// - The books printed from the City's web budget book (FY 2026-27): dollar figures ("$1,234",
//   "($1,234)"), labels wrapped over two to four lines and centered on the row's figures, a blank
//   cell where a row has no figure, and two levels of rows told apart by indentation (bureau and
//   fund, or service area and bureau). `centeredRows` reads them: pdftotext prints a wrapped label
//   with as many lines above the figures as below them, so the label lines between two rows split
//   into the lower half of the first row's label and the upper half of the next one's.
//
// Every reader throws on anything it does not expect, and the place file checks every level of the
// tables against the next (funds against their bureau, bureaus against the grand total).

/** A printed figure: "1,234", "(1,234)", "$1,234", "($1,234)", "$(1,234)", "376.0", "(0)". */
const FIGURE = /^\(?\$?\(?-?(\d[\d,]*(\.\d+)?|\.\d+)\)?$/;
const DASH = /^[-–—]$/;

export interface PrintedFigure {
  text: string;
  /** The column just after the figure's last character, so right-aligned columns line up. */
  end: number;
}

export interface TextRow {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  figures: PrintedFigure[];
  /** 1-based line of the figures within the page text. */
  line: number;
  /** The column the label starts at (its smallest, for a wrapped label). */
  indent: number;
  /** The PDF page the figures are printed on (multi-page readers). */
  page?: number;
}

/** A printed figure as a number: parentheses are negative, a dash is zero. */
export function amountOf(figure: string): number {
  if (DASH.test(figure)) return 0;
  if (!FIGURE.test(figure)) throw new Error(`not a figure: ${figure}`);
  const negative = figure.includes("(") || figure.includes("-");
  const value = Number(figure.replace(/[$(),-]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`not a figure: ${figure}`);
  return negative && value !== 0 ? -value : value;
}

/** One line of layout text: its label (with indent) and the figures at its right end. */
export function splitLine(text: string, line: number): TextRow {
  const tokens = [...text.matchAll(/\S+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const figures: PrintedFigure[] = [];
  for (let last = tokens.at(-1); last !== undefined; last = tokens.at(-1)) {
    if (last.text === "$") {
      tokens.pop(); // a lone "$" before its number
      continue;
    }
    if (!FIGURE.test(last.text) && !DASH.test(last.text)) break;
    figures.unshift({ text: last.text, end: last.end });
    tokens.pop();
  }
  return {
    label: tokens.map((t) => t.text).join(" "),
    figures,
    line,
    indent: tokens[0]?.start ?? -1,
  };
}

export interface RowsSpec {
  /** The line just above the first row (the column header's last line). */
  start: RegExp;
  /** Look for `start` only below the first line matching this (a section heading). */
  after?: RegExp | undefined;
  /** The table's total row, matched against the whole label; it is the last row returned. */
  end?: RegExp | undefined;
  /** Lines inside the table to pass over (running heads, folios, repeated headers). */
  skip?: RegExp | undefined;
}

/** Wrapped label lines joined: "Community-" and "Based" make "Community-Based". */
export function joinWrapped(parts: string[]): string {
  return parts.reduce(
    (acc, part) => (acc === "" ? part : acc.endsWith("-") ? acc + part : `${acc} ${part}`),
    "",
  );
}

/** Running heads and folios of both layouts. */
const FURNITURE =
  /City of Portland, Oregon|City of Portland Fiscal Year 20\d\d-\d\d (Proposed|Adopted) Budget|^\s*\d{1,4}\s*$|^\s*Financial Summaries\s*$/;

function bodyLines(text: string, spec: RowsSpec): { text: string; line: number }[] {
  const lines = text.split("\n");
  const from = spec.after ? lines.findIndex((l) => spec.after?.test(l) ?? false) : 0;
  if (from < 0) throw new Error(`section ${spec.after} not found on the page`);
  const startAt = lines.findIndex((l, i) => i > from && spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const out: { text: string; line: number }[] = [];
  for (const [i, t] of lines.entries()) {
    if (i <= startAt || t.trim() === "" || FURNITURE.test(t) || spec.skip?.test(t)) continue;
    out.push({ text: t, line: i + 1 });
  }
  return out;
}

/**
 * Rows of a FrameMaker table: each row's figures are on one line with its label; a line with no
 * figures is the start of the next row's label. Each row must print `columns` figures. Reads to
 * the total row (`end`) or, without `end`, to the foot of the page.
 */
export function flatRows(text: string, spec: RowsSpec & { columns: number }): TextRow[] {
  const rows: TextRow[] = [];
  let pending: TextRow | null = null as TextRow | null;
  for (const { text: t, line } of bodyLines(text, spec)) {
    const r = splitLine(t, line);
    if (r.figures.length === 0) {
      const before: TextRow | null = pending;
      pending =
        before === null
          ? { ...r, figures: [] }
          : { ...before, label: `${before.label} ${r.label}` };
      continue;
    }
    if (r.figures.length !== spec.columns)
      throw new Error(
        `line ${line} ("${t.trim()}") has ${r.figures.length} figures, expected ${spec.columns}`,
      );
    const label = [pending?.label ?? "", r.label].filter((s) => s !== "").join(" ");
    if (label === "") throw new Error(`line ${line} has figures but no label`);
    const indent =
      pending && pending.indent >= 0
        ? Math.min(pending.indent, r.indent < 0 ? Infinity : r.indent)
        : r.indent;
    pending = null;
    rows.push({ label, figures: r.figures, line, indent });
    if (spec.end?.test(label)) return rows;
  }
  if (spec.end) throw new Error(`total row ${spec.end} not found after the table header`);
  if (pending) throw new Error(`label "${pending.label}" at the foot of the page has no figures`);
  return rows;
}

/**
 * Rows of a web-book table, whose wrapped labels are centered on their figures (see the file's
 * header), read across its pages in order: a row's label may run onto the next page. A row's label
 * lines on one page must share one indentation; anything else stops the reading. The total row
 * (`end`) is looked for on the last page only, and `after` applies to the first page only.
 */
export interface CenteredSpec extends RowsSpec {
  /**
   * Where a row's label runs over a page break, it is not centered: pdftotext prints its first
   * lines beside the figures at the foot of one page and the rest at the head of the next. For
   * each such page (by PDF page): the number of label lines at its head that end the previous
   * page's last row, which also takes every label line left at the foot of its own page. Declared
   * by the place file; where a page needs one and has none, the error names the values that read.
   */
  carry?: Readonly<Record<number, number>> | undefined;
}

export function centeredRows(
  pages: { page: number; text: string }[],
  spec: CenteredSpec,
): TextRow[] {
  try {
    return readCentered(pages, spec, false);
  } catch (error) {
    // Find the first page that does not read, and the carries that would let it read.
    for (let j = 1; j < pages.length; j++) {
      const page = pages[j]?.page ?? 0;
      const prefix = pages.slice(0, j + 1);
      const loose = { ...spec, end: undefined };
      try {
        readCentered(prefix, loose, true);
        continue;
      } catch {
        if (spec.carry?.[page] !== undefined) break;
        const fits = [1, 2, 3, 4].filter((c) => {
          try {
            readCentered(prefix, { ...loose, carry: { ...spec.carry, [page]: c } }, true);
            return true;
          } catch {
            return false;
          }
        });
        throw new Error(
          `${error instanceof Error ? error.message : String(error)} (p${page} reads with a carry of ${fits.length ? fits.join(" or ") : "none of 1 to 4"})`,
        );
      }
    }
    throw error;
  }
}

function readCentered(
  pages: { page: number; text: string }[],
  spec: CenteredSpec,
  allowFoot: boolean,
): TextRow[] {
  const rows: TextRow[] = [];
  let labels: TextRow[] = [];
  let previous: { row: TextRow; parts: TextRow[]; below: number } | null = null;
  const close = (p: NonNullable<typeof previous>) => {
    const below = labels.splice(0, p.below);
    if (below.length < p.below)
      throw new Error(
        `p${p.row.page} line ${p.row.line}: the row's label's lower lines are missing`,
      );
    p.parts.push(...below);
    const here = p.parts.filter((x) => x.page === p.row.page).map((x) => x.indent);
    if (here.length === 0) throw new Error(`line ${p.row.line}: no label on the figures' page`);
    if (Math.max(...here) - Math.min(...here) > 1)
      throw new Error(
        `p${p.row.page} line ${p.row.line}: the label lines ${p.parts.map((x) => `"${x.label}"`).join(", ")} are not one row`,
      );
    p.row.label = joinWrapped(p.parts.map((x) => x.label));
    p.row.indent = Math.min(...here);
  };
  for (const [i, { page, text }] of pages.entries()) {
    const last = i === pages.length - 1;
    const carried = spec.carry?.[page] ?? 0;
    if (carried > 0) {
      if (!previous) throw new Error(`p${page}: no row at the foot of the previous page`);
      previous.below = labels.length + carried;
    }
    const pageSpec = i === 0 ? spec : { ...spec, after: undefined };
    for (const { text: t, line } of bodyLines(text, pageSpec)) {
      const r = { ...splitLine(t, line), page };
      if (r.figures.length === 0) {
        labels.push(r);
        continue;
      }
      if (previous) close(previous);
      const above = labels;
      labels = [];
      const parts = [...above, ...(r.label !== "" ? [{ ...r, figures: [] }] : [])];
      if (parts.length === 0)
        throw new Error(`p${page} line ${line} ("${t.trim()}") has figures but no label`);
      const row: TextRow = { label: "", figures: r.figures, line, indent: -1, page };
      previous = { row, parts, below: above.length };
      rows.push(row);
      if (last && spec.end && above.length === 0 && spec.end.test(r.label)) {
        close(previous);
        return rows;
      }
    }
  }
  if (previous && allowFoot) previous.below = Math.min(previous.below, labels.length);
  if (previous) close(previous);
  if (spec.end) throw new Error(`total row ${spec.end} not found after the table header`);
  if (labels.length > 0 && !allowFoot)
    throw new Error(
      `label lines at the foot of the table have no figures: ${labels.map((l) => l.label).join(" / ")}`,
    );
  return rows;
}

/**
 * Each row's level (0 for the outermost) from its indentation, read per page: the books shift a
 * page's text left or right by a few columns, so indents are compared within a page. A page whose
 * rows all share one indentation (a page of funds only) gets the level given by `single`.
 */
export function levelsOf(
  rows: TextRow[],
  single: ReadonlyMap<number, number> = new Map(),
): number[] {
  const clustersOf = new Map<number | undefined, number[]>();
  for (const page of new Set(rows.map((r) => r.page))) {
    const indents = [...new Set(rows.filter((r) => r.page === page).map((r) => r.indent))].sort(
      (a, b) => a - b,
    );
    const clusters: number[] = [];
    for (const i of indents)
      if (clusters.length === 0 || i - (clusters.at(-1) ?? 0) > 1) clusters.push(i);
    clustersOf.set(page, clusters);
  }
  return rows.map((r) => {
    const clusters = clustersOf.get(r.page) ?? [];
    if (clusters.length === 1 && r.page !== undefined) return single.get(r.page) ?? 0;
    let level = 0;
    for (const [k, c] of clusters.entries()) if (r.indent >= c) level = k;
    return level;
  });
}

/** The pages (other than the first) whose rows all share one indentation. */
export function singleIndentPages(rows: TextRow[]): number[] {
  const pages = [...new Set(rows.map((r) => r.page))].filter((p): p is number => p !== undefined);
  return pages.filter((p) => {
    const indents = rows.filter((r) => r.page === p).map((r) => r.indent);
    return Math.max(...indents) - Math.min(...indents) <= 1;
  });
}

/** The figure a row prints in the right-most column: its last figure, which must line up with it. */
export function lastColumnFigure(row: TextRow, rightEdge: number): PrintedFigure {
  const f = row.figures.at(-1);
  if (!f) throw new Error(`"${row.label}" prints no figure`);
  if (Math.abs(f.end - rightEdge) > 2)
    throw new Error(`"${row.label}": its last figure ${f.text} is not in the right-most column`);
  return f;
}

export interface LeveledRow {
  label: string;
  amount: number;
  figure: string;
  level: number;
  page: number;
}

/**
 * Check a two-level table: every level-0 row equals the sum of the level-1 rows under it (where it
 * has any), and the total equals the sum of the level-0 rows. Money is checked exactly; a table of
 * rounded figures (FTE to the tenth) passes `precision` to allow half a printed unit per figure.
 */
export function checkTwoLevels(
  rows: LeveledRow[],
  total: number,
  precision: number,
  what: string,
): void {
  const off = (sum: number, printed: number, figures: number) =>
    precision >= 1 ? sum !== printed : Math.abs(sum - printed) > (precision * figures) / 2 + 1e-9;
  let parent: LeveledRow | null = null;
  let sum = 0;
  let children = 0;
  const closeParent = () => {
    if (parent && children > 0 && off(sum, parent.amount, children + 1))
      throw new Error(
        `${what}: the rows under "${parent.label}" add up to ${sum}, it prints ${parent.amount}`,
      );
  };
  for (const row of rows) {
    if (row.level === 0) {
      closeParent();
      parent = row;
      sum = 0;
      children = 0;
    } else if (row.level === 1) {
      if (!parent) throw new Error(`${what}: "${row.label}" comes before any heading row`);
      sum += row.amount;
      children += 1;
    } else throw new Error(`${what}: "${row.label}" is at level ${row.level}`);
  }
  closeParent();
  const tops = rows.filter((x) => x.level === 0);
  const top = tops.reduce((a, x) => a + x.amount, 0);
  if (off(top, total, tops.length + 1))
    throw new Error(`${what}: the top rows add up to ${top}, the total is ${total}`);
}

/**
 * Table 2 of a FrameMaker book, the Appropriation Schedule: under each bureau's name, one row per
 * fund, then the bureau's "<Bureau> Subtotal" row; the last page ends with the "Total" row. The
 * subtotal's label is printed three ways: on one line with its figures; with the bureau's name on
 * the line above and "Subtotal" beside the figures; or with the name (or its first part) beside
 * the figures and the rest, ending in "Subtotal", on the line below. Every subtotal must equal the
 * sum of the fund rows above it, in every column, and the total the sum of the subtotals.
 */
export function appropriationSchedule(
  pages: { page: number; text: string }[],
  spec: { start: RegExp; columns: number },
): { bureaus: TextRow[]; total: TextRow } {
  const bureaus: TextRow[] = [];
  let funds: TextRow[] = [];
  let total: TextRow | null = null;
  const values = (r: TextRow) => r.figures.map((f) => amountOf(f.text));
  const subtotal = /^(.*\S)?\s*Subtotal$/;
  const closeBureau = (row: TextRow, name: string) => {
    if (funds.length === 0) throw new Error(`"${name}" subtotal has no fund rows above it`);
    const sums = new Array<number>(spec.columns).fill(0);
    for (const f of funds) values(f).forEach((v, k) => (sums[k] = (sums[k] ?? 0) + v));
    values(row).forEach((v, k) => {
      if (v !== sums[k])
        throw new Error(
          `"${name}" subtotal: column ${k + 1} prints ${v}, its funds add up to ${sums[k]}`,
        );
    });
    bureaus.push({ ...row, label: name });
    funds = [];
  };
  for (const [i, { page, text }] of pages.entries()) {
    const last = i === pages.length - 1;
    const lines = bodyLines(text, spec).map(({ text: t, line }) => ({
      ...splitLine(t, line),
      page,
    }));
    let pending: string | null = null;
    for (let k = 0; k < lines.length; k++) {
      const r = lines[k];
      if (!r) continue;
      if (r.figures.length === 0) {
        if (subtotal.test(r.label))
          throw new Error(`p${page} line ${r.line}: "${r.label}" with no figures above`);
        pending = pending ? `${pending} ${r.label}` : r.label;
        continue;
      }
      if (r.figures.length !== spec.columns)
        throw new Error(
          `p${page} line ${r.line}: ${r.figures.length} figures, expected ${spec.columns}`,
        );
      const next = lines[k + 1];
      if (subtotal.test(r.label)) {
        const name = [pending, r.label.replace(/\s*Subtotal$/, "")].filter((s) => s).join(" ");
        closeBureau(r, name);
      } else if (next && next.figures.length === 0 && subtotal.test(next.label)) {
        const rest = next.label.replace(/\s*Subtotal$/, "");
        closeBureau(r, [pending, r.label, rest].filter((s) => s).join(" "));
        k += 1;
      } else if (r.label === "Total" && pending === null) {
        if (!last) throw new Error(`p${page}: the "Total" row is not on the table's last page`);
        total = r;
        break;
      } else funds.push(r);
      pending = null;
    }
  }
  if (!total) throw new Error("the Appropriation Schedule has no Total row");
  if (funds.length > 0) throw new Error("fund rows after the last subtotal");
  const t = values(total);
  for (let k = 0; k < spec.columns; k++) {
    const sum = bureaus.reduce((a, b) => a + (values(b)[k] ?? 0), 0);
    if (sum !== t[k])
      throw new Error(`Total: column ${k + 1} prints ${t[k]}, the subtotals add up to ${sum}`);
  }
  return { bureaus, total };
}
