// The Office of Management and Budget's Financial Summary of the Governor's Recommended Budget
// (budget.delaware.gov, five pages, $ millions to one decimal). Two of its tables are read:
//
// - "GENERAL FUND REVENUE": General Fund revenue by source for the last actual year and two
//   forecast years, DEFAC's December estimate (the Delaware Economic and Financial Advisory
//   Council), then revenue refunds, NET REVENUE and, where the Governor recommends revenue
//   changes, ADJUSTMENTS and an adjusted TOTAL. The budget year is the last column.
// - "FISCAL OVERVIEW": General Fund appropriations across the year's acts (operating budget,
//   Grants-in-Aid, one-time supplemental, General Funds to capital, and in some years to OPEB) and
//   their total. The budget year is the last column.
//
// Both work on page text and check themselves (the sources add up to Total Revenue, Total Revenue
// less refunds is NET REVENUE, NET REVENUE plus the adjustments is the TOTAL), or stop.
import { figureValue } from "../lib/layout.ts";
import { itemAt } from "../../../shared/must.ts";

export interface SummaryFigure {
  /** The row label as printed (wrapped lines joined). */
  label: string;
  printed: string;
  /** $ millions, as printed (refunds negative). */
  value: number;
}

export interface RevenueTable {
  /** The budget year's column header as printed over three lines: "Fiscal Year 2027 Forecast". */
  column: string;
  sources: SummaryFigure[];
  totalRevenue: SummaryFigure;
  refunds: SummaryFigure;
  net: SummaryFigure;
  /** The Governor's recommended revenue changes and the adjusted total, where printed. */
  adjustments: SummaryFigure[];
  adjustedTotal: SummaryFigure | null;
}

const FIGURE = /\(?\d{1,3}(?:,\d{3})*\.\d\)?|(?<=\s)-(?=\s|$)/g;
const tenths = (v: number) => Math.round(v * 10);

interface Line {
  text: string;
  label: string;
  figures: { printed: string; end: number }[];
}

function parseLine(text: string): Line {
  const figures = [...text.matchAll(FIGURE)].map((m) => ({
    printed: m[0],
    end: m.index + m[0].length,
  }));
  const first = figures.length > 0 ? text.indexOf(figures[0]?.printed as string) : text.length;
  const label = text.slice(0, first).replace(/\$/g, "").replace(/\s+/g, " ").trim();
  return { text, label, figures };
}

function value(printed: string): number {
  const v = figureValue(printed);
  if (v === null) throw new Error(`a dash where a figure is needed: ${printed}`);
  return v;
}

/** The three header lines over the figures ("Fiscal Year" / years / "Actual Forecast Forecast"). */
function budgetYearHeader(
  lines: string[],
  fy: number,
  words: RegExp,
): { at: number; column: string } {
  for (let i = 0; i + 2 < lines.length; i++) {
    const years = itemAt(lines, i + 1)
      .trim()
      .split(/\s+/);
    const kinds = itemAt(lines, i + 2)
      .trim()
      .split(/\s+/);
    if (
      itemAt(lines, i).includes("Fiscal Year") &&
      years.length === 3 &&
      years.join(" ") === `${fy - 2} ${fy - 1} ${fy}` &&
      kinds.length === 3 &&
      kinds[0] === "Actual" &&
      words.test(itemAt(kinds, 2))
    )
      return { at: i + 2, column: `Fiscal Year ${fy} ${kinds[2]}` };
  }
  throw new Error(`no column header for Fiscal Year ${fy}`);
}

