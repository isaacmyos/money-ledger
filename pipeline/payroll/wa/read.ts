// Read Washington's payroll (the name-free CSV fetch.ts caches) into the shared row shapes
// (lib/types.ts), one calendar year at a time. Columns are found by header name; a missing or extra
// column, an amount that isn't a number or a row with no person key stops the run. The file has no
// names in it to read: the person key is the opaque row identifier the portal computed
// (config.ts), which stays in memory.
import { createReadStream } from "node:fs";
import { csvRows } from "../../checkbooks/lib/csv-stream.ts";
import type { EarningsRow, PositionRow } from "../lib/types.ts";
import { ROW_COLUMNS, WA } from "./config.ts";
import { readSodaRows } from "../../lib/soda.ts";
import { z } from "zod";
import { readJson } from "../../../shared/read-json.ts";
import { entryOf, firstOf, itemAt } from "../../../shared/must.ts";

/** One row of the file, as read: one person's earnings in one agency and title. Pay in cents. */
export interface WaRow {
  person: string;
  agency: string;
  agencyName: string;
  title: string;
  /** Earnings in each of the file's years, cents, in `WA.dataYears` order. */
  pay: number[];
}

export interface WaFile {
  rows: WaRow[];
  /** Each year's earnings column summed as written, cents. */
  totalCents: Map<number, number>;
  /** Rows with a negative amount in any year. */
  negatives: number;
}

/** An amount as SODA writes it ("32272", "65358.91"), to cents. */
export function waCents(v: string, where: string): number {
  const s = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error(`${where}: not an amount: "${v}"`);
  return Math.round(Number(s) * 100);
}

const text = (v: string | undefined) => (v ?? "").replace(/\s+/g, " ").trim();

export async function readWaFile(path: string): Promise<WaFile> {
  const out: WaFile = { rows: [], totalCents: new Map(), negatives: 0 };
  for (const y of WA.dataYears) out.totalCents.set(y, 0);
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
    const person = text(r[idx.person]);
    if (!/^row-[\w.~-]+$/.test(person)) throw new Error(`${where}: no person key`);
    const agency = text(r[idx.agency]);
    if (!/^\d+$/.test(agency)) throw new Error(`${where}: agency code "${agency}"`);
    const agencyName = text(r[idx.agencytitle]);
    const title = text(r[idx.jobtitle]);
    if (agencyName === "" || title === "") throw new Error(`${where}: no agency name or title`);
    const pay = WA.dataYears.map((y) => {
      const c = waCents(r[idx![`salary${y}`]] ?? "", `${where} ${y}`);
      out.totalCents.set(y, entryOf(out.totalCents, y) + c);
      return c;
    });
    if (pay.some((c) => c < 0)) out.negatives++;
    out.rows.push({ person, agency, agencyName, title, pay });
  }
  if (out.rows.length === 0) throw new Error("no rows");
  return out;
}

/** The portal's own figures (totals.json). */
export interface WaTotals {
  rows: number;
  unpaid: number;
  agencies: number;
  years: Map<
    number,
    { totalCents: number; rows: number; names: number; negative: number; min: number; max: number }
  >;
}

export function readWaTotals(path: string): WaTotals {
  const json = readSodaRows(path);
  if (!Array.isArray(json) || json.length !== 1) throw new Error("totals answer not one row");
  const r = firstOf(json);
  const num = (k: string) => {
    const v = r[k];
    if (v === undefined || !/^-?\d+(\.\d+)?$/.test(v)) throw new Error(`totals ${k} is "${v}"`);
    return Number(v);
  };
  return {
    rows: num("rows"),
    unpaid: num("unpaid"),
    agencies: num("agencies"),
    years: new Map(
      WA.dataYears.map((y) => [
        y,
        {
          totalCents: waCents(r[`total${y}`] ?? "", `totals ${y}`),
          rows: num(`rows${y}`),
          names: num(`names${y}`),
          negative: num(`negative${y}`),
          min: num(`min${y}`),
          max: num(`max${y}`),
        },
      ]),
    ),
  };
}

