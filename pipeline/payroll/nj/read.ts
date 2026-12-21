// Read New Jersey's cached payroll (fetch.ts) into the shared row shapes (lib/types.ts). Columns are
// found by header name and a missing one stops the run. The files hold no name columns at all (the
// queries never request them); PAYROLL_ID is the person key and stays in memory.
import { createReadStream } from "node:fs";
import { csvFileRecords, csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { NJ_DETAIL_OTHER, NJ_MASTER_COLUMNS, NJ_SCHEDULES } from "./config.ts";
import { capture } from "../../../shared/must.ts";

/** The portal writes a missing value as the text "null". */
const given = (s: string): string | null => {
  const t = s.trim().replace(/\s+/g, " ");
  return t === "" || t === "null" ? null : t;
};

/** A money cell: blank or "null" is no pay of that kind. */
const money = (s: string, where: string): number => {
  const t = s.trim();
  if (t === "" || t === "null") return 0;
  const v = Number(t);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return v;
};

/** "6/21/2021" to "2021-06-21"; null for "null" or blank. */
export function njDate(s: string, where: string): string | null {
  const t = given(s);
  if (t === null) return null;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (m === null) throw new Error(`${where}: not a date: "${s}"`);
  return `${m[3]}-${capture(m, 1).padStart(2, "0")}-${capture(m, 2).padStart(2, "0")}`;
}

/**
 * A position's yearly pay rate. The file gives an annual salary for "ANNUAL SALARY" and a salary
 * already scaled to the part-time share for "PART TIME"; hourly and per diem rates aren't made
 * yearly because the State publishes no hours or days to do it with. Zero is no rate.
 */
export function njAnnualRate(rate: string, method: string): number | null {
  const r = Number(rate);
  if (!Number.isFinite(r) || r <= 0) return null;
  return method === "ANNUAL SALARY" || method === "PART TIME" ? r : null;
}

export const DEPARTMENT_NOT_GIVEN = "Department not given";
export const SECTION_NOT_GIVEN = "Section not given";
export const TITLE_NOT_GIVEN = "Title not given";

export interface NjYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** MASTER rows read. */
  rows: number;
  /** Sum of MASTER_YTD_EARNINGS as written, in cents: the source_total check. */
  totalColumnCents: number;
  /** People whose department the file gives as "null", among those counted on December 31. */
  departmentNotGiven: number;
  asOfDate: string;
}

type Col = (typeof NJ_MASTER_COLUMNS)[number];

async function* masterRows(
  path: string,
  where: string,
): AsyncGenerator<{ get: (c: Col) => string; row: number }> {
  let idx: Record<Col, number> | null = null;
  let row = 0;
  for await (const cells of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    row++;
    if (idx === null) {
      const found = {} as Record<Col, number>;
      for (const c of NJ_MASTER_COLUMNS) {
        const i = cells.indexOf(c);
        if (i < 0) throw new Error(`${where}: no ${c} column (columns: ${cells.join(", ")})`);
        found[c] = i;
      }
      for (const h of cells)
        if (/name/i.test(h) && !h.endsWith("_desc"))
          throw new Error(`${where}: a name column (${h})`);
      idx = found;
      continue;
    }
    if (cells.length === 1 && cells[0] === "") continue;
    const i = idx;
    yield { get: (c) => cells[i[c]] ?? "", row };
  }
}

/** Who was paid regular pay in a year (the next year's file), and the hire dates it gives. */
export async function readNjFollowing(
  path: string,
  year: number,
): Promise<{ paidRegular: Set<string>; hired: Map<string, string | null>; asOfDate: string }> {
  const paidRegular = new Set<string>();
  const hired = new Map<string, string | null>();
  let asOfDate = "";
  for await (const r of masterRows(path, `NJ ${year}`)) {
    const where = `NJ ${year} row ${r.row}`;
    const id = r.get("payroll_id").trim();
    if (id === "") throw new Error(`${where}: no PAYROLL_ID`);
    asOfDate = r.get("as_of_date").slice(0, 10);
    if (money(r.get("master_ytd_regular_pay"), where) > 0) paidRegular.add(id);
    hired.set(id, njDate(r.get("original_employment_dte"), where));
  }
  return { paidRegular, hired, asOfDate };
}

/**
 * One calendar year's MASTER rows. A person counts on December 31 when the next year's file pays
 * them regular pay (`stillPaid`); `hired` gives hire dates (the latest year only).
 */
