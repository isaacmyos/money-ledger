// Census's published ASPEP time-series tables (data.census.gov GOVSEMPTIMESERIES.GS00EMP01 and
// GS00EMP02), from their bulk downloads: one pipe-delimited .dat file per table, with a header row
// starting "#" (field definitions in <table>_FIELDS.txt in the same zip). One row per year,
// geography and function line (AGG_DESC). Geography rows are the nation (GEO_ID 0100000US) and
// each state (0400000US<FIPS>); only states are kept.
import { wholeNumber, type PublishedLine } from "./figures.ts";
import { itemAt } from "../../shared/must.ts";

/** "<year> <state FIPS>" -> AGG_DESC -> the line. */
export type BulkTable = Map<string, Map<string, PublishedLine>>;

export const bulkKey = (year: number, fips: string): string => `${year} ${fips}`;

const NEEDED = [
  "YEAR",
  "ST",
  "GEO_ID",
  "AGG_DESC",
  "GOVTYPE",
  "FT_EMP",
  "FT_PAY",
  "PT_EMP",
  "PT_PAY",
  "FTE",
  "TOT_EMP",
  "TOT_PAY",
] as const;

/** Parse one table, keeping rows of `govType` ("001" state and local, "002" state) from `firstYear`. */
export function parseBulkTable(text: string, govType: string, firstYear: number): BulkTable {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const header = lines[0]?.replace(/^#/, "").split("|") ?? [];
  const col = Object.fromEntries(
    NEEDED.map((name) => {
      const i = header.indexOf(name);
      if (i < 0) throw new Error(`Bulk table has no ${name} column`);
      return [name, i];
    }),
  ) as Record<(typeof NEEDED)[number], number>;

  const out: BulkTable = new Map();
  lines.slice(1).forEach((line, index) => {
    const f = line.split("|");
    if (f.length !== header.length) throw new Error(`Bulk table row ${index + 2} is malformed`);
    const get = (name: (typeof NEEDED)[number]) => itemAt(f, col[name]);
    const year = wholeNumber(get("YEAR"), `row ${index + 2} YEAR`);
    if (year < firstYear || get("GEO_ID") === "0100000US") return;
    if (get("GOVTYPE") !== govType)
      throw new Error(`Bulk table row ${index + 2} has GOVTYPE ${get("GOVTYPE")}`);
    const fips = get("ST");
    if (get("GEO_ID") !== `0400000US${fips}`)
      throw new Error(`Bulk table row ${index + 2} has GEO_ID ${get("GEO_ID")}`);
    const where = `${year} ${fips} ${get("AGG_DESC")}`;
    const n = (name: (typeof NEEDED)[number]) => wholeNumber(get(name), `${where} ${name}`);
    const key = bulkKey(year, fips);
    const rows = out.get(key) ?? new Map<string, PublishedLine>();
    if (rows.has(get("AGG_DESC"))) throw new Error(`Bulk table lists ${where} twice`);
    rows.set(get("AGG_DESC"), {
      fullTimeEmployees: n("FT_EMP"),
      fullTimeMarchPayroll: n("FT_PAY"),
      partTimeEmployees: n("PT_EMP"),
      partTimeMarchPayroll: n("PT_PAY"),
      fullTimeEquivalent: n("FTE"),
      totalEmployees: n("TOT_EMP"),
      totalMarchPayroll: n("TOT_PAY"),
    });
    out.set(key, rows);
  });
  return out;
}
