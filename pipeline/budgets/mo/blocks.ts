import { capture, itemAt } from "../../../shared/must.ts";
// Reader for the Missouri Office of Administration's department summaries: the Governor's "Budget
// Summary" and "Budget FTE Summary" and the "Totals by Department" posted after the Governor signs
// the appropriation bills. All print the same layout: a block per department, headed by the House
// Bill number and the department's name (the name may wrap onto a second line, and the bill
// number may sit on either line), then four rows, "General Revenue", "Federal Funds", "Other
// Funds" (footnoted "Other Funds1" in some years) and "Total", each with one figure per column.
// Summary blocks follow the departments with no bill number ("Total Operating Budget", "Capital
// Improvements", "Grand Total"; the FTE summaries of FY 2022 to 2025 end with "Total Budget").
//
// A row may leave a column blank (the Operating Supplemental prints only the current year's
// appropriation), so figures are placed in columns by where they end on the line: the right
// edges are taken from the page's rows that print every column, and a figure more than a few
// characters from every edge stops the place. Every line between the column header and the last
// block must be a block heading or one of the four rows, in order; anything else stops the place.
export const FUND_ROWS = ["General Revenue", "Federal Funds", "Other Funds", "Total"] as const;
export type FundRow = (typeof FUND_ROWS)[number];

export interface BlockRow {
  /** The row's label as printed ("Other Funds1" keeps its footnote marker). */
  printed: string;
  /** 1-based line within the page text. */
  line: number;
  /** One printed figure per column, "$" removed; null where the column is blank. */
  cells: (string | null)[];
}

export interface Block {
  /** The heading as printed, wrapped lines joined with one space. */
  heading: string;
  /** The House Bill number printed beside a department; null for summary blocks. */
  bill: string | null;
  page: number;
  rows: Record<FundRow, BlockRow>;
}

export interface BlockPageSpec {
  /** The last line of the column header; the blocks start below it. */
  start: RegExp;
  /** Text the page must print above `start` (the title, the column's year and words). */
  mustShow: RegExp[];
  /** How many figure columns the table has. */
  columns: number;
  /** The heading of the block that ends the table (on the last page). */
  end: RegExp;
}

const FIGURE = /^\(?\d[\d,]*(\.\d+)?\)?$/;
const ROW = /^(General Revenue|Federal Funds|Other Funds1?|Total)$/;
const TOLERANCE = 4;

interface Token {
  text: string;
  end: number;
}

function tokens(line: string): Token[] {
  const out: Token[] = [];
  for (const m of line.matchAll(/\S+/g)) out.push({ text: m[0], end: m.index + m[0].length });
  return out;
}

/**
 * A line's label (the words before its figures) and its trailing figures with their right edges.
 * `mixed` marks a line with words after a figure, which no table row prints.
 */
function splitLine(line: string): { label: string; figures: Token[]; mixed: boolean } {
  const words = tokens(line)
    .map((t) =>
      t.text.startsWith("$") && t.text.length > 1 ? { text: t.text.slice(1), end: t.end } : t,
    )
    .filter((t) => t.text !== "$");
  const label: string[] = [];
  const figures: Token[] = [];
  let mixed = false;
  for (const w of words) {
    if (FIGURE.test(w.text) && label.length > 0) figures.push(w);
    else {
      if (figures.length > 0) mixed = true;
      label.push(...figures.map((f) => f.text), w.text);
      figures.length = 0;
    }
  }
  return { label: label.join(" "), figures, mixed };
}

const median = (xs: number[]) =>
  itemAt(
    [...xs].sort((a, b) => a - b),
    Math.floor(xs.length / 2),
  );

