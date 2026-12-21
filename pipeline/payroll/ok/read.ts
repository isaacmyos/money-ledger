// Reading Oklahoma's cached DataStore answers (fetch.ts) into the sums run.ts checks and the rows
// the shared aggregation takes. Every amount is read as exact cents.
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { OK_CATEGORIES, okPayKind } from "./config.ts";
import { PERSON_COLUMNS, records } from "./fetch.ts";
import { z } from "zod";
import { parseCents } from "../../lib/money.ts";
import { firstOf, itemAt } from "../../../shared/must.ts";

/** The agency number as five digits: the files write "01000", "1000" or "\"01000\"". */
export function agencyCode(raw: string | null): string {
  const s = (raw ?? "").replace(/["\s]/g, "").replace(/\.0+$/, "");
  if (!/^\d{1,5}$/.test(s)) throw new Error(`Not an agency number: "${raw}"`);
  return s.padStart(5, "0");
}

const cents = (raw: string | number | null): number =>
  raw === null ? 0 : parseCents(typeof raw === "number" ? raw.toFixed(2) : raw);

export interface MonthRow {
  table: number;
  report: string;
  lines: number;
  cents: number;
}
export async function readMonths(path: string): Promise<MonthRow[]> {
  const rs = await records(
    path,
    z.object({ t: z.number(), r: z.string(), n: z.number(), s: z.string().nullable() }),
  );
  return rs.map((r) => ({ table: r.t, report: r.r, lines: r.n, cents: cents(r.s) }));
}

export interface PanelRow {
  /** 0 = July ... 11 = June. */
  month: number;
  agency: string;
  agencyName: string;
  account: string;
  accountName: string;
  lines: number;
  cents: number;
}
export async function readPanel(path: string): Promise<PanelRow[]> {
  const rs = await records(
    path,
    z.object({
      mo: z.number(),
      a: z.string().nullable(),
      ac: z.string().nullable(),
      n: z.number(),
      s: z.string().nullable(),
      an: z.string().nullable(),
      ad: z.string().nullable(),
    }),
  );
  return rs.map((r) => {
    if (r.mo < 0 || r.mo > 11) throw new Error(`${path}: a line outside the year's months`);
    return {
      month: r.mo,
      agency: agencyCode(r.a),
      agencyName: (r.an ?? "").trim(),
      account: (r.ac ?? "").trim(),
      accountName: (r.ad ?? "").trim(),
      lines: r.n,
      cents: cents(r.s),
    };
  });
}

/** People paid regular pay, by month and agency. */
export async function readPeople(
  path: string,
): Promise<{ month: number; agency: string; people: number }[]> {
  const rs = await records(
    path,
    z.object({ mo: z.number(), a: z.string().nullable(), n: z.number() }),
  );
  return rs.map((r) => ({ month: r.mo, agency: agencyCode(r.a), people: r.n }));
}

/** One person key in one agency: the year's sums, in cents. */
export interface PersonRow {
  /** The portal's salted hash of the name; ties lines together within the year only. */
  key: string;
  agency: string;
  regular: number;
  overtime: number;
  other: number;
  notPay: number;
  juneRegular: number;
  /** Regular pay by regular-pay account, in OK_CATEGORIES order. */
  byAccount: number[];
}

export function parsePersonRow(v: string): PersonRow {
  const c = v.split(",");
  if (c.length !== PERSON_COLUMNS.length) throw new Error(`Person row with ${c.length} fields`);
  if (!/^[0-9a-f]{16}$/.test(firstOf(c))) throw new Error("Person key isn't a 16-digit hash");
  const n = c.slice(2).map((x) => cents(x));
  return {
    key: firstOf(c),
    agency: agencyCode(itemAt(c, 1)),
    regular: firstOf(n),
    overtime: itemAt(n, 1),
    other: itemAt(n, 2),
    notPay: itemAt(n, 3),
    juneRegular: itemAt(n, 4),
    byAccount: n.slice(5),
  };
}

export async function readPersons(paths: readonly string[]): Promise<PersonRow[]> {
  const out: PersonRow[] = [];
  const seen = new Set<string>();
  for (const p of paths)
    for (const r of await records(p, z.object({ v: z.string() }))) {
      const row = parsePersonRow(r.v);
      const id = `${row.key}|${row.agency}`;
      // Pages are ordered by key and agency; a repeat means a page boundary moved.
      if (seen.has(id)) throw new Error(`${p}: person key and agency listed twice`);
      seen.add(id);
      out.push(row);
    }
  return out;
}

/** The account a person's regular pay mostly came from: the stand-in for the job level. */
export function primaryCategory(byAccount: readonly number[]): string {
  let best = 0;
  for (let i = 1; i < byAccount.length; i++)
    if (itemAt(byAccount, i) > itemAt(byAccount, best)) best = i;
  return itemAt(OK_CATEGORIES, best).name;
}

/**
 * The shared aggregation's rows. A person is a name key within an agency (two agencies paying one
 * name are two people); on the payroll on June 30 when paid regular pay in June's report month.
 */
export function okYearRows(
  persons: readonly PersonRow[],
  agencyNames: ReadonlyMap<string, string>,
): { positions: PositionRow[]; earnings: EarningsRow[] } {
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  for (const p of persons) {
    const person = `${p.key}|${p.agency}`;
    earnings.push({
      person,
      regular: p.regular / 100,
      overtime: p.overtime / 100,
      other: p.other / 100,
      total: null,
    });
    if (p.juneRegular <= 0) continue;
    const name = agencyNames.get(p.agency);
    if (name === undefined) throw new Error(`No name for agency ${p.agency}`);
    positions.push({
      person,
      active: true,
      agency: { code: p.agency, name },
      division: null,
      job: primaryCategory(p.byAccount),
      schedule: "other",
      temporary: false,
      annualRate: null,
      fte: null,
      hired: null,
    });
  }
  return { positions, earnings };
}

/** Wage and non-pay cents of panel rows, by the account map; an unmapped account stops the run. */
export function panelTotals(rows: readonly PanelRow[]): {
  regular: number;
  overtime: number;
  other: number;
  notPay: number;
} {
  const t = { regular: 0, overtime: 0, other: 0, notPay: 0 };
  const unknown = new Set<string>();
  for (const r of rows) {
    const kind = okPayKind(r.account);
    if (kind === undefined) unknown.add(`${r.account} ${r.accountName}`);
    else if (kind === null) t.notPay += r.cents;
    else t[kind] += r.cents;
  }
  if (unknown.size > 0) throw new Error(`Accounts with no mapping: ${[...unknown].join("; ")}`);
  return t;
}
