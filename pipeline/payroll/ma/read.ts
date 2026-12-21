// Read one calendar year of Massachusetts's payroll (the name-free CSV fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown
// position type, a blank pay cell or an unknown department code stops the run. The file has no
// names in it to read: the person key is CTHRU's trans_no, which stays in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { MA_POSITION_TYPES } from "./config.ts";
import { readSodaRows, soqlCents } from "../../lib/soda.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { capture, entryOf } from "../../../shared/must.ts";

const COLUMNS = [
  "trans_no",
  "department_code",
  "department_if_no_code",
  "position_title",
  "position_type",
  "service_end",
  "annual_rate",
  "pay_base_actual",
  "pay_overtime_actual",
  "pay_buyout_actual",
  "pay_other_actual",
  "pay_total_actual",
] as const;
type Col = (typeof COLUMNS)[number];

export const DEPARTMENT_NOT_GIVEN = "Department not given";
export const TITLE_NOT_GIVEN = "Title not given";

/** "DEPARTMENT OF MENTAL HEALTH (DMH)" to its name and code. */
export function splitDepartment(s: string): { name: string; code: string | null } {
  const t = s.trim().replace(/\s+/g, " ");
  const m = /^(.*?)\s*\(([A-Z0-9]{2,4})\)$/.exec(t);
  return m === null ? { name: t, code: null } : { name: capture(m, 1), code: capture(m, 2) };
}

/**
 * Department codes to names: for each code, the name it carries in the latest year that names it
 * (the file renames departments, such as the state colleges that became universities). Placeholder
 * names ("-9") are skipped.
 */
export function readMaDepartments(path: string): Map<string, string> {
  const rows = readJson(
    path,
    z.array(
      z.object({
        department_code: z.string().optional(),
        department_division: z.string().optional(),
        last_year: z.string(),
      }),
    ),
  );
  const nameOf = new Map<string, string>();
  const latest = new Map<string, number>();
  for (const r of rows) {
    const code = r.department_code?.trim();
    if (code === undefined || code === "" || r.department_division === undefined) continue;
    const { name } = splitDepartment(r.department_division);
    if (name === "" || /^-\d+$/.test(name)) continue;
    const y = Number(r.last_year);
    if (y > (latest.get(code) ?? 0) || (y === latest.get(code) && name > entryOf(nameOf, code))) {
      latest.set(code, y);
      nameOf.set(code, name);
    }
  }
  return nameOf;
}

export interface MaYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  /** Sum of PAY_TOTAL_ACTUAL as written, in cents. */
  totalCents: number;
  /** The year's last pay period end (yyyymmdd): the most common service end date. */
  lastPeriodEnd: string;
  /** Rows paid for the last pay period, by position type (before people are counted once). */
  activeByType: Map<string, number>;
  /** Rows with no department code (named from their department text, or "not given"). */
  noCode: number;
  /** Rows whose service end date falls after the year (counted as on the payroll). */
  endAfterYear: number;
  /** Rows by department code ("" for none). */
  departments: Map<string, number>;
}

const money = (s: string, where: string): number => {
  const t = s.trim();
  if (t === "") throw new Error(`${where}: a blank pay cell`);
  const v = Number(t);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return v;
};

async function* records(path: string, where: string): AsyncGenerator<{ get: (c: Col) => string }> {
  let idx: Record<Col, number> | null = null;
  for await (const cells of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    if (idx === null) {
      const found = {} as Record<Col, number>;
      for (const c of COLUMNS) {
        const i = cells.indexOf(c);
        if (i < 0) throw new Error(`${where}: no ${c} column (columns: ${cells.join(", ")})`);
        found[c] = i;
      }
      for (const h of cells) if (/name/i.test(h)) throw new Error(`${where}: a name column (${h})`);
      idx = found;
      continue;
    }
    const i = idx;
    yield { get: (c) => (cells[i[c]] ?? "").trim() };
  }
}

/** The most common service end date of a year's rows: the end of its last regular pay period. */
export async function lastPeriodEnd(path: string, year: number): Promise<string> {
  const count = new Map<string, number>();
  for await (const r of records(path, `MA ${year}`)) {
    const d = r.get("service_end");
    count.set(d, (count.get(d) ?? 0) + 1);
  }
  const [best] = [...count].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1));
  if (best === undefined || !best[0].startsWith(String(year)) || best[0].slice(4, 6) !== "12")
    throw new Error(
      `MA ${year}: the most common service end date is ${best?.[0]}, not in December`,
    );
  return best[0];
}

