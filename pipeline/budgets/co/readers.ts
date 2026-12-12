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
  const parsed = JSON.parse(out) as { sheets: { name: string; cells: [string, CellValue][] }[] };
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
