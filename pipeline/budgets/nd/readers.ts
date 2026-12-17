// Readers for North Dakota's budget documents (pipeline/budgets/nd/38.ts), on pdftotext -layout
// text of one page each:
// - the Office of Management and Budget's executive budget book: "Comparison of ... Legislative
//   Base and ... Executive Recommendation" (general fund and total funds by agency for the
//   biennium) and "Comparison of General Fund Revenue by Major Source" (the executive forecast);
// - the Legislative Council's State Budget Actions report: the Total Appropriations Summary
//   (general fund, estimated income and all funds) and "Comparison of ... Legislative
//   Appropriations" (general fund and total funds by budget);
// - the Legislative Council's Final Budget Status Report: General Fund Revenues and the Budget
//   Status Summary.
// Every figure is a two-year figure. Each reader stops on anything it does not expect.
import { figureValue } from "../lib/layout.ts";
import { collapse } from "../lib/normalize.ts";

/** A figure as these books print it: "1,234,567", "$1,234,567", "(1,234)", "0" or a dash. */
const FIGURE = /\(?\$?\d{1,3}(?:,\d{3})*\)?|(?<=\s\s)[-–](?=\s|$)/g;

interface Token {
  text: string;
  value: number;
  start: number;
  end: number;
}

function figuresOf(line: string): Token[] {
  return [...line.matchAll(FIGURE)].map((m) => {
    const text = m[0];
    const value = figureValue(text) ?? 0;
    const start = m.index ?? 0;
    return { text, value, start, end: start + text.length };
  });
}

/** The page's printed folio: the number (or "C-2") the page prints at its foot, if any. */
export function printedFolio(text: string): string | null {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  for (const line of lines.slice(-2).reverse()) {
    const lettered = /\s([A-H]-\d{1,3})\s/.exec(` ${line} `);
    if (lettered?.[1]) return lettered[1];
    const alone = /^\s*(\d{1,3})\s*$/.exec(line);
    if (alone?.[1]) return alone[1];
    // "2027-29 Biennium Executive Budget Summary    35    General Fund Status"
    const summary = /Executive Budget Summary\s+(\d{1,3})\s/.exec(line);
    if (summary?.[1]) return summary[1];
  }
  return null;
}

export interface AgencyRow {
  /** The budget (agency) number as printed: "101". */
  number: string;
  /** The agency's name as printed, a wrapped name joined with a space. */
  label: string;
  general: number;
  total: number;
  /** 1-based index of the page in the list of pages read. */
  pageIndex: number;
}

export interface AgencyTable {
  rows: AgencyRow[];
  total: { label: string; general: number; total: number; pageIndex: number };
}

/** The category headings of OMB's comparison by agency. */
const CATEGORY_HEADING =
  /^(General Government|Executive Branch|Legislative and Judicial|Education|Elementary|Higher Education|Health and (Human Services|Welfare)|Regulatory|Public Safety|Agriculture and Economic|Natural Resources|Transportation)/;

const AGENCY_ROW = /^\s*(\d{3})\s+(\S.*?)\s{2,}(\S.*)$/;

/**
 * OMB's "Comparison of ... Legislative Base (Appropriation) and ... Executive Recommendation":
 * every agency row prints six figures (two each for the legislative base, the agency request or
 * change, and the executive recommendation, general fund then total funds, a dash or 0 for none),
 * so the recommendation is the last two. Category subtotals ("Total", "Total Executive Branch")
 * are not read; the grand total ("Total All Categories", "TOTAL ALL BUDGETS") ends the table. An
 * agency name that wraps prints its second part alone on the next line.
 */
