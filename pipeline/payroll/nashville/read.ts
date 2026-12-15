// Read Nashville's cached pages (fetch.ts: rows without names, with a person key computed on the
// server) into rows by fiscal year, and those into the shared row shapes (lib/types.ts). Fields are
// found by name; a missing field, a name field, a non-numeric amount or an unknown business-unit
// prefix stops the run. The person key stays in memory.
import { readFileSync } from "node:fs";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { NSH_AGENCIES, ROW_FIELDS } from "./config.ts";

/** One row of the file: a person's pay in one business unit and job class in one fiscal year. */
export interface NshRow {
  objectId: number;
  /** The lowest OBJECTID among the rows carrying the same name, in any year (server-side). */
  person: string;
  year: number;
  /** Home_Business_Unit, spaces collapsed; null when the file leaves it blank. */
  unit: string | null;
  /** Job_Class, spaces collapsed; null when blank. */
  job: string | null;
  regular: number;
  overtime: number;
  supplemental: number;
  longevity: number;
  bonuses: number;
  payouts: number;
  otherPay: number;
  /** Total_Pay as written; null when blank. */
  total: number | null;
}

const clean = (s: unknown): string | null => {
  if (s === null || s === undefined) return null;
  if (typeof s !== "string") throw new Error(`not text: ${JSON.stringify(s)}`);
  const t = s.replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
};

const amount = (v: unknown, where: string): number => {
  if (v === null || v === undefined) return 0;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`${where}: not a number`);
  return v;
};

/**
 * The Bonuses column is text, written three ways over the years: "1000.00", "1000" and, in fiscal
 * 2023, accounting style (" 1,090.00 ", " -   " for zero). Blank is zero; anything else stops.
 */
export function parseBonus(v: unknown, where = "Bonuses"): number {
  if (v === null || v === undefined) return 0;
  if (typeof v !== "string") throw new Error(`${where}: not text`);
  const t = v.trim();
  if (t === "" || t === "-") return 0;
  const neg = /^\(.*\)$/.test(t);
  const s = t.replace(/^\(|\)$/g, "").replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  return neg ? -Number(s) : Number(s);
}

/** One cached page (rows-NNN.json) to rows. */
export function readPage(path: string): { rows: NshRow[]; more: boolean } {
  const d = JSON.parse(readFileSync(path, "utf8")) as {
    error?: unknown;
    exceededTransferLimit?: boolean;
    features?: { attributes: Record<string, unknown> }[];
  };
  if (d.error !== undefined) throw new Error(`${path}: ${JSON.stringify(d.error)}`);
  if (!Array.isArray(d.features)) throw new Error(`${path}: no features`);
  const rows: NshRow[] = [];
  for (const [i, f] of d.features.entries()) {
    const a = f.attributes;
    const where = `${path} row ${i}`;
    for (const k of Object.keys(a))
      if (/name/i.test(k)) throw new Error(`${where}: a name field (${k})`);
    for (const k of [...ROW_FIELDS, "person_key"])
      if (!(k in a)) throw new Error(`${where}: no ${k} field`);
    const year = a.Fiscal_Year;
    if (typeof year !== "number") throw new Error(`${where}: no fiscal year`);
    rows.push({
      objectId: amount(a.OBJECTID, where),
      person: String(a.person_key),
      year,
      unit: clean(a.Home_Business_Unit),
      job: clean(a.Job_Class),
      regular: amount(a.Regular_Pay, where),
      overtime: amount(a.Overtime_Pay, where),
      supplemental: amount(a.Supplemental_Pay, where),
      longevity: amount(a.Longevity, where),
      bonuses: parseBonus(a.Bonuses, where),
      payouts: amount(a.Payouts, where),
      otherPay: amount(a.Other_Pay, where),
      total: a.Total_Pay === null || a.Total_Pay === undefined ? null : amount(a.Total_Pay, where),
    });
  }
  return { rows, more: d.exceededTransferLimit === true };
}

