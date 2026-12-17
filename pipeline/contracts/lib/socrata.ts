// A Socrata contracts dataset, summed on the publisher's server: one SoQL query by year (and
// month, for a fiscal year), agency, vendor and method, and a second by year alone that the first
// must match to the dollar. The query URLs are the receipts.
import type { ContractRow } from "./aggregate.ts";
import {
  buildDataset,
  checkTotals,
  totalsOf,
  type BuiltDataset,
  type DatasetWords,
} from "./build.ts";
import { yearOf } from "./years.ts";
import { sodaMetadata, sodaQuery } from "../../lib/soda.ts";
import { toCents } from "../../lib/money.ts";
import { type PlaceContext } from "../../lib/place-layer.ts";

export interface SodaSpec {
  /** The place's raw folder under data/raw/contracts/. */
  folder: string;
  host: string;
  dataset: string;
  /** SoQL expressions: the row's date, or `year` where the source has a year field instead. */
  date: string;
  year?: string;
  amount: string;
  agency: string;
  vendor: string;
  method: string | null;
  where: string;
  /** First month of the year rows count in: 1 for calendar years, 7 for July. */
  startMonth: number;
  /** No year before this one is shown (the source's first full year). */
  firstYear?: number;
  /** When a year counts as complete, where the data's date alone doesn't say (default: ended). */
  complete?: (year: number, asOf: string) => boolean;
  /** Sum methods in a query of their own: for a source with too many groups by all four. */
  methodSeparately?: boolean;
  /** What a row is, for the notes on rows left out ("contracts", "orders"). */
  rowWord: string;
  words: DatasetWords;
}

/** The SELECT part for the year (and month, for a fiscal year counted from a date). */
function yearParts(s: SodaSpec): { select: string; by: string[] } {
  if (s.year !== undefined) return { select: `${s.year} AS y`, by: ["y"] };
  if (s.startMonth > 1)
    return {
      select: `date_extract_y(${s.date}) AS y, date_extract_m(${s.date}) AS m`,
      by: ["y", "m"],
    };
  return { select: `date_extract_y(${s.date}) AS y`, by: ["y"] };
}

function groupedQuery(s: SodaSpec): string {
  const yp = yearParts(s);
  const withMethod = s.method !== null && s.methodSeparately !== true;
  const method = withMethod ? `, ${s.method} AS method` : "";
  const by = [...yp.by, "agency", "vendor", ...(withMethod ? ["method"] : [])];
  return `SELECT ${yp.select}, ${s.agency} AS agency, ${s.vendor} AS vendor${method}, sum(${s.amount}) AS amount, count(*) AS n WHERE ${s.where} GROUP BY ${by.join(", ")} ORDER BY ${by.join(", ")} LIMIT 2000000`;
}

function methodQuery(s: SodaSpec): string {
  const yp = yearParts(s);
  const by = [...yp.by, "method"];
  return `SELECT ${yp.select}, ${s.method} AS method, sum(${s.amount}) AS amount, count(*) AS n WHERE ${s.where} GROUP BY ${by.join(", ")} ORDER BY ${by.join(", ")} LIMIT 500000`;
}

function totalsQuery(s: SodaSpec): string {
  const yp = yearParts(s);
  return `SELECT ${yp.select}, sum(${s.amount}) AS amount, count(*) AS n WHERE ${s.where} GROUP BY ${yp.by.join(", ")} ORDER BY ${yp.by.join(", ")} LIMIT 100000`;
}

/** The year a summed row counts in, from its year and month. */
function rowYear(r: Record<string, string>, startMonth: number): number | null {
  if (r.y === undefined) return null;
  const y = Number(r.y);
  if (startMonth === 1 || r.m === undefined) return y;
  const m = Number(r.m);
  return yearOf(`${y}-${String(m).padStart(2, "0")}-01`, startMonth);
}

export async function sodaDataset(ctx: PlaceContext, s: SodaSpec): Promise<BuiltDataset> {
  const meta = await sodaMetadata(ctx, s.folder, s.host, s.dataset);
  const label = `${s.words.name}: summed by year, agency, vendor and ${s.method === null ? "nothing else" : "method"}`;
  const grouped = await sodaQuery(
    ctx,
    s.folder,
    s.dataset,
    s.host,
    s.dataset,
    groupedQuery(s),
    label,
  );
  const totals = await sodaQuery(
    ctx,
    s.folder,
    `${s.dataset}-totals`,
    s.host,
    s.dataset,
    totalsQuery(s),
    `${s.words.name}: totals by year`,
  );
  const rows: ContractRow[] = grouped.rows.map((r) => ({
    year: rowYear(r, s.startMonth),
    cents: toCents(r.amount),
    count: Number(r.n),
    agency: r.agency ?? null,
    vendor: r.vendor ?? null,
    method: s.method === null || s.methodSeparately === true ? null : (r.method ?? null),
  }));
  const methodRows =
    s.method !== null && s.methodSeparately === true
      ? (
          await sodaQuery(
            ctx,
            s.folder,
            `${s.dataset}-methods`,
            s.host,
            s.dataset,
            methodQuery(s),
            `${s.words.name}: summed by year and ${s.words.methodField ?? "method"}`,
          )
        ).rows.map((r) => ({
          year: rowYear(r, s.startMonth),
          cents: toCents(r.amount),
          count: Number(r.n),
          agency: null,
          vendor: null,
          method: r.method ?? null,
        }))
      : undefined;
  const want = totalsOf(
    totals.rows.map((r) => ({
      year: rowYear(r, s.startMonth),
      cents: toCents(r.amount),
      count: Number(r.n),
      agency: null,
      vendor: null,
      method: null,
    })),
  );
  checkTotals(s.dataset, rows, want);
  return buildDataset({
    rows,
    ...(methodRows === undefined ? {} : { methodRows }),
    asOf: meta.asOf,
    startMonth: s.startMonth,
    ...(s.firstYear === undefined ? {} : { firstYear: s.firstYear }),
    ...(s.complete === undefined ? {} : { complete: s.complete }),
    rowWord: s.rowWord,
    words: s.words,
    receipt: {
      url: grouped.url,
      dataset: `summed on the publisher's server: ${groupedQuery(s)}`,
      entry: grouped.entry,
    },
  });
}
