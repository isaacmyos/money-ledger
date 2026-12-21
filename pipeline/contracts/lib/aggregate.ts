// Contract rows to the file's periods (schema/contracts.ts): by year, every agency, the largest
// vendors (organizations only) and the methods. Amounts are summed in integer cents and turned into
// whole dollars once per line, with the rounding difference carried so every list adds up to the
// year's total to the dollar.
import {
  CONTRACT_METHOD_ROWS,
  CONTRACT_VENDOR_ROWS,
  CONTRACT_YEARS,
  type ContractGroup,
  type ContractPeriod,
} from "../../../schema/contracts.ts";
import { nameKey } from "../../../shared/names.ts";
import { classifyName, looksGovernmental } from "../../checkbooks/lib/person.ts";
import { getOrInsert, itemAt, must, addAt, firstOf } from "../../../shared/must.ts";

/** One row of a source, or one group of rows the publisher's server summed. */
export interface ContractRow {
  /** The year the row counts in (calendar or fiscal, as the dataset says); null when undated. */
  year: number | null;
  cents: number;
  /** Contracts or orders in the row: 1 for a row, the group's count for a summed group. */
  count: number;
  agency: string | null;
  vendor: string | null;
  method: string | null;
}

/** Rows left out of the periods, with why, for the dataset's notes. */
export interface LeftOut {
  undated: { count: number; cents: number };
  before: { count: number; cents: number; firstYear: number };
  after: { count: number; cents: number; lastYear: number };
}

export interface PeriodOptions {
  /** The latest year that is shown: the year (or fiscal year) the data's date falls in. */
  lastYear: number;
  label: (year: number) => string;
  complete: (year: number) => boolean;
  /** No year before this one is kept, even within CONTRACT_YEARS (a source's first full year). */
  firstYear?: number;
  /** The source has no agency field. */
  noAgency?: boolean;
  /** Rows summed by year and method alone, when the source's sums by method come from a query
   *  of their own (their years must add up to the same totals); else the main rows' methods. */
  methodRows?: readonly ContractRow[];
}

const NOT_RECORDED = "Not recorded";

/** A vendor's name as the page shows it: one space between words, trimmed. */
const clean = (s: string): string => s.replace(/\s+/g, " ").trim();

/** Organization or government by the checkbook detector; null when not named. */
export function vendorKind(name: string | null): "o" | "g" | null {
  if (name === null || clean(name) === "") return null;
  if (classifyName(name).kind !== "organization") return null;
  return looksGovernmental(name) ? "g" : "o";
}

const dollars = (cents: number): number => Math.sign(cents) * Math.round(Math.abs(cents) / 100);

interface Acc {
  name: string;
  /** The spelling with the most money, shown for the group. */
  bestCents: number;
  cents: number;
  count: number;
}

