// Read Maryland's positions (the CSV fetch.ts caches) into the shared row shapes (lib/types.ts),
// and the position summaries of the State Budget Highlights for the cross-check.
//
// The file is already a count: one row per budget program and fiscal year, with a full-time-
// equivalent figure of up to two decimals. The shared aggregation counts whole rows, so each year is
// rounded to whole positions by largest remainders (`wholeUnits`): the year's total, rounded, is
// shared among the agencies, and each agency's among its budget units, so the year equals the
// State's own total rounded and no agency or unit moves by a whole position or more. Each position
// becomes one row with no pay, rate, hire date or schedule, under a key made from the year and a
// running number, which stays in memory. Columns are found by header name; a missing or extra column, a count that isn't a
// non-negative number, or an organization code listed twice in a year stops the run.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { PositionRow } from "../lib/types.ts";
import { ROW_COLUMNS } from "./config.ts";
import { pdfLayoutText } from "../../lib/pdf.ts";
import { capture, entryOf, firstOf, itemAt } from "../../../shared/must.ts";
import { wholePositions } from "../lib/positions.ts";

export interface MdRow {
  year: number;
  agencyCode: string;
  agency: string;
  unitCode: string;
  unit: string;
  programCode: string;
  program: string;
  /** agency_unit_program, as the file writes it ("M00_F02_49"). */
  org: string;
  /** Full-time equivalents, as published. */
  fte: number;
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export async function readMdRows(path: string): Promise<MdRow[]> {
  const out: MdRow[] = [];
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
  const seen = new Set<string>();
  for await (const r of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (idx === null) {
      const header = r.map((h) => h.trim());
      for (const c of ROW_COLUMNS)
        if (!header.includes(c)) throw new Error(`no ${c} column (columns: ${header.join(", ")})`);
      for (const h of header)
        if (!(ROW_COLUMNS as readonly string[]).includes(h))
          throw new Error(`unexpected column ${h}: the answer must hold no other`);
      idx = Object.fromEntries(ROW_COLUMNS.map((c) => [c, header.indexOf(c)])) as Index;
      continue;
    }
    const where = `positions line ${line}`;
    const year = Number(text(r[idx.fiscal_year]));
    if (!Number.isInteger(year) || year < 2000 || year > 2100)
      throw new Error(`${where}: no fiscal year`);
    const fteText = text(r[idx.count]);
    if (!/^\d+(\.\d+)?$/.test(fteText)) throw new Error(`${where}: not a count: "${fteText}"`);
    const row: MdRow = {
      year,
      agencyCode: text(r[idx.agency_code]),
      agency: text(r[idx.agency_name]),
      unitCode: text(r[idx.unit_code]),
      unit: text(r[idx.unit_name]),
      programCode: text(r[idx.program_code]),
      program: text(r[idx.program_name]),
      org: text(r[idx.organization_code]),
      fte: Number(fteText),
    };
    for (const [k, v] of Object.entries(row)) if (v === "") throw new Error(`${where}: no ${k}`);
    if (!row.org.startsWith(`${row.agencyCode}_${row.unitCode}_`))
      throw new Error(`${where}: organization ${row.org} isn't ${row.agencyCode}_${row.unitCode}`);
    const key = `${year} ${row.org}`;
    if (seen.has(key)) throw new Error(`${where}: ${row.org} is listed twice in ${year}`);
    seen.add(key);
    out.push(row);
  }
  return out;
}

/** Whole positions per agency and budget unit (keyed by "agency_unit" code) for one year's rows. */
export const wholeUnits = (rows: readonly MdRow[]): Map<string, number> =>
  wholePositions(
    rows,
    (r) => r.agencyCode,
    (r) => `${r.agencyCode}_${r.unitCode}`,
  );

/** The names each agency and unit code takes, from the latest year that lists it. */
export function latestNames(rows: readonly MdRow[]): {
  agency: Map<string, string>;
  unit: Map<string, string>;
} {
  const agency = new Map<string, string>();
  const unit = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.year - b.year)) {
    agency.set(r.agencyCode, r.agency);
    unit.set(`${r.agencyCode}_${r.unitCode}`, r.unit);
  }
  return { agency, unit };
}

