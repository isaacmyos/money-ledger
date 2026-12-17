// Readers for the City of Virginia Beach's operating budget books (pdftotext -layout text).
//
// Two tables are read:
// - The "Expenditures and Revenues" summary (from FY 2026-27 headed "Fund Summary"): fund by fund,
//   each fund's appropriation units and their "... Appropriation Totals" row, then its revenue
//   sources and their "... Totals" row, for three columns (actuals, the current year, the budget
//   year); then the all-funds block: total appropriations, less internal service funds, less
//   interfund transfers, the net budget, and the same for revenue.
// - The appendix's "Summary of Positions by Department" (FTE, City departments, seven columns).
//
// A row's figures are placed in columns by where they end on the line: some rows leave a cell
// blank (no figure, no dash), so counting figures from the right would shift them. Each page's
// column edges are the median right ends of the rows that print every column.

/** A printed figure, a dash (none), or a lone "$" set apart from its number. */
const NUMBER = /^\$?\s?\(?-?\d[\d,]*(\.\d+)?\)?$/;
const DASH = /^\$?\s?[-‐‑–—]$/;

export interface Row {
  /** The label as printed, spacing collapsed. */
  label: string;
  /** The figures by column, as printed; null where the cell is blank. A dash is kept as "-". */
  cells: (string | null)[];
  /** 1-based line number on the page. */
  line: number;
}

export interface PageLine {
  /** A line with figures, or a line of text only (headings, notes, blank-celled rows). */
  row: Row | null;
  text: string;
  line: number;
}