export function readExecutiveRecommendation(
  pages: string[],
  totalRow: RegExp,
  minRows = 50,
): AgencyTable {
  const rows: AgencyRow[] = [];
  let total: AgencyTable["total"] | null = null;
  pages.forEach((text, i) => {
    const lines = text.split("\n");
    let previousWasAgency = false;
    for (const raw of lines) {
      if (total) break;
      // A footnote marker after the last figure ("0 /1").
      const line = raw.replace(/\s+\/\d\s*$/, "");
      const totalHit = totalRow.exec(line);
      if (totalHit) {
        const figures = figuresOf(line.slice(totalHit[0].length));
        if (figures.length !== 6)
          throw new Error(`recommendation: the total row holds ${figures.length} figures`);
        total = {
          label: collapse(totalHit[0]),
          general: figures[4]?.value ?? NaN,
          total: figures[5]?.value ?? NaN,
          pageIndex: i + 1,
        };
        break;
      }
      const m = AGENCY_ROW.exec(line);
      if (m) {
        const cells = `  ${m[3] ?? ""}`;
        const figures = figuresOf(cells);
        const rest = cells.replace(FIGURE, "").replace(/[$\s]/g, "");
        if (figures.length !== 6 || rest !== "")
          throw new Error(`recommendation: "${collapse(line)}" holds ${figures.length} figures`);
        rows.push({
          number: m[1] ?? "",
          label: collapse(m[2] ?? ""),
          general: figures[4]?.value ?? NaN,
          total: figures[5]?.value ?? NaN,
          pageIndex: i + 1,
        });
        previousWasAgency = true;
        continue;
      }
      const words = collapse(raw);
      const last = rows.at(-1);
      // The second part of a wrapped agency name: words only, right after an agency row, and not
      // one of the books' category headings.
      if (
        previousWasAgency &&
        last &&
        words !== "" &&
        !/\d|Total/i.test(words) &&
        !CATEGORY_HEADING.test(words)
      )
        last.label = `${last.label} ${words}`;
      previousWasAgency = false;
    }
  });
  if (!total) throw new Error("recommendation: no grand total row");
  if (rows.length < minRows) throw new Error(`recommendation: only ${rows.length} agencies`);
  return { rows, total };
}