/** The dataset's metadata (metadata.json): the fields the adapter relies on. */
export interface WaMetadata {
  name: string;
  license: string;
  attribution: string;
  note: string;
  columns: string[];
  rowsUpdatedAt: number;
}

export function readWaMetadata(path: string): WaMetadata {
  const m = readJson(
    path,
    z.object({
      name: z.string().optional(),
      license: z.object({ name: z.string().optional() }).optional(),
      attribution: z.string().optional(),
      rowsUpdatedAt: z.number().optional(),
      columns: z.array(z.object({ fieldName: z.string() })).optional(),
      metadata: z
        .object({
          custom_fields: z
            .object({ Notes: z.record(z.string(), z.string()).optional() })
            .optional(),
        })
        .optional(),
    }),
  );
  return {
    name: m.name ?? "",
    license: m.license?.name ?? "",
    attribution: m.attribution ?? "",
    note: Object.values(m.metadata?.custom_fields?.Notes ?? {}).join(" "),
    columns: (m.columns ?? []).map((c) => c.fieldName),
    rowsUpdatedAt: m.rowsUpdatedAt ?? 0,
  };
}

export interface WaYearRows {
  year: number;
  positions: PositionRow[];
  earnings: EarningsRow[];
  /** Rows paid in the year. */
  rows: number;
  /** Distinct person keys paid in the year. */
  people: number;
  /** People with more than one row in the year. */
  multiRow: number;
  /** People paid by more than one agency in the year. */
  multiAgency: number;
  /** The year's earnings, cents. */
  totalCents: number;
}

/**
 * One year's rows as positions and earnings: the rows with earnings in the year. A person is
 * counted once, in the row that paid them the most (rows are passed best first, so the shared
 * rule's last tie-break, the publisher's order, picks it), with all their earnings. The file's
 * earnings are regular pay in the site's sense, with overtime and other pay at 0: the file doesn't
 * split them, and the pages say so (fields.payTypes is read off the rows).
 */
export function waYearRows(file: WaFile, year: number): WaYearRows {
  const i = (WA.dataYears as readonly number[]).indexOf(year);
  if (i < 0) throw new Error(`${year} is not in the file`);
  const byPerson = new Map<string, { row: WaRow; pay: number }[]>();
  let rows = 0;
  let totalCents = 0;
  for (const row of file.rows) {
    const pay = itemAt(row.pay, i);
    if (pay === 0) continue;
    rows++;
    totalCents += pay;
    const list = byPerson.get(row.person);
    if (list === undefined) byPerson.set(row.person, [{ row, pay }]);
    else list.push({ row, pay });
  }
  const out: WaYearRows = {
    year,
    positions: [],
    earnings: [],
    rows,
    people: byPerson.size,
    multiRow: 0,
    multiAgency: 0,
    totalCents,
  };
  for (const [person, list] of byPerson) {
    if (list.length > 1) out.multiRow++;
    if (new Set(list.map((x) => x.row.agency)).size > 1) out.multiAgency++;
    list.sort((a, b) => b.pay - a.pay);
    const held = list.reduce((s, x) => s + x.pay, 0) > 0;
    for (const { row, pay } of list) {
      out.positions.push({
        person,
        active: held,
        agency: { code: row.agency, name: row.agencyName },
        division: null,
        job: row.title,
        // No full- or part-time field and no appointment type (fields.schedule "none",
        // fields.temporary false): every row is "other" and none is temporary.
        schedule: "other",
        temporary: false,
        // No pay rate, annual salary or hire date is published.
        annualRate: null,
        fte: null,
        hired: null,
      });
      out.earnings.push({ person, regular: pay / 100, overtime: 0, other: 0, total: pay / 100 });
    }
  }
  return out;
}