/** The "GENERAL FUND REVENUE" table of a Financial Summary page. */
export function readRevenueTable(text: string, fy: number): RevenueTable {
  if (!text.includes("GENERAL FUND REVENUE")) throw new Error("not the General Fund Revenue page");
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const { at, column } = budgetYearHeader(lines, fy, /^Forecast$/);
  const sources: SummaryFigure[] = [];
  const adjustments: SummaryFigure[] = [];
  let totalRevenue: SummaryFigure | null = null;
  let refunds: SummaryFigure | null = null;
  let net: SummaryFigure | null = null;
  let adjustedTotal: SummaryFigure | null = null;
  let netEnd = 0;
  let pending: string[] = [];
  let inAdjustments = false;
  const parsed = lines.slice(at + 1).map(parseLine);
  for (let i = 0; i < parsed.length; i++) {
    const line = itemAt(parsed, i);
    if (/^(The Delaware Economic|Note:|\*)/.test(line.text.trim())) break;
    if (line.figures.length === 0) {
      if (/^ADJUSTMENTS:$/.test(line.label)) inAdjustments = true;
      else pending.push(line.label);
      continue;
    }
    let label = line.label;
    if (label === "" && pending.length > 0) {
      // A label wrapped around its figures ("Limited Partnerships and Limited Liability" /
      // figures / "Companies").
      const next = parsed[i + 1];
      label = pending.join(" ");
      if (next && next.figures.length === 0 && !/^ADJUSTMENTS:$/.test(next.label)) {
        label = `${label} ${next.label}`;
        i++;
      }
    }
    pending = [];
    const last = itemAt(line.figures, -1);
    const figure = { label, printed: last.printed, value: value(last.printed) };
    if (!inAdjustments) {
      if (line.figures.length !== 3)
        throw new Error(`"${label}" has ${line.figures.length} figures`);
      if (label === "Total Revenue") totalRevenue = figure;
      else if (/^LESS: Revenue Refunds$/.test(label)) refunds = figure;
      else if (label === "NET REVENUE") {
        net = figure;
        netEnd = last.end;
      } else sources.push(figure);
      continue;
    }
    // Adjustments print only in the years they change; keep the budget year's (last) column.
    if (Math.abs(last.end - netEnd) > 4) continue;
    if (label === "TOTAL") adjustedTotal = figure;
    else if (label !== "") adjustments.push(figure);
  }
  if (!totalRevenue || !refunds || !net) throw new Error("revenue table: missing total rows");
  const sum = sources.reduce((a, s) => a + tenths(s.value), 0);
  if (Math.abs(sum - tenths(totalRevenue.value)) > sources.length / 2)
    throw new Error(
      `revenue sources add up to ${sum / 10}, Total Revenue is ${totalRevenue.value}`,
    );
  if (tenths(totalRevenue.value) + tenths(refunds.value) !== tenths(net.value))
    throw new Error("Total Revenue less refunds is not NET REVENUE");
  if (adjustedTotal) {
    const adjusted = tenths(net.value) + adjustments.reduce((a, s) => a + tenths(s.value), 0);
    if (Math.abs(adjusted - tenths(adjustedTotal.value)) > 1)
      throw new Error("NET REVENUE plus the adjustments is not the TOTAL");
  } else if (adjustments.length > 0) throw new Error("adjustments without a TOTAL");
  return { column, sources, totalRevenue, refunds, net, adjustments, adjustedTotal };
}

export interface FiscalOverview {
  /** "Fiscal Year 2027 Estimated". */
  column: string;
  appropriations: SummaryFigure[];
  total: SummaryFigure;
}

/** The appropriations block of the "FISCAL OVERVIEW" table. */
export function readFiscalOverview(text: string, fy: number): FiscalOverview {
  if (!text.includes("FISCAL OVERVIEW")) throw new Error("not the Fiscal Overview page");
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const { at, column } = budgetYearHeader(lines, fy, /^Estimated$/);
  const parsed = lines.slice(at + 1).map(parseLine);
  const start = parsed.findIndex((l) => l.label === "Appropriations" && l.figures.length === 0);
  if (start < 0) throw new Error("Fiscal Overview: no Appropriations block");
  const appropriations: SummaryFigure[] = [];
  for (const line of parsed.slice(start + 1)) {
    const last = line.figures.at(-1);
    if (!last || line.figures.length !== 3)
      throw new Error(`Fiscal Overview: "${line.label}" has ${line.figures.length} figures`);
    const v = figureValue(last.printed);
    if (line.label === "Total Appropriations") {
      if (v === null) throw new Error("Fiscal Overview: no total");
      const total = { label: line.label, printed: last.printed, value: v };
      const sum = appropriations.reduce((a, s) => a + tenths(s.value), 0);
      if (Math.abs(sum - tenths(v)) > appropriations.length / 2)
        throw new Error(`Fiscal Overview: appropriations add up to ${sum / 10}, the total is ${v}`);
      return { column, appropriations, total };
    }
    if (v === null || v === 0) continue;
    appropriations.push({ label: line.label, printed: last.printed, value: v });
  }
  throw new Error("Fiscal Overview: no Total Appropriations row");
}
