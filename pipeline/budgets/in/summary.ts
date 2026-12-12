// Reader for the Indiana State Budget Agency's "Agency Summary" (www.in.gov/sba, Budget Data).
// SBA prints the summary in both editions of each biennial budget:
//
//   As Submitted  the Governor's budget report recommended to the State Budget Committee in January:
//                 seven columns, two actual years, the current year's estimate, the agencies'
//                 submitted (in 2017, requested) budget for each budget year and the Governor's
//                 recommended budget for each budget year.
//   As Passed     the list of appropriations made by the General Assembly: two columns, the passed
//                 budget for each budget year.
//
// Each agency is a block: a header line with its five-digit agency code and name
// ("00022-Supreme Court", "BU00022-Supreme Court" in 2017), then one row per fund type that has
// appropriations ("General Fund", "Dedicated Funds", "Federal Funds", "Local Funds") and, when
// the agency has more than one fund type, a total row ("Total"; "Funding Total" or "Total Funding"
// in the submitted edition). The summary ends with a "GRAND TOTALS" block of the same rows.
//
// The submitted edition's total rows are not reliable: where one of an agency's fund rows prints 0
// in a column, its "Funding Total" prints 0 in that column too, or the row is left out (every case
// in the 2019 to 2025 books is an agency with exactly one fund type above zero in that column). The
// agency's all-funds figure is then its one nonzero fund row, which is not an addition; see
// agencyAllFunds. Every line of the page must be recognised, so a change of layout stops the reader.
import { figureValue } from "../lib/layout.ts";

export type PageText = (page: number) => string;

export const FUND_ROWS = [
  "General Fund",
  "Dedicated Funds",
  "Federal Funds",
  "Local Funds",
] as const;
export type FundRowLabel = (typeof FUND_ROWS)[number];
const TOTAL_ROWS = ["Funding Total", "Total Funding", "Total"] as const;

/** One printed row: its label, its figures as printed, the page it is on. */
export interface SummaryRow {
  label: string;
  figures: string[];
  page: number;
}

export interface AgencyBlock {
  /** The header line as printed: "00022-Supreme Court". */
  header: string;
  code: string;
  name: string;
  page: number;
  funds: SummaryRow[];
  total: SummaryRow | null;
}

export interface AgencySummary {
  /** The printed header of each column, its lines joined: "Recommended Budget FY26". */
  columns: string[];
  agencies: AgencyBlock[];
  grand: { header: string; page: number; funds: SummaryRow[]; total: SummaryRow };
}

const FIGURE = /^(\(?-?\d[\d,]*\)?|-)$/;
const AGENCY = /^(?:BU)?(\d{5})-(\S.*)$/;
const GRAND = /^grand totals$/i;
const ROW = new RegExp(`^(${[...FUND_ROWS, ...TOTAL_ROWS].join("|")})\\s+(.*)$`);

/** Lines that are not rows: report titles, column headers, page footers and folios. */
const NOISE = [
  /^Agency Summary$/,
  /^(Passed|Budget|Recommended|Submitted|Actual|Current Estimate|Requested|FY ?\d{2}(\d{2}-\d{4})?)(\s{2,}(Passed|Budget|Recommended|Submitted|Actual|Current Estimate|Requested|FY ?\d{2}(\d{2}-\d{4})?))*$/,
  /^(\d{2}-\d{2}-\d{4} \d{2}:\d{2}\s+)?Page \d+ of \d+$/,
  /^B-\d+$/,
  /^\(This page intentionally left blank\.\)$/,
];

/** Page text with Unicode hyphens read as "-" (the 2019 book prints its folios "B‐4"). */
export function plainText(text: string): string {
  return text.replace(/[‐‑‒–−]/g, "-");
}

/**
 * The printed column headers on a page: the header lines (each splits, at runs of two or more
 * spaces, into one word per column) stacked and joined per column.
 */
export function columnHeaders(pageText: string, columns: number): string[] {
  const lines = plainText(pageText).split("\n");
  const first = lines.findIndex((l) => AGENCY.test(l.trim()) || GRAND.test(l.trim()));
  const title = lines.findIndex((l) => l.trim() === "Agency Summary");
  if (title < 0 || first < 0 || first < title)
    throw new Error("no Agency Summary header above the first agency");
  const stacked: string[][] = Array.from({ length: columns }, () => []);
  for (const l of lines.slice(title + 1, first)) {
    if (l.trim() === "") continue;
    const words = l.trim().split(/\s{2,}/);
    if (words.length !== columns)
      throw new Error(`header line "${l.trim()}" has ${words.length} columns, expected ${columns}`);
    words.forEach((w, i) => stacked[i]?.push(w));
  }
  const headers = stacked.map((ws) => ws.join(" "));
  if (headers.some((h) => h === "")) throw new Error("a column has no header");
  return headers;
}

