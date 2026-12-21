// Readers for Colorado's budget documents (pipeline/budgets/co/08.ts).
//
// - PDF tables (JBC staff's Appropriations Reports and OSPB's November 1 budget letters): rows of a
//   label followed by a fixed number of figures, read from pdftotext -layout text. OSPB prints
//   percent changes in parentheses ("(9.1%)") and "n/a", which the shared layout reader does not
//   take as figures, so this reader has its own figure pattern; otherwise it works as
//   lib/layout.ts does (figures taken from the right end of the line, wrapped labels joined).
// - Spreadsheets (OSPB's budget tables, a Google Sheet downloaded as .xlsx): every sheet's stored
//   cell values, read by sheet_cells.py (openpyxl, values only, run isolated).
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { parseJson } from "../../../shared/read-json.ts";
import { capture, itemAt } from "../../../shared/must.ts";

const HERE = dirname(fileURLToPath(import.meta.url));

/** A printed figure: "$1,234", "(1,234)", "-$1,234", "1,178.9", "(9.1%)", "-13.85%", a dash, "n/a". */
const FIGURE = /^(\(?-?(\d[\d,]*(\.\d+)?|\.\d+)%?\)?%?|[-–—]|n\/a)$/i;

const isFigure = (word: string) =>
  word.replace(/\$/g, "") !== "" && FIGURE.test(word.replace(/\$/g, ""));

export interface Row {
  /** The label as printed, wrapped lines joined with one space. */
  label: string;
  /** The figures as printed, left to right. */
  figures: string[];
  /** 1-based line number within the page text. */
  line: number;
}

export interface RowSpec {
  /** A line matching this opens the table; rows start on the next line. */
  start: RegExp;
  /** The total row's label; it closes the table and is returned as the last row. */
  end: RegExp;
  /** How many figures each row prints. */
  columns: number;
  /** Lines to pass over inside the table (column headers, notes). */
  skip?: RegExp;
  /** The table continues on the next page: read to the end of this page, no total row. */
  continues?: boolean;
}

function splitFigures(text: string): { label: string; figures: string[] } {
  const words = text.trim().split(/\s+/);
  const figures: string[] = [];
  for (let last = words.at(-1); last !== undefined; last = words.at(-1)) {
    if (last === "$") {
      words.pop();
      continue;
    }
    if (!isFigure(last)) break;
    figures.unshift(last);
    words.pop();
  }
  return { label: words.join(" "), figures };
}

/** The table's rows, the total row last. Throws when a row has the wrong number of figures. */
export function readRows(pageText: string, spec: RowSpec): Row[] {
  const lines = pageText.split("\n");
  const startAt = lines.findIndex((l) => spec.start.test(l));
  if (startAt < 0) throw new Error(`table header ${spec.start} not found on the page`);
  const rows: Row[] = [];
  let pending = "";
  for (const [i, text] of lines.entries()) {
    if (i <= startAt || text.trim() === "" || spec.skip?.test(text)) continue;
    const split = splitFigures(text);
    if (split.figures.length === 0) {
      pending = pending ? `${pending} ${split.label}` : split.label;
      continue;
    }
    const label = [pending, split.label].filter((s) => s !== "").join(" ");
    pending = "";
    if (split.figures.length !== spec.columns)
      throw new Error(
        `line ${i + 1} ("${text.trim()}") has ${split.figures.length} figures, expected ${spec.columns}`,
      );
    if (label === "") throw new Error(`line ${i + 1} has figures but no label`);
    rows.push({ label, figures: split.figures, line: i + 1 });
    if (spec.end.test(label)) return rows;
  }
  if (spec.continues) return rows;
  throw new Error(`total row ${spec.end} not found after the table header`);
}

/** A printed figure as a number; null for a dash or "n/a". Parentheses and a minus are negative. */
export function figureNumber(figure: string): number | null {
  const text = figure.replace(/\$/g, "").replace(/%/g, "").trim();
  if (/^([-–—]|n\/a)$/i.test(text)) return null;
  const negative = text.startsWith("(") || text.startsWith("-");
  const digits = text.replace(/[(),-]/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(digits)) throw new Error(`not a figure: ${figure}`);
  const value = Number(digits);
  return negative ? -value : value;
}

