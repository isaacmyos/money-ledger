// Parse Census's published summary table ("Table 1. State and Local Government Finances by Level
// of Government and by State") into published line amounts, in thousands of dollars.
//
// Two formats carry the same table:
// - <yy>slsstab1*.xlsx workbooks (2012-2021): one row per numbered line; per state, columns for
//   state-and-local, state and local amounts (plus CV columns from 2013 on), found by header text.
// - GS00LOCALFIN.dat (2017-2024, pipe-delimited) inside GS00LOCALFIN.zip.
import { parseThousands } from "../lib/money.ts";
import { columnNumber, readFirstSheet, type SheetRow } from "../lib/xlsx.ts";
import type { CensusScope } from "./mapping.ts";
import { stateByName } from "./states.ts";
import { itemAt } from "../../shared/must.ts";

export type LineValue = number | "missing";

export interface PublishedTable {
  /** Where each state's figures came from (for workbooks split in two). */
  sourcePart: Map<string, string>;
  /** "fips|scope" -> line key (table number as text, or GS00 code) -> thousands */
  lines: Map<string, Map<string, LineValue>>;
}

export const publishedKey = (fips: string, scope: CensusScope) => `${fips}|${scope}`;

const normalize = (s: string) => s.replace(/&amp;/g, "&").replace(/\s+/g, " ").trim().toLowerCase();

function headerRow(rows: SheetRow[], predicate: (values: string[]) => boolean, what: string) {
  const row = rows.find((r) => predicate([...r.cells.values()].map(normalize)));
  if (!row) throw new Error(`Summary workbook has no ${what} row`);
  return row;
}

/** Add one summary workbook's states to `into`. `part` labels which workbook they came from. */
export function parseSummaryWorkbook(bytes: Buffer, part: string, into: PublishedTable): void {
  const rows = readFirstSheet(bytes);
  const names = headerRow(
    rows,
    (v) => v.includes("description") && (v.includes("alabama") || v.includes("missouri")),
    "state name",
  );
  const levels = headerRow(rows, (v) => v.filter((x) => x === "state & local").length > 3, "level");
  const kinds = rows.find((r) => r.row === levels.row + 2);
  if (!kinds) throw new Error("Summary workbook has no amount/CV row");

  // Each state's name sits over its first column; its level columns follow until the next name.
  const nameColumns = [...names.cells.entries()]
    .filter(([col, text]) => col !== "A" && col !== "B" && text.trim() !== "")
    .map(([col, text]) => ({ start: columnNumber(col), name: text.trim() }))
    .sort((a, b) => a.start - b.start);

  const columns: { fips: string; scope: CensusScope; column: string }[] = [];
  nameColumns.forEach(({ start, name }, i) => {
    const end = nameColumns[i + 1]?.start ?? Number.POSITIVE_INFINITY;
    const fips = /united states/i.test(name) ? "00" : stateByName(name)?.fips;
    if (!fips) throw new Error(`Unknown state in summary workbook: ${name}`);
    for (const [col, levelText] of levels.cells) {
      const n = columnNumber(col);
      if (n < start || n >= end) continue;
      if (!/^amount/i.test((kinds.cells.get(col) ?? "").trim())) continue;
      const level = normalize(levelText);
      const scope: CensusScope | null =
        level === "state & local"
          ? "state_and_local"
          : level === "state"
            ? "state_government"
            : null;
      if (scope) columns.push({ fips, scope, column: col });
    }
    into.sourcePart.set(fips, part);
  });
  for (const fips of new Set(columns.map((c) => c.fips))) {
    const found = columns
      .filter((c) => c.fips === fips)
      .map((c) => c.scope)
      .sort()
      .join(",");
    if (found !== "state_and_local,state_government") {
      throw new Error(`Summary workbook columns for ${fips} are ${found}`);
    }
  }

  for (const r of rows) {
    const lineText = r.cells.get("A")?.trim() ?? "";
    if (!/^\d+$/.test(lineText)) continue;
    for (const { fips, scope, column } of columns) {
      const key = publishedKey(fips, scope);
      const lines = into.lines.get(key) ?? new Map<string, LineValue>();
      const raw = r.cells.get(column);
      lines.set(lineText, raw === undefined ? "missing" : (parseThousands(raw) ?? "missing"));
      into.lines.set(key, lines);
    }
  }
}

const GS00_SCOPE: Record<string, CensusScope> = {
  "001": "state_and_local",
  "002": "state_government",
};

/**
 * GS00LOCALFIN.dat rows for one year. Census leaves out rows whose amount is zero, so a line that
 * is absent for a state that has other rows that year reads as 0; callers rely on that only for
 * states present in the file.
 */
export function parseGs00(text: string, year: number): PublishedTable {
  const table: PublishedTable = { sourcePart: new Map(), lines: new Map() };
  const lines = text.split(/\r?\n/);
  const header = lines[0]?.replace(/^#/, "").split("|") ?? [];
  const col = (name: string) => {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`GS00LOCALFIN has no ${name} column`);
    return i;
  };
  const [cYear, cState, cAgg, cType, cAmount] = [
    col("YEAR"),
    col("ST"),
    col("AGG_DESC"),
    col("GOVTYPE"),
    col("AMOUNT"),
  ];
  for (const line of lines.slice(1)) {
    if (line.trim() === "") continue;
    const f = line.split("|");
    if (f[cYear] !== String(year)) continue;
    const scope = GS00_SCOPE[f[cType] ?? ""];
    if (!scope) continue;
    const fips = itemAt(f, cState);
    const key = publishedKey(fips, scope);
    const map = table.lines.get(key) ?? new Map<string, LineValue>();
    const agg = itemAt(f, cAgg);
    if (map.has(agg)) throw new Error(`Duplicate GS00 row ${year} ${key} ${agg}`);
    map.set(agg, parseThousands(f[cAmount]) ?? "missing");
    table.lines.set(key, map);
    table.sourcePart.set(fips, "US-WY");
  }
  return table;
}
