// Census's individual system ("unit") files, 2017-2025: one row per system and item, with the
// system's name, state, government type and sampling weight. Read in memory only.
import { readFirstSheet } from "../lib/xlsx.ts";

export interface UnitItem {
  /** null when Census left the value blank. */
  value: number | null;
  /** The value and weight as Census wrote them, for exact sums (a few values have cents). */
  valueText: string;
  weightText: string;
  /** Edit/imputation code (EIC) and item source code (ISC). */
  edit: string;
  source: string;
  /** Census's sampling weight on this row. */
  weight: number;
}

export interface UnitSystem {
  year: number;
  pid: string;
  name: string;
  state: string; // postal code
  /** 0 state, 1 county, 2 municipal, 3 township, 4 special district, 5 school district. */
  type: number;
  /** Sampling weight of the system's cash and investments row (1: counted with certainty). */
  weight: number;
  items: Map<string, UnitItem>;
}

const HEADER = [
  "SAMPLE_YEAR",
  "UNIT_NAME",
  "PID6",
  "STATE",
  "UNIT_TYPE",
  "ITEM_CODE",
  "ITEM_VALUE",
  "EIC",
  "ISC",
  "FINAL_WEIGHT",
];

/** The 2017-2021 files are Windows-1252 (a curly apostrophe in one Maryland name); later ones UTF-8. */
function decode(bytes: Buffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function addRow(systems: Map<string, UnitSystem>, f: readonly string[], year: number): void {
  const [rowYear, name, pid, state, type, item, value, edit, source, weight] = f.map((x) =>
    x.trim(),
  ) as [string, string, string, string, string, string, string, string, string, string];
  if (Number(rowYear) !== year)
    throw new Error(`Unit file for ${year} has a row for ${rowYear}: ${f.join("|")}`);
  if (!/^\d{6}$/.test(pid) || !/^[A-Z]{2}$/.test(state) || !/^[0-5]$/.test(type))
    throw new Error(`Unexpected unit row: ${f.join("|")}`);
  const w = Number(weight);
  if (!(w > 0)) throw new Error(`Unit ${pid} ${year} has weight ${weight}`);
  let system = systems.get(pid);
  if (!system) {
    system = { year, pid, name, state, type: Number(type), weight: w, items: new Map() };
    systems.set(pid, system);
  } else if (system.state !== state || system.type !== Number(type)) {
    throw new Error(`Unit ${pid} ${year} changes state or type between rows`);
  }
  // In 2023 a few sampled systems carry slightly different weights on different items; the
  // system's weight is the one on its cash and investments.
  if (item === "RZ01") system.weight = w;
  const v = value === "" ? null : Number(value);
  if (v !== null && !Number.isFinite(v)) throw new Error(`Unit ${pid} ${item} value ${value}`);
  system.items.set(item, {
    value: v,
    valueText: value,
    weightText: weight,
    edit,
    source,
    weight: w,
  });
}

/** Systems in one year's unit file, keyed by PID6. */
export function parseUnitFile(bytes: Buffer, year: number, format: "dsv" | "xlsx"): UnitSystem[] {
  const systems = new Map<string, UnitSystem>();
  if (format === "dsv") {
    const text = decode(bytes);
    const lines = (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/);
    // The 2022-2025 files start with a header row; the 2017-2021 files start with data.
    const start = lines[0] === HEADER.join("|") ? 1 : 0;
    for (const line of lines.slice(start)) {
      if (line.trim() === "") continue;
      const f = line.split("|");
      if (f.length !== HEADER.length) throw new Error(`Unit row has ${f.length} fields: ${line}`);
      addRow(systems, f, year);
    }
  } else {
    const [header, ...rows] = readFirstSheet(bytes);
    const columns = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
    if (columns.map((c) => header?.cells.get(c)).join("|") !== HEADER.join("|"))
      throw new Error("Unexpected unit workbook header");
    for (const row of rows)
      addRow(
        systems,
        columns.map((c) => row.cells.get(c) ?? ""),
        year,
      );
  }
  return [...systems.values()];
}
