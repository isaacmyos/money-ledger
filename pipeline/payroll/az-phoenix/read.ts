// Read one calendar year of Phoenix's payroll (the name-free CSV fetch.ts caches) into the shared
// row shapes (lib/types.ts). Columns are found by header name; a missing column, a column the
// adapter doesn't know (a name column above all), a compensation that isn't an amount or a
// department the adapter doesn't know (config.ts `PHX_DEPARTMENTS`) stops the run. The cached file
// holds no names: the Row and Person numbers fetch.ts puts in their place stay in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { NO_DEPARTMENT, NO_TITLE, PHX_COLUMNS, phxAgency } from "./config.ts";

/** One row of the file, as read. Compensation in cents. */
export interface PhxRow {
  row: number;
  /** The first row in the year's file with the same name (fetch.ts), never written out. */
  sameNameAs: number;
  category: string;
  department: string;
  title: string;
  cents: number;
}

export interface PhxYearFile {
  year: number;
  rows: PhxRow[];
  /** Rows with nothing in them (the 2024 file ends with one), dropped. */
  emptyRows: number;
  /** Compensation summed as written, in cents. */
  totalCents: number;
  /** Rows paid nothing (written "0.00" or "-") and rows paid less than nothing. */
  zeroRows: number;
  negativeRows: number;
  /** Rows that share a name with an earlier row of the same file (fetch.ts's Person column). */
  sharedNameRows: number;
}

/**
 * An amount as the files write it, to cents: "110,190.59", "-1,244.40", " (3,469.86)" and " -   "
 * (a spreadsheet's negative and zero, 2022). Blank stops the run.
 */
export function phxCents(s: string, where: string): number {
  let t = s.replace(/[$,\s]/g, "");
  if (t === "-") return 0;
  let sign = 1;
  if (t.startsWith("(") && t.endsWith(")")) {
    sign = -1;
    t = t.slice(1, -1);
  }
  if (!/^-?\d+(\.\d+)?$/.test(t)) throw new Error(`${where}: not an amount: "${s}"`);
  return sign * Math.round(Number(t) * 100);
}

const text = (s: string) => s.replace(/\s+/g, " ").trim();

async function* chunks(path: string): AsyncGenerator<string> {
  for await (const c of createReadStream(path, { encoding: "utf8" })) yield c as string;
}

export async function readPhoenixFile(path: string, year: number): Promise<PhxYearFile> {
  const out: PhxYearFile = {
    year,
    rows: [],
    emptyRows: 0,
    totalCents: 0,
    zeroRows: 0,
    negativeRows: 0,
    sharedNameRows: 0,
  };
  let at: Record<(typeof PHX_COLUMNS)[number], number> | null = null;
  for await (const cells of csvRows(chunks(path))) {
    if (at === null) {
      const header = cells.map(text);
      for (const h of header)
        if (!(PHX_COLUMNS as readonly string[]).includes(h))
          throw new Error(`${year}: unexpected column "${h}" (a name column must never be cached)`);
      const idx = Object.fromEntries(PHX_COLUMNS.map((c) => [c, header.indexOf(c)])) as Record<
        (typeof PHX_COLUMNS)[number],
        number
      >;
      for (const c of PHX_COLUMNS) if (idx[c] < 0) throw new Error(`${year}: no ${c} column`);
      at = idx;
      continue;
    }
    const get = (c: (typeof PHX_COLUMNS)[number]) => cells[at![c]] ?? "";
    const row = Number(get("Row"));
    const where = `${year} row ${row}`;
    if (!Number.isInteger(row) || row < 1) throw new Error(`${year}: row number "${get("Row")}"`);
    const category = text(get("Benefits Category"));
    const department = text(get("Department"));
    const title = text(get("Job Title"));
    const pay = text(get("Compensation"));
    if (category === "" && department === "" && title === "" && pay === "") {
      out.emptyRows++;
      continue;
    }
    if (department !== "" && phxAgency(department) === undefined)
      throw new Error(`${where}: department "${department}" is unknown`);
    const cents = phxCents(get("Compensation"), where);
    const sameNameAs = Number(get("Person"));
    if (!Number.isInteger(sameNameAs) || sameNameAs < 1 || sameNameAs > row)
      throw new Error(`${where}: person key "${get("Person")}"`);
    if (sameNameAs !== row) out.sharedNameRows++;
    if (cents === 0) out.zeroRows++;
    if (cents < 0) out.negativeRows++;
    out.totalCents += cents;
    out.rows.push({
      row,
      sameNameAs,
      category,
      department: department === "" ? NO_DEPARTMENT : department,
      title: title === "" ? NO_TITLE : title,
      cents,
    });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

export interface PhxYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
}

/**
 * One year's rows as positions and earnings. Each row is one person: the file has one row per
 * employee, and the few names that appear on two rows of a year mostly belong to different people
 * (two full years' pay in different jobs), so rows are never joined by name. A person held a
 * position in the year when the row pays them more than nothing; rows paid nothing or less than
 * nothing (corrections) aren't counted as people, but their amounts are in the year's wages.
 */
export function phxYearRows(file: PhxYearFile): PhxYearRows {
  const out: PhxYearRows = { positions: [], earnings: [] };
  for (const r of file.rows) {
    const person = `r${r.row}`;
    const agency = phxAgency(r.department) ?? { agency: r.department, division: null };
    out.positions.push({
      person,
      active: r.cents > 0,
      agency: { code: null, name: agency.agency },
      division: agency.division,
      job: r.title,
      // No full- or part-time field and no appointment type (fields.schedule "none",
      // fields.temporary false): every row is "other" and none is temporary.
      schedule: "other",
      temporary: false,
      // No pay rate, annual salary or hire date is published.
      annualRate: null,
      fte: null,
      hired: null,
    });
    // One compensation figure, not split: all of it is put in regular pay, and the pages read the
    // missing split off the rows (fields.payTypes false).
    out.earnings.push({
      person,
      regular: r.cents / 100,
      overtime: 0,
      other: 0,
      total: r.cents / 100,
    });
  }
  return out;
}
