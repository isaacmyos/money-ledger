// Read Illinois's roster (the name-free CSV fetch.ts caches) into the shared row shapes
// (lib/types.ts), and the portal's own figures. Columns are found by header name; a missing or
// extra column, an amount that isn't a whole number of cents or a row with no agency stops the run.
// The file has no names in it to read, and no employee ID: each row is one employee, keyed in
// memory by its place in the file.
import { createReadStream, readFileSync } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { NO_TITLE, ROW_COLUMNS } from "./config.ts";

/** One row of the roster, as read. Amounts in cents. */
export interface IlRow {
  agency: string;
  division: string;
  title: string;
  rate: number;
  gross: number;
}

export interface IlRoster {
  rows: IlRow[];
  /** Rows with no title. */
  noTitle: number;
}

/** An amount as SODA writes it ("57000.00", "0.00"), to cents. Negative amounts are refused. */
export function ilCents(v: string, where: string): number {
  const s = v.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  const [whole, frac = ""] = s.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export async function readIlRoster(path: string): Promise<IlRoster> {
  const out: IlRoster = { rows: [], noTitle: 0 };
  type Index = Record<(typeof ROW_COLUMNS)[number], number>;
  let idx: Index | null = null;
  let line = 0;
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
    const where = `line ${line}`;
    const agency = text(r[idx.agency]);
    const division = text(r[idx.division]);
    if (agency === "" || division === "") throw new Error(`${where}: no agency or division`);
    let title = text(r[idx.title]);
    if (title === "") {
      out.noTitle++;
      title = NO_TITLE;
    }
    out.rows.push({
      agency,
      division,
      title,
      rate: ilCents(r[idx.rate] ?? "", `${where} rate`),
      gross: ilCents(r[idx.gross] ?? "", `${where} gross`),
    });
  }
  if (out.rows.length === 0) throw new Error("no rows");
  return out;
}

/** The portal's own figures for the roster (totals.json). */
export interface IlTotals {
  rows: number;
  grossCents: number;
  ratesCents: number;
  names: number;
  agencies: number;
  divisions: number;
  titles: number;
  noTitle: number;
  unpaid: number;
  hundreds: number;
  /** ISO timestamps of the rows' load. */
  created: string;
  updated: string;
}

const one = (path: string): Record<string, string> => {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  if (!Array.isArray(json) || json.length !== 1) throw new Error(`${path}: not one row`);
  return json[0]!;
};

const count = (r: Record<string, string>, k: string, where: string): number => {
  const v = r[k];
  if (v === undefined || !/^\d+$/.test(v)) throw new Error(`${where}: ${k} is "${v}"`);
  return Number(v);
};

export function readIlTotals(path: string): IlTotals {
  const r = one(path);
  const stamp = (k: string) => {
    const v = r[k];
    if (v === undefined || !/^\d{4}-\d{2}-\d{2}T/.test(v))
      throw new Error(`totals: ${k} is "${v}"`);
    return v;
  };
  return {
    rows: count(r, "rows", "totals"),
    grossCents: ilCents(r.gross ?? "", "totals gross"),
    ratesCents: ilCents(r.rates ?? "", "totals rates"),
    names: count(r, "names", "totals"),
    agencies: count(r, "agencies", "totals"),
    divisions: count(r, "divisions", "totals"),
    titles: count(r, "titles", "totals"),
    noTitle: count(r, "notitle", "totals"),
    unpaid: count(r, "unpaid", "totals"),
    hundreds: count(r, "hundreds", "totals"),
    created: stamp("created"),
    updated: stamp("updated"),
  };
}

/** Rows, gross and rates by agency as the portal sums them (agencies.json). Cents. */
export function readIlAgencies(
  path: string,
): Map<string, { n: number; grossCents: number; ratesCents: number }> {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  if (!Array.isArray(json) || json.length === 0) throw new Error(`${path}: no agencies`);
  return new Map(
    json.map((r) => [
      text(r.agency),
      {
        n: count(r, "n", `agencies ${r.agency}`),
        grossCents: ilCents(r.gross ?? "", `agencies ${r.agency} gross`),
        ratesCents: ilCents(r.rates ?? "", `agencies ${r.agency} rates`),
      },
    ]),
  );
}

/** Rows that share a name, agency, division and title with another row, by agency (repeats.json). */
export function readIlRepeats(path: string): Map<string, { groups: number; rows: number }> {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  if (!Array.isArray(json)) throw new Error(`${path}: not a list`);
  return new Map(
    json.map((r) => [
      text(r.agency),
      { groups: count(r, "groups", "repeats"), rows: count(r, "rows", "repeats") },
    ]),
  );
}

/** The post-2011 hires dataset's rows by year (hires-by-year.json). */
export function readIlHires(path: string): Map<number, number> {
  const json = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>[];
  if (!Array.isArray(json) || json.length === 0) throw new Error(`${path}: no years`);
  return new Map(json.map((r) => [count(r, "year", "hires"), count(r, "n", "hires")]));
}

/**
 * The roster as positions and earnings. Each row is one employee, keyed by its place in the file
 * (the file has no ID; the key stays in memory). Everyone listed is on the roster on its date. The
 * year-to-date gross is regular pay in the site's sense, with overtime and other pay at 0: the
 * file doesn't split them, and the pages say so (fields.payTypes is read off the rows).
 */
export function ilRows(rows: readonly IlRow[]): {
  positions: PositionRow[];
  earnings: EarningsRow[];
} {
  const positions: PositionRow[] = [];
  const earnings: EarningsRow[] = [];
  rows.forEach((r, i) => {
    const person = `r${i}`;
    positions.push({
      person,
      active: true,
      agency: { code: null, name: r.agency },
      division: r.division,
      job: r.title,
      // No full- or part-time field and no appointment type (fields.schedule "none",
      // fields.temporary false): every row is "other" and none is temporary.
      schedule: "other",
      temporary: false,
      // The period pay rate can't be made yearly (fields.ratesWithoutSchedule); no hire date.
      annualRate: null,
      fte: null,
      hired: null,
    });
    earnings.push({ person, regular: r.gross / 100, overtime: 0, other: 0, total: r.gross / 100 });
  });
  return { positions, earnings };
}
