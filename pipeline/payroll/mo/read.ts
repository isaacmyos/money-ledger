// Read one calendar year of Missouri's payroll (the name-free CSV fetch.ts caches) into the shared
// row shapes (lib/types.ts). Columns are found by header name; a missing or extra column, an amount
// that isn't a number or a row with no person key stops the run. The file has no names in it to
// read: the person key is the opaque row identifier the portal computed (config.ts), which stays in
// memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { EMERGENCY_TITLE, NO_AGENCY, NO_TITLE, ROW_COLUMNS } from "./config.ts";
import { readSodaRows } from "../../lib/soda.ts";
import { firstOf } from "../../../shared/must.ts";

/** One row of the file, as read. Pay in cents. */
export interface MoRow {
  person: string;
  agency: string;
  title: string;
  pay: number;
}

export interface MoYearFile {
  year: number;
  rows: MoRow[];
  /** Sum of the gross pay column as written, in cents. */
  totalCents: number;
  /** Rows with a negative amount (corrections). */
  negatives: number;
  /** Rows with no agency, or no title. */
  noAgency: number;
  noTitle: number;
}

/** An amount as SODA writes it ("60360", "65358.91", "-23.28"), to cents. */
export function moCents(v: string, where: string): number {
  const s = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  return Math.round(Number(s) * 100);
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export async function readMoFile(path: string, year: number): Promise<MoYearFile> {
  const out: MoYearFile = {
    year,
    rows: [],
    totalCents: 0,
    negatives: 0,
    noAgency: 0,
    noTitle: 0,
  };
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
  for await (const r of csvRows(createReadStream(path, { encoding: "utf8" }))) {
    line++;
    if (idx === null) {
      const header = r.map((h) => h.trim());
      for (const c of ROW_COLUMNS)
        if (!header.includes(c))
          throw new Error(`${year}: no ${c} column (columns: ${header.join(", ")})`);
      for (const h of header)
        if (!(ROW_COLUMNS as readonly string[]).includes(h))
          throw new Error(`${year}: unexpected column ${h}: the answer must hold no other`);
      idx = Object.fromEntries(ROW_COLUMNS.map((c) => [c, header.indexOf(c)])) as Index;
      continue;
    }
    const where = `${year} line ${line}`;
    const person = text(r[idx.person]);
    if (!/^row-[\w.~-]+$/.test(person)) throw new Error(`${where}: no person key`);
    let agency = text(r[idx.agency]);
    let title = text(r[idx.title]);
    if (agency === "") {
      out.noAgency++;
      agency = NO_AGENCY;
    }
    if (title === "") {
      out.noTitle++;
      title = NO_TITLE;
    }
    const pay = moCents(r[idx.pay] ?? "", `${where} pay`);
    if (pay < 0) out.negatives++;
    out.totalCents += pay;
    out.rows.push({ person, agency, title, pay });
  }
  if (out.rows.length === 0) throw new Error(`${year}: no rows`);
  return out;
}

/** The portal's own figures for a year (totals-<year>.json). */
export interface MoTotals {
  rows: number;
  totalCents: number;
  named: number;
  protected: number;
  negatives: number;
  noAgency: number;
  noTitle: number;
  first: string;
  last: string;
}

export function readMoTotals(path: string, year: number): MoTotals {
  const json = readSodaRows(path);
  if (!Array.isArray(json) || json.length !== 1)
    throw new Error(`${year}: totals answer not one row`);
  const r = firstOf(json);
  const num = (k: string) => {
    const v = r[k];
    if (v === undefined || !/^-?\d+(\.\d+)?$/.test(v))
      throw new Error(`${year}: totals ${k} is "${v}"`);
    return Number(v);
  };
  return {
    rows: num("rows"),
    totalCents: moCents(r.total ?? "", `${year} totals`),
    named: num("named"),
    protected: num("protected"),
    negatives: num("negatives"),
    noAgency: num("noagency"),
    noTitle: num("notitle"),
    first: r.first ?? "",
    last: r.last ?? "",
  };
}

export interface MoYearRows {
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Distinct person keys in the year. */
  people: number;
  /** People with more than one row in the year. */
  multiRow: number;
  /** People with more than one agency in the year. */
  multiAgency: number;
  /** People whose rows net to zero or less: not counted in the headcount. */
  notPaid: number;
  /** People counted under `EMERGENCY_TITLE`, and the pay of their rows with that title (cents). */
  emergency: number;
  emergencyCents: number;
}

/**
 * One year's rows as positions and earnings. A person held a position in the year when their rows
 * net to more than zero; they are counted in the row that paid them the most (rows are passed best
 * first, so the shared rule's last tie-break, the publisher's order, picks it). The file's gross
 * pay is regular pay in the site's sense, with overtime and other pay at 0: the file doesn't split
 * them, and the pages say so (fields.payTypes is read off the rows).
 */
export function moYearRows(file: MoYearFile): MoYearRows {
  const byPerson = new Map<string, MoRow[]>();
  for (const r of file.rows) {
    const list = byPerson.get(r.person);
    if (list === undefined) byPerson.set(r.person, [r]);
    else list.push(r);
  }
  const out: MoYearRows = {
    positions: [],
    earnings: [],
    people: byPerson.size,
    multiRow: 0,
    multiAgency: 0,
    notPaid: 0,
    emergency: 0,
    emergencyCents: 0,
  };
  for (const [person, rows] of byPerson) {
    if (rows.length > 1) out.multiRow++;
    if (new Set(rows.map((r) => r.agency)).size > 1) out.multiAgency++;
    rows.sort((a, b) => b.pay - a.pay);
    const held = rows.reduce((s, r) => s + r.pay, 0) > 0;
    if (!held) out.notPaid++;
    if (held && firstOf(rows).title === EMERGENCY_TITLE) {
      out.emergency++;
      out.emergencyCents += rows
        .filter((r) => r.title === EMERGENCY_TITLE)
        .reduce((s, r) => s + r.pay, 0);
    }
    for (const r of rows) {
      out.positions.push({
        person,
        active: held,
        agency: { code: null, name: r.agency },
        division: null,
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
      out.earnings.push({
        person,
        regular: r.pay / 100,
        overtime: 0,
        other: 0,
        total: r.pay / 100,
      });
    }
  }
  return out;
}