/** A printed figure as a number; null for a dash. Parentheses and a leading minus are negative. */
export function amountOf(figure: string): number | null {
  const text = figure.replace(/[$\s]/g, "");
  if (DASH.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^\d+(\.\d+)?$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

interface Chunk {
  text: string;
  start: number;
  end: number;
}

/** Runs of text separated by two or more spaces. */
function chunks(line: string): Chunk[] {
  const out: Chunk[] = [];
  for (const m of line.matchAll(/\S+(?: \S+)*/g))
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

/** Split a line into its label and its trailing figures (with their right ends). */
function splitLine(line: string): { label: string; figures: Chunk[] } {
  // "$" is set apart from its number by any number of spaces, or joined to the figure before it
  // ("6,851 $   -"); it is read as a space, which keeps every figure where it is printed.
  const parts = chunks(line.replace(/\$/g, " "));
  const figures: Chunk[] = [];
  while (parts.length > 0) {
    const last = parts[parts.length - 1] as Chunk;
    if (last.text === "$") {
      parts.pop();
      continue;
    }
    if (!NUMBER.test(last.text) && !DASH.test(last.text)) break;
    figures.unshift({ ...last, text: last.text.replace(/^\$\s?/, "") });
    parts.pop();
  }
  return { label: parts.map((p) => p.text).join(" "), figures };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] as number;
};

/**
 * Every line of a page, with figures placed in `columns` columns by their right ends. Throws when
 * a figure is far from every column, or two figures fall in one column.
 */
export function readPage(text: string, columns: number, what: string): PageLine[] {
  const lines = text.split("\n");
  const split = lines.map(splitLine);
  const full = split.filter((s) => s.figures.length === columns && s.label !== "");
  if (full.length === 0) throw new Error(`${what}: no row prints all ${columns} columns`);
  const edges = Array.from({ length: columns }, (_, i) =>
    median(full.map((s) => (s.figures[i] as Chunk).end)),
  );
  const out: PageLine[] = [];
  for (const [i, s] of split.entries()) {
    const text = (lines[i] ?? "").trim();
    if (text === "") continue;
    if (s.figures.length === 0) {
      out.push({ row: null, text, line: i + 1 });
      continue;
    }
    if (s.label === "") throw new Error(`${what} line ${i + 1}: figures with no label ("${text}")`);
    const cells: (string | null)[] = Array.from({ length: columns }, () => null);
    const nearest = (f: Chunk, free: boolean) => {
      let best = -1;
      for (let k = 0; k < columns; k++) {
        if (free && cells[k] !== null) continue;
        if (
          best < 0 ||
          Math.abs(f.end - (edges[k] as number)) < Math.abs(f.end - (edges[best] as number))
        )
          best = k;
      }
      return best;
    };
    // Figures first, each in the column whose right edge is nearest its own.
    for (const f of s.figures.filter((x) => !DASH.test(x.text))) {
      const best = nearest(f, false);
      if (Math.abs(f.end - (edges[best] as number)) > 10)
        throw new Error(`${what} line ${i + 1}: "${f.text}" is in no column ("${text}")`);
      if (cells[best] !== null)
        throw new Error(`${what} line ${i + 1}: two figures in column ${best} ("${text}")`);
      cells[best] = f.text;
    }
    // Dashes (no figure) are often centred: each takes the nearest column still free.
    for (const f of s.figures.filter((x) => DASH.test(x.text))) {
      const best = nearest(f, true);
      if (best >= 0 && Math.abs(f.end - (edges[best] as number)) <= 25) cells[best] = "-";
      else throw new Error(`${what} line ${i + 1}: a dash in no free column ("${text}")`);
    }
    out.push({
      row: { label: s.label.replace(/\s+/g, " "), cells, line: i + 1 },
      text,
      line: i + 1,
    });
  }
  return out;
}

/** A figure of the budget-year column (the last), with where it is printed. */
export interface Figure {
  label: string;
  amount: number;
  page: number;
}

export interface Fund {
  /** The fund's number, as printed ("100"). */
  code: string;
  /** The fund's heading as printed, without its number ("General Fund", "GENERAL FUND"). */
  heading: string;
  page: number;
  appropriations: Figure[];
  appropriationTotal: Figure | null;
  revenues: Figure[];
  revenueTotal: Figure | null;
}

export interface FundSummary {
  funds: Fund[];
  totalAppropriations: Figure;
  netAppropriations: Figure;
  totalRevenue: Figure;
  netRevenue: Figure;
  lessInternalService: [Figure, Figure];
  lessTransfers: [Figure, Figure];
  /** Lines of text only inside a fund's rows (sub-headings, rows with every cell blank). */
  textLines: string[];
}

const FUND_HEADING = /^(?:FD)?(\d{3})\s+(\S.*)$/;
const PAGE_HEAD =
  /^(City of Virginia Beach, Virginia|Fund Summary|Expenditures? and Revenues?( Summary)?|FY ?\d.*|(Final )?Actuals?\b.*|FISCAL YEAR .*|Fiscal Year .*)$/;
const SUBHEADING = /^(Revenue From Local Sources)$/;

/**
 * The Expenditures and Revenues summary, pages `first` to `last`: every fund's budget-year
 * figures and the all-funds block. A row printing a dash or a blank budget-year cell is left out.
 */
export function readFundSummary(
  pages: { page: number; text: string }[],
  what: string,
): FundSummary {
  const funds: Fund[] = [];
  let fund: Fund | null = null;
  let section: "appropriations" | "revenues" | "all" | null = null;
  const all = new Map<string, Figure[]>();
  const textLines: string[] = [];
  for (const { page, text } of pages) {
    for (const l of readPage(text, 3, `${what} p${page}`)) {
      if (!l.row) {
        const heading = FUND_HEADING.exec(l.text);
        if (heading && section !== "all" && fund?.code === heading[1]) {
          // the fund's heading repeated at the top of a continued page
        } else if (heading && section !== "all" && !/^\d{3}\s+\d/.test(l.text)) {
          fund = {
            code: heading[1] as string,
            heading: (heading[2] as string).trim(),
            page,
            appropriations: [],
            appropriationTotal: null,
            revenues: [],
            revenueTotal: null,
          };
          funds.push(fund);
          section = null;
        } else if (/^Appropriation Units:$/.test(l.text)) {
          if (section !== "all") section = "appropriations";
        } else if (/^Revenue Sources:$/.test(l.text)) {
          if (section !== "all") section = "revenues";
        } else if (/^(All Funds|Grand Total Of All Funds)$/.test(l.text)) {
          section = "all";
          fund = null;
        } else if (PAGE_HEAD.test(l.text) || SUBHEADING.test(l.text)) {
          // running heads, column headers, feet and sub-headings
        } else if (section === "all") {
          // the note under the all-funds block on actuals
        } else textLines.push(`p${page} line ${l.line}: ${l.text}`);
        continue;
      }
      const row = l.row;
      const cell = row.cells[2] ?? null;
      const amount = cell === null ? null : amountOf(cell);
      const figure = amount === null ? null : { label: row.label, amount, page };
      if (section === "all") {
        const list = all.get(row.label) ?? [];
        if (figure) list.push(figure);
        all.set(row.label, list);
        continue;
      }
      if (!fund || section === null)
        throw new Error(`${what} p${page} line ${row.line}: a row outside a fund ("${l.text}")`);
      if (section === "appropriations") {
        if (row.label.endsWith("Appropriation Totals")) {
          fund.appropriationTotal = figure ?? { label: row.label, amount: 0, page };
          section = null;
        } else if (figure) fund.appropriations.push(figure);
      } else {
        if (row.label.endsWith("Totals")) {
          fund.revenueTotal = figure ?? { label: row.label, amount: 0, page };
          section = null;
        } else if (figure) fund.revenues.push(figure);
      }
    }
  }
  const one = (labels: RegExp): Figure => {
    const found = [...all.entries()].filter(([k]) => labels.test(k)).flatMap(([, v]) => v);
    if (found.length !== 1)
      throw new Error(`${what}: ${found.length} all-funds rows match ${labels}`);
    return found[0] as Figure;
  };
  const two = (label: string): [Figure, Figure] => {
    const found = all.get(label) ?? [];
    if (found.length !== 2) throw new Error(`${what}: ${found.length} "${label}" rows, expected 2`);
    return [found[0] as Figure, found[1] as Figure];
  };
  return {
    funds,
    totalAppropriations: one(/^(Total Budget Appropriations|Total Appropriations for all Funds)$/),
    netAppropriations: one(/^(Net Budget Appropriations|Net Appropriations Totals)$/),
    totalRevenue: one(/^(Total Budgeted Revenue|Revenue Sources Totals)$/),
    netRevenue: one(/^(NET BUDGET REVENUES|Net Revenue Totals)$/),
    lessInternalService: two("Less Internal Service Funds"),
    lessTransfers: two("Less Interfund Transfers"),
    textLines,
  };
}

export interface PositionsTable {
  rows: Figure[];
  total: Figure;
}

/**
 * The Summary of Positions by Department: seven columns, the figures of column `column` (0-based),
 * the departments to the "Total" row.
 */
export function readPositions(
  page: number,
  text: string,
  column: number,
  what: string,
): PositionsTable {
  const rows: Figure[] = [];
  for (const l of readPage(text, 7, what)) {
    if (!l.row) continue;
    const cell = l.row.cells[column] ?? null;
    const amount = cell === null ? null : amountOf(cell);
    if (l.row.label === "Total") {
      if (amount === null) throw new Error(`${what}: the Total row prints no figure`);
      return { rows, total: { label: "Total", amount, page } };
    }
    if (amount !== null && amount !== 0) rows.push({ label: l.row.label, amount, page });
  }
  throw new Error(`${what}: no Total row`);
}
