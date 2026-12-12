// The Governor's Executive Budget (State of Alabama Executive Budget, Fiscal Year <year>, from the
// Executive Budget Office, budget.alabama.gov). Its Fiscal Data section prints, for the State
// General Fund and the Education Trust Fund:
// - "... AND EARMARKED FUNDS BUDGET SUMMARY": every agency, with eight figures (two prior years'
//   appropriations, the agencies' requests and the Governor's recommendation, each split into the
//   fund and earmarked funds), branch headings ("I. Legislative", "EXECUTIVE") and totals
//   ("Total Executive", "TOTAL ETF BILL");
// - "... NET RECEIPTS": receipts by source for six fiscal years, the last two "ESTIMATED", with dot
//   leaders after each source and, in some years, footnote marks ("(1)") after a figure.
// Cells are usually filled ("0" for none) but some are blank, so figures are placed by position
// (words from pdftotext -tsv): every figure of a column ends at the same x on a page.
import { columnOf, figureEdges, wordLines, type Word, type WordLine } from "./words.ts";

export interface EbdRow {
  label: string;
  /** One cell per column, left to right; null where the cell is blank. */
  cells: (string | null)[];
  page: number;
}

export interface EbdTableSpec {
  /** The last column-header line, as its words read joined with single spaces. */
  header: RegExp;
  /** How many figure columns the table has. */
  columns: number;
  /** The total row that closes the table (returned last). */
  end: RegExp;
  /** Footnote marks ("(1)") may follow figures; they are dropped, never read as figures. */
  footnotes?: boolean;
}

const FOOTNOTE = /^\(\d\)$/;

export interface EbdTable {
  /** Rows that are not totals, in order, up to the end row. */
  lines: EbdRow[];
  total: EbdRow;
  rows: EbdRow[];
}

/** "Abandoned Property ......" and "Transfers and Reversions. ....." lose their dot leaders. */
export function tidyLabel(label: string): string {
  return label
    .replace(/(\s*\.){2,}\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

const isTotal = (label: string) => /^(sub-?)?totals?\b|^grand totals?\b/i.test(label);
/** Branch and section headings: "III. Executive", "COLLEGES AND UNIVERSITIES", "EXTRAORDINARY ITEMS:". */
const isHeading = (label: string) =>
  /^[IVX]+\.\s/.test(label) || (/^[A-Z][A-Z &,'-]*:?$/.test(label) && !isTotal(label));
/** Folios ("C-12"). */
const isFolio = (label: string) => /^[A-Z]-\d+$/.test(label);

const lineText = (l: WordLine) => l.words.map((w) => w.text).join(" ");

/** The table's header line and its figure columns on one page. */
export function ebdLayout(
  words: Word[],
  spec: Pick<EbdTableSpec, "header" | "columns">,
): { lines: WordLine[]; start: number; edges: number[] } {
  const lines = wordLines(words, 3);
  const start = lines.findIndex((l) => spec.header.test(lineText(l)));
  if (start < 0) throw new Error(`table header ${spec.header} not found`);
  const below = lines.slice(start + 1).flatMap((l) => l.words);
  const edges = figureEdges(below, 2);
  if (edges.length !== spec.columns)
    throw new Error(`${edges.length} figure columns found, expected ${spec.columns}`);
  return { lines, start, edges };
}

/** The header words above the table whose centers lie between x `left` and `right`, joined. */
export function headerWords(lines: WordLine[], start: number, left: number, right: number): string {
  return lines
    .slice(0, start + 1)
    .flatMap((l) => l.words)
    .filter((w) => (w.x0 + w.x1) / 2 > left && (w.x0 + w.x1) / 2 <= right)
    .map((w) => w.text)
    .join(" ");
}

/** Read a table over its pages, up to its end row. */
export function readEbdTable(
  pageWords: (page: number) => Word[],
  pages: number[],
  spec: EbdTableSpec,
): EbdTable {
  const rows: EbdRow[] = [];
  for (const page of pages) {
    let layout: ReturnType<typeof ebdLayout>;
    const words = pageWords(page).filter((w) => !(spec.footnotes && FOOTNOTE.test(w.text)));
    try {
      layout = ebdLayout(words, spec);
    } catch (error) {
      throw new Error(`page ${page}: ${(error as Error).message}`, { cause: error });
    }
    const { lines, start, edges } = layout;
    const labelEnd = (edges[0] as number) - 40;
    let pending: string[] = [];
    for (const line of lines.slice(start + 1)) {
      const cells: (string | null)[] = edges.map(() => null);
      const labelWords: string[] = [];
      for (const w of line.words) {
        const k = columnOf(w, edges);
        if (k !== null) {
          if (cells[k] !== null) throw new Error(`page ${page}: two figures in one cell`);
          cells[k] = w.text;
        } else if (w.x1 < labelEnd) labelWords.push(w.text);
      }
      const label = tidyLabel(labelWords.join(" "));
      if (cells.every((c) => c === null)) {
        if (label === "" || isFolio(label)) continue;
        // A heading starts a new block; a line of a wrapped label waits for its figures.
        if (isHeading(label) && !pending.some(isTotal)) pending = [];
        else pending.push(label);
        continue;
      }
      // A stray "0" on an otherwise empty spacer row.
      if (label === "" && pending.length === 0 && cells.every((c) => c === null || c === "0"))
        continue;
      const full = [...pending, label].filter((s) => s !== "").join(" ");
      pending = [];
      if (full === "") throw new Error(`page ${page}: figures with no label ("${lineText(line)}")`);
      rows.push({ label: full, cells, page });
      if (spec.end.test(full)) {
        const total = rows.at(-1) as EbdRow;
        return { lines: rows.filter((r) => !isTotal(r.label)), total, rows };
      }
    }
  }
  throw new Error(`total row ${spec.end} not found on pages ${pages.join(", ")}`);
}
