// Readers for Oregon's budget documents (pipeline/budgets/or/41.ts) that the shared layout reader
// does not fit: the Department of Administrative Services' Statewide Biennial Budget Summary
// (report BDV105, one row per step from the adopted budget to the Governor's Budget, one column per
// fund type), its program-area summary (a block of fund lines under each "<area> Total"), and
// single printed rows whose figure is not the last on the line. Each reader works on
// pdftotext -layout text of one page and stops on anything it does not expect.
import { figureValue } from "../lib/layout.ts";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

/** A printed figure token: "1,234", "$1,234", "(1,234)", "1,234.5", "50,488.02", or a dash. */
const FIGURE_TOKEN = /^\$?(\(?\d[\d,]*(\.\d+)?\)?|[-–—])$/;

/** The label and figures of a line whose figures run to its right end. */
export function splitRow(line: string): { label: string; figures: string[] } {
  const words = line.trim().split(/\s+/);
  const figures: string[] = [];
  while (words.length > 0) {
    const last = words.at(-1) ?? "";
    if (last === "$") {
      words.pop();
      continue;
    }
    if (!FIGURE_TOKEN.test(last)) break;
    figures.unshift(last.replace(/^\$/, ""));
    words.pop();
  }
  return { label: words.join(" "), figures };
}

const value = (figure: string, where: string): number => {
  const v = figureValue(figure);
  if (v === null) throw new Error(`${where}: prints a dash`);
  return v;
};

/** The fund-type columns of DAS's Statewide Biennial Budget Summary (BDV105), left to right. */
export const BDV105_COLUMNS = [
  "Positions",
  "Full-Time Equivalent (FTE)",
  "ALL FUNDS",
  "General Fund",
  "Lottery Funds",
  "Other Funds",
  "Federal Funds",
  "Nonlimited Other Funds",
  "Nonlimited Federal Funds",
] as const;

export interface SummaryRow {
  /** The row label as printed ("Total 2027-29 Governor's Budget"). */
  label: string;
  /** Each column's figure, keyed by the column's name in BDV105_COLUMNS. */
  figures: Record<(typeof BDV105_COLUMNS)[number], number>;
  line: number;
}

/**
 * One row of the Statewide Biennial Budget Summary: the line that starts with `label`, holding a
 * figure in every one of the nine columns. The page must print the report's column header (fund
 * types in the order of BDV105_COLUMNS), or the reader stops.
 */
export function readStatewideSummaryRow(text: string, label: string): SummaryRow {
  const lines = text.split("\n");
  const header = lines.findIndex((l) =>
    /Positions\s+Full-Time\s+ALL FUNDS\s+General Fund\s+Lottery\s+Other Funds\s+Federal\s+Nonlimited\s+Nonlimited/.test(
      l,
    ),
  );
  if (header < 0) throw new Error("BDV105: no column header");
  if (
    !/Description\s+Equivalent\s+Funds\s+Funds\s+Other Funds\s+Federal/.test(
      lines[header + 1] ?? "",
    )
  )
    throw new Error("BDV105: the column header's second line is not as expected");
  const hits = lines
    .map((l, i) => ({ l, i }))
    .filter(({ l, i }) => collapse(l).startsWith(`${label} `) && i > header);
  const hit = hits[0];
  if (hits.length !== 1 || hit === undefined)
    throw new Error(`BDV105: ${hits.length} rows labeled "${label}"`);
  const { label: printed, figures } = splitRow(hit.l);
  if (printed !== label) throw new Error(`BDV105: row "${printed}" is not "${label}"`);
  if (figures.length !== BDV105_COLUMNS.length)
    throw new Error(
      `BDV105: "${label}" has ${figures.length} figures, expected ${BDV105_COLUMNS.length}`,
    );
  const out = {} as SummaryRow["figures"];
  BDV105_COLUMNS.forEach((c, i) => {
    out[c] = value(figures[i] ?? "", `BDV105 "${label}" ${c}`);
  });
  return { label, figures: out, line: hit.i + 1 };
}

export interface AreaTotal {
  /** The block's label as printed ("Education Total", "All Agencies"). */
  label: string;
  page: number;
  generalFund: number | null;
  allFunds: number;
  /** Every fund line of the block above "All Funds", as printed, with its figure (null for a dash). */
  funds: { label: string; amount: number | null }[];
}

