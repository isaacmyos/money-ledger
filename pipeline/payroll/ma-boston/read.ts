// Read one calendar year of Boston's payroll (the name-free datastore answer fetch.ts caches) into
// the shared row shapes (lib/types.ts). Columns are found by name; a missing column, an amount that
// isn't a number, a department that is neither the City's nor the schools' (config.ts
// `departmentSide`) or a row with no person key stops the run. The file has no names in it to read:
// the person key is a datastore row number computed on the portal, which stays in memory.
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import {
  BOS_PAY_KINDS,
  BPS_AGENCY,
  departmentSide,
  PAY_COLUMNS,
  ROW_COLUMNS,
  type PayColumn,
} from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { isOneOf } from "../../../shared/must.ts";

/** One row of the file, as read. Pay in cents. */
export interface BosRow {
  person: string;
  department: string;
  side: "schools" | "city";
  title: string;
  pay: Record<PayColumn, number>;
  /** The file's own total, as written. */
  total: number;
}

export interface BosYearFile {
  year: number;
  rows: BosRow[];
  /** Rows in the answer, before any is dropped (the portal's count). */
  answered: number;
  /** Repeated header lines (2018) and empty rows (2021), dropped. */
  headerRows: number;
  emptyRows: number;
  /** Sum of the total column as written, in cents. */
  totalCents: number;
  /** Rows whose total isn't the sum of their pay columns, and the gap summed (cents). */
  offRows: number;
  offCents: number;
  /** Rows with a negative amount. */
  negatives: number;
  /** Rows whose name is blank, each its own person. */
  unnamed: number;
}

const cell = z.union([z.string(), z.number(), z.boolean(), z.null()]).optional();
type Cell = z.infer<typeof cell>;
const ckanAnswer = z.object({
  success: z.boolean(),
  result: z
    .object({
      fields: z.array(z.object({ id: z.string() })),
      records: z.array(z.record(z.string(), cell)),
    })
    .optional(),
});

/**
 * An amount as the file writes it, to cents: "$33065.38" (2011 to 2014), "194,382.02", "  -   "
 * (a spreadsheet's zero, 2019), "426425.10000000003", a number (2023's table is numeric), or
 * blank. Parentheses or a minus sign make it negative.
 */
export function bosCents(v: Cell, where: string): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new Error(`${where}: not a number: ${v}`);
    return Math.round(v * 100);
  }
  if (typeof v === "boolean") throw new Error(`${where}: not an amount: ${v}`);
  let s = v.replace(/[$,\s]/g, "");
  if (s === "" || s === "-") return 0;
  let sign = 1;
  if (s.startsWith("(") && s.endsWith(")")) {
    sign = -1;
    s = s.slice(1, -1);
  }
  if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  return sign * Math.round(Number(s) * 100);
}

const text = (v: Cell) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export const NO_TITLE = "Title not given";