/** A stored spreadsheet value (a number, or text such as "$49,694,444,712" or "68,464.3"). */
export function cellNumber(value: string | number | undefined): number | null {
  if (value === undefined) return null;
  if (typeof value === "number") return value;
  return figureNumber(value);
}

// ---- department names ----

/** OSPB's and JBC staff's names for the same department, keyed by the name with "Department of" dropped. */
const DEPARTMENT_NAMES: Readonly<Record<string, string>> = {
  "Governor - Lt. Governor - State Planning and Budgeting": "Governor",
  "Governor - Lt. Governor - CEO - OEDIT - OSPB": "Governor",
  "Judicial Department": "Judicial",
  "Health Care Policy & Financing": "Health Care Policy and Financing",
};

/**
 * A department's common name: the Appropriations Report's short form ("Agriculture") for OSPB's
 * "Department of Agriculture"; footnote markers glued to a label ("Education1", "Health Care
 * Policy and Financing1,2") dropped. The printed label is kept as each line's `original`.
 */
export function departmentName(printed: string): string {
  const s = printed
    .replace(/(?<=[A-Za-z])\d(,\d)*$/, "")
    .replace(/^Department of (the )?/, "")
    .replace(/\s+/g, " ")
    .trim();
  return DEPARTMENT_NAMES[s] ?? s;
}

// ---- spreadsheets ----

export type CellValue = string | number;

export interface Sheet {
  name: string;
  /** A1 reference ("F27") to the stored value. */
  cells: Map<string, CellValue>;
}

/** Every sheet of a workbook, by name (stored values only; see sheet_cells.py). */
export function readWorkbook(path: string): Map<string, Sheet> {
  const out = execFileSync("python3", ["-I", join(HERE, "sheet_cells.py"), path], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  });
  const parsed = parseJson(
    out,
    z.object({
      sheets: z.array(
        z.object({
          name: z.string(),
          cells: z.array(z.tuple([z.string(), z.union([z.string(), z.number()])])),
        }),
      ),
    }),
    `cells of ${path}`,
  );
  return new Map(parsed.sheets.map((s) => [s.name, { name: s.name, cells: new Map(s.cells) }]));
}

export interface SheetRow {
  /** Spreadsheet row number. */
  row: number;
  label: string;
  value: CellValue;
}

/**
 * A one-column table of a sheet: the header cell `${valueCol}${headerRow}`, then every row whose
 * `labelCol` holds text and whose `valueCol` holds a value, down to the row whose label matches
 * `end` (returned separately as the total).
 */
export function sheetColumn(
  sheet: Sheet,
  spec: { labelCol: string; valueCol: string; headerRow: number; end: RegExp },
): { header: string; rows: SheetRow[]; total: SheetRow } {
  const header = sheet.cells.get(`${spec.valueCol}${spec.headerRow}`);
  if (typeof header !== "string")
    throw new Error(`${sheet.name}: no column header at ${spec.valueCol}${spec.headerRow}`);
  const rows: SheetRow[] = [];
  const last = Math.max(
    ...[...sheet.cells.keys()].map((ref) => Number(/\d+$/.exec(ref)?.[0] ?? 0)),
  );
  for (let row = spec.headerRow + 1; row <= last; row++) {
    const label = sheet.cells.get(`${spec.labelCol}${row}`);
    if (typeof label !== "string" || label.trim() === "") continue;
    const value = sheet.cells.get(`${spec.valueCol}${row}`);
    if (value === undefined) throw new Error(`${sheet.name}: row ${row} ("${label}") has no value`);
    const entry = { row, label: label.trim(), value };
    if (spec.end.test(entry.label)) return { header: header.trim(), rows, total: entry };
    rows.push(entry);
  }
  throw new Error(`${sheet.name}: no total row ${spec.end}`);
}