/** Every page, rows grouped by fiscal year; the row count must equal the server's. */
export function readAllRows(pages: readonly string[], expected: number): Map<number, NshRow[]> {
  const byYear = new Map<number, NshRow[]>();
  const seen = new Set<number>();
  let n = 0;
  for (const [i, p] of pages.entries()) {
    const { rows, more } = readPage(p);
    if (more !== i < pages.length - 1) throw new Error(`${p}: unexpected page end`);
    for (const r of rows) {
      if (seen.has(r.objectId)) throw new Error(`${p}: OBJECTID ${r.objectId} twice`);
      seen.add(r.objectId);
      n++;
      const list = byYear.get(r.year);
      if (list === undefined) byYear.set(r.year, [r]);
      else list.push(r);
    }
  }
  if (n !== expected) throw new Error(`The pages hold ${n} rows; the table has ${expected}`);
  return byYear;
}

/**
 * A business unit's agency, from the code it starts with ("POL Training Recruits" is the Police
 * Department's "Training Recruits"), and the division (the unit's own name after the code).
 */
export function unitAgency(unit: string): { code: string; name: string; division: string } {
  for (const a of NSH_AGENCIES)
    for (const prefix of a.prefixes) {
      if (unit === prefix || unit.startsWith(`${prefix} `)) {
        const rest = unit.slice(prefix.length).trim();
        return { code: a.code, name: a.name, division: rest === "" ? unit : rest };
      }
    }
  throw new Error(`Business unit with no agency: "${unit}"`);
}

/** Regular, overtime and other pay of one row; other pay is every column besides the first two. */
export function rowPay(r: NshRow): { regular: number; overtime: number; other: number } {
  return {
    regular: r.regular,
    overtime: r.overtime,
    other: r.supplemental + r.longevity + r.bonuses + r.payouts + r.otherPay,
  };
}

export interface NshYear {
  positions: PositionRow[];
  earnings: EarningsRow[];
  rows: number;
  people: number;
  /** Rows whose Total_Pay differs from the sum of their pay columns by more than a cent. */
  totalMismatches: number;
}

/**
 * One fiscal year's rows to positions and earnings. A person's rows are their positions; the one
 * that paid them the most regular pay comes first (the shared rule then keeps that order, as
 * every position has the same schedule and no rate). `active` says who counts in the headcount.
 */
export function toShared(rows: readonly NshRow[], active: (person: string) => boolean): NshYear {
  const by = new Map<string, NshRow[]>();
  let totalMismatches = 0;
  for (const r of rows) {
    const list = by.get(r.person);
    if (list === undefined) by.set(r.person, [r]);
    else list.push(r);
    const p = rowPay(r);
    if (r.total !== null && Math.abs(r.total - (p.regular + p.overtime + p.other)) > 0.01)
      totalMismatches++;
  }
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  for (const [person, list] of by) {
    const sorted = [...list].sort(
      (a, b) => b.regular - a.regular || rowTotal(b) - rowTotal(a) || a.objectId - b.objectId,
    );
    const on = active(person);
    for (const r of sorted) {
      if (r.unit === null) throw new Error(`Fiscal ${r.year}: a row with no business unit`);
      const ag = unitAgency(r.unit);
      positions.push({
        person,
        active: on,
        agency: { code: ag.code, name: ag.name },
        division: ag.division,
        job: r.job ?? "Job class not given",
        schedule: "other",
        temporary: false,
        annualRate: null,
        fte: null,
        hired: null,
      });
      const p = rowPay(r);
      earnings.push({ person, ...p, total: r.total });
    }
  }
  return { positions, earnings, rows: rows.length, people: by.size, totalMismatches };
}

/** A row's pay, the publisher's total where it has one. */
export function rowTotal(r: NshRow): number {
  if (r.total !== null) return r.total;
  const p = rowPay(r);
  return p.regular + p.overtime + p.other;
}