function splitRow(line: string, page: number, columns: number): SummaryRow | null {
  const m = ROW.exec(line);
  if (!m?.[1] || m[2] === undefined) return null;
  const figures = m[2].trim().split(/\s+/);
  if (!figures.every((f) => FIGURE.test(f))) return null;
  if (figures.length !== columns)
    throw new Error(`p${page}: "${line}" has ${figures.length} figures, expected ${columns}`);
  return { label: m[1], figures, page };
}

/** The whole summary, pages first to last (inclusive). */
export function readAgencySummary(
  pageText: PageText,
  pages: [number, number],
  columns: number,
): AgencySummary {
  const headers = columnHeaders(pageText(pages[0]), columns);
  const agencies: AgencyBlock[] = [];
  let grand: {
    header: string;
    page: number;
    funds: SummaryRow[];
    total: SummaryRow | null;
  } | null = null;
  let block: { funds: SummaryRow[]; total: SummaryRow | null } | null = null;
  for (let page = pages[0]; page <= pages[1]; page++) {
    for (const raw of plainText(pageText(page)).split("\n")) {
      const line = raw.trim();
      if (line === "" || NOISE.some((n) => n.test(line))) continue;
      const agency = AGENCY.exec(line);
      if (agency?.[1] && agency[2]) {
        if (grand) throw new Error(`p${page}: agency "${line}" after the grand totals`);
        const a: AgencyBlock = {
          header: line,
          code: agency[1],
          name: agency[2],
          page,
          funds: [],
          total: null,
        };
        agencies.push(a);
        block = a;
        continue;
      }
      if (GRAND.test(line)) {
        if (grand) throw new Error(`p${page}: a second grand totals block`);
        grand = { header: line, page, funds: [], total: null };
        block = grand;
        continue;
      }
      const row = splitRow(line, page, columns);
      if (!row) throw new Error(`p${page}: unexpected line "${line}"`);
      if (!block) throw new Error(`p${page}: row "${line}" before any agency`);
      if ((TOTAL_ROWS as readonly string[]).includes(row.label)) {
        if (block.total) throw new Error(`p${page}: two total rows in one block`);
        block.total = row;
      } else {
        if (block.total) throw new Error(`p${page}: fund row "${line}" after the block's total`);
        if (block.funds.some((f) => f.label === row.label))
          throw new Error(`p${page}: "${row.label}" twice in one block`);
        block.funds.push(row);
      }
    }
  }
  if (!grand?.total) throw new Error("no grand totals block with a total row");
  for (const a of agencies) if (a.funds.length === 0) throw new Error(`${a.header}: no fund rows`);
  const codes = agencies.map((a) => a.code);
  if (new Set(codes).size !== codes.length) throw new Error("an agency code is printed twice");
  return { columns: headers, agencies, grand: { ...grand, total: grand.total } };
}

/** A figure as whole dollars; a dash is 0. */
export function amountAt(row: SummaryRow, column: number): number {
  const figure = row.figures[column];
  if (figure === undefined) throw new Error(`"${row.label}" has no column ${column}`);
  return figureValue(figure) ?? 0;
}

/**
 * The agency's all-funds figure in a column and the row it is printed on: its total row where it
 * has one that prints the sum of its fund rows; its one fund row where it has one fund type, or
 * where the total row is missing or prints 0 and exactly one fund row is above zero (the submitted
 * edition's broken totals). Anything else throws: the figure would have to be added up.
 */
export function agencyAllFunds(
  a: AgencyBlock,
  column: number,
): { amount: number; row: SummaryRow } {
  const parts = a.funds.map((f) => ({ row: f, amount: amountAt(f, column) }));
  const sum = parts.reduce((acc, p) => acc + p.amount, 0);
  const nonzero = parts.filter((p) => p.amount !== 0);
  if (a.total) {
    const printed = amountAt(a.total, column);
    if (printed === sum && (printed !== 0 || nonzero.length === 0))
      return { amount: printed, row: a.total };
    if (printed !== 0) throw new Error(`${a.header}: total ${printed} is not its fund rows' sum`);
  } else if (a.funds.length === 1 && parts[0]) return parts[0];
  if (nonzero.length === 1 && nonzero[0]) return nonzero[0];
  if (nonzero.length === 0 && parts[0]) return { amount: 0, row: a.total ?? parts[0].row };
  throw new Error(`${a.header}: no printed all-funds figure in column ${column}`);
}

export type Edition = "As Submitted" | "As Passed";

/**
 * The edition decides the stage: the budget report as submitted is the Governor's recommendation
 * to the State Budget Committee; the list of appropriations as passed is what the General Assembly
 * enacted.
 */
export function editionStage(edition: Edition): "proposed" | "adopted" {
  return edition === "As Submitted" ? "proposed" : "adopted";
}