// ---- the Appropriations Report's chart of General Fund revenue sources ----
//
// From FY 2022-23 the report's "Sources of General Fund Revenue" chart prints, under its title
// ("Projected General Fund Revenue FY 2026-27 (in Millions)") and its total ("Total of $18,434.1
// million"), one bar per source: the amount ("$10,372.3"), the share ("56.3%") and the label, which
// may wrap over two or three lines set between the amount and the share. The place file declares
// each label's printed lines; the reader requires every text line of the chart to be one of them,
// and pairs each label with the amount printed nearest its first line (at most two lines away, one
// amount per label). The chart ends at its footnote ("1 ..." or "[1] ...").

export interface ChartLabel {
  /** The label's printed lines, in order. */
  lines: string[];
}

export interface ChartBar {
  /** The label as printed, its lines joined with one space. */
  label: string;
  /** The amount as printed, in millions ("10,372.3"). */
  amount: string;
}

export interface RevenueChart {
  /** The chart's title line as printed. */
  title: string;
  /** The printed total, in millions ("18,434.1"). */
  total: string;
  bars: ChartBar[];
  /** The chart's footnote, its first line. */
  footnote: string;
}

const AMOUNT = /\$(\d[\d,]*\.\d)\b/g;
const SHARE = /\b\d{1,3}\.\d%/g;

export function readRevenueChart(pageText: string, labels: ChartLabel[]): RevenueChart {
  const lines = pageText.split("\n");
  const titleAt = lines.findIndex((l) =>
    /^\s*Projected General Fund Revenue FY \d{4}-\d{2}.*\(in Millions\)\s*$/.test(l),
  );
  if (titleAt < 0)
    throw new Error("no chart title (Projected General Fund Revenue ... in Millions)");
  const totalLine = lines[titleAt + 1] ?? "";
  const total = /^\s*Total of \$(\d[\d,]*\.\d) million\s*$/.exec(totalLine)?.[1];
  if (!total) throw new Error(`no "Total of $... million" line under the title`);
  const end = lines.findIndex((l, i) => i > titleAt + 1 && /^\s*(\[1\]|1) \S/.test(l));
  if (end < 0) throw new Error("no footnote closing the chart");
  const amounts: { line: number; amount: string }[] = [];
  const texts: { line: number; text: string }[] = [];
  for (let i = titleAt + 2; i < end; i++) {
    const l = itemAt(lines, i);
    for (const m of l.matchAll(AMOUNT)) amounts.push({ line: i, amount: capture(m, 1) });
    const text = l.replace(AMOUNT, " ").replace(SHARE, " ").replace(/\s+/g, " ").trim();
    if (text !== "") texts.push({ line: i, text });
  }
  const expected = labels.flatMap((l) => l.lines);
  const printed = texts.map((t) => t.text);
  if (JSON.stringify([...printed].sort()) !== JSON.stringify([...expected].sort()))
    throw new Error(
      `chart labels ${JSON.stringify(printed)} are not the declared ${JSON.stringify(expected)}`,
    );
  if (amounts.length !== labels.length)
    throw new Error(`${amounts.length} amounts for ${labels.length} labels`);
  const used = new Set<number>();
  const bars = labels.map((label) => {
    const first = texts.find((t) => t.text === label.lines[0]);
    if (!first) throw new Error(`label "${label.lines[0]}" not printed`);
    const nearest = amounts
      .map((a, i) => ({ ...a, i, distance: Math.abs(a.line - first.line) }))
      .sort((a, b) => a.distance - b.distance);
    const best = nearest[0];
    if (!best || best.distance > 2 || nearest[1]?.distance === best.distance)
      throw new Error(`no single amount within two lines of "${label.lines[0]}"`);
    if (used.has(best.i)) throw new Error(`the amount $${best.amount} is nearest two labels`);
    used.add(best.i);
    return { label: label.lines.join(" "), amount: best.amount, line: best.line };
  });
  // In the order the chart prints its bars.
  bars.sort((a, b) => a.line - b.line);
  return {
    title: itemAt(lines, titleAt).trim(),
    total,
    bars: bars.map(({ label, amount }) => ({ label, amount })),
    footnote: itemAt(lines, end).trim(),
  };
}
