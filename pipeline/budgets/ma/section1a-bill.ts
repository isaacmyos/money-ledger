// Section 1A of a Massachusetts General Appropriations bill as the Legislature prints it: the
// revenue by source and fund that the act declares "necessary and sufficient to provide the means
// to defray the appropriations" (the budgeted revenue estimate), in millions of dollars to one
// decimal, one column per fund group ("All Budgeted Funds", "General Fund", ...).
//
// The table is read from the bill's PDF with `pdftotext -raw` (the page's text in content-stream
// order), not -layout: the bills set some rows with their label below or above their figures, and
// split a negative figure into a "-" and the rest on separate lines, which -layout shows on three
// lines but -raw prints as label, then figures. Every figure is still confirmed on its page by the
// pdfplumber second reading.
//
// Rows: each source row of the table's blocks (taxes, statutory tax transfers, tax initiatives and
// other taxes, non-tax revenue). Subtotal rows ("Total Statutory Tax Transfers", "Fiscal Year 2024
// Base Tax Revenue Estimate", "Other Tax Total") are not lines; the "Grand Total" row is the total.
// Block headings ("Statutory Tax Transfers", "FY2020 ADDITIONAL TAXES") are dropped; any other
// label text that is not on a figure's line must be a row label wrapped over lines, or the reader
// stops.
import { execFileSync } from "node:child_process";

/** One row of the table: its label as printed (wrapped lines joined) and its figures, in millions. */
export interface Section1ARow {
  label: string;
  /** In column order; a printed "-" is 0. */
  figures: number[];
  /** The PDF page its first figure is printed on. */
  page: number;
}

export interface Section1ATable {
  /** The source rows, in printed order (subtotals left out). */
  rows: Section1ARow[];
  /** The subtotal rows, the Grand Total last. */
  subtotals: Section1ARow[];
  /** Every row in printed order, sources and subtotals. */
  all: Section1ARow[];
  grandTotal: Section1ARow;
  /** How many figure columns the Grand Total row prints. */
  columns: number;
  /** The column headings' words, as printed above the first row. */
  header: string;
}

/** A printed figure: "2,451.9", "$4,527.6", "-$1,463.5", "(939.7)", or "-" for none. */
const FIGURE = /^(-?\$?\d[\d,]*\.\d|\(\$?\d[\d,]*\.\d\)|-)$/;

/** Block headings and page furniture printed between rows. */
const HEADING =
  /^(Statutory (Tax )?Transfers|Non-Tax Revenue|Tax Initiatives and Other Tax Revenue|(Revenue )?Source|FY ?\d{4} [A-Z][A-Z -]*|\d+ of \d+)$/;

/** Subtotal rows: printed sums of the rows above them, not sources. */
const SUBTOTAL = /^total\b|\btotal$|base tax revenue estimate$/i;

const GRAND_TOTAL = /grand total$/i;

