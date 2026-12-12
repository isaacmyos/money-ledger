// Census's summary tables (one workbook per year): row 1 names the state over its columns, row 2
// the level ("State & Local", "State", "Local", and in later years a CV column after each), and
// each later row is one line. Dollars are in thousands; people and systems are whole counts.
import { PENSION_LEVELS, type PensionLevel, type PublishedSummary } from "../../schema/pensions.ts";
import { stateByName } from "../census/states.ts";
import { readFirstSheet } from "../lib/xlsx.ts";
import { MEASURES, MEASURE_NAMES, type Measure } from "./items.ts";

const LEVEL_LABELS: Readonly<Record<string, PensionLevel>> = {
  "State & Local": "state_and_local",
  State: "state",
  Local: "local",
};

function measureForLabel(label: string): Measure | undefined {
  return MEASURE_NAMES.find((m) => MEASURES[m].labels.includes(label.trim()));
}

/** state FIPS -> level -> measure -> published figure (thousands of dollars, or a count). */
export type SummaryYear = PublishedSummary[string];

export function parseSummary(bytes: Buffer): SummaryYear {
  const [names, levels, ...rows] = readFirstSheet(bytes);
  if (!names || !levels || levels.cells.get("A") !== "Item")
    throw new Error("Unexpected summary table layout");
  const columns = new Map<string, { fips: string; level: PensionLevel }>();
  let state: string | undefined;
  for (const [column, label] of levels.cells) {
    const name = names.cells.get(column);
    if (name !== undefined) state = name === "United States" ? "00" : stateByName(name)?.fips;
    const level = LEVEL_LABELS[label];
    if (level === undefined || column === "A") continue;
    if (state === undefined) throw new Error(`Summary column ${column} has no state`);
    if (state !== "00") columns.set(column, { fips: state, level });
  }
  const out: SummaryYear = {};
  for (const row of rows) {
    const measure = measureForLabel(row.cells.get("A") ?? "");
    if (measure === undefined) continue;
    for (const [column, { fips, level }] of columns) {
      const text = row.cells.get(column);
      if (text === undefined || text === ".") continue;
      const value = Number(text);
      if (!Number.isSafeInteger(value)) throw new Error(`Summary ${column}${row.row}: ${text}`);
      const byLevel = (out[fips] ??= Object.fromEntries(
        PENSION_LEVELS.map((l) => [l, {}]),
      ) as SummaryYear[string]);
      byLevel[level][measure] = value;
    }
  }
  if (Object.keys(out).length !== 51) throw new Error("Summary table does not cover 51 states");
  return out;
}
