// Readers for the State of Maine's budget documents, on pdftotext -layout text (one string per
// page) or an HTML page's visible text. Each reader checks its own input and throws on anything it
// does not recognise, so a changed layout stops the place instead of yielding wrong figures.
//
// - readPartA: the Governor's recommended budget, Part A (Bureau of the Budget), one
//   "Department Summary" page per department with an "All Funds" block, then one block per fund;
//   each block prints a "Positions - LEGISLATIVE COUNT" row and a "Total" row under four columns
//   (Actual, Current, Budgeted, Budgeted).
// - readToc: the table of contents of the Office of Fiscal and Program Review's (OFPR) compilation
//   of enacted appropriations ("Total Appropriations & Allocations, All Funds" or "General Fund
//   Appropriations"): departments with their rows for each fiscal year, then the grand totals.
// - readGfStatus: OFPR's "General Fund Status - Fund Balance Summary" (one page).
// - readBillCover and readBillDisposition: the Legislature's printed bill and its bill page.

/** A printed figure: "$1,234", "(1,234)", "($1,234)", "-$1,234", "0", "1,433.000". */
const FIGURE = /^\(?-?\$?\(?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?\)?$/;

export function figureValue(printed: string): number | null {
  const s = printed.trim();
  if (!FIGURE.test(s)) return null;
  const negative = s.includes("(") || s.startsWith("-");
  const n = Number(s.replace(/[()$,-]/g, ""));
  if (!Number.isFinite(n)) return null;
  return negative && n !== 0 ? -n : n;
}

export interface Cell {
  printed: string;
  value: number;
}

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------------------------
// Part A: department summaries

export interface PartABlock {
  /** "All Funds", "GENERAL FUND", "HIGHWAY FUND"... as printed after "Department Summary - ". */
  fund: string;
  /** The block's "Total" row, one cell per column (null where the column is blank). */
  total: (Cell | null)[];
  /** The block's "Positions - LEGISLATIVE COUNT" row, where printed. */
  positions: (Cell | null)[] | null;
}

export interface PartADepartment {
  /** The department's name as printed at the top of its summary page. */
  name: string;
  /** 1-based PDF page. */
  page: number;
  /** The four column headers: "Actual 2023-24", "Current 2024-25", "Budgeted 2025-26"... */
  columns: string[];
  allFunds: PartABlock;
  generalFund: PartABlock | null;
}

/** Figures of a row placed under the header columns by where each figure ends on the line. */
function cellsByPosition(line: string, ends: number[], where: string): (Cell | null)[] {
  const cells: (Cell | null)[] = ends.map(() => null);
  for (const m of line.matchAll(/\S+/g)) {
    const value = figureValue(m[0]);
    if (value === null) continue;
    const end = (m.index ?? 0) + m[0].length;
    let best = -1;
    let gap = Infinity;
    for (const [i, e] of ends.entries())
      if (Math.abs(e - end) < gap) {
        gap = Math.abs(e - end);
        best = i;
      }
    if (best < 0 || gap > 8) throw new Error(`${where}: figure ${m[0]} is under no column`);
    if (cells[best]) throw new Error(`${where}: two figures under one column`);
    cells[best] = { printed: m[0], value };
  }
  return cells;
}

const YEAR_HEADER = /^\s*(\d{4}-\d{2})\s+(\d{4}-\d{2})\s+(\d{4}-\d{2})\s+(\d{4}-\d{2})\s*$/;
const KIND_HEADER = /^\s*Actual\s+Current\s+Budgeted\s+Budgeted\s*$/;

/** Every department summary page of a Part A document (pages[i] is PDF page i + 1). */
export function readPartA(pages: string[], label: string): PartADepartment[] {
  const out: PartADepartment[] = [];
  const seen = new Set<string>();
  for (const [i, text] of pages.entries()) {
    if (!/^\s*Department Summary - All Funds\s*$/m.test(text)) continue;
    const page = i + 1;
    const where = `${label} p${page}`;
    const lines = text.split("\n");
    const name = collapse(lines.find((l) => l.trim() !== "") ?? "");
    if (!name || /Department Summary|Actual|Budgeted/.test(name))
      throw new Error(`${where}: no department name above the summary`);
    if (seen.has(name)) throw new Error(`${where}: ${name} has two summary pages`);
    seen.add(name);
    const yearAt = lines.findIndex((l) => YEAR_HEADER.test(l));
    const years = YEAR_HEADER.exec(lines[yearAt] ?? "");
    if (!years || !KIND_HEADER.test(lines[yearAt - 1] ?? ""))
      throw new Error(`${where}: no "Actual Current Budgeted Budgeted" column header`);
    const header = lines[yearAt] ?? "";
    const ends = [...header.matchAll(/\d{4}-\d{2}/g)].map((m) => (m.index ?? 0) + m[0].length);
    const kinds = ["Actual", "Current", "Budgeted", "Budgeted"];
    const columns = years.slice(1, 5).map((y, k) => `${kinds[k]} ${y}`);
    const blocks: PartABlock[] = [];
    let current: { fund: string; positions: (Cell | null)[] | null } | null = null;
    for (const [n, line] of lines.entries()) {
      if (n <= yearAt) continue;
      const head = /^\s*Department Summary - (.+?)\s*$/.exec(line);
      if (head) {
        if (current) throw new Error(`${where}: block ${current.fund} has no Total row`);
        current = { fund: head[1] ?? "", positions: null };
        continue;
      }
      if (!current) continue;
      if (/^\s*Positions - LEGISLATIVE COUNT\s/.test(line))
        current.positions = cellsByPosition(line, ends, `${where} ${current.fund} positions`);
      else if (/^\s+Total\s+\S/.test(line)) {
        blocks.push({
          fund: current.fund,
          positions: current.positions,
          total: cellsByPosition(line, ends, `${where} ${current.fund} total`),
        });
        current = null;
      }
    }
    // The last block on a page may run onto the next page; only the first two are read.
    const [allFunds, second] = blocks;
    if (!allFunds || allFunds.fund !== "All Funds")
      throw new Error(`${where}: the first block is not "Department Summary - All Funds"`);
    const gfAt = blocks.findIndex((b) => b.fund === "GENERAL FUND");
    if (gfAt > 1) throw new Error(`${where}: the General Fund block is not second`);
    out.push({
      name,
      page,
      columns,
      allFunds,
      generalFund: second?.fund === "GENERAL FUND" ? second : null,
    });
  }
  if (out.length === 0) throw new Error(`${label}: no department summary pages`);
  return out;
}

// ---------------------------------------------------------------------------------------------
// OFPR compilations: table of contents

export interface TocRow {
  label: string;
  cells: [Cell, Cell];
  /** 1-based PDF page. */
  page: number;
}

export interface TocBlock {
  /** The heading as printed ("DEPARTMENT OF EDUCATION", "GRAND TOTALS - ALL DEPARTMENTS"). */
  name: string;
  /** The compilation's own page number printed before the heading. */
  folio: string;
  page: number;
  rows: TocRow[];
}

export interface Toc {
  /** The two fiscal-year column headers as printed ("2025-26", "2026-27"). */
  columns: [string, string];
  blocks: TocBlock[];
  /** The last row of the contents: "GRAND TOTALS - ALL DEPARTMENTS" with figures (all funds) or
   * "Grand Total" (General Fund). */
  grandTotal: TocRow;
}

const TOC_HEADER = /^\s*Page\s+Department\/Agency\s+(\d{4}-\d{2,4})\s+(\d{4}-\d{2,4})\s*$/;
const TOC_HEADING = /^\s*(\d{1,3})\s+([A-Z][A-Za-z0-9 ,.'&()/-]*[A-Za-z)])\s*$/;
const TWO_FIGURES = /^\s+(\S.*?)\s{2,}(\S+)\s+(\S+)\s*$/;

/**
 * The table of contents of an OFPR compilation, from its first contents page to the page that
 * prints the grand total (pages[i] is PDF page i + 1).
 */
export function readToc(pages: string[], label: string): Toc {
  const blocks: TocBlock[] = [];
  let columns: [string, string] | null = null;
  let grandTotal: TocRow | null = null;
  let started = false;
  for (const [i, text] of pages.entries()) {
    if (!/Table of Contents/.test(text)) {
      if (started) break;
      continue;
    }
    started = true;
    const page = i + 1;
    for (const line of text.split("\n")) {
      const header = TOC_HEADER.exec(line);
      if (header) {
        const cols: [string, string] = [header[1] ?? "", header[2] ?? ""];
        if (columns && (columns[0] !== cols[0] || columns[1] !== cols[1]))
          throw new Error(`${label} p${page}: column headers change`);
        columns = cols;
        continue;
      }
      const heading = TOC_HEADING.exec(line);
      if (heading) {
        blocks.push({ folio: heading[1] ?? "", name: collapse(heading[2] ?? ""), page, rows: [] });
        continue;
      }
      const row = TWO_FIGURES.exec(line);
      if (!row || !columns) continue;
      const a = figureValue(row[2] ?? "");
      const b = figureValue(row[3] ?? "");
      if (a === null || b === null) continue;
      const r: TocRow = {
        label: collapse(row[1] ?? ""),
        cells: [
          { printed: row[2] ?? "", value: a },
          { printed: row[3] ?? "", value: b },
        ],
        page,
      };
      if (/^(GRAND TOTALS - ALL DEPARTMENTS|Grand Total)$/.test(r.label)) {
        if (grandTotal) throw new Error(`${label}: two grand total rows`);
        grandTotal = r;
        if (r.label === "GRAND TOTALS - ALL DEPARTMENTS") continue;
      }
      const block = blocks.at(-1);
      if (!block) throw new Error(`${label} p${page}: a row before any department: ${r.label}`);
      block.rows.push(r);
    }
    if (grandTotal) break;
  }
  if (!columns) throw new Error(`${label}: no table of contents column header`);
  if (!grandTotal) throw new Error(`${label}: no grand total in the table of contents`);
  return { columns, blocks, grandTotal };
}

// ---------------------------------------------------------------------------------------------
// OFPR: General Fund Status - Fund Balance Summary

export interface StatusRow {
  label: string;
  /** One cell per fiscal-year column. */
  cells: Cell[];
}

export interface GfStatus {
  /** The line under "GENERAL FUND STATUS - FUND BALANCE SUMMARY", footnote marker removed. */
  edition: string;
  /** The fiscal-year column headers as printed ("FY 26"). */
  columns: string[];
  /** The rows of "Undedicated Revenue:", in order, and its subtotal. */
  revenue: StatusRow[];
  revenueSubtotal: StatusRow;
  totalAppropriations: StatusRow;
}

/** The status's first page. */
export function readGfStatus(text: string, label: string): GfStatus {
  const lines = text.split("\n");
  const titleAt = lines.findIndex((l) => /GENERAL FUND STATUS - FUND BALANCE SUMMARY/.test(l));
  if (titleAt < 0) throw new Error(`${label}: not a General Fund Status page`);
  const edition = collapse((lines[titleAt + 1] ?? "").replace(/\s\d\s*$/, ""));
  if (!edition) throw new Error(`${label}: no edition line under the title`);
  const headerAt = lines.findIndex((l) => /^\s*(FY \d\d\s+){1,2}FY \d\d\s*$/.test(l));
  if (headerAt < 0) throw new Error(`${label}: no FY column header`);
  const columns = (lines[headerAt] ?? "").match(/FY \d\d/g) ?? [];
  const n = columns.length;
  const row = (line: string): StatusRow | null => {
    const words = line.trim().split(/\s+/);
    if (words.length <= n) return null;
    const figs = words.slice(-n);
    const values = figs.map(figureValue);
    if (values.some((v) => v === null)) return null;
    const rest = words.slice(0, -n).join(" ");
    if (!/[A-Za-z]/.test(rest)) return null;
    return {
      // A footnote marker printed after the label ("Other Bills Enacted 2") is not part of it.
      label: rest.replace(/\s[1-9]$/, ""),
      cells: figs.map((p, k) => ({ printed: p, value: values[k] as number })),
    };
  };
  const revenueAt = lines.findIndex((l) => /^\s*Undedicated Revenue:\s*$/.test(l));
  if (revenueAt < 0) throw new Error(`${label}: no "Undedicated Revenue:" section`);
  const revenue: StatusRow[] = [];
  let revenueSubtotal: StatusRow | null = null;
  for (const line of lines.slice(revenueAt + 1)) {
    if (/^\s*[1-9]\s*$/.test(line) || line.trim() === "") continue;
    const r = row(line);
    if (!r) throw new Error(`${label}: unreadable revenue row "${line.trim()}"`);
    if (r.label === "Subtotal - Undedicated Revenue") {
      revenueSubtotal = r;
      break;
    }
    revenue.push(r);
  }
  if (!revenueSubtotal) throw new Error(`${label}: no "Subtotal - Undedicated Revenue" row`);
  const totals = lines.map(row).filter((r): r is StatusRow => r?.label === "TOTAL APPROPRIATIONS");
  const [totalAppropriations] = totals;
  if (totals.length !== 1 || !totalAppropriations)
    throw new Error(`${label}: ${totals.length} "TOTAL APPROPRIATIONS" rows, expected 1`);
  return { edition, columns, revenue, revenueSubtotal, totalAppropriations };
}

// ---------------------------------------------------------------------------------------------
// The Legislature's bills

export interface BillCover {
  ld: string;
  paper: string;
  /** ISO date the bill was presented in the House of Representatives, and the printed words. */
  date: string;
  quote: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function isoDate(month: string, day: string, year: string, where: string): string {
  const m = MONTHS.findIndex((name) => name.startsWith(month.replace(/\.$/, "")));
  if (m < 0 || month.length < 3) throw new Error(`${where}: unknown month ${month}`);
  return `${year}-${String(m + 1).padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/** The first page of a printed Legislative Document: its number, paper and date in the House. */
export function readBillCover(text: string, label: string): BillCover {
  const t = collapse(text);
  const ld = /Legislative Document No\. (\d+)/.exec(t);
  const at = /(H\.P\. (\d+)) House of Representatives, ([A-Z][a-z]+) (\d{1,2}), (\d{4})/.exec(t);
  if (!ld || !at) throw new Error(`${label}: no LD number or House date on the cover`);
  if (!t.includes("(GOVERNOR'S BILL)")) throw new Error(`${label}: not marked (GOVERNOR'S BILL)`);
  return {
    ld: ld[1] ?? "",
    paper: at[1] ?? "",
    date: isoDate(at[3] ?? "", at[4] ?? "", at[5] ?? "", label),
    quote: at[0],
  };
}

export interface BillDisposition {
  /** ISO date of final enactment, and of the Governor's signature. */
  enacted: string;
  signed: string;
  chapter: string;
  quote: string;
}

/**
 * The "Final Disposition" of a bill page (legislature.maine.gov/legis/bills/display_ps.asp):
 * enacted, signed by the Governor and chaptered. A disposition that is not a signature (a veto, a
 * law without signature) stops the reader.
 */
export function readBillDisposition(text: string, label: string): BillDisposition {
  const m =
    /Final Disposition (?:Emergency )?Enacted, ([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) Governor's Action: (?:Emergency )?Signed, ([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) Chaptered Law ACTPUB , Chapter (\d+)/.exec(
      text,
    );
  if (!m)
    throw new Error(`${label}: no "Final Disposition ... Governor's Action: Signed" on the page`);
  const between = text.slice(m.index, m.index + m[0].length);
  if (/veto/i.test(between)) throw new Error(`${label}: the disposition mentions a veto`);
  return {
    enacted: isoDate(m[1] ?? "", m[2] ?? "", m[3] ?? "", label),
    signed: isoDate(m[4] ?? "", m[5] ?? "", m[6] ?? "", label),
    chapter: m[7] ?? "",
    quote: m[0],
  };
}