/** The blocks printed on one page, from the line after `start` to the `end` block or the page's end. */
export function readBlocks(pageText: string, page: number, spec: BlockPageSpec): Block[] {
  const lines = pageText.split("\n");
  const head = lines.findIndex((l) => spec.start.test(l));
  if (head < 0) throw new Error(`page ${page}: column header ${spec.start} not found`);
  const above = lines.slice(0, head + 1).join("\n");
  for (const want of spec.mustShow)
    if (!want.test(above)) throw new Error(`page ${page}: ${want} is not printed above the table`);

  // Right edges of the columns, from the rows that print every column.
  const parsed = lines.map((l, i) =>
    i > head ? splitLine(l) : { label: "", figures: new Array<Token>(), mixed: false },
  );
  const full = parsed.filter((p) => ROW.test(p.label) && p.figures.length === spec.columns);
  if (full.length === 0) throw new Error(`page ${page}: no row prints all ${spec.columns} columns`);
  const edges = Array.from({ length: spec.columns }, (_, k) =>
    median(full.map((p) => itemAt(p.figures, k).end)),
  );

  const blocks: Block[] = [];
  let heading: string[] = [];
  let bill: string | null = null;
  let rows: Partial<Record<FundRow, BlockRow>> = {};
  let next = 0;
  for (let i = head + 1; i < lines.length; i++) {
    const text = itemAt(lines, i);
    if (text.trim() === "") continue;
    const lone = /^\s*(\d{1,3})\s*$/.exec(text);
    if (lone) {
      // The folio at the foot of the page, or a bill number on a line of its own.
      if (heading.length === 0 && next === 0 && lines.slice(i + 1).every((l) => l.trim() === ""))
        break;
      if (next > 0 || bill !== null)
        throw new Error(`page ${page} line ${i + 1}: unexpected number "${text.trim()}"`);
      bill = capture(lone, 1);
      continue;
    }
    const { label, figures, mixed } = itemAt(parsed, i);
    if (mixed)
      throw new Error(`page ${page} line ${i + 1}: words after a figure: "${text.trim()}"`);
    if (ROW.test(label) && heading.length > 0) {
      const want = FUND_ROWS[next];
      const name = label.replace(/1$/, "") as FundRow;
      if (name !== want)
        throw new Error(`page ${page} line ${i + 1}: expected the ${want} row, found "${label}"`);
      const cells: (string | null)[] = Array.from({ length: spec.columns }, () => null);
      for (const f of figures) {
        let k = 0;
        for (let j = 1; j < edges.length; j++)
          if (Math.abs(itemAt(edges, j) - f.end) < Math.abs(itemAt(edges, k) - f.end)) k = j;
        if (Math.abs(itemAt(edges, k) - f.end) > TOLERANCE)
          throw new Error(`page ${page} line ${i + 1}: figure ${f.text} is under no column`);
        if (cells[k] !== null)
          throw new Error(`page ${page} line ${i + 1}: two figures in column ${k}`);
        cells[k] = f.text;
      }
      rows[name] = { printed: label, line: i + 1, cells };
      next++;
      if (next === FUND_ROWS.length) {
        const block: Block = {
          heading: heading.join(" "),
          bill,
          page,
          rows: rows as Record<FundRow, BlockRow>,
        };
        blocks.push(block);
        heading = [];
        bill = null;
        rows = {};
        next = 0;
        if (spec.end.test(block.heading)) return blocks;
      }
      continue;
    }
    if (figures.length > 0 || next > 0)
      throw new Error(`page ${page} line ${i + 1}: unexpected line "${text.trim()}"`);
    // A heading line, with the bill number before it ("  3     Development", " 12 Elected Officials") or not.
    const withBill = /^\s*(\d{1,2})\s+([^\d\s].*)$/.exec(text);
    if (withBill) {
      if (bill !== null)
        throw new Error(`page ${page} line ${i + 1}: two bill numbers for one block`);
      bill = capture(withBill, 1);
      heading.push(capture(withBill, 2).trim().replace(/\s+/g, " "));
    } else heading.push(label);
  }
  if (heading.length > 0 || next > 0)
    throw new Error(`page ${page}: a block is cut off at the end of the page`);
  return blocks;
}

/** A printed figure's value: "(1,234)" is negative. */
export function figure(text: string): number {
  const negative = text.startsWith("(");
  const value = Number(text.replace(/[(),]/g, ""));
  if (!Number.isFinite(value)) throw new Error(`not a figure: ${text}`);
  return negative ? -value : value;
}
