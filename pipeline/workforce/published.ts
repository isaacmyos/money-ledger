// Census's per-year published state tables, read independently of the time-series tables the
// records come from, so the records can be reconciled against them.
//
// - 2012 and 2013: "Total - Estimates" (12emptot.dat, 13empest.dat) in the downloadable-data zips.
//   Fixed width, 106 characters ("Total Estimates Data File Record Layout.pdf"): alphabetical state
//   code (1-2, 00 the nation), level (3: 1 state and local, 2 state, 3 local, 5-9 local types),
//   item (18-20), full-time employees (21-30), full-time payroll (31-42), part-time employees
//   (43-52), part-time payroll (53-64), part-time hours (65-74), full-time equivalent (75-84),
//   total employees (85-94), total payroll (95-106).
// - 2020 and 2021: the workbooks <year>_state.xlsx and <year>_state_and_local.xlsx. A header block
//   ends with a row whose first cell is "State"; then one row per state postal code and function
//   label. The two workbooks place their columns differently (the state-and-local one interleaves
//   coefficients of variation), so columns are found by their header text.
import { fipsFromCensusAlphaCode, STATES } from "../census/states.ts";
import { readFirstSheet } from "../lib/xlsx.ts";
import { wholeNumber, type PublishedLine } from "./figures.ts";
import type { PublishedScope } from "./config.ts";
import { firstOf, itemAt } from "../../shared/must.ts";

/** "<scope> <state FIPS>" -> function code (unit item code or Census label) -> line. */
export type PublishedTableLines = Map<string, Map<string, PublishedLine>>;

export const publishedKey = (scope: PublishedScope, fips: string): string => `${scope} ${fips}`;

const LEVELS: Record<string, PublishedScope> = { "1": "state_and_local", "2": "state_government" };

/** Keyed by unit-file item code ("000" total). */
export function parseEstimatesFile(text: string, year: number): PublishedTableLines {
  const out: PublishedTableLines = new Map();
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim() === "") return;
    const where = `${year} estimates line ${index + 1}`;
    if (line.length !== 106) throw new Error(`${where}: ${line.length} characters, not 106`);
    const scope = LEVELS[line.charAt(2)];
    const alpha = line.slice(0, 2);
    if (!scope || alpha === "00") return;
    const fips = fipsFromCensusAlphaCode(alpha);
    if (!fips) throw new Error(`${where}: unknown state code ${alpha}`);
    const item = line.slice(17, 20);
    const n = (a: number, b: number) => wholeNumber(line.slice(a, b), where);
    const key = publishedKey(scope, fips);
    const lines = out.get(key) ?? new Map<string, PublishedLine>();
    if (lines.has(item)) throw new Error(`${where}: item ${item} is listed twice`);
    lines.set(item, {
      fullTimeEmployees: n(20, 30),
      fullTimeMarchPayroll: n(30, 42),
      partTimeEmployees: n(42, 52),
      partTimeMarchPayroll: n(52, 64),
      fullTimeEquivalent: n(74, 84),
      totalEmployees: n(84, 94),
      totalMarchPayroll: n(94, 106),
    });
    out.set(key, lines);
  });
  return out;
}

const HEADERS: Record<keyof PublishedLine, string> = {
  fullTimeEmployees: "Full-Time Employment",
  fullTimeMarchPayroll: "Full-Time Payroll (whole dollars)",
  partTimeEmployees: "Part-Time Employment",
  partTimeMarchPayroll: "Part-Time Payroll (whole dollars)",
  fullTimeEquivalent: "Full-Time Equivalent Employment",
  totalEmployees: "Total Full-Time and Part-Time Employment",
  totalMarchPayroll: "Total Payroll (whole dollars)",
};

/** Keyed by Census's function label, as printed in the workbook. */
export function parseWorkbook(bytes: Buffer, scope: PublishedScope): PublishedTableLines {
  const rows = readFirstSheet(bytes);
  const headerAt = rows.findIndex((r) => r.cells.get("A") === "State");
  if (headerAt < 0) throw new Error("Workbook has no header row");
  // A column's header is its text in the block above the "State" row, after the title rows.
  const block = rows.slice(0, headerAt + 1).filter((r) => r.row > itemAt(rows, headerAt).row - 6);
  const columns = new Map<string, string>();
  for (const r of block) {
    for (const [column, text] of r.cells) {
      columns.set(column, `${columns.get(column) ?? ""} ${text}`.replace(/\s+/g, " ").trim());
    }
  }
  const columnOf = Object.fromEntries(
    Object.entries(HEADERS).map(([field, header]) => {
      const found = [...columns].filter(([, text]) => text === header).map(([c]) => c);
      if (found.length !== 1) throw new Error(`Workbook has ${found.length} "${header}" columns`);
      return [field, firstOf(found)];
    }),
  ) as Record<keyof PublishedLine, string>;

  const postal = new Map(STATES.map((s) => [s.postal, s.fips]));
  const out: PublishedTableLines = new Map();
  for (const r of rows.slice(headerAt + 1)) {
    const state = r.cells.get("A")?.trim();
    const label = r.cells.get("B")?.trim();
    if (!state || !label || state === "US") continue;
    const fips = postal.get(state);
    if (!fips) throw new Error(`Workbook row ${r.row}: unknown state ${state}`);
    const where = `workbook row ${r.row}`;
    const n = (field: keyof PublishedLine) =>
      wholeNumber(r.cells.get(columnOf[field]) ?? "", `${where} ${field}`);
    const key = publishedKey(scope, fips);
    const lines = out.get(key) ?? new Map<string, PublishedLine>();
    if (lines.has(label)) throw new Error(`${where}: ${state} ${label} is listed twice`);
    lines.set(label, {
      fullTimeEmployees: n("fullTimeEmployees"),
      fullTimeMarchPayroll: n("fullTimeMarchPayroll"),
      partTimeEmployees: n("partTimeEmployees"),
      partTimeMarchPayroll: n("partTimeMarchPayroll"),
      fullTimeEquivalent: n("fullTimeEquivalent"),
      totalEmployees: n("totalEmployees"),
      totalMarchPayroll: n("totalMarchPayroll"),
    });
    out.set(key, lines);
  }
  return out;
}