const FUND_LINE = /^\s+(General Fund|Lottery Funds|Other Funds|Federal Funds|All Funds)\s+\S/;

/**
 * The program-area summary of the Governor's Budget's expenditure section: under each
 * "<program area> Total" (and the closing "All Agencies"), one line per fund type with three
 * figures (actuals, the current biennium's approved budget, the Governor's Budget). Returns each
 * block's General Fund and All Funds figures in column `column` (0-based), the "All Agencies"
 * block last. Every page read must print `header` (the Governor's Budget column's heading).
 */
export function readProgramAreaTotals(
  pages: { page: number; text: string }[],
  header: RegExp,
  column: number,
): { areas: AreaTotal[]; total: AreaTotal } {
  const areas: AreaTotal[] = [];
  let total: AreaTotal | null = null;
  for (const { page, text } of pages) {
    let label: string | null = null;
    let generalFund: number | null = null;
    let funds: AreaTotal["funds"] = [];
    for (const line of text.split("\n")) {
      const t = collapse(line);
      if (/^\S.* Total$/.test(t) || t === "All Agencies") {
        if (label !== null) throw new Error(`p${page}: "${t}" opens inside "${label}"`);
        if (!header.test(text)) throw new Error(`p${page}: no column header ${header}`);
        label = t;
        generalFund = null;
        funds = [];
        continue;
      }
      if (label === null) continue;
      if (!FUND_LINE.test(line)) {
        if (t !== "") throw new Error(`p${page}: unexpected line "${t}" in "${label}"`);
        continue;
      }
      const row = splitRow(line);
      if (row.figures.length !== 3)
        throw new Error(
          `p${page}: "${label}" ${row.label} has ${row.figures.length} figures, expected 3`,
        );
      const figure = figureValue(row.figures[column] ?? "");
      if (row.label === "General Fund") generalFund = figure;
      if (row.label !== "All Funds") {
        if (funds.some((f) => f.label === row.label))
          throw new Error(`p${page}: "${label}" prints ${row.label} twice`);
        funds.push({ label: row.label, amount: figure });
        continue;
      }
      if (figure === null) throw new Error(`p${page}: "${label}" All Funds prints a dash`);
      const area: AreaTotal = { label, page, generalFund, allFunds: figure, funds };
      if (label === "All Agencies") {
        if (total !== null) throw new Error(`p${page}: a second All Agencies block`);
        total = area;
      } else areas.push(area);
      label = null;
    }
    if (label !== null) throw new Error(`p${page}: "${label}" runs off the page`);
  }
  if (total === null) throw new Error("program areas: no All Agencies block");
  if (areas.length < 5) throw new Error(`program areas: only ${areas.length} blocks`);
  return { areas, total };
}

/**
 * The figures of the one line on a page whose label (the text before its figures) matches `row`,
 * which must hold exactly `count` figures.
 */
export function rowFigures(
  text: string,
  row: RegExp,
  count: number,
): { label: string; figures: string[]; line: number } {
  const hits = text
    .split("\n")
    .map((l, i) => ({ ...splitRow(l), i }))
    .filter((r) => r.figures.length > 0 && row.test(r.label));
  const hit = hits[0];
  if (hits.length !== 1 || hit === undefined) throw new Error(`${hits.length} rows match ${row}`);
  if (hit.figures.length !== count)
    throw new Error(`"${hit.label}" has ${hit.figures.length} figures, expected ${count}`);
  return { label: hit.label, figures: hit.figures, line: hit.i + 1 };
}

/**
 * Whether a page of LFO's Summary of Expenditures (Budget Highlights appendix) heads its last
 * column "<biennium> Legislatively Adopted": the three header lines, as pdftotext prints them, end
 * with the biennium, "Legislatively" and "Adopted".
 */
export function headsAdoptedColumn(text: string, biennium: string): boolean {
  const lines = text.split("\n").map((l) => l.trimEnd());
  const at = lines.findIndex((l) => /STATE OF OREGON TOTAL EXPENDITURES/.test(l));
  if (at < 0) return false;
  const above = lines.slice(0, at);
  const years = above.findIndex((l) => l.endsWith(biennium));
  const leg = above.findIndex((l, i) => i > years && /Legislatively$/.test(l));
  const adopted = above.findIndex((l, i) => i > leg && /Adopted$/.test(l));
  return years >= 0 && leg > years && adopted > leg;
}
