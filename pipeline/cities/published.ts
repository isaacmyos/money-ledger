// Census's published totals for municipal governments, used to check that our totals are
// Census's totals. Census publishes city figures only summed by state, and only for Census of
// Governments years (GS00LOCALFIN, government type 006). Hawaii has a single municipal government,
// the City and County of Honolulu, so Hawaii's published line is Honolulu's own figure.
import { LINES } from "../census/mapping.ts";
import { parseThousands } from "../lib/money.ts";

const MUNICIPAL = "006";

/** state FIPS -> GS00 line code -> thousands of dollars */
export type MunicipalLines = Map<string, Map<string, number>>;

export function parseMunicipalLines(text: string, year: number): MunicipalLines {
  const lines = text.split(/\r?\n/);
  const header = lines[0]?.replace(/^#/, "").split("|") ?? [];
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`GS00LOCALFIN has no ${name} column`);
    return i;
  };
  const [cYear, cGeo, cState, cAgg, cType, cAmount] = [
    "YEAR",
    "GEOTYPE",
    "ST",
    "AGG_DESC",
    "GOVTYPE",
    "AMOUNT",
  ].map(col) as [number, number, number, number, number, number];
  const out: MunicipalLines = new Map();
  for (const line of lines.slice(1)) {
    if (line.trim() === "") continue;
    const f = line.split("|");
    if (f[cYear] !== String(year) || f[cType] !== MUNICIPAL || f[cGeo] !== "02") continue;
    const amount = parseThousands(f[cAmount]);
    if (amount === null) throw new Error(`GS00 ${year} ${f[cState]} ${f[cAgg]}: bad amount`);
    const byLine = out.get(f[cState]!) ?? new Map<string, number>();
    if (byLine.has(f[cAgg]!)) throw new Error(`GS00 ${year} ${f[cState]} ${f[cAgg]} twice`);
    byLine.set(f[cAgg]!, amount);
    out.set(f[cState]!, byLine);
  }
  return out;
}

/** Census leaves out zero rows, so a line absent for a state with other rows is zero. */
const line = (lines: Map<string, number>, code: string) => lines.get(code) ?? 0;

export interface PublishedTotals {
  generalRevenue: number;
  generalExpenditure: number;
  debtOutstanding: number;
}

export function publishedTotals(lines: Map<string, number>): PublishedTotals {
  return {
    generalRevenue: line(lines, LINES.generalRevenue.gs00),
    generalExpenditure:
      line(lines, LINES.intergovernmentalExpenditure.gs00) +
      line(lines, LINES.directGeneralExpenditure.gs00),
    debtOutstanding: line(lines, LINES.debtOutstanding.gs00),
  };
}

export const PUBLISHED_LINE_CODES = [
  LINES.generalRevenue.gs00,
  LINES.intergovernmentalExpenditure.gs00,
  LINES.directGeneralExpenditure.gs00,
  LINES.debtOutstanding.gs00,
];
