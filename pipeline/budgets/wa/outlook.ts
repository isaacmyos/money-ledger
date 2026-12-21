import { itemAt } from "../../../shared/must.ts";
// Reader for the revenue block of the Legislature's four-year budget outlook for the operating
// budget ("Funds Subject to Outlook", in millions of dollars), as the fiscal committees post it on
// fiscal.wa.gov for the conference budget each biennium. The outlook's columns are fiscal years and
// bienniums ("FY 2024  FY 2025  2023-25  FY 2026 ..."); its revenue block is
//
//   Forecasted Revenues                                  32,672   33,773   66,445   34,724 ...
//       Mar 2025 Revenue Forecast (NGF-O)                32,672   33,773   66,445   34,724 ...
//       Addtl Revenue Based on 4.5% Growth Rate Assumption   0        0        0        0 ...
//   Other Resource Changes                                ...
//
// (in 2017 and 2019 headed "Current Revenues"): the official forecast of the Economic and Revenue
// Forecast Council and, in the out years, the outlook's growth assumption. The block's first row is
// its total; the indented rows under it are its lines, until the next row that is not indented. A
// line with no figures continues the label above it ("Addtl Revenue Based on 4.5% Growth" / "Rate
// Assumption").
export interface OutlookRow {
  label: string;
  figures: string[];
}

export interface OutlookRevenue {
  /** The outlook's title lines as printed (less its unit), joined with ", ". */
  title: string;
  /** Each column's header as printed: "FY 2026", "2025-27". */
  columns: string[];
  total: OutlookRow;
  rows: OutlookRow[];
}

const COLUMN = /FY \d{4}|\d{4}-\d{2}/g;
const HEADER = /^\s*(FY \d{4}|\d{4}-\d{2})(\s+(FY \d{4}|\d{4}-\d{2})){2,}\s*$/;
const FIGURE = /^-?\d[\d,]*$/;
const BLOCK = /^(Forecasted Revenues|Current Revenues)$/;

function row(line: string, columns: number): OutlookRow | null {
  const words = line.trim().split(/\s+/);
  const figures = words.slice(-columns);
  if (figures.length < columns || !figures.every((f) => FIGURE.test(f))) return null;
  return { label: words.slice(0, -columns).join(" "), figures };
}

export function readOutlookRevenue(pageText: string): OutlookRevenue {
  const lines = pageText.split("\n");
  const headerAt = lines.findIndex((l) => HEADER.test(l) && /FY \d{4}/.test(l));
  if (headerAt < 0) throw new Error("no column header line (FY years and bienniums)");
  const columns = itemAt(lines, headerAt).match(COLUMN) ?? [];
  // The title: the non-blank lines above the header, less a line of bienniums over the columns.
  const title = lines
    .slice(0, headerAt)
    .map((l) => l.trim())
    .filter((l) => l !== "" && !/^(\d{4}-\d{2}\s*)+$/.test(l) && l !== "(Dollars in Millions)")
    .join(", ");
  const startAt = lines.findIndex(
    (l, i) => i > headerAt && BLOCK.test(l.trim().split(/\s{2,}/)[0] ?? ""),
  );
  if (startAt < 0) throw new Error('no "Forecasted Revenues" or "Current Revenues" row');
  const total = row(itemAt(lines, startAt), columns.length);
  if (!total)
    throw new Error(`"${itemAt(lines, startAt).trim()}" does not print ${columns.length} figures`);
  const indent = (l: string) => l.length - l.trimStart().length;
  const base = indent(itemAt(lines, startAt));
  const rows: OutlookRow[] = [];
  for (const line of lines.slice(startAt + 1)) {
    if (line.trim() === "") continue;
    if (indent(line) <= base) break;
    const r = row(line, columns.length);
    if (r) {
      rows.push(r);
      continue;
    }
    const last = rows.at(-1);
    if (!last || /\d/.test(line)) throw new Error(`"${line.trim()}" is not a row of the block`);
    last.label = `${last.label} ${line.trim()}`;
  }
  if (rows.length === 0) throw new Error(`"${total.label}" has no rows under it`);
  return { title, columns, total, rows };
}

/** A figure in millions as whole dollars. */
export function millions(figure: string): number {
  return Number(figure.replace(/,/g, "")) * 1_000_000;
}