export async function readNjYear(
  path: string,
  year: number,
  stillPaid: ReadonlySet<string>,
  hired: ReadonlyMap<string, string | null> | null,
  headcountDate: string,
): Promise<NjYearRows & { hireAfterHeadcount: number }> {
  const out = {
    positions: new Array<PositionRow>(),
    earnings: new Array<EarningsRow>(),
    rows: 0,
    totalColumnCents: 0,
    departmentNotGiven: 0,
    asOfDate: "",
    hireAfterHeadcount: 0,
  };
  const seen = new Set<string>();
  for await (const r of masterRows(path, `NJ ${year}`)) {
    const where = `NJ ${year} row ${r.row}`;
    const id = r.get("payroll_id").trim();
    if (id === "") throw new Error(`${where}: no PAYROLL_ID`);
    if (seen.has(id)) throw new Error(`${where}: a second MASTER row for one PAYROLL_ID`);
    seen.add(id);
    if (Number(r.get("calendar_year")) !== year) throw new Error(`${where}: calendar year`);
    const asOf = r.get("as_of_date").slice(0, 10);
    if (out.asOfDate !== "" && asOf !== out.asOfDate) throw new Error(`${where}: two as-of dates`);
    out.asOfDate = asOf;
    out.rows++;

    const total = money(r.get("master_ytd_earnings"), where);
    out.totalColumnCents += Math.round(total * 100);
    out.earnings.push({
      person: id,
      regular: money(r.get("master_ytd_regular_pay"), where),
      overtime: money(r.get("master_ytd_overtime_payments"), where),
      other: money(r.get("master_ytd_all_other_payments"), where),
      total,
    });

    const method = r.get("compensation_method").trim();
    const schedule = NJ_SCHEDULES[method];
    if (schedule === undefined) throw new Error(`${where}: compensation method "${method}"`);
    const active = stillPaid.has(id);
    const agency = given(r.get("master_department_agency_desc"));
    if (active && agency === null) out.departmentNotGiven++;
    let hire = hired?.get(id) ?? null;
    if (hire !== null && hire > headcountDate) {
      if (active) out.hireAfterHeadcount++;
      hire = null;
    }
    out.positions.push({
      person: id,
      active,
      agency: { code: null, name: agency ?? DEPARTMENT_NOT_GIVEN },
      division: given(r.get("master_section_desc")) ?? SECTION_NOT_GIVEN,
      job: given(r.get("master_title_desc")) ?? TITLE_NOT_GIVEN,
      schedule,
      temporary: false,
      annualRate: njAnnualRate(r.get("salary_hourly_rate"), method),
      fte: null,
      hired: hire,
    });
  }
  if (out.rows === 0) throw new Error(`NJ ${year}: no rows`);
  return out;
}

export interface NjTotals {
  asOfDate: string;
  master: {
    rows: number;
    ids: number;
    regular: number;
    overtime: number;
    other: number;
    earnings: number;
  };
  detail: {
    rows: number;
    ids: number;
    regular: number;
    overtime: number;
    other: number;
    /** RETROACTIVE_PAY alone, part of other. */
    retroactive: number;
    earnings: number;
  };
}

/** The portal's own sums for a year (fetch.ts), in dollars. */
export async function readNjTotals(path: string, year: number): Promise<NjTotals> {
  const by = new Map<string, Record<string, string>>();
  for await (const r of csvFileRecords(path)) by.set(r.record_type ?? "", r);
  const m = by.get("MASTER");
  const d = by.get("DETAIL");
  if (m === undefined || d === undefined || by.size !== 2)
    throw new Error(`NJ ${year} totals: expected one MASTER and one DETAIL line`);
  const n = (r: Record<string, string>, c: string) => {
    const v = r[c];
    if (v === undefined) throw new Error(`NJ ${year} totals: no ${c}`);
    return v === "" ? 0 : Number(v);
  };
  if (m.as_of_date !== d.as_of_date) throw new Error(`NJ ${year} totals: two as-of dates`);
  return {
    asOfDate: (m.as_of_date ?? "").slice(0, 10),
    master: {
      rows: n(m, "row_count"),
      ids: n(m, "id_count"),
      regular: n(m, "sum_master_ytd_regular_pay"),
      overtime: n(m, "sum_master_ytd_overtime_payments"),
      other: n(m, "sum_master_ytd_all_other_payments"),
      earnings: n(m, "sum_master_ytd_earnings"),
    },
    detail: {
      rows: n(d, "row_count"),
      ids: n(d, "id_count"),
      regular: n(d, "sum_regular_pay"),
      overtime: n(d, "sum_overtime_payments"),
      other: NJ_DETAIL_OTHER.reduce((s, c) => s + n(d, `sum_${c}`), 0),
      retroactive: n(d, "sum_retroactive_pay"),
      earnings: n(d, "sum_ytd_earnings"),
    },
  };
}