const SUB_ROW = /^\s{16,}([A-Z][A-Za-z.,'&() -]*?)\s{2,}(\(?\$?\d.*)$/;

const COLUMN_HEADS =
  /General Fund\s+Total Funds\s+General Fund\s+Total Funds\s+General Fund\s+Total Funds/;

/** Where each of the six column headings ends on the header line. */
function columnEnds(line: string): number[] {
  const ends: number[] = [];
  for (const m of line.matchAll(/General Fund|Total Funds/g))
    ends.push((m.index ?? 0) + m[0].length);
  return ends;
}

/**
 * The Legislative Council's "Comparison of <previous> and <biennium> Legislative Appropriations":
 * by budget number, the previous and the new biennium's legislative appropriation (general fund
 * and total funds) and the change. A cell is blank where an agency has no general fund, so each
 * figure is placed by where it ends under the six column headings; the biennium's figures are the
 * third and fourth columns. The first "TOTAL APPROPRIATIONS" row ends the table (the summary by
 * category below it repeats it).
 */
export function readLegislativeAppropriations(pages: string[], minRows = 50): AgencyTable {
  const rows: AgencyRow[] = [];
  let total: AgencyTable["total"] | null = null;
  pages.forEach((text, i) => {
    if (total) return;
    const lines = text.split("\n");
    const headerAt = lines.findIndex((l) => COLUMN_HEADS.test(l));
    if (headerAt < 0) throw new Error(`appropriations: no column headings on page ${i + 1}`);
    const ends = columnEnds(lines[headerAt] ?? "");
    const place = (line: string): (number | null)[] => {
      const cells: (number | null)[] = [null, null, null, null, null, null];
      for (const f of figuresOf(line)) {
        if (f.end < (ends[0] ?? 0) - 16) continue;
        const distances = ends.map((e) => Math.abs(e - f.end));
        const best = Math.min(...distances);
        const column = distances.indexOf(best);
        if (best > 6 || cells[column] !== null)
          throw new Error(`appropriations: cannot place "${f.text}" on "${collapse(line)}"`);
        cells[column] = f.value;
      }
      return cells;
    };
    for (const line of lines.slice(headerAt + 1)) {
      if (/^\s*TOTAL APPROPRIATIONS\s/.test(line)) {
        const cells = place(line.replace(/\s\*(?=\s)/g, "  "));
        total = {
          label: "TOTAL APPROPRIATIONS",
          general: cells[2] ?? NaN,
          total: cells[3] ?? NaN,
          pageIndex: i + 1,
        };
        return;
      }
      // A budget printed under the one above it, indented and without a number (2019-21's
      // Department of Emergency Services under 540 Adjutant General).
      const sub = SUB_ROW.exec(line);
      const m =
        AGENCY_ROW.exec(line) ?? (sub ? [sub[0], rows.at(-1)?.number ?? "", sub[1], sub[2]] : null);
      if (!m || (sub && (sub[1] ?? "").startsWith("Total"))) continue;
      if (sub && rows.length === 0)
        throw new Error(`appropriations: "${collapse(line)}" under no budget`);
      const cells = place(line);
      const label = collapse(m[2] ?? "");
      if (cells[3] === null && cells[2] === null && cells[1] === null)
        throw new Error(`appropriations: "${label}" has no figures`);
      rows.push({
        number: m[1] ?? "",
        label,
        general: cells[2] ?? 0,
        total: cells[3] ?? 0,
        pageIndex: i + 1,
      });
    }
  });
  if (!total) throw new Error("appropriations: no TOTAL APPROPRIATIONS row");
  if (rows.length < minRows) throw new Error(`appropriations: only ${rows.length} budgets`);
  return { rows, total };
}

export interface FundSplit {
  generalFund: number;
  estimatedIncome: number;
  totalAllFunds: number;
  /** The heading of the biennium's column, its lines joined: "2025-27 Legislative Appropriations". */
  column: string;
}

/**
 * The State Budget Actions report's "TOTAL APPROPRIATIONS SUMMARY" (Executive Summary, page A-1):
 * rows "General fund", "Estimated income" and "Total all funds", each with the previous
 * biennium's appropriations, the change and the biennium's appropriations. The page may set
 * another column of text beside the table, so only the first three figures of a row are read.
 */
export function readAppropriationsSummary(text: string, biennium: string): FundSplit {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.includes("TOTAL APPROPRIATIONS SUMMARY"));
  if (start < 0) throw new Error("summary: no TOTAL APPROPRIATIONS SUMMARY");
  const row = (label: string) => {
    const re = new RegExp(`^\\s*${label}\\s{2,}(.*)$`);
    const found = lines.slice(start + 1, start + 14).filter((l) => re.test(l));
    const line = found[0];
    if (found.length !== 1 || line === undefined)
      throw new Error(`summary: ${found.length} "${label}" rows`);
    const figures = figuresOf(line.replace(re, " $1")).filter((f) => /\d{1,3},\d{3}/.test(f.text));
    const third = figures[2];
    if (figures.length < 3 || third === undefined)
      throw new Error(`summary: "${label}" holds ${figures.length} figures`);
    return third.value;
  };
  const generalFund = row("General fund");
  const estimatedIncome = row("Estimated income");
  const totalAllFunds = row("Total all funds");
  if (generalFund + estimatedIncome !== totalAllFunds)
    throw new Error("summary: general fund and estimated income do not add to all funds");
  const head = lines.slice(start + 1, start + 8).join(" ");
  if (!new RegExp(`${biennium}\\b`).test(head) || !head.includes("Legislative"))
    throw new Error(`summary: no ${biennium} legislative appropriations column`);
  return {
    generalFund,
    estimatedIncome,
    totalAllFunds,
    column: `${biennium} Legislative Appropriations`,
  };
}

export interface RevenueRow {
  label: string;
  amount: number;
}

export interface RevenueTable {
  rows: RevenueRow[];
  total: RevenueRow;
}

/**
 * OMB's "Comparison of General Fund Revenue by Major Source": one column per biennium, the last
 * the executive forecast for the biennium proposed. The figure in that column is the one ending
 * where the biennium's heading ("2027-29") ends on the "Revenue Source" line; a row blank there
 * (a source the forecast does not have) or printing a dash is left out. Subtotals ("Tax Revenue
 * Total", "Total Tax Revenue") are not read; "Total Revenues" ends the table.
 */
export function readRevenueByMajorSource(text: string, biennium: string): RevenueTable {
  const lines = text.split("\n");
  const headAt = lines.findIndex((l) => /^\s*Revenue Source\s/.test(l));
  if (headAt < 0) throw new Error("revenue: no Revenue Source heading");
  const head = lines[headAt] ?? "";
  const at = head.lastIndexOf(biennium);
  if (at < 0 || head.slice(at + biennium.length).trim() !== "")
    throw new Error(`revenue: ${biennium} is not the last column`);
  const above = collapse(lines.slice(Math.max(0, headAt - 3), headAt).join(" "));
  if (!above.includes("Executive") || !above.endsWith("Forecast"))
    throw new Error("revenue: the last column is not headed Executive Forecast");
  // The headings are centred over their columns and the figures right-aligned: the forecast
  // column's right edge is where most rows' last figure ends (a row blank in that column ends
  // further left).
  const lastEnds = new Map<number, number>();
  for (const line of lines.slice(headAt + 1)) {
    const last = figuresOf(line).at(-1);
    if (last) lastEnds.set(last.end, (lastEnds.get(last.end) ?? 0) + 1);
  }
  const edge = [...lastEnds.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0])[0]?.[0];
  if (edge === undefined) throw new Error("revenue: no figures");
  const rows: RevenueRow[] = [];
  for (const line of lines.slice(headAt + 1)) {
    const figures = figuresOf(line);
    const first = figures[0];
    if (!first) continue;
    const label = collapse(line.slice(0, first.start));
    if (label === "") throw new Error(`revenue: figures with no label: "${collapse(line)}"`);
    const inColumn = figures.filter((f) => Math.abs(f.end - edge) <= 3);
    const cell = inColumn[0];
    if (/^Total Revenues$/.test(label)) {
      if (!cell) throw new Error("revenue: no total");
      return { rows, total: { label, amount: cell.value } };
    }
    if (/Total/i.test(label)) continue;
    if (!cell || /^[-–]$/.test(cell.text) || cell.value === 0) continue;
    rows.push({ label: label.replace(/:$/, ""), amount: cell.value });
  }
  throw new Error("revenue: no Total Revenues row");
}

