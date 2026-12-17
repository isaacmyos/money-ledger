// Read one fiscal year of New York City's payroll (the name-free CSV fetch.ts caches) into the
// shared row shapes (lib/types.ts). Columns are found by header name; a missing column, an unknown
// pay basis or status, or an agency with no payroll number stops the run. The file has no names in
// it to read: the person key is the opaque row identifier the portal computed (config.ts).
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import {
  NYC_AGENCY_ALIASES,
  NYC_ON_PAYROLL,
  NYC_PAY_BASIS,
  NYC_START_YEARS,
  NYC_STATUSES,
} from "./config.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";

const COLUMNS = [
  "person",
  "payroll_number",
  "agency_name",
  "start",
  "title_description",
  "status",
  "pay_basis",
  "base_salary",
  "regular_gross_paid",
  "total_ot_paid",
  "total_other_pay",
] as const;

/** Payroll numbers and the agency names the file gives them (agencies.json). */
export interface NycAgencies {
  /** Payroll number to the name it carries in the latest year that names it. */
  nameOf: Map<string, string>;
  /** Agency name, as any year writes it, to its payroll number. */
  codeOf: Map<string, string>;
}

export function readNycAgencies(path: string): NycAgencies {
  const rows = readJson(
    path,
    z.array(
      z.object({
        payroll_number: z.string().optional(),
        agency_name: z.string().optional(),
        last_year: z.string(),
      }),
    ),
  );
  const nameOf = new Map<string, string>();
  const latest = new Map<string, number>();
  const codeOf = new Map<string, string>(Object.entries(NYC_AGENCY_ALIASES));
  for (const r of rows) {
    const code = r.payroll_number === undefined ? undefined : String(Number(r.payroll_number));
    const name = r.agency_name?.trim();
    if (code === undefined || name === undefined || name === "") continue;
    const y = Number(r.last_year);
    if (y > (latest.get(code) ?? 0)) {
      latest.set(code, y);
      nameOf.set(code, name);
    }
    const known = codeOf.get(name);
    if (known !== undefined && known !== code)
      throw new Error(`Agency "${name}" has payroll numbers ${known} and ${code}`);
    codeOf.set(name, code);
  }
  for (const [name, code] of Object.entries(NYC_AGENCY_ALIASES))
    if (!nameOf.has(code)) throw new Error(`Alias "${name}": no agency ${code}`);
  return { nameOf, codeOf };
}

export interface NycYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  /** Sum of regular, overtime and other pay as written, in cents. */
  totalCents: number;
  /** Rows on the payroll on June 30, by pay basis (before people are counted once). */
  byBasis: Map<string, number>;
  /** Rows whose agency came from its name (no payroll number on the row). */
  namedOnly: number;
  /** Rows on the payroll with a placeholder or impossible start date. */
  badStart: number;
  /** Negative pay figures, as written. */
  negatives: number;
}

const money = (s: string, where: string): number => {
  if (s.trim() === "") return 0;
  const v = Number(s);
  if (!Number.isFinite(v)) throw new Error(`${where}: not a number: "${s}"`);
  return v;
};

/** yyyymmdd to an ISO date, or null when it is a placeholder or after the headcount date. */
export function startDate(s: string, headcountDate: string): string | null {
  if (!/^\d{8}$/.test(s)) return null;
  const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  if (Number(s.slice(0, 4)) < NYC_START_YEARS.min || iso > headcountDate) return null;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}

export async function readNycYear(
  path: string,
  fy: number,
  agencies: NycAgencies,
  headcountDate: string,
): Promise<NycYearRows> {
  const out: NycYearRows = {
    positions: [],
    earnings: [],
    rows: 0,
    totalCents: 0,
    byBasis: new Map(),
    namedOnly: 0,
    badStart: 0,
    negatives: 0,
  };
  let col: Record<(typeof COLUMNS)[number], number> | null = null;
  let line = 0;
  for await (const c of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (col === null) {
      const o = {} as Record<(typeof COLUMNS)[number], number>;
      for (const n of COLUMNS) {
        const i = c.indexOf(n);
        if (i < 0) throw new Error(`FY${fy}: no ${n} column (columns: ${c.join(", ")})`);
        o[n] = i;
      }
      col = o;
      continue;
    }
    const cell = (i: number) => (c[i] ?? "").trim();
    const where = `FY${fy} line ${line}`;
    const person = cell(col.person);
    if (person === "") throw new Error(`${where}: no person key`);
    const status = cell(col.status).toUpperCase();
    if (!NYC_STATUSES.has(status)) throw new Error(`${where}: status "${cell(col.status)}"`);
    const basisText = cell(col.pay_basis);
    const basis = NYC_PAY_BASIS[basisText];
    if (basis === undefined) throw new Error(`${where}: pay basis "${basisText}"`);
    let code = cell(col.payroll_number);
    if (code === "") {
      const name = cell(col.agency_name);
      code = agencies.codeOf.get(name) ?? "";
      if (code === "") throw new Error(`${where}: agency "${name}" has no payroll number`);
      out.namedOnly++;
    } else code = String(Number(code));
    const agencyName = agencies.nameOf.get(code);
    if (agencyName === undefined) throw new Error(`${where}: payroll number ${code} has no name`);
    const regular = money(cell(col.regular_gross_paid), where);
    const overtime = money(cell(col.total_ot_paid), where);
    const other = money(cell(col.total_other_pay), where);
    if (regular < 0 || overtime < 0 || other < 0) out.negatives++;
    out.totalCents +=
      Math.round(regular * 100) + Math.round(overtime * 100) + Math.round(other * 100);
    out.rows++;
    // Each row is one position's pay for the year: the parts of a person's total.
    out.earnings.push({ person, regular, overtime, other, total: null });
    const active = NYC_ON_PAYROLL.has(status);
    const title = cell(col.title_description).replace(/\s+/g, " ");
    const hired = startDate(cell(col.start), headcountDate);
    if (active) {
      out.byBasis.set(basisText, (out.byBasis.get(basisText) ?? 0) + 1);
      if (hired === null) out.badStart++;
    }
    const base = money(cell(col.base_salary), where);
    out.positions.push({
      person,
      active,
      agency: { code, name: agencyName },
      division: null,
      job: title || "Title not given",
      schedule: basis.schedule,
      temporary: status === "SEASONAL" || /\bSEASONAL\b/.test(title),
      annualRate: basis.schedule !== "other" && base > 0 ? base : null,
      fte: null,
      hired,
    });
  }
  if (out.rows === 0) throw new Error(`FY${fy}: no rows`);
  return out;
}