export function readBosFile(path: string, year: number): BosYearFile {
  const json = readJson(path, ckanAnswer);
  if (!json.success || json.result === undefined) throw new Error(`${year}: the query failed`);
  const fields = json.result.fields.map((f) => f.id);
  for (const c of ROW_COLUMNS)
    if (!fields.includes(c))
      throw new Error(`${year}: no ${c} column (columns: ${fields.join(", ")})`);
  for (const f of fields)
    if (!isOneOf(ROW_COLUMNS, f))
      throw new Error(`${year}: unexpected column ${f}: the answer must hold no other`);
  const out: BosYearFile = {
    year,
    rows: [],
    answered: json.result.records.length,
    headerRows: 0,
    emptyRows: 0,
    totalCents: 0,
    offRows: 0,
    offCents: 0,
    negatives: 0,
    unnamed: 0,
  };
  for (const r of json.result.records) {
    const where = `${year} row ${String(r.row)}`;
    const department = text(r.department);
    const title = text(r.title);
    if (department === "DEPARTMENT_NAME" && title === "TITLE") {
      // The file's header line, repeated inside it (2018).
      out.headerRows++;
      continue;
    }
    if (
      department === "" &&
      title === "" &&
      [...PAY_COLUMNS, "total"].every((k) => r[k] === null || r[k] === "")
    ) {
      out.emptyRows++;
      continue;
    }
    if (typeof r.row !== "number" || typeof r.person !== "number")
      throw new Error(`${where}: no person key`);
    const side = departmentSide(department);
    if (side === undefined) throw new Error(`${where}: department "${department}" is unknown`);
    const pay = Object.fromEntries(
      PAY_COLUMNS.map((k) => [k, bosCents(r[k], `${where} ${k}`)]),
    ) as Record<PayColumn, number>;
    const total = bosCents(r.total, `${where} total`);
    const parts = PAY_COLUMNS.reduce((s, k) => s + pay[k], 0);
    if (parts !== total) {
      out.offRows++;
      out.offCents += total - parts;
    }
    if (total < 0 || PAY_COLUMNS.some((k) => pay[k] < 0)) out.negatives++;
    const unnamed = r.unnamed === true;
    if (unnamed) out.unnamed++;
    out.totalCents += total;
    out.rows.push({
      // A blank name ties nothing together: the row is its own person.
      person: unnamed ? `r${r.row}` : `p${r.person}`,
      department,
      side,
      title: title === "" ? NO_TITLE : title,
      pay,
      total,
    });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

/** Regular pay in the site's sense: the City's regular and injured columns (`BOS_PAY_KINDS`). */
const regularOf = (r: BosRow) =>
  PAY_COLUMNS.filter((k) => BOS_PAY_KINDS[k] === "regular").reduce((s, k) => s + r.pay[k], 0);

export interface BosYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** People with more than one row in the year. */
  multiRow: number;
  /** People paid something, but no regular or injured pay: not counted in the headcount. */
  paidOnlyOther: number;
}

/**
 * One year's rows as positions and earnings. A person held a position in the year when the City
 * paid them regular or injured pay; they are counted in the row that paid them the most of it
 * (rows are passed best first, so the shared rule's last tie-break, the publisher's order, picks
 * it). A Boston Public Schools row goes to the agency "Boston Public Schools", with the file's
 * department (a school or an office) as its division; a City row's department is its agency.
 */
export function bosYearRows(file: BosYearFile): BosYearRows {
  const byPerson = new Map<string, BosRow[]>();
  for (const r of file.rows) {
    const list = byPerson.get(r.person);
    if (list === undefined) byPerson.set(r.person, [r]);
    else list.push(r);
  }
  const out: BosYearRows = { positions: [], earnings: [], multiRow: 0, paidOnlyOther: 0 };
  for (const [person, rows] of byPerson) {
    if (rows.length > 1) out.multiRow++;
    rows.sort((a, b) => regularOf(b) - regularOf(a) || b.total - a.total);
    const held = rows.some((r) => regularOf(r) > 0);
    if (!held && rows.some((r) => r.total !== 0)) out.paidOnlyOther++;
    for (const r of rows) {
      const schools = r.side === "schools";
      out.positions.push({
        person,
        active: held,
        agency: { code: null, name: schools ? BPS_AGENCY : r.department },
        division: schools ? r.department : null,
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
      const kinds = { regular: 0, overtime: 0, other: 0 };
      for (const k of PAY_COLUMNS) kinds[BOS_PAY_KINDS[k]] += r.pay[k];
      // Where the file's total isn't the sum of its pay columns (a handful of rows, run.ts notes),
      // the total stands and the difference is counted as other pay.
      kinds.other += r.total - PAY_COLUMNS.reduce((s, k) => s + r.pay[k], 0);
      out.earnings.push({
        person,
        regular: kinds.regular / 100,
        overtime: kinds.overtime / 100,
        other: kinds.other / 100,
        total: r.total / 100,
      });
    }
  }
  return out;
}