/**
 * The Final Budget Status Report's "General Fund Revenues": each row prints the base forecast,
 * the legislative changes and the current budget status; the last is read. The beginning balance
 * is a balance carried in, not revenue, and is returned apart; "Total" includes it.
 */
export function readStatusRevenues(text: string): {
  rows: RevenueRow[];
  beginningBalance: RevenueRow;
  total: RevenueRow;
} {
  const lines = text.split("\n");
  const headAt = lines.findIndex((l) => /^\s*Revenue Type\s/.test(l));
  if (headAt < 0) throw new Error("status revenues: no Revenue Type heading");
  const rows: RevenueRow[] = [];
  let beginning: RevenueRow | null = null;
  for (const line of lines.slice(headAt + 1)) {
    const figures = figuresOf(line);
    const first = figures[0];
    if (!first) continue;
    const label = collapse(line.slice(0, first.start));
    if (label === "" || /^\d{2}\/\d{2}\/\d{4}/.test(label)) continue;
    if (figures.length !== 3)
      throw new Error(`status revenues: "${label}" holds ${figures.length} figures`);
    const amount = figures[2]?.value ?? NaN;
    if (/^Total$/.test(label)) {
      if (!beginning) throw new Error("status revenues: no beginning balance");
      return { rows, beginningBalance: beginning, total: { label, amount } };
    }
    if (/beginning balance/i.test(label)) beginning = { label, amount };
    else if (amount !== 0) rows.push({ label, amount });
  }
  throw new Error("status revenues: no Total row");
}

/**
 * The Budget Status Summary's "Add estimated revenue" in the table of legislative changes (base
 * budget, legislative changes, current budget status): the current budget status.
 */
export function readStatusEstimatedRevenue(text: string): RevenueRow {
  const hits = text
    .split("\n")
    .filter((l) => /^\s*Add estimated revenue\s/.test(l))
    .map((l) => figuresOf(l))
    .filter((f) => f.length === 3);
  const figures = hits[0];
  if (hits.length !== 1 || !figures)
    throw new Error(
      `status summary: ${hits.length} "Add estimated revenue" rows with three figures`,
    );
  return { label: "Add estimated revenue", amount: figures[2]?.value ?? NaN };
}
