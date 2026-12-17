// From a source's rows to one dataset of the file and its receipt: the rows are checked against
// the publisher's own totals by year (where it publishes them), placed in periods, and the rows
// the periods leave out are said in the notes.
import type { ContractDataset } from "../../../schema/contracts.ts";
import type { Source } from "../../../schema/types.ts";
import type { RawFileEntry } from "../../lib/manifest.ts";
import { leftOutNotes, periodsOf, type ContractRow } from "./aggregate.ts";
import { activeLabel, dateWords, yearComplete, yearLabel, yearOf } from "./years.ts";
import { sourceOf } from "../../lib/receipts.ts";

/** What a dataset is, in the file's words (schema/contracts.ts). */
export type DatasetWords = Omit<ContractDataset, "periods" | "asOf" | "sourceIds" | "notes"> & {
  notes: string[];
  /** The reuse terms for the receipt. */
  terms: string;
};

export interface BuiltDataset {
  dataset: ContractDataset;
  sources: Source[];
}

export type YearTotals = Map<number | null, { cents: number; n: number }>;

export function totalsOf(rows: readonly ContractRow[]): YearTotals {
  const out: YearTotals = new Map();
  for (const r of rows) {
    const t = out.get(r.year) ?? { cents: 0, n: 0 };
    t.cents += r.cents;
    t.n += r.count;
    out.set(r.year, t);
  }
  return out;
}

/** Stops the run unless the rows add up to the publisher's totals: counts exactly, money to the dollar. */
export function checkTotals(what: string, rows: readonly ContractRow[], want: YearTotals): void {
  const got = totalsOf(rows);
  for (const y of new Set([...want.keys(), ...got.keys()])) {
    const g = got.get(y) ?? { cents: 0, n: 0 };
    const w = want.get(y) ?? { cents: 0, n: 0 };
    if (g.n !== w.n || Math.abs(g.cents - w.cents) > 100)
      throw new Error(
        `${what} ${y}: the rows give ${g.n} and ${g.cents} cents; the publisher's totals ${w.n} and ${w.cents}`,
      );
  }
}

export interface BuildInput {
  rows: readonly ContractRow[];
  methodRows?: readonly ContractRow[];
  /** The data's own date: the publisher's last change. */
  asOf: string;
  /** First month of the year rows count in: 1 for calendar years, 7 for July. */
  startMonth: number;
  firstYear?: number;
  /** A period that is one list of active contracts, not years. */
  active?: boolean;
  complete?: (year: number, asOf: string) => boolean;
  /** What a row is, for the notes ("contracts", "orders"). */
  rowWord: string;
  words: DatasetWords;
  receipt: { url: string; dataset: string; entry: RawFileEntry };
}

export function buildDataset(b: BuildInput): BuiltDataset {
  const lastYear = yearOf(b.asOf, b.active === true ? 1 : b.startMonth);
  // A list of active contracts is one period, named by the data's date.
  const rows = b.active === true ? b.rows.map((r) => ({ ...r, year: lastYear })) : b.rows;
  const { periods, leftOut } = periodsOf(rows, {
    lastYear,
    label: (y) => (b.active === true ? activeLabel(b.asOf) : yearLabel(y, b.startMonth)),
    complete: (y) =>
      b.active === true || (b.complete?.(y, b.asOf) ?? yearComplete(y, b.startMonth, b.asOf)),
    noAgency: b.words.agencyField === null,
    ...(b.firstYear === undefined ? {} : { firstYear: b.firstYear }),
    ...(b.methodRows === undefined ? {} : { methodRows: b.methodRows }),
  });
  const id = `contracts-${b.words.id}`;
  const { terms, notes, ...words } = b.words;
  const dataset: ContractDataset = {
    ...words,
    asOf: b.asOf,
    periods,
    sourceIds: [id],
    notes: [
      ...notes,
      ...leftOutNotes(
        leftOut,
        b.rowWord,
        b.startMonth === 1 ? "" : "fiscal year",
        b.firstYear !== undefined && b.firstYear === leftOut.before.firstYear
          ? "see the note above"
          : undefined,
      ),
    ],
  };
  const source = sourceOf(
    id,
    {
      publisher: b.words.publisher,
      dataset: `${b.words.name} (${b.words.url}), as of ${dateWords(b.asOf)}: ${b.receipt.dataset}`,
      url: b.receipt.url,
      coversYear: lastYear,
      terms,
    },
    b.receipt.entry,
  );
  return { dataset, sources: [source] };
}