export async function readMaYear(
  path: string,
  year: number,
  departments: ReadonlyMap<string, string>,
): Promise<MaYearRows> {
  const last = await lastPeriodEnd(path, year);
  const out: MaYearRows = {
    positions: [],
    earnings: [],
    rows: 0,
    totalCents: 0,
    lastPeriodEnd: last,
    activeByType: new Map(),
    noCode: 0,
    endAfterYear: 0,
    departments: new Map(),
  };
  let line = 1;
  for await (const r of records(path, `MA ${year}`)) {
    line++;
    const where = `MA ${year} line ${line}`;
    const person = r.get("trans_no");
    if (person === "") throw new Error(`${where}: no trans_no`);
    const typeText = r.get("position_type");
    const type = MA_POSITION_TYPES[typeText];
    if (type === undefined) throw new Error(`${where}: position type "${typeText}"`);
    let code: string | null = r.get("department_code") || null;
    let agencyName: string;
    if (code === null) {
      out.noCode++;
      const named = splitDepartment(r.get("department_if_no_code"));
      code = named.code !== null && departments.has(named.code) ? named.code : null;
      agencyName = code === null ? DEPARTMENT_NOT_GIVEN : entryOf(departments, code);
    } else {
      const known = departments.get(code);
      if (known === undefined) throw new Error(`${where}: department code ${code} has no name`);
      agencyName = known;
    }
    out.departments.set(code ?? "", (out.departments.get(code ?? "") ?? 0) + 1);

    const regular = money(r.get("pay_base_actual"), where);
    const overtime = money(r.get("pay_overtime_actual"), where);
    const buyout = money(r.get("pay_buyout_actual"), where);
    const other = money(r.get("pay_other_actual"), where);
    const total = money(r.get("pay_total_actual"), where);
    out.totalCents += Math.round(total * 100);
    out.rows++;
    // Each row is one position's pay for the year: the parts of a person's total.
    out.earnings.push({ person, regular, overtime, other: buyout + other, total });

    const end = r.get("service_end");
    if (!/^\d{8}$/.test(end)) throw new Error(`${where}: service end "${end}"`);
    const active = end >= last;
    if (end.slice(0, 4) > String(year)) out.endAfterYear++;
    if (active) out.activeByType.set(typeText, (out.activeByType.get(typeText) ?? 0) + 1);
    const rate = Number(r.get("annual_rate"));
    out.positions.push({
      person,
      active,
      agency: { code, name: agencyName },
      division: null,
      job: r.get("position_title").replace(/\s+/g, " ") || TITLE_NOT_GIVEN,
      schedule: type.schedule,
      temporary: type.contractor,
      // A contractor's annual rate is a projection of hourly pay, not a salary (CTHRU Glossary).
      annualRate: !type.contractor && Number.isFinite(rate) && rate > 0 ? rate : null,
      fte: null,
      hired: null,
    });
  }
  if (out.rows === 0) throw new Error(`MA ${year}: no rows`);
  return out;
}

/** The portal's own sums by year (totals.json): rows, employees and pay in cents. */
export function readMaTotals(path: string): Map<
  number,
  {
    rows: number;
    employees: number;
    cents: {
      base: number;
      overtime: number;
      buyout: number;
      other: number;
      /** Shift differentials (A07) and stipends, bonus pay and awards (A14), parts of other. */
      shift: number;
      stipends: number;
      total: number;
    };
  }
> {
  const rows = readSodaRows(path);
  return new Map(
    rows.map((r) => [
      Number(r.year),
      {
        rows: Number(r.rows),
        employees: Number(r.employees),
        cents: {
          base: soqlCents(r.base),
          overtime: soqlCents(r.overtime),
          buyout: soqlCents(r.buyout),
          other: soqlCents(r.other),
          shift: soqlCents(r.shift),
          stipends: soqlCents(r.stipends),
          total: soqlCents(r.total),
        },
      },
    ]),
  );
}