/** Sums by a key; each group shows its largest spelling. */
function groupBy(
  rows: readonly ContractRow[],
  nameOf: (r: ContractRow) => string | null,
): Map<string, Acc & { spellings: Map<string, number> }> {
  const out = new Map<string, Acc & { spellings: Map<string, number> }>();
  for (const r of rows) {
    const raw = nameOf(r);
    const name = raw === null || clean(raw) === "" ? NOT_RECORDED : clean(raw);
    const key = name === NOT_RECORDED ? "" : nameKey(name);
    const g = getOrInsert(out, key, () => ({
      name,
      bestCents: 0,
      cents: 0,
      count: 0,
      spellings: new Map(),
    }));
    g.cents += r.cents;
    g.count += r.count;
    g.spellings.set(name, (g.spellings.get(name) ?? 0) + r.cents);
  }
  for (const g of out.values()) {
    // The spelling with the most money; every group has the spelling it was made from.
    const [best] = firstOf(
      [...g.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    );
    g.name = best;
  }
  return out;
}

/** Whole-dollar amounts for `cents` that add up to the dollars of their sum. */
function apportion(cents: readonly number[]): number[] {
  const out = cents.map(dollars);
  const want = dollars(cents.reduce((s, c) => s + c, 0));
  const diff = want - out.reduce((s, d) => s + d, 0);
  if (diff !== 0 && out.length > 0) {
    // The rounding difference goes to the largest line, where it is smallest in relative terms.
    let at = 0;
    for (let i = 1; i < cents.length; i++)
      if (Math.abs(itemAt(cents, i)) > Math.abs(itemAt(cents, at))) at = i;
    addAt(out, at, diff);
  }
  return out;
}

const byAmount = <T extends { cents: number; name: string }>(a: T, b: T): number =>
  b.cents - a.cents || a.name.localeCompare(b.name);

function agencies(rows: readonly ContractRow[]): ContractGroup[] {
  const groups = [...groupBy(rows, (r) => r.agency).values()].sort(byAmount);
  const amounts = apportion(groups.map((g) => g.cents));
  return groups.map((g, i) => ({ name: g.name, amount: itemAt(amounts, i), count: g.count }));
}

function methods(rows: readonly ContractRow[]): ContractPeriod["byMethod"] {
  const groups = [...groupBy(rows, (r) => r.method).values()].sort(byAmount);
  const shown = groups.slice(0, CONTRACT_METHOD_ROWS);
  const rest = groups.slice(CONTRACT_METHOD_ROWS);
  const restCents = rest.reduce((s, g) => s + g.cents, 0);
  const amounts = apportion([...shown.map((g) => g.cents), restCents]);
  return {
    rows: shown.map((g, i) => ({ name: g.name, amount: itemAt(amounts, i), count: g.count })),
    other: itemAt(amounts, shown.length),
    otherCount: rest.reduce((s, g) => s + g.count, 0),
  };
}

function vendors(rows: readonly ContractRow[]): ContractPeriod["vendors"] {
  const named = rows.filter((r) => vendorKind(r.vendor) !== null);
  const notNamed = rows.filter((r) => vendorKind(r.vendor) === null);
  const groups = [...groupBy(named, (r) => r.vendor).values()]
    .filter((g) => g.cents > 0)
    .sort(byAmount);
  const shown = groups.slice(0, CONTRACT_VENDOR_ROWS);
  const shownCents = shown.reduce((s, g) => s + g.cents, 0);
  const namedCents = named.reduce((s, r) => s + r.cents, 0);
  const notNamedCents = notNamed.reduce((s, r) => s + r.cents, 0);
  const amounts = apportion([...shown.map((g) => g.cents), namedCents - shownCents, notNamedCents]);
  return {
    rows: shown.map((g, i) => ({
      name: g.name,
      amount: itemAt(amounts, i),
      count: g.count,
      kind: must(vendorKind(g.name), `a vendor kind for "${g.name}", which is named`),
    })),
    otherNamed: itemAt(amounts, shown.length),
    notNamed: itemAt(amounts, shown.length + 1),
    notNamedCount: notNamed.reduce((s, r) => s + r.count, 0),
  };
}

/**
 * A separate query's rows for one year, made to add up to the year's cents: each group's sum is
 * rounded to the cent on the server, so the two can differ by a few cents, never by more than a
 * dollar (the run stops if they do); the difference goes to the largest group.
 */
function sameTotal(rows: readonly ContractRow[], year: number, cents: number): ContractRow[] {
  const list = rows.filter((r) => r.year === year).map((r) => ({ ...r }));
  const diff = cents - list.reduce((s, r) => s + r.cents, 0);
  if (Math.abs(diff) > 100) throw new Error(`${year}: methods are ${diff} cents off the total`);
  if (diff !== 0 && list.length > 0) {
    const big = list.reduce((a, b) => (Math.abs(b.cents) > Math.abs(a.cents) ? b : a));
    big.cents += diff;
  }
  return list;
}

/** The periods to keep: the latest CONTRACT_YEARS years up to `lastYear`. */
export function periodsOf(
  rows: readonly ContractRow[],
  o: PeriodOptions,
): { periods: ContractPeriod[]; leftOut: LeftOut } {
  const first = Math.max(o.firstYear ?? -Infinity, o.lastYear - CONTRACT_YEARS + 1);
  const leftOut: LeftOut = {
    undated: { count: 0, cents: 0 },
    before: { count: 0, cents: 0, firstYear: first },
    after: { count: 0, cents: 0, lastYear: o.lastYear },
  };
  const byYear = new Map<number, ContractRow[]>();
  for (const r of rows) {
    const bucket =
      r.year === null
        ? leftOut.undated
        : r.year < first
          ? leftOut.before
          : r.year > o.lastYear
            ? leftOut.after
            : null;
    if (bucket !== null) {
      bucket.count += r.count;
      bucket.cents += r.cents;
      continue;
    }
    const list = byYear.get(must(r.year, "r.year")) ?? [];
    list.push(r);
    byYear.set(must(r.year, "r.year"), list);
  }
  const periods = [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]): ContractPeriod => {
      const cents = list.reduce((s, r) => s + r.cents, 0);
      const mRows = o.methodRows === undefined ? list : sameTotal(o.methodRows, year, cents);
      const anyMethod = mRows.some((r) => r.method !== null);
      return {
        year,
        label: o.label(year),
        complete: o.complete(year),
        count: list.reduce((s, r) => s + r.count, 0),
        total: dollars(cents),
        byAgency: o.noAgency === true ? null : agencies(list),
        vendors: vendors(list),
        byMethod: anyMethod ? methods(mRows) : null,
      };
    });
  return { periods, leftOut };
}

const usd = (cents: number): string => `$${dollars(cents).toLocaleString("en-US")}`;

/** Notes for the rows a dataset's periods leave out, in words; `yearWord` is "" or "fiscal year". */
export function leftOutNotes(
  l: LeftOut,
  what: string,
  yearWord: string,
  beforeReason = `the page keeps the latest ${CONTRACT_YEARS} years`,
): string[] {
  const out: string[] = [];
  const y = (n: number) => (yearWord === "" ? String(n) : `${yearWord} ${n}`);
  if (l.before.count > 0)
    out.push(
      `${l.before.count.toLocaleString("en-US")} ${what} dated before ${y(l.before.firstYear)} (${usd(l.before.cents)}) are in the source but not shown: ${beforeReason}.`,
    );
  if (l.after.count > 0)
    out.push(
      `${l.after.count.toLocaleString("en-US")} ${what} dated after ${y(l.after.lastYear)} (${usd(l.after.cents)}) are left out: they are dated after the data's own date.`,
    );
  if (l.undated.count > 0)
    out.push(
      `${l.undated.count.toLocaleString("en-US")} ${what} with no date (${usd(l.undated.cents)}) are left out.`,
    );
  return out;
}