function figureValue(token: string): number {
  if (token === "-") return 0;
  const negative = token.startsWith("-") || token.startsWith("(");
  const value = Number(token.replace(/[-$,()]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`"${token}" is not a figure`);
  return negative ? -value : value;
}

/** A line's label (text before its trailing figures) and its figures. */
function split(line: string): { label: string; figures: number[] } {
  const tokens = line.split(/\s+/).filter((t) => t !== "");
  let i = tokens.length;
  while (i > 0 && FIGURE.test(tokens[i - 1] as string)) i -= 1;
  // A label never ends in a lone "-": "Sales - Regular" keeps its dash inside the label.
  return { label: tokens.slice(0, i).join(" "), figures: tokens.slice(i).map(figureValue) };
}

/** One page's text in content-stream order. */
export function rawPageText(path: string, page: number): string {
  return execFileSync("pdftotext", ["-raw", "-f", String(page), "-l", String(page), path, "-"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
}

/**
 * The Section 1A table from the raw text of the pages it is printed on, from its first source row
 * ("Alcoholic Beverages") to its Grand Total row.
 */
export function readSection1A(pages: { page: number; text: string }[]): Section1ATable {
  const lines: { page: number; text: string }[] = [];
  for (const p of pages)
    for (const text of p.text.split("\n")) {
      const t = text.trim();
      if (t !== "") lines.push({ page: p.page, text: t });
    }
  // A negative figure split over two lines: "-" then "$1,463.5".
  for (let i = lines.length - 2; i >= 0; i -= 1) {
    const a = lines[i] as { page: number; text: string };
    const b = lines[i + 1] as { page: number; text: string };
    if (a.text === "-" && /^\$\d/.test(b.text))
      lines.splice(i, 2, { page: a.page, text: `-${b.text}` });
  }
  const start = lines.findIndex((l) => /^Alcoholic Beverages\b/.test(l.text));
  if (start < 0) throw new Error("Section 1A: no Alcoholic Beverages row");
  const end = lines.findIndex((l, i) => i > start && GRAND_TOTAL.test(split(l.text).label));
  if (end < 0) throw new Error("Section 1A: no Grand Total row");
  const columns = split((lines[end] as { text: string }).text).figures.length;
  if (columns < 2) throw new Error("Section 1A: the Grand Total row prints fewer than two figures");
  let headerFrom = -1;
  for (let i = start - 1; i >= 0 && headerFrom < 0; i -= 1)
    if (/^(Revenue )?Source$/.test((lines[i] as { text: string }).text)) headerFrom = i;
  const header = lines
    .slice(Math.max(headerFrom, 0), start)
    .map((l) => l.text)
    .join(" ");

  const rows: Section1ARow[] = [];
  let open: Section1ARow | null = null;
  let pending: string[] = [];
  const close = () => {
    if (open) rows.push(open);
    open = null;
  };
  for (const l of lines.slice(start, end + 1)) {
    const { label, figures } = split(l.text);
    if (figures.length === 0) {
      close();
      pending.push(label);
      continue;
    }
    if (label !== "") {
      const stray = pending.filter((p) => !HEADING.test(p));
      if (stray.length > 0)
        throw new Error(
          `Section 1A: "${stray.join(" ")}" is printed before "${label}" and is no heading`,
        );
      close();
      open = { label, figures, page: l.page };
    } else if (pending.length > 0) {
      close();
      const parts = [...pending];
      while (parts.length > 0 && HEADING.test(parts[0] as string)) parts.shift();
      if (parts.length === 0) throw new Error(`Section 1A: figures with no label on p${l.page}`);
      open = { label: parts.join(" "), figures, page: l.page };
    } else if (open && open.figures.length + figures.length <= columns) {
      // The rest of a row whose last figure was split onto the next lines.
      (open as Section1ARow).figures.push(...figures);
    } else throw new Error(`Section 1A: figures with no row on p${l.page}: "${l.text}"`);
    pending = [];
    if (open && (open as Section1ARow).figures.length >= columns) close();
  }
  close();
  const grand = rows.at(-1);
  if (!grand || !GRAND_TOTAL.test(grand.label))
    throw new Error("Section 1A: the last row is not the Grand Total");
  const sources = rows.slice(0, -1).filter((r) => !SUBTOTAL.test(r.label));
  for (const r of sources) {
    if (r.figures.length < 2)
      throw new Error(`Section 1A: "${r.label}" prints fewer than two figures`);
    if (r.figures.length > columns)
      throw new Error(`Section 1A: "${r.label}" prints too many figures`);
  }
  const labels = sources.map((r) => r.label);
  const twice = labels.find((x, i) => labels.indexOf(x) !== i);
  if (twice) throw new Error(`Section 1A: "${twice}" is printed twice`);
  return {
    rows: sources,
    subtotals: rows.filter((r) => SUBTOTAL.test(r.label)),
    all: rows,
    grandTotal: grand,
    columns,
    header,
  };
}

/**
 * Where a column's printed subtotals do not add up. Each subtotal row (the Grand Total included)
 * must equal either the sources printed since the previous subtotal (its own block: "Total
 * Non-Tax Revenue") or all the sources printed so far (a running total: "Total Taxes for Budget"),
 * within the rounding of the figures it adds (half a tenth of a million each). An empty list means
 * the column adds up.
 */
export function columnProblems(table: Section1ATable, column: number): string[] {
  const problems: string[] = [];
  let block = { sum: 0, rows: 0 };
  let running = { sum: 0, rows: 0 };
  for (const r of table.all) {
    const value = r.figures[column];
    if (!SUBTOTAL.test(r.label)) {
      const v = value ?? 0;
      block = { sum: block.sum + v, rows: block.rows + 1 };
      running = { sum: running.sum + v, rows: running.rows + 1 };
      continue;
    }
    if (value === undefined) {
      problems.push(`"${r.label}" prints no figure in column ${column + 1}`);
      continue;
    }
    const within = (s: { sum: number; rows: number }) =>
      Math.abs(s.sum - value) <= (0.1 * (s.rows + 1)) / 2 + 1e-9;
    if (!within(block) && !within(running))
      problems.push(
        `"${r.label}" prints ${value.toFixed(1)}; the ${block.rows} rows above it add up to ${block.sum.toFixed(1)}, and all ${running.rows} source rows so far to ${running.sum.toFixed(1)}`,
      );
    block = { sum: 0, rows: 0 };
  }
  return problems;
}