/**
 * One year's budget units as position rows: one row per whole position, under its agency (by code,
 * named by the agency's latest name) and budget unit (the division level). The file has no job
 * level, so each row's job is a placeholder the assembler drops (`fields.jobs: false`).
 */
export function mdPositions(
  rows: readonly MdRow[],
  year: number,
  names: ReturnType<typeof latestNames>,
): PositionRow[] {
  const whole = wholeUnits(rows.filter((r) => r.year === year));
  const out: PositionRow[] = [];
  let k = 0;
  for (const [unitKey, n] of [...whole].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const agencyCode = firstOf(unitKey.split("_"));
    for (let i = 0; i < n; i++)
      out.push({
        person: `${year}:${k++}`,
        active: true,
        agency: { code: agencyCode, name: entryOf(names.agency, agencyCode) },
        division: entryOf(names.unit, unitKey),
        job: "budgeted position",
        // No full- or part-time field: declared `none` in run.ts, so the pages leave it out.
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
  }
  return out;
}

// ---------- The State Budget Highlights' position summary ----------

/** One line of Appendix II: authorized and contractual positions in each of the book's three years. */
export interface BookLine {
  name: string;
  /** [actual, current, allowance] */
  auth: [number, number, number];
  contr: [number, number, number];
}

export interface BookSummary {
  /** The three fiscal years the summary's columns are headed with. */
  years: [number, number, number];
  lines: BookLine[];
  total: BookLine;
}

const num = (s: string) => (s === "-" ? 0 : Number(s.replace(/,/g, "")));
const NUM = String.raw`(-|[\d,]+(?:\.\d+)?)`;
const LINE = new RegExp(
  String.raw`^\s*(\S.*?)\s{2,}${Array(6)
    .fill(NUM)
    .join(String.raw`\s+`)}\s*$`,
);

/** The book's text, columns kept in place (poppler's pdftotext -layout). */
export function bookText(path: string): string {
  return pdfLayoutText(path);
}

/**
 * Appendix II, "Position Summary: Full-Time Equivalent Positions": every agency line and the
 * total, from the first page headed "Position Summary" to the line "Total".
 */
export function readPositionSummary(text: string): BookSummary {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^\s*Position Summary\s*$/.test(l));
  if (start < 0) throw new Error("no Position Summary in the book");
  if (!(lines[start + 1] ?? "").includes("Full-Time Equivalent Positions"))
    throw new Error("the Position Summary isn't of full-time equivalent positions");
  let years: [number, number, number] | null = null;
  const out: BookLine[] = [];
  for (let i = start; i < lines.length; i++) {
    const l = itemAt(lines, i);
    const y = /^\s*(20\d\d)\s+(20\d\d)\s+(20\d\d)\s*$/.exec(l);
    if (y !== null && years === null) years = [Number(y[1]), Number(y[2]), Number(y[3])];
    const m = LINE.exec(l);
    if (m === null) continue;
    const v = m.slice(2).map(num);
    const line: BookLine = {
      name: capture(m, 1).trim(),
      auth: [firstOf(v), itemAt(v, 2), itemAt(v, 4)],
      contr: [itemAt(v, 1), itemAt(v, 3), itemAt(v, 5)],
    };
    if (line.name === "Total") {
      if (years === null) throw new Error("the Position Summary has no years");
      const sum = out.reduce((s, x) => s + x.auth[0], 0);
      // The books round each line: the lines add up to the total within a position per line.
      if (Math.abs(sum - line.auth[0]) > out.length * 0.5)
        throw new Error(
          `the Position Summary's lines add up to ${sum}, its total is ${line.auth[0]}`,
        );
      return { years, lines: out, total: line };
    }
    out.push(line);
  }
  throw new Error("the Position Summary has no Total line");
}
